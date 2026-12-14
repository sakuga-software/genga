import { tagsFor, type GengaRouteResult, type GengaSource } from 'genga/remote';
import { describe, expect, it, vi } from 'vitest';
import { cachedSource, createTagCache } from '../src/runtime/server/tag-cache';

const doc = {
  id: 'doc',
  collection: 'posts',
  slug: 'hello',
  path: '/blog/hello',
  versionId: 'v1',
  publishedAt: null,
  data: { title: 'Hello' },
};

function fakeSource() {
  const resolveRoute = vi.fn(async (): Promise<GengaRouteResult> => ({
    kind: 'document',
    doc,
    preview: false,
    cache: { tags: tagsFor('posts', 'hello') },
    headers: new Headers(),
  }));
  const listDocuments = vi.fn(async () => ({ documents: [doc], total: 1, nextCursor: null }));
  const source = { mode: 'remote', resolveRoute, listDocuments, tagsFor } as unknown as GengaSource;
  return { source, resolveRoute, listDocuments };
}

describe('cachedSource', () => {
  it('reads a published page one time, until a purge of one of its tags', async () => {
    const { source, resolveRoute } = fakeSource();
    const cache = createTagCache();
    const cached = cachedSource(source, cache);
    expect((await cached.resolveCached({ documentId: '' }, 'posts', 'hello')).hit).toBe(false);
    expect((await cached.resolveCached({ documentId: '' }, 'posts', 'hello')).hit).toBe(true);
    expect(resolveRoute).toHaveBeenCalledOnce();

    cache.purge(['genga:d:posts:other']);
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    expect(resolveRoute).toHaveBeenCalledOnce();

    cache.purge(['genga:d:posts:hello']);
    expect((await cached.resolveCached({ documentId: '' }, 'posts', 'hello')).hit).toBe(false);
    expect(resolveRoute).toHaveBeenCalledTimes(2);
  });

  it('reads a global one time, until a purge of the tag of the global', async () => {
    const getGlobal = vi.fn(async () => ({ name: 'site', versionId: 'v1', publishedAt: null, data: {} }));
    const source = { mode: 'remote', getGlobal, tagsFor } as unknown as GengaSource;
    const cache = createTagCache();
    const cached = cachedSource(source, cache);
    await cached.getGlobal('site');
    await cached.getGlobal('site');
    expect(getGlobal).toHaveBeenCalledOnce();
    cache.purge(['genga:c:site']);
    await cached.getGlobal('site');
    expect(getGlobal).toHaveBeenCalledOnce();
    cache.purge(['genga:g:site']);
    await cached.getGlobal('site');
    expect(getGlobal).toHaveBeenCalledTimes(2);
  });

  it('purges every read with the tag `genga`', async () => {
    const { source, resolveRoute, listDocuments } = fakeSource();
    const cache = createTagCache();
    const cached = cachedSource(source, cache);
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    await cached.listDocuments('posts', { limit: 10 });
    cache.purge(['genga']);
    expect(cache.size).toBe(0);
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    await cached.listDocuments('posts', { limit: 10 });
    expect(resolveRoute).toHaveBeenCalledTimes(2);
    expect(listDocuments).toHaveBeenCalledTimes(2);
  });

  it('drops a read that is still loading when a purge removes its tags', async () => {
    const { source, resolveRoute } = fakeSource();
    const cache = createTagCache();
    const cached = cachedSource(source, cache);
    const loading = cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    cache.purge(['genga:d:posts:hello']);
    await loading;
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    expect(resolveRoute).toHaveBeenCalledTimes(2);
  });

  it('does not keep a read that ends after a purge of its tags, also with a second caller', async () => {
    const { source, resolveRoute } = fakeSource();
    let finish = () => {};
    resolveRoute.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ kind: 'not-found', cache: { tags: [] }, headers: new Headers() } as GengaRouteResult);
        }),
    );
    const cache = createTagCache();
    const cached = cachedSource(source, cache);
    const loading = cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    // A second read joins the first one, then the purge comes before the first load ends.
    const joined = cached.resolveCached({ documentId: '' }, 'posts', 'hello');
    cache.purge(['genga:c:pages']);
    cache.purge(['genga:d:posts:hello']);
    finish();
    await Promise.all([loading, joined]);
    expect((await cached.resolveCached({ documentId: '' }, 'posts', 'hello')).hit).toBe(false);
  });

  it('never caches a preview', async () => {
    const { source, resolveRoute } = fakeSource();
    const cached = cachedSource(source, createTagCache());
    await cached.resolveRoute({ documentId: 'doc', token: 't' }, 'posts', 'hello');
    await cached.resolveRoute({ documentId: 'doc', token: 't' }, 'posts', 'hello');
    expect(resolveRoute).toHaveBeenCalledTimes(2);
  });

  it('reads again after maxAge', async () => {
    let now = 0;
    const { source, resolveRoute } = fakeSource();
    const cached = cachedSource(source, createTagCache({ maxAge: 60, now: () => now }));
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    now = 61_000;
    await cached.resolveRoute({ documentId: '' }, 'posts', 'hello');
    expect(resolveRoute).toHaveBeenCalledTimes(2);
  });

  it('keeps no failed read', async () => {
    const { source, resolveRoute } = fakeSource();
    resolveRoute.mockRejectedValueOnce(new Error('down'));
    const cached = cachedSource(source, createTagCache());
    await expect(cached.resolveRoute({ documentId: '' }, 'posts', 'hello')).rejects.toThrow('down');
    await expect(cached.resolveRoute({ documentId: '' }, 'posts', 'hello')).resolves.toMatchObject({
      kind: 'document',
    });
  });

  it('keeps at most maxEntries reads', async () => {
    const { source } = fakeSource();
    const cache = createTagCache({ maxEntries: 2 });
    const cached = cachedSource(source, cache);
    for (const slug of ['a', 'b', 'c']) await cached.resolveRoute({ documentId: '' }, 'posts', slug);
    expect(cache.size).toBe(2);
  });
});
