import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  createGenga,
  localStorageAdapter,
  MEDIA_KEY_PATTERN,
  type GengaError,
  type StorageAdapter,
} from '../src/server';
import { TEST_URL } from './global-setup';
import { createUser, pdfFile, pngFile, SITE, testConfig, useGenga } from './helpers';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => (resolve = res));
  return { promise, resolve };
}

function gengaWith(storage: StorageAdapter) {
  return createGenga(testConfig, {
    databaseUrl: TEST_URL,
    siteUrl: SITE,
    storage,
    secureCookies: false,
    scheduler: false,
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  });
}

/** The keys of the stored files, sorted. */
async function storedKeys(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.tmp'))
    .map((entry) => entry.name)
    .sort();
}

/** The keys of the files of the media rows, sorted. */
async function rowKeys(genga: ReturnType<typeof createGenga>) {
  const rows = await genga.sql<{ key: string; sizes: { key: string }[] }[]>`SELECT key, sizes FROM genga_media`;
  return rows.flatMap((row) => [row.key, ...row.sizes.map((size) => size.key)]).sort();
}

describe('media', () => {
  const ctx = useGenga();

  it('refuses a file that is too large, with the limit in the message', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const big = new File([new Uint8Array(20_000_001)], 'big.png', { type: 'image/png' });
    const error = await ctx.genga.media.upload(editor, big).catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ status: 413, code: 'too_large' });
    expect((error as GengaError).localized('en')).toBe('The file is too large (max 20 MB).');
  });

  it('names a file without a name "file"', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, new File([await (await pngFile()).arrayBuffer()], ''));
    expect(media.filename).toBe('file');
  });

  it('rejects SVG and HTML files renamed as PNG', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'logo.png', {
      type: 'image/png',
    });
    const html = new File(['<!doctype html><html><body><script>alert(1)</script></body></html>'], 'photo.png', {
      type: 'image/png',
    });
    await expect(ctx.genga.media.upload(editor, svg)).rejects.toMatchObject({ status: 415 });
    await expect(ctx.genga.media.upload(editor, html)).rejects.toMatchObject({ status: 415 });
  });

  it('stores an image with sizes, then deduplicates the same bytes', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const file = await pngFile('cover.png');
    const first = await ctx.genga.media.upload(editor, file, 'Une couverture');
    expect(first.deduplicated).toBe(false);
    expect(first.media).toMatchObject({ mime: 'image/png', width: 1200, height: 600, alt: 'Une couverture' });
    expect(first.media.sizes.map((size) => size.width)).toEqual([480, 960]);
    expect(first.media.url.replace('/media/', '')).toMatch(MEDIA_KEY_PATTERN);

    const second = await ctx.genga.media.upload(editor, await pngFile('copy.png'));
    expect(second.deduplicated).toBe(true);
    expect(second.media.id).toBe(first.media.id);

    const served = await ctx.genga.media.serve(first.media.url.replace('/media/', ''));
    expect(served.status).toBe(200);
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    expect(served.headers.get('content-security-policy')).toContain('sandbox');
    expect(served.headers.get('cache-control')).toContain('immutable');
    expect((await ctx.genga.media.serve('../../etc/passwd')).status).toBe(404);
    expect((await ctx.genga.media.serve(`${'a'.repeat(64)}.png`)).status).toBe(404);
  });

  it('gives an image a blurred preview of less than 1 KB, and a PDF none', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, await pngFile('lqip.png', { r: 10, g: 120, b: 200 }));
    expect(media.lqip).toMatch(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/);
    expect(media.lqip!.length).toBeGreaterThan(30);
    expect(media.lqip!.length).toBeLessThan(1024);
    const preview = await sharp(Buffer.from(media.lqip!.split(',')[1], 'base64')).metadata();
    expect(preview).toMatchObject({ format: 'webp', width: 16, height: 8 });

    const pdf = await ctx.genga.media.upload(editor, pdfFile('lqip.pdf'));
    expect(pdf.media.lqip).toBeNull();
  });

  it('gives an animated GIF no blurred preview, and a still GIF one', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const frame = { width: 8, height: 8, channels: 4 as const, background: { r: 200, g: 30, b: 30, alpha: 1 } };
    const still = await sharp({ create: frame }).gif().toBuffer();
    const animated = await sharp(
      [
        still,
        await sharp({ create: { ...frame, background: { r: 0, g: 0, b: 255, alpha: 1 } } })
          .gif()
          .toBuffer(),
      ],
      {
        join: { animated: true },
      },
    )
      .gif()
      .toBuffer();
    const stillMedia = await ctx.genga.media.upload(editor, new File([still], 'still.gif', { type: 'image/gif' }));
    const animatedMedia = await ctx.genga.media.upload(
      editor,
      new File([animated], 'animated.gif', { type: 'image/gif' }),
    );
    expect(stillMedia.media.lqip).toMatch(/^data:image\/webp;base64,/);
    expect(animatedMedia.media.lqip).toBeNull();
  });

  it('computes the blurred preview of older images from their stored file', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const image = await ctx.genga.media.upload(editor, await pngFile('older.png', { r: 1, g: 2, b: 3 }));
    const pdf = await ctx.genga.media.upload(editor, pdfFile('older.pdf'));
    const lost = await ctx.genga.media.upload(editor, await pngFile('lost.png', { r: 3, g: 2, b: 1 }));
    await ctx.genga.sql`UPDATE genga_media SET lqip = NULL`;
    await ctx.genga.sql`UPDATE genga_media SET key = ${`${'0'.repeat(64)}.png`} WHERE id = ${lost.media.id}`;

    expect(await ctx.genga.media.backfillLqip({ batch: 1 })).toBe(1);
    const rows = await ctx.genga.sql<{ id: string; lqip: string | null }[]>`SELECT id, lqip FROM genga_media`;
    const lqipOf = (id: string) => rows.find((row) => row.id === id)?.lqip;
    expect(lqipOf(image.media.id)).toBe(image.media.lqip);
    expect(lqipOf(pdf.media.id)).toBeNull();
    expect(lqipOf(lost.media.id)).toBeNull();
    expect(await ctx.genga.media.backfillLqip()).toBe(0);
  });

  it('refuses to delete a media that a draft or a published version references', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, await pngFile('used.png', { r: 1, g: 2, b: 3 }));
    const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Avec image', cover: media.id });
    await expect(ctx.genga.media.remove(editor, media.id)).rejects.toMatchObject({ status: 409, code: 'media_in_use' });

    await ctx.genga.documents.publish(editor, id, 1);
    const saved = await ctx.genga.documents.saveDraft(
      editor,
      id,
      { title: 'Avec image', slug: 'avec-image', cover: null },
      1,
    );
    expect(saved.status).toBe('changed');
    await expect(ctx.genga.media.remove(editor, media.id)).rejects.toMatchObject({ code: 'media_in_use' });

    await ctx.genga.documents.unpublish(editor, id);
    await ctx.genga.media.remove(editor, media.id);
    expect((await ctx.genga.media.serve(media.url.replace('/media/', ''))).status).toBe(404);
  });

  it('reads a published document whose media row is gone', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { media } = await ctx.genga.media.upload(editor, await pngFile('gone.png', { r: 9, g: 9, b: 9 }));
    const { id, slug } = await ctx.genga.documents.create(editor, 'journal', { title: 'Orphelin', cover: media.id });
    await ctx.genga.documents.publish(editor, id, 1);
    await ctx.genga.sql`DELETE FROM genga_media WHERE id = ${media.id}`;
    const found = await ctx.genga.published.find<{ cover: unknown }>('journal', slug);
    expect(found?.data.cover).toBeNull();
  });

  it('refuses to publish a document that references a missing media', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const { id } = await ctx.genga.documents.create(editor, 'journal', {
      title: 'Lien mort',
      cover: crypto.randomUUID(),
    });
    await expect(ctx.genga.documents.publish(editor, id, 1)).rejects.toMatchObject({ status: 422 });
  });

  it('lets only the owner or a publisher change the alt text', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const author = await createUser(ctx.genga, 'author');
    const { media } = await ctx.genga.media.upload(editor, await pngFile('alt.png', { r: 7, g: 7, b: 7 }), 'Original');
    await expect(ctx.genga.media.updateAlt(author, media.id, 'Changé')).rejects.toMatchObject({ status: 403 });
    const own = await ctx.genga.media.upload(author, await pngFile('own.png', { r: 8, g: 8, b: 8 }));
    await expect(ctx.genga.media.updateAlt(author, own.media.id, 'Le mien')).resolves.toMatchObject({ alt: 'Le mien' });
    await expect(ctx.genga.media.updateAlt(editor, own.media.id, 'Relu')).resolves.toMatchObject({ alt: 'Relu' });
  });

  it('answers 404 for media ids that are not UUIDs', async () => {
    const admin = await createUser(ctx.genga, 'admin');
    await expect(ctx.genga.media.updateAlt(admin, 'x', 'alt')).rejects.toMatchObject({ status: 404 });
    await expect(ctx.genga.media.remove(admin, 'x')).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the files of a media that is uploaded again during its delete', async () => {
    const base = localStorageAdapter(ctx.mediaDir);
    const reached = deferred();
    const gate = deferred();
    const paused: StorageAdapter = {
      ...base,
      async delete(key) {
        reached.resolve();
        await gate.promise;
        return base.delete(key);
      },
    };
    const genga = createGenga(testConfig, {
      databaseUrl: TEST_URL,
      siteUrl: SITE,
      storage: paused,
      secureCookies: false,
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
    try {
      const editor = await createUser(genga, 'editor');
      const file = () => pngFile('again.png', { r: 3, g: 3, b: 3 });
      const { media } = await genga.media.upload(editor, await file());
      const removing = genga.media.remove(editor, media.id);
      await reached.promise;
      const uploading = genga.media.upload(editor, await file());
      await new Promise((resolve) => setTimeout(resolve, 100));
      gate.resolve();
      await removing;
      const again = await uploading;
      expect((await genga.media.serve(again.media.url.replace('/media/', ''))).status).toBe(200);
    } finally {
      await genga.close();
    }
  });

  it('holds no transaction and no hash lock while the storage writes a file', async () => {
    const base = localStorageAdapter(ctx.mediaDir);
    const reached = deferred();
    const gate = deferred();
    const paused: StorageAdapter = {
      ...base,
      async put(key, body, contentType, options) {
        reached.resolve();
        await gate.promise;
        return base.put(key, body, contentType, options);
      },
    };
    const genga = gengaWith(paused);
    try {
      const editor = await createUser(genga, 'editor');
      const file = await pngFile('slow.png', { r: 9, g: 8, b: 7 }, 300);
      const hash = createHash('sha256')
        .update(Buffer.from(await file.arrayBuffer()))
        .digest('hex');
      const uploading = genga.media.upload(editor, file);
      await reached.promise;
      const [state] = await ctx.genga.sql<{ open: number; locks: number }[]>`
        SELECT
          (SELECT count(*)::int FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid() AND xact_start IS NOT NULL) AS open,
          (SELECT count(*)::int FROM pg_locks
            WHERE locktype = 'advisory'
              AND ((classid::bigint << 32) | objid::bigint) = hashtextextended(${`genga_media:${hash}`}, 0)) AS locks
      `;
      gate.resolve();
      await uploading;
      expect(state).toEqual({ open: 0, locks: 0 });
    } finally {
      gate.resolve();
      await genga.close();
    }
  });

  it('gives one media to two uploads of the same file at once, with no orphan file', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const file = () => pngFile('twice.png', { r: 21, g: 22, b: 23 });
    const before = await storedKeys(ctx.mediaDir);
    const results = await Promise.all([
      ctx.genga.media.upload(editor, await file()),
      ctx.genga.media.upload(editor, await file()),
    ]);
    expect(results.map((result) => result.deduplicated).sort()).toEqual([false, true]);
    expect(results[0].media.id).toBe(results[1].media.id);
    const added = (await storedKeys(ctx.mediaDir)).filter((key) => !before.includes(key));
    expect(added).toEqual(await rowKeys(ctx.genga));
  });

  it('writes the files again when a delete of the same bytes removed them before the insert', async () => {
    const base = localStorageAdapter(ctx.mediaDir);
    const written = deferred();
    const gate = deferred();
    let puts = 0;
    // The first upload writes its file, then waits before its insert.
    const paused: StorageAdapter = {
      ...base,
      async put(key, body, contentType, options) {
        await base.put(key, body, contentType, options);
        puts += 1;
        if (puts === 1) {
          written.resolve();
          await gate.promise;
        }
      },
    };
    const genga = gengaWith(paused);
    try {
      const editor = await createUser(genga, 'editor');
      const file = () => pngFile('raced.png', { r: 31, g: 32, b: 33 }, 300);
      const first = genga.media.upload(editor, await file());
      await written.promise;
      // Meanwhile, another upload of the same bytes completes, and its media is deleted with its files.
      const second = await genga.media.upload(editor, await file());
      expect(second.deduplicated).toBe(false);
      await genga.media.remove(editor, second.media.id);
      gate.resolve();
      const { media } = await first;
      expect((await genga.media.serve(media.url.replace('/media/', ''))).status).toBe(200);
      expect(await storedKeys(ctx.mediaDir)).toEqual(expect.arrayContaining(await rowKeys(genga)));
    } finally {
      gate.resolve();
      await genga.close();
    }
  });

  it('removes the files of an upload whose insert fails', async () => {
    const editor = await createUser(ctx.genga, 'editor');
    const before = await storedKeys(ctx.mediaDir);
    await ctx.genga.sql`ALTER TABLE genga_media ADD CONSTRAINT genga_media_test_no_png CHECK (mime <> 'image/png')`;
    try {
      await expect(
        ctx.genga.media.upload(editor, await pngFile('refused.png', { r: 41, g: 42, b: 43 })),
      ).rejects.toThrow();
    } finally {
      await ctx.genga.sql`ALTER TABLE genga_media DROP CONSTRAINT genga_media_test_no_png`;
    }
    expect(await storedKeys(ctx.mediaDir)).toEqual(before);
  });

  it('refuses media delete to an author', async () => {
    const author = await createUser(ctx.genga, 'author');
    const { media } = await ctx.genga.media.upload(author, await pngFile('author.png', { r: 4, g: 5, b: 6 }));
    await expect(ctx.genga.media.remove(author, media.id)).rejects.toMatchObject({ status: 403 });
  });
});

describe('media fields with accept: image', () => {
  const ctx = useGenga();

  async function setup() {
    const editor = await createUser(ctx.genga, 'editor');
    const { media: pdf } = await ctx.genga.media.upload(editor, pdfFile());
    const { media: image } = await ctx.genga.media.upload(editor, await pngFile('photo.png', { r: 51, g: 52, b: 53 }));
    return { editor, pdf, image };
  }

  it('refuses a PDF in an image field at create and at save, with the path of the field', async () => {
    const { editor, pdf, image } = await setup();
    await expect(ctx.genga.documents.create(editor, 'journal', { title: 'PDF', cover: pdf.id })).rejects.toMatchObject({
      status: 400,
      details: [{ path: ['cover'] }],
    });
    const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Image', cover: image.id });
    const block = { _id: 'b1', _type: 'image', image: pdf.id, caption: '' };
    await expect(
      ctx.genga.documents.saveDraft(editor, id, { title: 'Image', slug: 'image', body: [block] }, 1),
    ).rejects.toMatchObject({ status: 400, details: [{ path: ['body', 0, 'image'] }] });
  });

  it('refuses to publish a draft that holds a PDF in an image field', async () => {
    const { editor, pdf } = await setup();
    const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Ancien brouillon' });
    // A draft saved before the check, or written by hand.
    await ctx.genga
      .sql`UPDATE genga_documents SET draft = draft || ${ctx.genga.sql.json({ cover: pdf.id })} WHERE id = ${id}`;
    const error = await ctx.genga.documents.publish(editor, id, 1).catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ status: 422, code: 'invalid' });
    expect((error as GengaError).details).toEqual([{ path: ['cover'], message: 'This field accepts images only.' }]);
  });

  it('accepts a PDF in a media field without accept, and an image in an image field', async () => {
    const { editor, pdf, image } = await setup();
    const { id } = await ctx.genga.documents.create(editor, 'journal', {
      title: 'Pièces',
      cover: image.id,
      attachment: pdf.id,
    });
    await expect(ctx.genga.documents.publish(editor, id, 1)).resolves.toMatchObject({ status: 'published' });
  });
});
