import { can } from '../access';
import { tolerantRead } from '../fields/schema';
import { populate } from '../populate';
import { isUuid } from '../uuid';
import type { PublishedDocument, PublishedGlobal } from '../types';
import type { GengaAuth } from './auth';
import type { GengaContext } from './context';
import { loadMediaMap } from './media';
import { collectRelationIds, type RelationResolver } from '../populate';
import { loadRelatedDocuments, loadRelationResolver, resolverOf } from './relations';
import { contentCollections, globalCollection, globalNameOf, type CollectionConfig } from '../config';
import type { Field } from '../fields/types';
import { encodeKeyset, isKeysetTimestamp, keysetTimestamp, toKeysetPage, type KeysetPosition } from './keyset';

type PublishedRow = {
  id: string;
  collection: string;
  slug: string;
  published_at: Date | null;
  version_id: string;
  data: Record<string, unknown>;
};

import { PREVIEW_PARAM } from '../preview/bridge';
import { documentEtag, SOURCE_PREVIEW_HEADERS } from '../source';

export { PREVIEW_PARAM };

export type RouteResult<T> =
  | { kind: 'document'; doc: PublishedDocument<T>; preview: boolean; headers: Headers }
  | { kind: 'redirect'; location: string; headers: Headers }
  | { kind: 'not-found'; headers: Headers };

/** Preview answers: never shared, never indexed, and no preview token in a `Referer`. */
export const PREVIEW_HEADERS = SOURCE_PREVIEW_HEADERS;

function previewHeaders() {
  return new Headers(PREVIEW_HEADERS);
}

function publicHeaders(etag?: string) {
  const headers = new Headers({ 'Cache-Control': 'public, max-age=0, must-revalidate' });
  if (etag) headers.set('ETag', etag);
  return headers;
}

type SortKind = 'text' | 'number' | 'boolean' | 'timestamp';

const SORT_KINDS: Partial<Record<Field['type'], SortKind>> = {
  text: 'text',
  textarea: 'text',
  slug: 'text',
  select: 'text',
  date: 'text',
  number: 'number',
  boolean: 'boolean',
};

/**
 * The order of a public list: the sort value, then the title, then the id. The title and the id
 * make the order total, so a cursor is a position in it. Text sorts in the collation of the database.
 */
export type ListOrder = {
  /** The `sort` of the query: empty for the default order. A cursor holds it, so it serves one order only. */
  sort: string;
  /** A field of the collection, or null for the publication date. */
  field: string | null;
  kind: SortKind;
  descending: boolean;
  /** Documents without a value come first. Else they come last. */
  emptyFirst: boolean;
  /** A document without a value sorts by its publication date. The default order on a text field does this. */
  publishedAtFallback: boolean;
};

/** The sort value and the title of the last document of a page, and the `sort` of its order. */
export type ListCursorValue = [primary: string | number | boolean | null, title: string, sort: string];

export type ListPageQuery = {
  limit: number;
  order: ListOrder;
  tag?: string | null;
  after?: KeysetPosition<ListCursorValue> | null;
};

export type PublishedPage<T> = { documents: PublishedDocument<T>[]; total: number; nextCursor: string | null };

function defaultOrder(collection: CollectionConfig): ListOrder {
  const field = collection.sortField;
  const kind = field && Object.hasOwn(collection.fields, field) ? SORT_KINDS[collection.fields[field].type] : undefined;
  if (!field || !kind) {
    return {
      sort: '',
      field: null,
      kind: 'timestamp',
      descending: true,
      emptyFirst: false,
      publishedAtFallback: false,
    };
  }
  return { sort: '', field, kind, descending: true, emptyFirst: false, publishedAtFallback: kind === 'text' };
}

/**
 * The order of `sort`: `publishedAt` or a simple field, with an optional `-` for descending.
 * No sort gives the default order: newest first by the sort field, else by publication date.
 * A sort that is not valid gives null.
 */
export function listOrder(collection: CollectionConfig, sort: string | null | undefined): ListOrder | null {
  if (!sort) return defaultOrder(collection);
  const descending = sort.startsWith('-');
  const key = descending ? sort.slice(1) : sort;
  const base = { sort, descending, emptyFirst: descending, publishedAtFallback: false };
  if (key === 'publishedAt') return { ...base, field: null, kind: 'timestamp' };
  const kind = Object.hasOwn(collection.fields, key) ? SORT_KINDS[collection.fields[key].type] : undefined;
  return kind ? { ...base, field: key, kind } : null;
}

function isSortValue(kind: SortKind, value: unknown): boolean {
  if (value === null) return true;
  if (kind === 'timestamp') return isKeysetTimestamp(value);
  if (kind === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (kind === 'boolean') return typeof value === 'boolean';
  return typeof value === 'string';
}

/** Checks the value of a cursor against an order, for `decodeKeyset`. A cursor of another order fails. */
export function isListCursorValue(order: ListOrder) {
  return (value: unknown): value is ListCursorValue =>
    Array.isArray(value) &&
    value.length === 3 &&
    isSortValue(order.publishedAtFallback ? 'text' : order.kind, value[0]) &&
    typeof value[1] === 'string' &&
    value[2] === order.sort;
}

export function createPublished(ctx: GengaContext, auth: GengaAuth) {
  const { sql } = ctx;

  /** A collection of the config. The internal collections of the globals have no slug or URL. */
  function contentCollection(name: string): CollectionConfig | undefined {
    return globalNameOf(name) === null && Object.hasOwn(ctx.config.collections, name)
      ? ctx.config.collections[name]
      : undefined;
  }

  async function toDocument<T>(
    row: PublishedRow,
    versionId: string | null,
    raw: unknown,
    preloaded?: RelationResolver,
  ): Promise<PublishedDocument<T>> {
    const collection = ctx.config.collections[row.collection];
    const data = tolerantRead(collection.fields, raw, ctx.blocks);
    const [media, resolve] = await Promise.all([
      loadMediaMap(ctx, collection.fields, data),
      preloaded ?? loadRelationResolver(ctx, collection.fields, data),
    ]);
    return {
      id: row.id,
      collection: row.collection,
      slug: row.slug,
      versionId,
      publishedAt: row.published_at?.toISOString() ?? null,
      data: populate<T>(collection.fields, data, ctx.blocks, media, resolve),
    };
  }

  async function find<T = Record<string, unknown>>(
    collection: string,
    slug: string,
  ): Promise<PublishedDocument<T> | null> {
    if (!ctx.config.collections[collection]) return null;
    return ctx.cache.get(collection, `doc:${slug}`, async () => {
      const [row] = await sql<PublishedRow[]>`
        SELECT d.id, d.collection, d.slug, d.published_at, v.id AS version_id, v.data
        FROM genga_documents d JOIN genga_versions v ON v.id = d.published_version_id
        WHERE d.collection = ${collection} AND d.slug = ${slug} AND d.deleted_at IS NULL
      `;
      return row ? toDocument<T>(row, row.version_id, row.data) : null;
    });
  }

  /** The SQL of the sort value. A new fragment on each call, as the query uses it more than once. */
  function sortValueSql(order: ListOrder) {
    const { field, kind } = order;
    if (field === null) return sql`d.published_at`;
    if (kind === 'number') {
      return sql`(CASE WHEN jsonb_typeof(v.data->(${field}::text)) = 'number' THEN (v.data->>(${field}::text))::float8 END)`;
    }
    if (kind === 'boolean') {
      return sql`(CASE WHEN jsonb_typeof(v.data->(${field}::text)) = 'boolean' THEN (v.data->>(${field}::text))::boolean END)`;
    }
    const text = sql`NULLIF(v.data->>(${field}::text), '')`;
    if (!order.publishedAtFallback) return text;
    return sql`COALESCE(${text}, ${sql.unsafe(keysetTimestamp('d.published_at'))})`;
  }

  /** The sort value as the cursor keeps it: a timestamp as text, with its microseconds. */
  function cursorValueSql(order: ListOrder) {
    return order.field === null ? sql.unsafe(keysetTimestamp('d.published_at')) : sortValueSql(order);
  }

  function boundSql(order: ListOrder, value: string | number | boolean) {
    if (order.field === null) return sql`${String(value)}::timestamptz`;
    if (order.kind === 'number') return sql`${Number(value)}::float8`;
    if (order.kind === 'boolean') return sql`${Boolean(value)}::boolean`;
    return sql`${String(value)}::text`;
  }

  function titleSql(collection: CollectionConfig) {
    return sql`COALESCE(v.data->>(${collection.titleField}::text), '')`;
  }

  function orderBySql(order: ListOrder, collection: CollectionConfig) {
    const direction = `${order.descending ? 'DESC' : 'ASC'} NULLS ${order.emptyFirst ? 'FIRST' : 'LAST'}`;
    return sql`ORDER BY ${sortValueSql(order)} ${sql.unsafe(direction)}, ${titleSql(collection)} ASC, d.id ASC`;
  }

  /** The documents after a cursor in the order. Each direction and each place of the empty values is explicit. */
  function afterSql(order: ListOrder, collection: CollectionConfig, after: KeysetPosition<ListCursorValue>) {
    const [primary, title] = after.value;
    const value = () => sortValueSql(order);
    let beyond;
    let same;
    if (primary === null) {
      beyond = order.emptyFirst ? sql`${value()} IS NOT NULL` : sql`FALSE`;
      same = sql`${value()} IS NULL`;
    } else {
      const strictly = order.descending
        ? sql`${value()} < ${boundSql(order, primary)}`
        : sql`${value()} > ${boundSql(order, primary)}`;
      beyond = order.emptyFirst ? strictly : sql`(${strictly} OR ${value()} IS NULL)`;
      same = sql`${value()} = ${boundSql(order, primary)}`;
    }
    const titleAfter = sql`(${titleSql(collection)} > ${title}::text OR (${titleSql(collection)} = ${title}::text AND d.id > ${after.id}::uuid))`;
    return sql`AND (${beyond} OR (${same} AND ${titleAfter}))`;
  }

  /** Documents with the tag in one of the tags fields. A collection without tags fields has none. */
  function tagSql(collection: CollectionConfig, tag: string | null | undefined) {
    if (tag === null || tag === undefined) return sql``;
    const fields = Object.entries(collection.fields).filter(([, field]) => field.type === 'tags');
    if (!fields.length) return sql`AND FALSE`;
    const value = sql.json([tag] as never);
    const conditions = fields
      .map(([field]) => sql`v.data->(${field}::text) @> ${value}`)
      .reduce((left, right) => sql`${left} OR ${right}`);
    return sql`AND (${conditions})`;
  }

  type ListRow = PublishedRow & { sort_value: ListCursorValue[0]; sort_title: string };

  function fromSql(name: string, collection: CollectionConfig, tag: string | null | undefined) {
    return sql`
      FROM genga_documents d JOIN genga_versions v ON v.id = d.published_version_id
      WHERE d.collection = ${name} AND d.deleted_at IS NULL ${tagSql(collection, tag)}
    `;
  }

  /** The rows of a list in its order. `take` null reads them all. */
  function selectRows(
    name: string,
    collection: CollectionConfig,
    query: Omit<ListPageQuery, 'limit'> & { take: number | null },
  ) {
    const { order } = query;
    return sql<ListRow[]>`
      SELECT d.id, d.collection, d.slug, d.published_at, v.id AS version_id, v.data,
        ${cursorValueSql(order)} AS sort_value, ${titleSql(collection)} AS sort_title
      ${fromSql(name, collection, query.tag)}
      ${query.after ? afterSql(order, collection, query.after) : sql``}
      ${orderBySql(order, collection)}
      ${query.take === null ? sql`` : sql`LIMIT ${query.take}`}
    `;
  }

  /** The documents of rows. One query loads the relation targets of all of them. */
  async function toDocuments<T>(collection: CollectionConfig, rows: PublishedRow[]): Promise<PublishedDocument<T>[]> {
    const refs = rows.flatMap((row) =>
      collectRelationIds(collection.fields, tolerantRead(collection.fields, row.data, ctx.blocks), ctx.blocks),
    );
    const resolve = resolverOf(await loadRelatedDocuments(ctx, refs));
    return Promise.all(rows.map((row) => toDocument<T>(row, row.version_id, row.data, resolve)));
  }

  async function loadPage<T>(
    name: string,
    collection: CollectionConfig,
    query: ListPageQuery,
  ): Promise<PublishedPage<T>> {
    const { order, limit } = query;
    const [rows, [count]] = await Promise.all([
      selectRows(name, collection, { ...query, take: limit + 1 }),
      sql<{ total: number }[]>`SELECT count(*)::int AS total ${fromSql(name, collection, query.tag)}`,
    ]);
    const page = toKeysetPage(
      rows,
      limit,
      (row) => ({ value: [row.sort_value, row.sort_title, order.sort], id: row.id }),
      (row) => row,
    );
    const documents = await toDocuments<T>(collection, page.items);
    return { documents, total: count?.total ?? 0, nextCursor: page.nextCursor };
  }

  /**
   * One page of the published documents of a collection, sorted and filtered in SQL. The cache
   * keeps each page apart, in a bounded map, as the query comes from the client.
   */
  async function page<T = Record<string, unknown>>(name: string, query: ListPageQuery): Promise<PublishedPage<T>> {
    const collection = contentCollection(name);
    if (!collection) return { documents: [], total: 0, nextCursor: null };
    const after = query.after ? encodeKeyset(query.after) : null;
    const key = `page:${JSON.stringify([query.order, query.tag ?? null, query.limit, after])}`;
    return ctx.cache.get(name, key, () => loadPage<T>(name, collection, query), { page: true });
  }

  /**
   * The published documents of a collection in the default order, in one query: a list read
   * page by page could mix pages from before and after a publish.
   */
  async function list<T = Record<string, unknown>>(
    name: string,
    options: { limit?: number } = {},
  ): Promise<PublishedDocument<T>[]> {
    const collection = contentCollection(name);
    if (!collection) return [];
    const take = options.limit || null;
    return ctx.cache.get(name, `list:${take ?? 'all'}`, async () => {
      const rows = await selectRows(name, collection, { order: defaultOrder(collection), take });
      return toDocuments<T>(collection, rows);
    });
  }

  /** The published version of a document, by id. */
  async function findById<T = Record<string, unknown>>(id: string): Promise<PublishedDocument<T> | null> {
    if (!isUuid(id)) return null;
    const [row] = await sql<PublishedRow[]>`
      SELECT d.id, d.collection, d.slug, d.published_at, v.id AS version_id, v.data
      FROM genga_documents d JOIN genga_versions v ON v.id = d.published_version_id
      WHERE d.id = ${id} AND d.deleted_at IS NULL
    `;
    if (!row || !ctx.config.collections[row.collection]) return null;
    return toDocument<T>(row, row.version_id, row.data);
  }

  /**
   * The draft of a document, with media objects. It does no access check:
   * the caller checks one first, for example a preview token.
   */
  async function draft<T = Record<string, unknown>>(id: string): Promise<PublishedDocument<T> | null> {
    if (!isUuid(id)) return null;
    const [row] = await sql<(PublishedRow & { draft: Record<string, unknown> })[]>`
      SELECT id, collection, slug, published_at, published_version_id AS version_id, draft
      FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL
    `;
    if (!row || !ctx.config.collections[row.collection]) return null;
    return toDocument<T>(row, null, row.draft);
  }

  /**
   * The live slug of the document that had this old slug, or null. A redirect counts only while
   * its document is published under the slug of the redirect.
   */
  async function movedSlug(collection: string, slug: string): Promise<string | null> {
    if (!contentCollection(collection)) return null;
    return ctx.cache.get(collection, `redirect:${slug}`, async () => {
      const [row] = await sql<{ to_slug: string }[]>`
        SELECT r.to_slug FROM genga_redirects r
        JOIN genga_documents d ON d.id = r.document_id
        WHERE r.collection = ${collection} AND r.from_slug = ${slug}
          AND d.slug = r.to_slug AND d.published_version_id IS NOT NULL AND d.deleted_at IS NULL
      `;
      return row?.to_slug ?? null;
    });
  }

  async function redirectFor(collection: string, slug: string): Promise<string | null> {
    const moved = await movedSlug(collection, slug);
    const config = contentCollection(collection);
    return moved && config ? config.path(moved) : null;
  }

  /**
   * Loads the document of a public route. With `?genga-preview=<id>`, it loads the draft
   * for a signed-in user who can read it, if the id belongs to this route.
   * Preview answers are `private, no-store`, also when they fail.
   */
  async function loadForRoute<T = Record<string, unknown>>(
    request: Request,
    collection: string,
    slug: string,
  ): Promise<RouteResult<T>> {
    const url = new URL(request.url);
    const previewId = url.searchParams.get(PREVIEW_PARAM);
    if (previewId !== null) {
      const headers = previewHeaders();
      const user = await auth.getUser(request);
      const config = contentCollection(collection);
      if (!user || !config || !isUuid(previewId)) return { kind: 'not-found', headers };
      const [row] = await sql<(PublishedRow & { draft: Record<string, unknown>; created_by: string | null })[]>`
        SELECT id, collection, slug, published_at, published_version_id AS version_id, draft, created_by
        FROM genga_documents WHERE id = ${previewId} AND deleted_at IS NULL
      `;
      if (!row || row.collection !== collection || row.slug !== slug) return { kind: 'not-found', headers };
      if (!can(user, 'read', config.access, { createdBy: row.created_by })) return { kind: 'not-found', headers };
      return { kind: 'document', doc: await toDocument<T>(row, null, row.draft), preview: true, headers };
    }
    const doc = contentCollection(collection) ? await find<T>(collection, slug) : null;
    if (doc) return { kind: 'document', doc, preview: false, headers: publicHeaders(documentEtag(doc)) };
    const location = await redirectFor(collection, slug);
    if (location) return { kind: 'redirect', location, headers: publicHeaders() };
    return { kind: 'not-found', headers: publicHeaders() };
  }

  async function sitemap(): Promise<{ path: string; lastModified: string | null }[]> {
    const entries: { path: string; lastModified: string | null }[] = [];
    for (const [name, config] of contentCollections(ctx.config)) {
      const rows = await sql<{ slug: string; created_at: Date }[]>`
        SELECT d.slug, v.created_at FROM genga_documents d JOIN genga_versions v ON v.id = d.published_version_id
        WHERE d.collection = ${name} AND d.deleted_at IS NULL ORDER BY v.created_at DESC
      `;
      for (const row of rows) entries.push({ path: config.path(row.slug), lastModified: row.created_at.toISOString() });
    }
    return entries;
  }

  /** The published version of a global, or null when the global is unknown or not published. */
  async function getGlobal<T = Record<string, unknown>>(name: string): Promise<PublishedGlobal<T> | null> {
    const doc = await find<T>(globalCollection(name), name);
    if (!doc || doc.versionId === null) return null;
    return { name, versionId: doc.versionId, publishedAt: doc.publishedAt, data: doc.data };
  }

  return { find, findById, draft, list, page, movedSlug, redirectFor, loadForRoute, sitemap, getGlobal };
}

export type GengaPublished = ReturnType<typeof createPublished>;
