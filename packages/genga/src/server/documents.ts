import type { Sql, TransactionSql } from 'postgres';
import { can, isOwnOnly, type DocumentAction } from '../access';
import { contentCollections, globalCollection, globalNameOf, type CollectionConfig } from '../config';
import { isUnderPath } from '../paths';
import { checkFields, defaultValues, SLUG_PATTERN, tolerantRead, type ValidationIssue } from '../fields/schema';
import { collectImageMediaRefs, collectMediaIds, collectRelationIds } from '../populate';
import { slugify } from '../slugify';
import { isUuid } from '../uuid';
import type {
  AdminDocument,
  DocumentSchedule,
  DocumentStatus,
  DocumentSummary,
  PublicUser,
  ScheduleAction,
  VersionSummary,
} from '../types';
import { audit } from './auth';
import type { GengaContext } from './context';
import { badRequest, forbidden, GengaError, isUniqueViolation, notFound } from './errors';
import { loadMediaMap } from './media';
import { documentEvent, globalEvent } from './events';
import { decodeKeyset, isKeysetTimestamp, keysetTimestamp, pageLimit, toKeysetPage } from './keyset';
import { previewTarget } from './preview';
import { announceCacheChange } from './cache-sync';
import { affectedCollections, invalidatePublished, referencingCollections, relatedRecord } from './relations';
import { issueText, render, renderIssue, text, type LocalText } from '../i18n/messages';
import type { Locale } from '../i18n';

type DocumentRow = {
  id: string;
  collection: string;
  slug: string;
  draft: Record<string, unknown>;
  draft_rev: number;
  draft_updated_at: Date;
  published_version_id: string | null;
  published_rev: number | null;
  published_at: Date | null;
  first_published_at: Date | null;
  created_by: string | null;
  author_name: string | null;
  deleted_at: Date | null;
};

export type ListFilter = {
  search?: string;
  status?: DocumentStatus | 'all';
  /** Documents whose draft has this value in one of its `tags` fields. */
  tag?: string;
};

export type ListOptions = ListFilter & { limit?: number; offset?: number };

/** A page of `documents.page`. `limit` and `cursor` come from the request: the server checks them. */
export type PageOptions = ListFilter & { limit?: string | number | null; cursor?: string | null };

const DOCUMENTS_PAGE_SIZE = 100;
const DOCUMENTS_PAGE_MAX = 200;

function statusOf(row: Pick<DocumentRow, 'published_version_id' | 'published_rev' | 'draft_rev'>): DocumentStatus {
  if (!row.published_version_id) return 'draft';
  return row.published_rev === row.draft_rev ? 'published' : 'changed';
}

function conflict(draftRev: number | null) {
  return new GengaError(409, 'conflict', text('documentChanged'), { draftRev });
}

type ScheduleRow = { action: ScheduleAction; run_at: Date; failed_at: Date | null; last_error: string | null };

type DraftWrite = { id: string; input: unknown; draftRev: number; locale?: Locale };

/** `scheduled`: the runner acts for the user who saved the schedule, and only if the row is still due. */
type RunOptions = { scheduled?: boolean };

/** A scheduled run found its schedule cleared or moved after the runner listed it. */
const NOT_DUE = Symbol('not due');

function toSchedule(rows: ScheduleRow[]): DocumentSchedule {
  const schedule: DocumentSchedule = { publish: null, unpublish: null };
  for (const row of rows) {
    schedule[row.action] = {
      at: row.run_at.toISOString(),
      failedAt: row.failed_at?.toISOString() ?? null,
      error: row.last_error,
    };
  }
  return schedule;
}

function scheduleDate(value: unknown, action: ScheduleAction): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  // A date without a zone would be read in the zone of the server.
  const zoned = typeof value === 'string' && /(Z|[+-]\d\d:?\d\d)$/i.test(value.trim());
  const date = zoned ? new Date(value as string) : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw badRequest(text('scheduleDateInvalid', { action }));
  }
  return date;
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// Before GNG-39, the note of the version kept before a restore was this French text.
const LEGACY_BEFORE_RESTORE_NOTE = 'Avant restauration';

/**
 * The note of a version in the language of the reader. Genga writes its own notes as message
 * keys (`issueText`), so each reader gets them in their language. A note of a person stays as it is.
 */
function versionNote(note: string, locale: Locale): string {
  if (note === LEGACY_BEFORE_RESTORE_NOTE) return render(text('versionBeforeRestore'), locale);
  return renderIssue(note, locale);
}

export function createDocuments(ctx: GengaContext) {
  const { sql } = ctx;
  const authorLabel = () => sql`COALESCE(NULLIF(btrim(u.name), ''), u.email)`;

  function collectionOf(name: string): CollectionConfig {
    if (!Object.hasOwn(ctx.config.collections, name)) throw notFound(text('unknownCollectionName', { name }));
    return ctx.config.collections[name];
  }

  /**
   * An issue for each field with `accept: 'image'` whose media is not an image. A missing media
   * gives no issue here: the draft may keep it, and the publish refuses it.
   */
  async function imageIssues(
    db: Sql | TransactionSql,
    collection: CollectionConfig,
    data: Record<string, unknown>,
  ): Promise<ValidationIssue[]> {
    const refs = collectImageMediaRefs(collection.fields, data, ctx.blocks).filter((ref) => isUuid(ref.id));
    if (!refs.length) return [];
    const rows = await db<{ id: string }[]>`
      SELECT id FROM genga_media WHERE id = ANY(${[...new Set(refs.map((ref) => ref.id))]}::uuid[])
        AND mime NOT LIKE 'image/%'
    `;
    const notImages = new Set(rows.map((row) => row.id));
    return refs
      .filter((ref) => notImages.has(ref.id))
      .map((ref) => ({ path: ref.path, message: issueText('mediaNotImage') }));
  }

  function assertCan(
    user: PublicUser,
    action: DocumentAction,
    row?: Pick<DocumentRow, 'collection' | 'created_by'>,
    collection?: string,
  ) {
    const name = row?.collection ?? collection ?? '';
    const access = collectionOf(name).access;
    if (!can(user, action, access, row ? { createdBy: row.created_by } : undefined)) throw forbidden();
  }

  function summarize(row: DocumentRow): DocumentSummary {
    const collection = collectionOf(row.collection);
    const title = globalNameOf(row.collection) === null ? row.draft?.[collection.titleField] : collection.label;
    return {
      id: row.id,
      collection: row.collection,
      slug: row.slug,
      title: typeof title === 'string' && title.trim() ? title : render(text('untitled'), ctx.adminLocale),
      status: statusOf(row),
      updatedAt: row.draft_updated_at.toISOString(),
      publishedAt: row.published_at?.toISOString() ?? null,
      createdBy: row.created_by,
      authorName: row.author_name,
    };
  }

  async function findRow(id: string, lock = false): Promise<DocumentRow> {
    if (!isUuid(id)) throw notFound();
    const rows = lock
      ? await sql<DocumentRow[]>`
          SELECT d.*, NULL::text AS author_name FROM genga_documents d
          WHERE d.id = ${id} AND d.deleted_at IS NULL FOR UPDATE`
      : await sql<DocumentRow[]>`
          SELECT d.*, ${authorLabel()} AS author_name FROM genga_documents d
          LEFT JOIN genga_users u ON u.id = d.created_by
          WHERE d.id = ${id} AND d.deleted_at IS NULL`;
    if (!rows[0]) throw notFound(text('documentNotFound'));
    return rows[0];
  }

  /** True when the path of `slug` is under a path that `genga.handle` serves before the site. */
  function isReservedSlug(collection: CollectionConfig, slug: string): boolean {
    const path = collection.path(slug).toLowerCase();
    return ctx.reservedPaths.some((reserved) => isUnderPath(path, reserved.toLowerCase()));
  }

  function checkSlug(collection: CollectionConfig, value: unknown): string {
    const slug = typeof value === 'string' ? value.trim() : '';
    if (!SLUG_PATTERN.test(slug)) throw badRequest(text('slugInvalid'));
    if (isReservedSlug(collection, slug)) throw badRequest(text('slugReserved', { slug }));
    return slug;
  }

  function tagCondition(name: string, collection: CollectionConfig, tag: string) {
    const fields = Object.entries(collection.fields)
      .filter(([, field]) => field.type === 'tags')
      .map(([field]) => field);
    if (!fields.length) throw badRequest(text('collectionWithoutTags', { name }));
    const value = sql.json([tag] as never);
    return fields
      .map((field) => sql`d.draft->(${field}::text) @> ${value}`)
      .reduce((left, right) => sql`${left} OR ${right}`);
  }

  /** The WHERE clause of a list: the collection, the access of the user and the filters. */
  function listFilter(user: PublicUser, collectionName: string, options: ListFilter) {
    if (globalNameOf(collectionName) !== null) throw notFound(text('unknownCollectionName', { name: collectionName }));
    const collection = collectionOf(collectionName);
    assertCan(user, 'read', undefined, collectionName);
    const ownOnly = isOwnOnly(user, collection.access);
    const search = options.search?.trim() ? `%${escapeLike(options.search.trim())}%` : null;
    const status = options.status ?? 'all';
    const tagFilter = options.tag === undefined ? null : tagCondition(collectionName, collection, options.tag);
    return sql`
      WHERE d.collection = ${collectionName} AND d.deleted_at IS NULL
      ${ownOnly ? sql`AND d.created_by = ${user.id}` : sql``}
      ${search ? sql`AND (d.draft->>${collection.titleField} ILIKE ${search} OR d.slug ILIKE ${search})` : sql``}
      ${tagFilter ? sql`AND (${tagFilter})` : sql``}
      ${status === 'draft' ? sql`AND d.published_version_id IS NULL` : sql``}
      ${status === 'published' ? sql`AND d.published_version_id IS NOT NULL AND d.published_rev = d.draft_rev` : sql``}
      ${status === 'changed' ? sql`AND d.published_version_id IS NOT NULL AND d.published_rev <> d.draft_rev` : sql``}
    `;
  }

  async function list(user: PublicUser, collectionName: string, options: ListOptions = {}): Promise<DocumentSummary[]> {
    const rows = await sql<DocumentRow[]>`
      SELECT d.*, ${authorLabel()} AS author_name FROM genga_documents d
      LEFT JOIN genga_users u ON u.id = d.created_by
      ${listFilter(user, collectionName, options)}
      ORDER BY d.draft_updated_at DESC, d.id
      LIMIT ${Math.min(options.limit ?? 100, 500)} OFFSET ${options.offset ?? 0}
    `;
    return rows.map(summarize);
  }

  /** The number of documents of a list, with the same access and filters as `page`. */
  async function count(user: PublicUser, collectionName: string, options: ListFilter = {}): Promise<number> {
    const [row] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM genga_documents d ${listFilter(user, collectionName, options)}
    `;
    return row?.count ?? 0;
  }

  /**
   * One page of a list, newest change first, and the cursor of the next page. A document that
   * changes between two pages moves to the top of the list, so the next pages do not show it.
   */
  async function page(
    user: PublicUser,
    collectionName: string,
    options: PageOptions = {},
  ): Promise<{ documents: DocumentSummary[]; nextCursor: string | null }> {
    const limit = pageLimit(options.limit, DOCUMENTS_PAGE_SIZE, DOCUMENTS_PAGE_MAX);
    const after = decodeKeyset(options.cursor, isKeysetTimestamp);
    const filter = listFilter(user, collectionName, options);
    const rows = await sql<(DocumentRow & { cursor_at: string })[]>`
      SELECT d.*, ${authorLabel()} AS author_name, ${sql.unsafe(keysetTimestamp('d.draft_updated_at'))} AS cursor_at
      FROM genga_documents d
      LEFT JOIN genga_users u ON u.id = d.created_by
      ${filter}
      ${after ? sql`AND (d.draft_updated_at < ${after.value}::timestamptz OR (d.draft_updated_at = ${after.value}::timestamptz AND d.id > ${after.id}))` : sql``}
      ORDER BY d.draft_updated_at DESC, d.id
      LIMIT ${limit + 1}
    `;
    const result = toKeysetPage(rows, limit, (row) => ({ value: row.cursor_at, id: row.id }), summarize);
    return { documents: result.items, nextCursor: result.nextCursor };
  }

  async function counts(user: PublicUser): Promise<Record<string, Record<DocumentStatus, number>>> {
    const result: Record<string, Record<DocumentStatus, number>> = {};
    for (const [name, collection] of contentCollections(ctx.config)) {
      result[name] = { draft: 0, published: 0, changed: 0 };
      if (!can(user, 'read', collection.access)) continue;
      const ownOnly = isOwnOnly(user, collection.access);
      const rows = await sql<
        { published_version_id: string | null; published_rev: number | null; draft_rev: number }[]
      >`
        SELECT published_version_id, published_rev, draft_rev FROM genga_documents
        WHERE collection = ${name} AND deleted_at IS NULL
        ${ownOnly ? sql`AND created_by = ${user.id}` : sql``}
      `;
      for (const row of rows) result[name][statusOf(row)] += 1;
    }
    return result;
  }

  async function scheduleOf(id: string, db: Sql | TransactionSql = sql): Promise<DocumentSchedule> {
    const rows = await db<ScheduleRow[]>`
      SELECT action, run_at, failed_at, last_error FROM genga_schedules WHERE document_id = ${id}
    `;
    return toSchedule(rows);
  }

  /**
   * Deletes the schedule row of `action` in the transaction of the action. A manual action
   * clears it. A scheduled run returns false when the row is no longer due.
   */
  async function consumeSchedule(tx: TransactionSql, id: string, action: ScheduleAction, options: RunOptions) {
    if (!options.scheduled) {
      await tx`DELETE FROM genga_schedules WHERE document_id = ${id} AND action = ${action}`;
      return true;
    }
    if (action === 'unpublish') {
      // A due publish that has not run yet comes first, or the unpublish would act on a draft.
      const [pending] = await tx`
        SELECT 1 FROM genga_schedules
        WHERE document_id = ${id} AND action = 'publish' AND run_at <= now() AND failed_at IS NULL
      `;
      if (pending) return false;
    }
    const due = await tx`
      DELETE FROM genga_schedules
      WHERE document_id = ${id} AND action = ${action} AND run_at <= now() AND failed_at IS NULL
      RETURNING 1
    `;
    return due.length > 0;
  }

  /**
   * The scheduled publish acts with the rights of the user who saved it. A draft change by a user
   * who cannot publish stops it, so that this change does not go live without a publisher.
   */
  async function stopScheduleOnForeignChange(tx: TransactionSql, user: PublicUser, row: DocumentRow) {
    if (can(user, 'publish', collectionOf(row.collection).access, { createdBy: row.created_by })) return;
    await tx`
      UPDATE genga_schedules SET failed_at = now(),
        last_error = ${render(text('scheduleDraftChanged'), ctx.adminLocale)}
      WHERE document_id = ${row.id} AND action = 'publish' AND failed_at IS NULL
    `;
  }

  async function get(user: PublicUser, id: string): Promise<AdminDocument> {
    const row = await findRow(id);
    assertCan(user, 'read', row);
    const collection = collectionOf(row.collection);
    const draft = tolerantRead(collection.fields, row.draft, ctx.blocks);
    const [media, related] = await Promise.all([
      loadMediaMap(ctx, collection.fields, draft),
      relatedRecord(ctx, collection.fields, draft),
    ]);
    return {
      ...summarize(row),
      draft,
      draftRev: row.draft_rev,
      publishedSlug: row.first_published_at ? row.slug : null,
      previewPath: collection.path(row.slug),
      preview: previewTarget(ctx, row.collection, row),
      media: Object.fromEntries(media),
      related,
      canUpdate: can(user, 'update', collection.access, { createdBy: row.created_by }),
      canPublish: can(user, 'publish', collection.access, { createdBy: row.created_by }),
      canDelete:
        globalNameOf(row.collection) === null && can(user, 'delete', collection.access, { createdBy: row.created_by }),
      schedule: await scheduleOf(row.id),
    };
  }

  /** The id of the live document with this slug, if the user can read it. */
  async function findBySlug(user: PublicUser, collectionName: string, slug: string): Promise<string> {
    collectionOf(collectionName);
    const [row] = await sql<Pick<DocumentRow, 'id' | 'collection' | 'created_by'>[]>`
      SELECT id, collection, created_by FROM genga_documents
      WHERE collection = ${collectionName} AND slug = ${slug} AND deleted_at IS NULL
    `;
    // A document that the user cannot read is not found: its slug stays private.
    if (!row || !can(user, 'read', collectionOf(row.collection).access, { createdBy: row.created_by })) {
      throw notFound(text('documentNotFound'));
    }
    return row.id;
  }

  /** The data of the published version, without media objects, or null when the document is not live. */
  async function publishedData(user: PublicUser, id: string) {
    const row = await findRow(id);
    assertCan(user, 'read', row);
    if (!row.published_version_id) return null;
    const [version] = await sql<{ id: string; slug: string; data: Record<string, unknown>; created_at: Date }[]>`
      SELECT id, slug, data, created_at FROM genga_versions WHERE id = ${row.published_version_id}
    `;
    if (!version) return null;
    const collection = collectionOf(row.collection);
    return {
      versionId: version.id,
      slug: version.slug,
      publishedAt: row.published_at?.toISOString() ?? version.created_at.toISOString(),
      data: tolerantRead(collection.fields, version.data, ctx.blocks),
    };
  }

  async function uniqueSlug(collectionName: string, base: string): Promise<string> {
    const collection = ctx.config.collections[collectionName];
    const root = !base || isReservedSlug(collection, base) ? `${base || 'document'}-1` : base;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
      const [taken] = await sql`
        SELECT 1 FROM genga_documents WHERE collection = ${collectionName} AND slug = ${candidate} AND deleted_at IS NULL
      `;
      if (!taken) return candidate;
    }
    return `${root}-${crypto.randomUUID().slice(0, 8)}`;
  }

  async function create(user: PublicUser, collectionName: string, input: Record<string, unknown> = {}) {
    if (globalNameOf(collectionName) !== null) throw notFound(text('unknownCollectionName', { name: collectionName }));
    const collection = collectionOf(collectionName);
    assertCan(user, 'create', undefined, collectionName);
    const checked = checkFields(
      collection.fields,
      { ...defaultValues(collection.fields), ...input },
      'draft',
      ctx.blocks,
    );
    if (!checked.ok) throw badRequest(text('dataInvalid'), checked.issues);
    const data = checked.data;
    const notImages = await imageIssues(sql, collection, data);
    if (notImages.length) throw badRequest(text('dataInvalid'), notImages);
    const title = typeof data[collection.titleField] === 'string' ? (data[collection.titleField] as string) : '';
    const slug = await uniqueSlug(
      collectionName,
      (data.slug as string) || slugify(title) || render(text('untitledSlug'), ctx.adminLocale),
    );
    data.slug = slug;
    const row = await sql.begin(async (tx) => {
      const [created] = await tx<{ id: string }[]>`
        INSERT INTO genga_documents (collection, slug, draft, created_by, draft_updated_by)
        VALUES (${collectionName}, ${slug}, ${tx.json(data as never)}, ${user.id}, ${user.id})
        RETURNING id
      `;
      await audit(tx, user.id, 'document.create', { collection: collectionName, documentId: created.id });
      return created;
    });
    return { id: row.id, slug };
  }

  /**
   * The id of the document of a global. The first read by a user who can read the global creates
   * it with the default values. It has no author, so a role in `ownOnly` cannot read it.
   */
  async function ensureGlobal(user: PublicUser, name: string): Promise<string> {
    const collectionName = globalCollection(name);
    if (!Object.hasOwn(ctx.config.collections, collectionName)) throw notFound(text('unknownGlobal', { name }));
    assertCan(user, 'read', { collection: collectionName, created_by: null });
    const find = () => sql<{ id: string }[]>`
      SELECT id FROM genga_documents WHERE collection = ${collectionName} AND slug = ${name} AND deleted_at IS NULL
    `;
    const [found] = await find();
    if (found) return found.id;
    const collection = collectionOf(collectionName);
    const data = tolerantRead(collection.fields, defaultValues(collection.fields), ctx.blocks);
    const created = await sql.begin(async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO genga_documents (collection, slug, draft, created_by, draft_updated_by)
        VALUES (${collectionName}, ${name}, ${tx.json(data as never)}, NULL, ${user.id})
        ON CONFLICT (collection, slug) WHERE deleted_at IS NULL DO NOTHING
        RETURNING id
      `;
      if (row) await audit(tx, user.id, 'document.create', { collection: collectionName, documentId: row.id });
      return row;
    });
    if (created) return created.id;
    // Another request created it between the SELECT and the INSERT.
    const [row] = await find();
    return row.id;
  }

  /**
   * The slug of a document that was ever published changes only at publish, with a redirect.
   * `locale` is the language of `slugError`. This autosave of the editor writes no audit entry.
   */
  async function saveDraft(
    user: PublicUser,
    id: string,
    input: unknown,
    draftRev: number,
    locale: Locale = ctx.adminLocale,
  ) {
    return writeDraft(user, { id, input, draftRev, locale }, null);
  }

  /**
   * Like `saveDraft`, for a write from outside the editor (MCP). It also writes a
   * `document.update` audit entry in the same transaction.
   */
  async function updateDraft(user: PublicUser, draft: DraftWrite & { mode: 'merge' | 'replace' }) {
    return writeDraft(user, draft, { mode: draft.mode });
  }

  async function writeDraft(user: PublicUser, draft: DraftWrite, auditDetail: Record<string, unknown> | null) {
    const { id, input, draftRev, locale = ctx.adminLocale } = draft;
    if (!isUuid(id)) throw notFound();
    const result = await sql.begin(async (tx) => {
      const [row] = await tx<DocumentRow[]>`
        SELECT * FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!row) throw notFound(text('documentNotFound'));
      assertCan(user, 'update', row);
      if (row.draft_rev !== draftRev) throw conflict(row.draft_rev);
      await stopScheduleOnForeignChange(tx, user, row);
      const collection = collectionOf(row.collection);
      const checked = checkFields(collection.fields, input, 'draft', ctx.blocks);
      if (!checked.ok) throw badRequest(text('dataInvalid'), checked.issues);
      const data = checked.data;
      const notImages = await imageIssues(tx, collection, data);
      if (notImages.length) throw badRequest(text('dataInvalid'), notImages);

      let slug = row.slug;
      let slugError: LocalText | null = null;
      const wanted = typeof data.slug === 'string' ? data.slug.trim() : '';
      if (!row.first_published_at && wanted && wanted !== row.slug) {
        if (isReservedSlug(collection, wanted)) {
          slugError = text('slugReserved', { slug: wanted });
        } else {
          try {
            await tx.savepoint((sp) => sp`UPDATE genga_documents SET slug = ${wanted} WHERE id = ${id}`);
            slug = wanted;
          } catch (error) {
            if (!isUniqueViolation(error)) throw error;
            slugError = text('slugTaken', { slug: wanted });
          }
        }
      }

      const [updated] = await tx<
        { draft_rev: number; published_rev: number | null; published_version_id: string | null }[]
      >`
        UPDATE genga_documents
        SET draft = ${tx.json(data as never)}, draft_rev = draft_rev + 1, draft_updated_at = now(),
          draft_updated_by = ${user.id}
        WHERE id = ${id}
        RETURNING draft_rev, published_rev, published_version_id
      `;
      if (auditDetail) {
        await audit(tx, user.id, 'document.update', {
          collection: row.collection,
          documentId: id,
          detail: { draftRev: updated.draft_rev, ...auditDetail },
        });
      }
      return { updated, slug, slugError, collection };
    });
    return {
      draftRev: result.updated.draft_rev,
      status: statusOf(result.updated),
      slug: result.slug,
      slugError: result.slugError && render(result.slugError, locale),
      previewPath: result.collection.path(result.slug),
      savedAt: new Date().toISOString(),
    };
  }

  /** Without `draftRev` (a scheduled run), the draft of the moment is published. */
  async function publishDocument(user: PublicUser, id: string, draftRev: number | null, options: RunOptions = {}) {
    if (!isUuid(id)) throw notFound();
    const result = await sql.begin(async (tx) => {
      const [row] = await tx<DocumentRow[]>`
        SELECT * FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!row) throw notFound(text('documentNotFound'));
      if (!(await consumeSchedule(tx, id, 'publish', options))) return NOT_DUE;
      assertCan(user, 'publish', row);
      if (draftRev !== null && row.draft_rev !== draftRev) throw conflict(row.draft_rev);
      const collection = collectionOf(row.collection);
      const checked = checkFields(collection.fields, row.draft, 'publish', ctx.blocks);
      if (!checked.ok) throw new GengaError(422, 'invalid', text('fixFieldsBeforePublish'), checked.issues);
      // A draft saved before this check can hold a PDF in an image field.
      const notImages = await imageIssues(tx, collection, checked.data);
      if (notImages.length) throw new GengaError(422, 'invalid', text('fixFieldsBeforePublish'), notImages);
      const slug = checkSlug(collection, checked.data.slug || row.slug);
      // FOR SHARE makes a concurrent media delete wait for this publish, then see the new reference.
      const mediaIds = [...new Set(collectMediaIds(collection.fields, checked.data, ctx.blocks).filter(isUuid))];
      if (mediaIds.length) {
        const found = await tx<{ id: string }[]>`
          SELECT id FROM genga_media WHERE id = ANY(${mediaIds}::uuid[]) FOR SHARE
        `;
        const present = new Set(found.map((media) => media.id));
        const missing = mediaIds.filter((mediaId) => !present.has(mediaId));
        if (missing.length) {
          throw new GengaError(422, 'missing_media', text('mediaDeletedBeforePublish'), {
            mediaIds: missing,
          });
        }
      }

      // No lock on the targets: two documents that point to each other would deadlock at publish.
      // A target deleted after this check resolves to nothing on the site.
      const relationRefs = collectRelationIds(collection.fields, checked.data, ctx.blocks);
      if (relationRefs.length) {
        const found = await tx<{ id: string; collection: string }[]>`
          SELECT id, collection FROM genga_documents
          WHERE id = ANY(${[...new Set(relationRefs.map((ref) => ref.id))]}::uuid[]) AND deleted_at IS NULL
        `;
        const present = new Set(found.map((target) => `${target.collection}\u0000${target.id}`));
        const missing = relationRefs.filter((ref) => !present.has(`${ref.collection}\u0000${ref.id}`));
        if (missing.length) {
          throw new GengaError(422, 'missing_relation', text('relationMissingBeforePublish'), {
            documentIds: missing.map((ref) => ref.id),
          });
        }
      }

      if (slug !== row.slug) {
        try {
          await tx`UPDATE genga_documents SET slug = ${slug} WHERE id = ${id}`;
        } catch (error) {
          if (isUniqueViolation(error)) throw new GengaError(409, 'slug_taken', text('slugTaken', { slug }));
          throw error;
        }
        if (row.first_published_at) {
          await tx`UPDATE genga_redirects SET to_slug = ${slug} WHERE document_id = ${id}`;
          await tx`
            INSERT INTO genga_redirects (collection, from_slug, to_slug, document_id)
            VALUES (${row.collection}, ${row.slug}, ${slug}, ${id})
            ON CONFLICT (collection, from_slug) DO UPDATE SET to_slug = EXCLUDED.to_slug, document_id = EXCLUDED.document_id
          `;
        }
      }
      await tx`DELETE FROM genga_redirects WHERE collection = ${row.collection} AND from_slug = ${slug}`;

      const [version] = await tx<{ id: string }[]>`
        INSERT INTO genga_versions (document_id, kind, slug, data, created_by)
        VALUES (${id}, 'published', ${slug}, ${tx.json(checked.data as never)}, ${user.id})
        RETURNING id
      `;
      const [updated] = await tx<{ published_at: Date }[]>`
        UPDATE genga_documents
        SET published_version_id = ${version.id}, published_rev = draft_rev,
          published_at = COALESCE(published_at, now()), first_published_at = COALESCE(first_published_at, now())
        WHERE id = ${id}
        RETURNING published_at
      `;
      const previousSlug = row.first_published_at && slug !== row.slug ? row.slug : null;
      const at = new Date().toISOString();
      const referencing = referencingCollections(ctx, row.collection);
      const global = globalNameOf(row.collection);
      const eventInput = {
        collection: row.collection,
        documentId: id,
        slug,
        path: collection.path,
        previousSlug,
        versionId: version.id,
        at,
        referencing,
      };
      const events =
        global === null
          ? [documentEvent('document.published', eventInput)]
          : [globalEvent('global.published', { name: global, documentId: id, versionId: version.id, at, referencing })];
      if (previousSlug) events.push(documentEvent('document.slug_changed', eventInput));
      await ctx.events.record(tx, events);
      await announceCacheChange(tx, affectedCollections(ctx, row.collection));
      await audit(tx, user.id, 'document.publish', {
        collection: row.collection,
        documentId: id,
        detail: { versionId: version.id, previousSlug, ...(options.scheduled && { scheduled: true }) },
      });
      return {
        events,
        collection: row.collection,
        slug,
        previousSlug,
        versionId: version.id,
        publishedAt: updated.published_at.toISOString(),
        previewPath: collection.path(slug),
      };
    });
    if (result === NOT_DUE) return NOT_DUE;
    const { events, ...published } = result;
    invalidatePublished(ctx, published.collection);
    await ctx.events.dispatch(events);
    return { ...published, status: 'published' as DocumentStatus };
  }

  /**
   * Takes the document offline in one transaction. An event goes to the outbox only when the
   * document was live: the events endpoint is public, and a draft slug must stay private.
   */
  async function takeOffline(
    user: PublicUser,
    id: string,
    action: 'publish' | 'delete',
    remove: boolean,
    options: RunOptions = {},
  ) {
    if (!isUuid(id)) throw notFound();
    const result = await sql.begin(async (tx) => {
      const [row] = await tx<DocumentRow[]>`
        SELECT * FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!row) throw notFound(text('documentNotFound'));
      const global = globalNameOf(row.collection);
      if (remove && global !== null) throw badRequest(text('globalNotDeletable'));
      if (remove) {
        await tx`DELETE FROM genga_schedules WHERE document_id = ${id}`;
        await tx`DELETE FROM genga_redirects WHERE document_id = ${id}`;
      } else if (!(await consumeSchedule(tx, id, 'unpublish', options))) return NOT_DUE;
      assertCan(user, action, row);
      await tx`
        UPDATE genga_documents
        SET published_version_id = NULL, published_rev = NULL, published_at = NULL
          ${remove ? tx`, deleted_at = now()` : tx``}
        WHERE id = ${id}
      `;
      const at = new Date().toISOString();
      const referencing = referencingCollections(ctx, row.collection);
      const offline =
        global === null
          ? documentEvent(remove ? 'document.deleted' : 'document.unpublished', {
              collection: row.collection,
              documentId: id,
              slug: row.slug,
              path: collectionOf(row.collection).path,
              at,
              referencing,
            })
          : globalEvent('global.unpublished', { name: global, documentId: id, at, referencing });
      const events = row.published_version_id ? [offline] : [];
      await ctx.events.record(tx, events);
      await announceCacheChange(tx, affectedCollections(ctx, row.collection));
      await audit(tx, user.id, remove ? 'document.delete' : 'document.unpublish', {
        collection: row.collection,
        documentId: id,
        ...(options.scheduled && { detail: { scheduled: true } }),
      });
      return { row, events };
    });
    if (result === NOT_DUE) return NOT_DUE;
    const { row, events } = result;
    invalidatePublished(ctx, row.collection);
    await ctx.events.dispatch(events);
    return null;
  }

  async function publish(user: PublicUser, id: string, draftRev: number) {
    const result = await publishDocument(user, id, draftRev);
    if (result === NOT_DUE) throw new Error('A manual publish has no schedule to wait for.');
    return result;
  }

  async function unpublish(user: PublicUser, id: string) {
    await takeOffline(user, id, 'publish', false);
    return { status: 'draft' as DocumentStatus };
  }

  /**
   * For the runner: does a due scheduled action as the user who saved it. Returns false when
   * the schedule was cleared, moved or done after the runner listed it.
   */
  async function runScheduled(user: PublicUser, id: string, action: ScheduleAction): Promise<boolean> {
    const result =
      action === 'publish'
        ? await publishDocument(user, id, null, { scheduled: true })
        : await takeOffline(user, id, 'publish', false, { scheduled: true });
    return result !== NOT_DUE;
  }

  /**
   * Sets or clears the dates of a scheduled publish and unpublish. A key that is absent stays as
   * it is, and `null` clears it. Saving a date again clears the error of a failed run.
   */
  async function schedule(user: PublicUser, id: string, input: { publishAt?: unknown; unpublishAt?: unknown }) {
    if (!isUuid(id)) throw notFound();
    const publishAt = scheduleDate(input.publishAt, 'publish');
    const unpublishAt = scheduleDate(input.unpublishAt, 'unpublish');
    const result = await sql.begin(async (tx) => {
      const [row] = await tx<DocumentRow[]>`
        SELECT * FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!row) throw notFound(text('documentNotFound'));
      assertCan(user, 'publish', row);
      const [{ now }] = await tx<{ now: Date }[]>`SELECT now()`;
      const current = await scheduleOf(id, tx);
      const nextPublish = publishAt === undefined ? current.publish && new Date(current.publish.at) : publishAt;
      const nextUnpublish =
        unpublishAt === undefined ? current.unpublish && new Date(current.unpublish.at) : unpublishAt;
      if (publishAt && publishAt <= now) throw badRequest(text('publishDateInPast'));
      if (unpublishAt && unpublishAt <= now) throw badRequest(text('unpublishDateInPast'));
      if (nextPublish && nextUnpublish && nextUnpublish <= nextPublish) {
        throw badRequest(text('unpublishBeforePublish'));
      }
      for (const [action, date] of [
        ['publish', publishAt],
        ['unpublish', unpublishAt],
      ] as const) {
        if (date === undefined) continue;
        if (date === null) {
          await tx`DELETE FROM genga_schedules WHERE document_id = ${id} AND action = ${action}`;
          continue;
        }
        await tx`
          INSERT INTO genga_schedules (document_id, action, run_at, created_by)
          VALUES (${id}, ${action}, ${date}, ${user.id})
          ON CONFLICT (document_id, action) DO UPDATE
          SET run_at = EXCLUDED.run_at, created_by = EXCLUDED.created_by, created_at = now(),
            failed_at = NULL, last_error = NULL, attempts = 0
        `;
      }
      const saved = await scheduleOf(id, tx);
      await audit(tx, user.id, 'document.schedule', {
        collection: row.collection,
        documentId: id,
        detail: { publishAt: saved.publish?.at ?? null, unpublishAt: saved.unpublish?.at ?? null },
      });
      return saved;
    });
    return { schedule: result };
  }

  async function saveVersion(user: PublicUser, id: string, note: unknown) {
    const row = await findRow(id);
    assertCan(user, 'update', row);
    const text = typeof note === 'string' ? note.trim().slice(0, 200) : '';
    // Only this explicit save is audited. The autosave of the draft runs every few seconds.
    const version = await sql.begin(async (tx) => {
      const [saved] = await tx<{ id: string }[]>`
        INSERT INTO genga_versions (document_id, kind, slug, data, note, created_by)
        VALUES (${id}, 'draft', ${row.slug}, ${tx.json(row.draft as never)}, ${text || null}, ${user.id})
        RETURNING id
      `;
      await audit(tx, user.id, 'document.save_version', {
        collection: row.collection,
        documentId: id,
        detail: { versionId: saved.id },
      });
      return saved;
    });
    return { id: version.id };
  }

  async function versions(user: PublicUser, id: string, locale: Locale = ctx.adminLocale): Promise<VersionSummary[]> {
    const row = await findRow(id);
    assertCan(user, 'read', row);
    const rows = await sql<
      { id: string; kind: VersionSummary['kind']; note: string | null; created_at: Date; author_name: string | null }[]
    >`
      SELECT v.id, v.kind, v.note, v.created_at, ${authorLabel()} AS author_name
      FROM genga_versions v LEFT JOIN genga_users u ON u.id = v.created_by
      WHERE v.document_id = ${id} ORDER BY v.created_at DESC LIMIT 100
    `;
    return rows.map((version) => ({
      id: version.id,
      kind: version.kind,
      note: version.note && versionNote(version.note, locale),
      createdAt: version.created_at.toISOString(),
      authorName: version.author_name,
      isPublished: version.id === row.published_version_id,
    }));
  }

  /**
   * Copies a version into the draft. It does not publish. The current draft is kept
   * as a version first, so the restore loses no work.
   */
  async function restore(user: PublicUser, id: string, versionId: string, draftRev: number) {
    if (!isUuid(id) || !isUuid(versionId)) throw notFound(text('versionNotFound'));
    const result = await sql.begin(async (tx) => {
      const [row] = await tx<DocumentRow[]>`
        SELECT * FROM genga_documents WHERE id = ${id} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!row) throw notFound(text('documentNotFound'));
      assertCan(user, 'update', row);
      if (row.draft_rev !== draftRev) throw conflict(row.draft_rev);
      await stopScheduleOnForeignChange(tx, user, row);
      const [version] = await tx<{ data: Record<string, unknown> }[]>`
        SELECT data FROM genga_versions WHERE id = ${versionId} AND document_id = ${id}
      `;
      if (!version) throw notFound(text('versionNotFound'));
      const collection = collectionOf(row.collection);
      const data = tolerantRead(collection.fields, version.data, ctx.blocks);
      // now() is the same for the whole transaction: clock_timestamp() keeps the two versions in order.
      await tx`
        INSERT INTO genga_versions (document_id, kind, slug, data, note, created_by, created_at)
        VALUES (${id}, 'draft', ${row.slug}, ${tx.json(row.draft as never)}, ${issueText('versionBeforeRestore')}, ${user.id}, clock_timestamp())
      `;
      const [updated] = await tx<
        { draft_rev: number; published_rev: number | null; published_version_id: string | null }[]
      >`
        UPDATE genga_documents
        SET draft = ${tx.json(data as never)}, draft_rev = draft_rev + 1, draft_updated_at = now(), draft_updated_by = ${user.id}
        WHERE id = ${id}
        RETURNING draft_rev, published_rev, published_version_id
      `;
      await tx`
        INSERT INTO genga_versions (document_id, kind, slug, data, note, created_by, created_at)
        VALUES (${id}, 'restored', ${row.slug}, ${tx.json(data as never)}, ${issueText('restoredFrom', { version: versionId.slice(0, 8) })}, ${user.id}, clock_timestamp())
      `;
      await audit(tx, user.id, 'document.restore', {
        collection: row.collection,
        documentId: id,
        detail: { versionId },
      });
      return { updated, data };
    });
    return { draftRev: result.updated.draft_rev, status: statusOf(result.updated), draft: result.data };
  }

  /** Unpublishes, then soft deletes. The slug becomes free again. */
  async function remove(user: PublicUser, id: string) {
    await takeOffline(user, id, 'delete', true);
  }

  /**
   * For the runner: records why a scheduled action cannot run. It stays until the schedule is saved
   * again. `runAt` is the date that the runner listed: a schedule saved again since then is not touched.
   */
  async function failSchedule(id: string, action: ScheduleAction, runAt: Date, message: string) {
    await sql.begin(async (tx) => {
      const [row] = await tx<{ collection: string; created_by: string | null }[]>`
        UPDATE genga_schedules s SET failed_at = now(), last_error = ${message}
        FROM genga_documents d
        WHERE s.document_id = ${id} AND s.action = ${action} AND date_trunc('milliseconds', s.run_at) = ${runAt} AND s.failed_at IS NULL
          AND d.id = s.document_id
        RETURNING d.collection, s.created_by
      `;
      if (!row) return;
      await audit(tx, row.created_by, 'document.schedule_failed', {
        collection: row.collection,
        documentId: id,
        detail: { action, error: message },
      });
    });
  }

  return {
    list,
    page,
    count,
    counts,
    get,
    findBySlug,
    publishedData,
    create,
    ensureGlobal,
    saveDraft,
    updateDraft,
    publish,
    unpublish,
    schedule,
    runScheduled,
    failSchedule,
    saveVersion,
    versions,
    restore,
    remove,
    collectionOf,
  };
}

export type GengaDocuments = ReturnType<typeof createDocuments>;
