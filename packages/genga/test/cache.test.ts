import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PublishedCache } from '../src/server/cache';
import { startCacheSync } from '../src/server/cache-sync';
import type { GengaContext } from '../src/server/context';
import { createGenga, type Genga } from '../src/server';
import { TEST_URL } from './global-setup';
import { createUser, pngFile, SITE, testConfig, useGenga } from './helpers';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('published cache', () => {
  it('does not keep a value that a load started before the invalidation', async () => {
    const cache = new PublishedCache();
    const load = deferred<string>();
    const pending = cache.get('journal', 'doc:a', () => load.promise);
    cache.invalidate('journal');
    load.resolve('old');
    await expect(pending).resolves.toBe('old');
    await expect(cache.get('journal', 'doc:a', async () => 'new')).resolves.toBe('new');
  });

  it('keeps list pages in their own bounded map, so client queries cannot push out documents', async () => {
    const cache = new PublishedCache();
    await cache.get('journal', 'doc:a', async () => 'document');
    for (let index = 0; index < 600; index += 1) {
      await cache.get('journal', `page:${index}`, async () => ({ index }), { page: true });
    }
    await expect(cache.get('journal', 'doc:a', async () => 'reloaded')).resolves.toBe('document');
    await expect(cache.get('journal', 'page:599', async () => 'reloaded', { page: true })).resolves.toEqual({
      index: 599,
    });
    await expect(cache.get('journal', 'page:0', async () => 'reloaded', { page: true })).resolves.toBe('reloaded');
    cache.invalidate('journal');
    await expect(cache.get('journal', 'page:599', async () => 'fresh', { page: true })).resolves.toBe('fresh');
  });

  it('does not answer with an entry from before the invalidation when the database fails', async () => {
    const cache = new PublishedCache();
    await cache.get('journal', 'doc:a', async () => 'old');
    cache.invalidate('journal');
    await expect(
      cache.get('journal', 'doc:a', async () => {
        throw new Error('down');
      }),
    ).rejects.toThrow('down');
  });

  it('keeps a stale entry for a database failure when no invalidation happened', async () => {
    let now = 0;
    const cache = new PublishedCache({ now: () => now });
    await cache.get('journal', 'doc:a', async () => 'value');
    now += 10 * 60_000;
    await expect(
      cache.get('journal', 'doc:a', async () => {
        throw new Error('down');
      }),
    ).resolves.toBe('value');
  });

  it('keeps the published entries when many unknown slugs are asked', async () => {
    const cache = new PublishedCache();
    let loads = 0;
    await cache.get('journal', 'doc:real', async () => {
      loads += 1;
      return { title: 'Réel' };
    });
    for (let index = 0; index < 5_000; index += 1) {
      await cache.get('journal', `doc:missing-${index}`, async () => null);
    }
    await cache.get('journal', 'doc:real', async () => {
      loads += 1;
      return { title: 'Réel' };
    });
    expect(loads).toBe(1);
  });
});

describe('published cache with the database', () => {
  const ctx = useGenga();

  it('stops to serve a document that a reader loaded during its unpublish', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, await pngFile(), 'alt');
    const doc = await ctx.genga.documents.create(editor, 'journal', { title: 'Course', cover: media.id });
    await ctx.genga.documents.publish(editor, doc.id, 1);

    const lock = deferred<void>();
    const locked = deferred<void>();
    const holder = ctx.genga.sql.begin(async (tx) => {
      await tx`LOCK TABLE genga_media IN ACCESS EXCLUSIVE MODE`;
      locked.resolve();
      await lock.promise;
    });
    await locked.promise;
    const reader = ctx.genga.published.find('journal', doc.slug);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await ctx.genga.documents.unpublish(editor, doc.id);
    lock.resolve();
    await holder;
    await reader;
    expect(await ctx.genga.published.find('journal', doc.slug)).toBeNull();
  });
});

describe('published cache across processes', () => {
  const ctx = useGenga();
  let other: Genga;

  beforeAll(async () => {
    other = createGenga(testConfig, {
      databaseUrl: TEST_URL,
      siteUrl: SITE,
      mediaDir: ctx.mediaDir,
      secureCookies: false,
      scheduler: false,
      logger: { info: () => {}, warn: () => {}, error: console.error },
    });
    await other.ready();
  });

  afterAll(async () => {
    await other.close();
  });

  /** Asks `other` until `check` passes, for at most one second. */
  async function within1s(read: () => Promise<unknown>, check: (value: unknown) => boolean) {
    const until = Date.now() + 1_000;
    let value = await read();
    while (!check(value) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      value = await read();
    }
    return value;
  }

  const titleOf = (doc: unknown) => (doc as { data: { title: string } } | null)?.data.title;

  it('clears the cache of the other process after a publish and an unpublish', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const doc = await ctx.genga.documents.create(editor, 'journal', { title: 'Avant' });
    await ctx.genga.documents.publish(editor, doc.id, 1);
    expect(titleOf(await other.published.find('journal', doc.slug))).toBe('Avant');

    const saved = await ctx.genga.documents.saveDraft(editor, doc.id, { title: 'Après', slug: doc.slug }, 1);
    await ctx.genga.documents.publish(editor, doc.id, saved.draftRev);
    const read = () => other.published.find('journal', doc.slug);
    expect(titleOf(await within1s(read, (value) => titleOf(value) === 'Après'))).toBe('Après');

    await ctx.genga.documents.unpublish(editor, doc.id);
    expect(await within1s(read, (value) => value === null)).toBeNull();
  });

  it('clears the cache of the other process after a change of alt text', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, await pngFile(), 'Ancien alt');
    const doc = await ctx.genga.documents.create(editor, 'journal', { title: 'Image', cover: media.id });
    await ctx.genga.documents.publish(editor, doc.id, 1);
    const altOf = (value: unknown) => (value as { data: { cover: { alt: string } } } | null)?.data.cover.alt;
    const read = () => other.published.find('journal', doc.slug);
    expect(altOf(await read())).toBe('Ancien alt');

    await ctx.genga.media.updateAlt(editor, media.id, 'Nouvel alt');
    expect(altOf(await within1s(read, (value) => altOf(value) === 'Nouvel alt'))).toBe('Nouvel alt');
  });

  it('clears its whole cache when its listen connection comes back', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const doc = await ctx.genga.documents.create(editor, 'journal', { title: 'Avant' });
    // The announcement of the publish can arrive after the read below and empty the cache again.
    // Wait for it first, so the cache that the read fills stays. The listener of `other` runs
    // before this one: it was added first on the same channel.
    const announced = deferred<void>();
    const { unlisten } = await other.sql.listen('genga_cache', () => announced.resolve());
    await ctx.genga.documents.publish(editor, doc.id, 1);
    await announced.promise;
    await unlisten();
    expect(titleOf(await other.published.find('journal', doc.slug))).toBe('Avant');

    // A change that no process announces, as during a lost connection: only a full clear shows it.
    await ctx.genga.sql`
      UPDATE genga_versions SET data = jsonb_set(data, '{title}', '"Sans annonce"') WHERE document_id = ${doc.id}
    `;
    expect(titleOf(await other.published.find('journal', doc.slug))).toBe('Avant');
    await ctx.genga.sql`
      SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND query ILIKE 'listen%' AND pid <> pg_backend_pid()
    `;
    const read = () => other.published.find('journal', doc.slug);
    expect(titleOf(await within1s(read, (value) => titleOf(value) === 'Sans annonce'))).toBe('Sans annonce');
  });
});

describe('cache sync start', () => {
  /** A context whose `listen` fails `failures` times, then works. */
  function fakeContext(failures: number) {
    const calls = { listen: 0, unlisten: 0, clear: 0, warn: 0, info: 0 };
    const cache = new PublishedCache();
    const clear = cache.clear.bind(cache);
    cache.clear = () => {
      calls.clear += 1;
      clear();
    };
    const sql = {
      async listen() {
        calls.listen += 1;
        if (calls.listen <= failures) throw new Error('too many connections');
        return {
          state: {},
          unlisten: async () => {
            calls.unlisten += 1;
          },
        };
      },
    };
    const log = { info: () => (calls.info += 1), warn: () => (calls.warn += 1), error: () => {} };
    const ctx = { sql, cache, log } as unknown as Pick<GengaContext, 'sql' | 'cache' | 'log'>;
    return { ctx, calls };
  }

  it('does not reject when LISTEN fails, tries again, and clears the cache when it works', async () => {
    vi.useFakeTimers();
    try {
      const { ctx, calls } = fakeContext(2);
      const sync = await startCacheSync(ctx, 1_000);
      expect(calls).toMatchObject({ listen: 1, warn: 1, clear: 0 });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls).toMatchObject({ listen: 2, warn: 1, clear: 0 });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls).toMatchObject({ listen: 3, warn: 1, clear: 1, info: 1 });
      await vi.advanceTimersByTimeAsync(5_000);
      expect(calls.listen).toBe(3);
      await sync.stop();
      expect(calls.unlisten).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops the tries on stop()', async () => {
    vi.useFakeTimers();
    try {
      const { ctx, calls } = fakeContext(Infinity);
      const sync = await startCacheSync(ctx, 1_000);
      await sync.stop();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls).toMatchObject({ listen: 1, unlisten: 0 });
    } finally {
      vi.useRealTimers();
    }
  });
});
