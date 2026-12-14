import { globalNameOf } from '../config';
import { createHash } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import type { Sql, TransactionSql } from 'postgres';
import sharp from 'sharp';
import { can } from '../access';
import type { Fields, MediaObject } from '../fields/types';
import { collectMediaIds } from '../populate';
import type { MediaItem, PublicUser } from '../types';
import { isUuid } from '../uuid';
import { audit } from './auth';
import { announceCacheChange } from './cache-sync';
import type { GengaContext } from './context';
import { decodeKeyset, isKeysetTimestamp, keysetTimestamp, pageLimit, toKeysetPage } from './keyset';
import { badRequest, forbidden, GengaError, notFound } from './errors';
import { DEFAULT_MEDIA_PATH } from '../paths';
import { mediaEvent } from './events';
import { render, text as localText } from '../i18n/messages';

export const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};
const IMAGE_WIDTHS = [480, 960, 1600];
const LQIP_WIDTH = 16;
const LIMIT_INPUT_PIXELS = 50_000_000;
const MEDIA_PAGE_SIZE = 100;
const MEDIA_PAGE_MAX = 200;
/** Tries to write the files of one upload, when deletes of other media files keep coming in between. */
const MAX_WRITE_ATTEMPTS = 3;
export const MEDIA_KEY_PATTERN = /^([a-f0-9]{64})(-w\d+)?\.([a-z0-9]+)$/;

type MediaRow = {
  id: string;
  hash: string;
  key: string;
  filename: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string;
  sizes: { width: number; key: string }[];
  lqip: string | null;
  created_at: Date;
  created_by: string | null;
};

export function mediaUrl(key: string, mediaPath = DEFAULT_MEDIA_PATH) {
  return `${mediaPath}/${key}`;
}

export function toMediaObject(row: MediaRow, mediaPath = DEFAULT_MEDIA_PATH): MediaObject {
  return {
    id: row.id,
    url: mediaUrl(row.key, mediaPath),
    filename: row.filename,
    mime: row.mime,
    alt: row.alt,
    width: row.width,
    height: row.height,
    sizes: (row.sizes ?? []).map((size) => ({ width: size.width, url: mediaUrl(size.key, mediaPath) })),
    lqip: row.lqip ?? null,
  };
}

function toItem(row: MediaRow, mediaPath: string): MediaItem {
  return { ...toMediaObject(row, mediaPath), size: row.size, createdAt: row.created_at.toISOString() };
}

/** The base of media URLs: the public URL of the storage, or the media path of Genga. */
function mediaBase(ctx: GengaContext) {
  return ctx.storage.publicBaseUrl ?? ctx.mediaPath;
}

/** A PDF downloads instead of opening in the browser, from Genga and from the storage. */
function attachment(filename: string) {
  return `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"`;
}

export async function loadMediaMap(
  ctx: GengaContext,
  fields: Fields,
  data: unknown,
): Promise<Map<string, MediaObject>> {
  return loadMediaByIds(ctx, collectMediaIds(fields, data, ctx.blocks));
}

/** The media objects of these ids, in one query. Unknown ids are missing from the map. */
export async function loadMediaByIds(ctx: GengaContext, ids: string[]): Promise<Map<string, MediaObject>> {
  const wanted = [...new Set(ids.filter(isUuid))];
  if (!wanted.length) return new Map();
  const rows = await ctx.sql<MediaRow[]>`SELECT * FROM genga_media WHERE id = ANY(${wanted}::uuid[])`;
  return new Map(rows.map((row) => [row.id, toMediaObject(row, mediaBase(ctx))]));
}

function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  // oxlint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 200) || 'file';
}

async function processImage(input: Buffer, mime: string) {
  const image = sharp(input, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: mime === 'image/gif' });
  const metadata = await image.metadata();
  // Animated GIFs keep their bytes: sharp would keep the first frame only in most outputs.
  // Other formats are encoded again, which drops EXIF, GPS and other metadata.
  let original = input;
  if (mime !== 'image/gif') {
    const rotated = sharp(input, { limitInputPixels: LIMIT_INPUT_PIXELS }).rotate();
    const format = ALLOWED_MIME[mime] === 'jpg' ? 'jpeg' : (ALLOWED_MIME[mime] as 'png' | 'webp' | 'avif');
    original = await rotated.toFormat(format, format === 'jpeg' ? { quality: 88, mozjpeg: true } : {}).toBuffer();
  }
  const oriented = await sharp(original, { limitInputPixels: LIMIT_INPUT_PIXELS }).metadata();
  const width = oriented.width ?? metadata.width ?? null;
  const height = oriented.height ?? metadata.height ?? null;
  const sizes: { width: number; body: Buffer }[] = [];
  for (const target of IMAGE_WIDTHS) {
    if (!width || target >= width) continue;
    const body = await sharp(original, { limitInputPixels: LIMIT_INPUT_PIXELS })
      .resize({ width: target })
      .webp({ quality: 80 })
      .toBuffer();
    sizes.push({ width: target, body });
  }
  const animated = (metadata.pages ?? 1) > 1;
  return { original, width, height, sizes, lqip: animated ? null : await lqipOf(original) };
}

/** A blurred preview of an image, 16 pixels wide: a WebP data URI of a few hundred bytes. */
async function lqipOf(image: Buffer): Promise<string> {
  const body = await sharp(image, { limitInputPixels: LIMIT_INPUT_PIXELS })
    .resize({ width: LQIP_WIDTH, withoutEnlargement: true })
    .blur(0.5)
    .webp({ quality: 40 })
    .toBuffer();
  return `data:image/webp;base64,${body.toString('base64')}`;
}

/**
 * The insert of a media row and the delete of its files wait for each other. An upload writes its
 * files before it takes this lock, so it also compares `fileDeletes` (see `upload`).
 */
function lockHash(tx: TransactionSql, hash: string) {
  return tx`SELECT pg_advisory_xact_lock(hashtextextended(${`genga_media:${hash}`}, 0))`;
}

/** The count of the media file deletes. `nextval` changes it at once, also in a transaction that rolls back. */
async function fileDeletes(db: Sql | TransactionSql): Promise<string> {
  const [row] = await db<{ count: string }[]>`
    SELECT (CASE WHEN is_called THEN last_value ELSE 0 END)::text AS count FROM genga_media_file_deletes
  `;
  return row.count;
}

/** Call it after the files are deleted, with the hash lock held. */
function countFileDeletes(tx: TransactionSql) {
  return tx`SELECT nextval('genga_media_file_deletes')`;
}

type StoredFile = { key: string; body: Buffer; contentType: string; contentDisposition?: string };

/** The files of an upload and the columns of its row. The keys come from the hash of the bytes. */
type PreparedUpload = {
  files: StoredFile[];
  row: { key: string; mime: string; size: number; width: number | null; height: number | null; lqip: string | null };
  sizes: { width: number; key: string }[];
};

export function createMedia(ctx: GengaContext) {
  const { sql } = ctx;
  const toMediaItem = (row: MediaRow) => toItem(row, mediaBase(ctx));

  function canPublishSomewhere(user: PublicUser) {
    return Object.values(ctx.config.collections).some((collection) => can(user, 'publish', collection.access));
  }

  function searchFilter(search: string | undefined) {
    const pattern = search?.trim() ? `%${search.trim().replace(/[\\%_]/g, '\\$&')}%` : null;
    return pattern ? sql`AND (filename ILIKE ${pattern} OR alt ILIKE ${pattern})` : sql``;
  }

  /** `image` keeps the images only: the picker of an image field must not page through the PDFs. */
  function kindFilter(kind: string | null | undefined) {
    if (kind === null || kind === undefined || kind === '') return sql``;
    if (kind !== 'image') throw badRequest(localText('invalidMediaKind'));
    return sql`AND mime LIKE 'image/%'`;
  }

  async function list(user: PublicUser, options: { search?: string; limit?: number } = {}): Promise<MediaItem[]> {
    if (!user) throw forbidden();
    const rows = await sql<MediaRow[]>`
      SELECT * FROM genga_media WHERE true ${searchFilter(options.search)}
      ORDER BY created_at DESC, id LIMIT ${Math.min(options.limit ?? 200, 500)}
    `;
    return rows.map(toMediaItem);
  }

  /** The number of media items that a search finds. */
  async function count(user: PublicUser, search?: string): Promise<number> {
    if (!user) throw forbidden();
    const [row] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM genga_media WHERE true ${searchFilter(search)}
    `;
    return row?.count ?? 0;
  }

  /** One page of the library, newest first, and the cursor of the next page. */
  async function page(
    user: PublicUser,
    options: { search?: string; kind?: string | null; limit?: string | number | null; cursor?: string | null } = {},
  ): Promise<{ media: MediaItem[]; nextCursor: string | null }> {
    if (!user) throw forbidden();
    const limit = pageLimit(options.limit, MEDIA_PAGE_SIZE, MEDIA_PAGE_MAX);
    const after = decodeKeyset(options.cursor, isKeysetTimestamp);
    const rows = await sql<(MediaRow & { cursor_at: string })[]>`
      SELECT *, ${sql.unsafe(keysetTimestamp('created_at'))} AS cursor_at FROM genga_media
      WHERE true ${searchFilter(options.search)} ${kindFilter(options.kind)}
      ${after ? sql`AND (created_at < ${after.value}::timestamptz OR (created_at = ${after.value}::timestamptz AND id > ${after.id}))` : sql``}
      ORDER BY created_at DESC, id
      LIMIT ${limit + 1}
    `;
    const result = toKeysetPage(rows, limit, (row) => ({ value: row.cursor_at, id: row.id }), toMediaItem);
    return { media: result.items, nextCursor: result.nextCursor };
  }

  async function upload(user: PublicUser, file: File, alt = ''): Promise<{ media: MediaItem; deduplicated: boolean }> {
    if (!can(user, 'media.upload')) throw forbidden();
    if (!(file instanceof Blob)) throw badRequest(localText('noFile'));
    if (file.size === 0) throw badRequest(localText('emptyFile'));
    if (file.size > ctx.maxUploadBytes) {
      const megabytes = Math.round(ctx.maxUploadBytes / 1_000_000);
      throw new GengaError(413, 'too_large', localText('fileTooLarge', { megabytes }));
    }
    const input = Buffer.from(await file.arrayBuffer());
    const detected = await fileTypeFromBuffer(input);
    const extension = detected ? ALLOWED_MIME[detected.mime] : undefined;
    if (!detected || !extension) {
      throw new GengaError(415, 'unsupported_type', localText('fileTypeRefused'));
    }
    const hash = createHash('sha256').update(input).digest('hex');
    const existing = await sql.begin(async (tx) => {
      await lockHash(tx, hash);
      const [row] = await tx<MediaRow[]>`SELECT * FROM genga_media WHERE hash = ${hash}`;
      return row;
    });
    if (existing) return { media: toMediaItem(existing), deduplicated: true };

    const filename = cleanFilename(file.name || 'file');
    const prepared = await prepareUpload(input, detected.mime, { hash, extension, filename });
    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
      const result = await writeAndInsert(user, prepared, { hash, filename, alt });
      if (result) return { media: toMediaItem(result.row), deduplicated: result.deduplicated };
    }
    await removeOrphans(hash, prepared.files);
    throw new GengaError(503, 'media_busy', localText('mediaBusy'));
  }

  async function prepareUpload(
    input: Buffer,
    mime: string,
    names: { hash: string; extension: string; filename: string },
  ): Promise<PreparedUpload> {
    const key = `${names.hash}.${names.extension}`;
    if (!mime.startsWith('image/')) {
      const contentDisposition = mime === 'application/pdf' ? attachment(names.filename) : undefined;
      return {
        files: [{ key, body: input, contentType: mime, contentDisposition }],
        row: { key, mime, size: input.length, width: null, height: null, lqip: null },
        sizes: [],
      };
    }
    let processed;
    try {
      processed = await processImage(input, mime);
    } catch (error) {
      ctx.log.warn('[genga] Image processing failed:', error);
      throw new GengaError(415, 'unsupported_type', localText('imageUnreadable'));
    }
    const resized = processed.sizes.map((size) => ({ ...size, key: `${names.hash}-w${size.width}.webp` }));
    return {
      files: [
        ...resized.map((size) => ({ key: size.key, body: size.body, contentType: 'image/webp' })),
        { key, body: processed.original, contentType: mime },
      ],
      row: {
        key,
        mime,
        size: processed.original.length,
        width: processed.width,
        height: processed.height,
        lqip: processed.lqip,
      },
      sizes: resized.map((size) => ({ width: size.width, key: size.key })),
    };
  }

  /**
   * Writes the files with no transaction open, then inserts the row in a short one. Two uploads of
   * the same bytes write the same keys, so the second one keeps the files and gives the first row.
   * Gives `null` when a file delete ran during the writes: it can have removed these files.
   */
  async function writeAndInsert(
    user: NonNullable<PublicUser>,
    prepared: PreparedUpload,
    input: { hash: string; filename: string; alt: string },
  ): Promise<{ row: MediaRow; deduplicated: boolean } | null> {
    const { hash } = input;
    const deletesBefore = await fileDeletes(sql);
    try {
      for (const stored of prepared.files) {
        const options = stored.contentDisposition ? { contentDisposition: stored.contentDisposition } : undefined;
        await ctx.storage.put(stored.key, stored.body, stored.contentType, options);
      }
      return await sql.begin(async (tx) => {
        await lockHash(tx, hash);
        const [winner] = await tx<MediaRow[]>`SELECT * FROM genga_media WHERE hash = ${hash}`;
        if (winner) return { row: winner, deduplicated: true };
        if ((await fileDeletes(tx)) !== deletesBefore) return null;
        const { row: columns } = prepared;
        const [row] = await tx<MediaRow[]>`
          INSERT INTO genga_media (hash, key, filename, mime, size, width, height, alt, sizes, lqip, created_by)
          VALUES (${hash}, ${columns.key}, ${input.filename}, ${columns.mime}, ${columns.size},
            ${columns.width}, ${columns.height}, ${String(input.alt).slice(0, 500)},
            ${tx.json(prepared.sizes as never)}, ${columns.lqip}, ${user.id})
          RETURNING *
        `;
        await audit(tx, user.id, 'media.upload', { detail: { mediaId: row.id } });
        return { row, deduplicated: false };
      });
    } catch (error) {
      await removeOrphans(hash, prepared.files);
      throw error;
    }
  }

  /**
   * The files of an upload that has no row. They stay when a row of the same bytes exists: that
   * media uses the same keys. The hash lock keeps out the inserts while the files go, and the count
   * of deletes tells the uploads that wrote these keys before to write them again.
   */
  async function removeOrphans(hash: string, files: StoredFile[]) {
    await sql
      .begin(async (tx) => {
        await lockHash(tx, hash);
        const [live] = await tx`SELECT 1 FROM genga_media WHERE hash = ${hash}`;
        if (live) return;
        for (const stored of files) {
          await ctx.storage
            .delete(stored.key)
            .catch((error) => ctx.log.warn('[genga] Media file delete failed:', error));
        }
        await countFileDeletes(tx);
      })
      .catch((error) => ctx.log.warn('[genga] Media orphan cleanup failed:', error));
  }

  async function updateAlt(user: PublicUser, id: string, alt: unknown): Promise<MediaItem> {
    if (!can(user, 'media.upload')) throw forbidden();
    if (!isUuid(id)) throw notFound(localText('mediaNotFound'));
    const text = typeof alt === 'string' ? alt.trim().slice(0, 500) : '';
    const [current] = await sql<MediaRow[]>`SELECT created_by FROM genga_media WHERE id = ${id}`;
    if (!current) throw notFound(localText('mediaNotFound'));
    // The alt text shows on every published page that uses the media.
    if (current.created_by !== user.id && !canPublishSomewhere(user)) throw forbidden();
    const { row, events } = await sql.begin(async (tx) => {
      const [row] = await tx<MediaRow[]>`UPDATE genga_media SET alt = ${text} WHERE id = ${id} RETURNING *`;
      if (!row) throw notFound(localText('mediaNotFound'));
      const events = [mediaEvent('media.updated', new Date().toISOString())];
      await ctx.events.record(tx, events);
      await announceCacheChange(tx, Object.keys(ctx.config.collections));
      await audit(tx, user.id, 'media.update', { detail: { mediaId: id } });
      return { row, events };
    });
    for (const name of Object.keys(ctx.config.collections)) ctx.cache.invalidate(name);
    await ctx.events.dispatch(events);
    return toMediaItem(row);
  }

  /** The live documents whose draft or published version contains the media id. */
  async function references(
    id: string,
    db: Sql | TransactionSql = sql,
  ): Promise<{ id: string; collection: string; title: string }[]> {
    const rows = await db<{ id: string; collection: string; draft: Record<string, unknown> }[]>`
      SELECT d.id, d.collection, d.draft FROM genga_documents d
      LEFT JOIN genga_versions v ON v.id = d.published_version_id
      WHERE d.deleted_at IS NULL AND (
        jsonb_path_exists(d.draft, '$.** ? (@ == $id)', jsonb_build_object('id', ${id}::text))
        OR (v.id IS NOT NULL AND jsonb_path_exists(v.data, '$.** ? (@ == $id)', jsonb_build_object('id', ${id}::text)))
      )
    `;
    return rows.map((row) => {
      const collection = ctx.config.collections[row.collection];
      const isGlobal = globalNameOf(row.collection) !== null;
      const title = collection && (isGlobal ? collection.label : row.draft?.[collection.titleField]);
      return {
        id: row.id,
        collection: row.collection,
        title: typeof title === 'string' && title ? title : render(localText('untitled'), ctx.adminLocale),
      };
    });
  }

  /** The media row stays locked while the references are checked, so a publish cannot add one in between. */
  async function remove(user: PublicUser, id: string) {
    if (!can(user, 'media.delete')) throw forbidden();
    if (!isUuid(id)) throw notFound(localText('mediaNotFound'));
    const deleted = mediaEvent('media.deleted', new Date().toISOString());
    await sql.begin(async (tx) => {
      const [row] = await tx<MediaRow[]>`SELECT * FROM genga_media WHERE id = ${id} FOR UPDATE`;
      if (!row) throw notFound(localText('mediaNotFound'));
      await lockHash(tx, row.hash);
      const used = await references(id, tx);
      if (used.length) {
        throw new GengaError(
          409,
          'media_in_use',
          localText('mediaInUse', { titles: used.map((doc) => doc.title).join(', ') }),
          {
            documents: used,
          },
        );
      }
      await tx`DELETE FROM genga_media WHERE id = ${id}`;
      // Record and audit before the file deletes: a failure then rolls back before a file is gone. The
      // price is that the global events lock waits for the storage I/O of this rare action.
      await ctx.events.record(tx, [deleted]);
      await audit(tx, user.id, 'media.delete', { detail: { mediaId: id, filename: row.filename } });
      for (const key of [row.key, ...(row.sizes ?? []).map((size) => size.key)]) {
        await ctx.storage.delete(key).catch((error) => ctx.log.warn('[genga] Media file delete failed:', error));
      }
      await countFileDeletes(tx);
    });
    await ctx.events.dispatch([deleted]);
  }

  /** The metadata of one media item, without an access check. Its files are public too. */
  async function find(id: string): Promise<MediaItem | null> {
    if (!isUuid(id)) return null;
    const [row] = await sql<MediaRow[]>`SELECT * FROM genga_media WHERE id = ${id}`;
    return row ? toMediaItem(row) : null;
  }

  /** Serves `<mediaPath>/<key>`. The key must match the pattern and a database row. */
  async function serve(key: string): Promise<Response> {
    const match = MEDIA_KEY_PATTERN.exec(key);
    if (!match) return new Response('Not found', { status: 404 });
    const [row] = await sql<MediaRow[]>`SELECT * FROM genga_media WHERE hash = ${match[1]}`;
    const isOriginal = row?.key === key;
    const isSize = row?.sizes?.some((size) => size.key === key);
    if (!row || (!isOriginal && !isSize)) return new Response('Not found', { status: 404 });
    const disposition = isOriginal && row.mime === 'application/pdf' ? attachment(row.filename) : undefined;
    if (ctx.storage.signedUrl) {
      const signed = await ctx.storage.signedUrl(key, { contentDisposition: disposition });
      // A cache keeps the redirect for less time than the signature lasts.
      const maxAge = Math.max(0, Math.min(300, Math.floor(signed.expiresIn / 4)));
      return new Response(null, {
        status: 302,
        headers: {
          Location: signed.url,
          'Cache-Control': `public, max-age=${maxAge}`,
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    const file = await ctx.storage.get(key);
    if (!file) return new Response('Not found', { status: 404 });
    const headers = new Headers({
      'Content-Type': isOriginal ? row.mime : 'image/webp',
      'Content-Length': String(file.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'Cross-Origin-Resource-Policy': ctx.mediaResourcePolicy,
    });
    if (disposition) headers.set('Content-Disposition', disposition);
    return new Response(file.body, { headers });
  }

  /**
   * Computes the blurred preview of the images that have none: the images of before Genga 0.6.
   * It reads each original from the storage. Returns how many images got a preview. Run it once;
   * a second run reads only the images that failed, for example an animated GIF.
   */
  async function backfillLqip(options: { batch?: number } = {}): Promise<number> {
    const batch = options.batch ?? 50;
    let done = 0;
    let after = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rows = await sql<Pick<MediaRow, 'id' | 'key' | 'mime'>[]>`
        SELECT id, key, mime FROM genga_media
        WHERE lqip IS NULL AND mime LIKE 'image/%' AND id > ${after}
        ORDER BY id LIMIT ${batch}
      `;
      if (!rows.length) return done;
      for (const row of rows) {
        after = row.id;
        const lqip = await storedLqip(row).catch((error: unknown) => {
          ctx.log.warn(`[genga] The blurred preview of media ${row.id} failed:`, error);
          return null;
        });
        if (!lqip) continue;
        await sql`UPDATE genga_media SET lqip = ${lqip} WHERE id = ${row.id} AND lqip IS NULL`;
        done += 1;
      }
    }
  }

  async function storedLqip(row: Pick<MediaRow, 'key' | 'mime'>): Promise<string | null> {
    const file = await ctx.storage.get(row.key);
    if (!file) return null;
    const original = Buffer.from(await new Response(file.body).arrayBuffer());
    if (row.mime === 'image/gif') {
      const { pages } = await sharp(original, { limitInputPixels: LIMIT_INPUT_PIXELS, animated: true }).metadata();
      if ((pages ?? 1) > 1) return null;
    }
    return lqipOf(original);
  }

  return { list, page, count, find, upload, updateAlt, references, remove, serve, backfillLqip };
}

export type GengaMedia = ReturnType<typeof createMedia>;
