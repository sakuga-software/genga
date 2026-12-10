import { describe, expect, it } from 'vitest';
import type { DocumentSummary, MediaItem } from '../src/types';
import { createUser, request, useGenga } from './helpers';

const COUNT = 150;

describe('admin lists in pages', () => {
  const ctx = useGenga();

  const call = (pathname: string, cookie: string) =>
    ctx.genga.handle(request(`/admin/api${pathname}`, { cookie })) as Promise<Response>;

  async function editorSession() {
    const user = await createUser(ctx.genga, 'editor');
    return { user, cookie: await ctx.genga.auth.createSession(user.id, request('/')) };
  }

  /** Documents with the same update time: only the id orders them, as at the edge of a page. */
  async function createDocuments(user: Awaited<ReturnType<typeof createUser>>) {
    for (let index = 0; index < COUNT; index += 1) {
      await ctx.genga.documents.create(user, 'journal', { title: `Document ${index}` });
    }
    await ctx.genga.sql`UPDATE genga_documents SET draft_updated_at = '2026-12-01T10:00:00.123456Z'`;
  }

  async function createMedia() {
    await ctx.genga.sql`
      INSERT INTO genga_media (hash, key, filename, mime, size, created_at)
      SELECT md5(i::text), md5(i::text) || '.png', 'file-' || i || '.png', 'image/png', 10,
        '2026-12-01T10:00:00Z'::timestamptz + (i % 3) * interval '1 microsecond'
      FROM generate_series(1, ${COUNT}) AS i
    `;
  }

  it('gives all the documents in two pages, without a duplicate or a gap', async () => {
    const { user, cookie } = await editorSession();
    await createDocuments(user);

    const first = (await (await call('/views/collection/journal', cookie)).json()) as {
      documents: DocumentSummary[];
      nextCursor: string | null;
      total: number;
    };
    expect(first.documents).toHaveLength(100);
    expect(first.total).toBe(COUNT);
    expect(first.nextCursor).toBeTypeOf('string');

    const second = (await (await call(`/views/collection/journal?cursor=${first.nextCursor}`, cookie)).json()) as {
      documents: DocumentSummary[];
      nextCursor: string | null;
    };
    expect(second.documents).toHaveLength(50);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.documents, ...second.documents].map((doc) => doc.id);
    expect(new Set(ids).size).toBe(COUNT);
  });

  it('does not show a document twice or skip one when documents change between two pages', async () => {
    const { user } = await editorSession();
    await createDocuments(user);
    const first = await ctx.genga.documents.page(user, 'journal', { limit: 60 });
    const all = (await ctx.genga.documents.page(user, 'journal', { limit: 200 })).documents;
    const shown = new Set(first.documents.map((doc) => doc.id));
    // One change on the first page and one after it: both move to the top of the list.
    const changed = [first.documents[10], all[100]];
    for (const doc of changed) {
      const current = await ctx.genga.documents.get(user, doc.id);
      await ctx.genga.documents.saveDraft(user, doc.id, { ...current.draft, title: 'Changé' }, current.draftRev);
    }

    const rest: DocumentSummary[] = [];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await ctx.genga.documents.page(user, 'journal', { limit: 60, cursor });
      rest.push(...page.documents);
      cursor = page.nextCursor;
    }
    const restIds = rest.map((doc) => doc.id);
    expect(restIds.filter((id) => shown.has(id))).toEqual([]);
    expect(new Set(restIds).size).toBe(restIds.length);
    const unchanged = all.filter((doc) => !shown.has(doc.id) && !changed.some((item) => item.id === doc.id));
    expect(restIds).toEqual(unchanged.map((doc) => doc.id));
  });

  it('pages the search and the status filter, and counts them', async () => {
    const { user, cookie } = await editorSession();
    await createDocuments(user);
    const page = (await (await call('/views/collection/journal?q=Document%201&limit=5', cookie)).json()) as {
      documents: DocumentSummary[];
      nextCursor: string | null;
      total: number;
    };
    // "Document 1", "Document 10" to "Document 19", "Document 100" to "Document 149".
    expect(page.total).toBe(61);
    expect(page.documents).toHaveLength(5);
    const api = (await (
      await call(`/documents?collection=journal&q=Document%201&cursor=${page.nextCursor}`, cookie)
    ).json()) as {
      documents: DocumentSummary[];
      nextCursor: string | null;
    };
    expect(api.documents).toHaveLength(56);
    expect(api.nextCursor).toBeNull();
    expect(api.documents.every((doc) => doc.title.startsWith('Document 1'))).toBe(true);
  });

  it('gives all the media in pages, without a duplicate or a gap', async () => {
    const { user, cookie } = await editorSession();
    await createMedia();
    const first = (await (await call('/views/media', cookie)).json()) as {
      media: MediaItem[];
      nextCursor: string | null;
      total: number;
    };
    expect(first.media).toHaveLength(100);
    expect(first.total).toBe(COUNT);
    const second = await ctx.genga.media.page(user, { cursor: first.nextCursor });
    expect(second.media).toHaveLength(50);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.media, ...second.media].map((item) => item.id)).size).toBe(COUNT);
  });

  it('pages the images only for the picker of an image field', async () => {
    const { cookie } = await editorSession();
    await createMedia();
    await ctx.genga.sql`UPDATE genga_media SET mime = 'application/pdf' WHERE filename ~ '^file-[0-9]*[02468][.]png$'`;
    const pages: MediaItem[] = [];
    let cursor = '';
    do {
      const response = await call(`/media?kind=image&limit=40${cursor ? `&cursor=${cursor}` : ''}`, cookie);
      const page = (await response.json()) as { media: MediaItem[]; nextCursor: string | null };
      pages.push(...page.media);
      cursor = page.nextCursor ?? '';
    } while (cursor);
    expect(pages).toHaveLength(COUNT / 2);
    expect(pages.every((item) => item.mime === 'image/png')).toBe(true);
    expect((await call('/media?kind=video', cookie)).status).toBe(400);
  });

  it('refuses a cursor or a limit that is not valid with a 400', async () => {
    const { cookie } = await editorSession();
    const forged = Buffer.from(JSON.stringify(['yesterday', 'not-a-uuid'])).toString('base64url');
    for (const query of ['cursor=bad', `cursor=${forged}`, 'limit=0', 'limit=201', 'limit=abc', 'limit=2.5']) {
      for (const path of ['/views/collection/journal', '/views/media', '/documents?collection=journal', '/media']) {
        const separator = path.includes('?') ? '&' : '?';
        const response = await call(`${path}${separator}${query}`, cookie);
        expect(response.status, `${path} ${query}`).toBe(400);
      }
    }
    expect((await call('/views/collection/journal?limit=200', cookie)).status).toBe(200);
  });
});
