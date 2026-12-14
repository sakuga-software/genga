import { describe, expect, it } from 'vitest';
import { defineConfig, text } from '../src';
import { createRemoteSource } from '../src/remote';
import { globalTagsFor } from '../src/server';
import { createUser, pngFile, request, SITE, testConfig, useGenga } from './helpers';

const GLOBAL = 'global:site-settings';

describe('defineConfig with globals', () => {
  const base = { collections: testConfig.collections, blocks: testConfig.blocks };

  it('refuses a bad name, a reserved name, a slug field and a relation to an unknown collection', () => {
    const fields = { title: text() };
    expect(() => defineConfig({ ...base, globals: { 'Site Settings': { label: 'S', fields } } })).toThrow(/lower-case/);
    expect(() => defineConfig({ ...base, globals: { admin: { label: 'S', fields } } })).toThrow(/reserved/);
    expect(() =>
      defineConfig({ ...base, globals: { site: { label: 'S', fields: { slug: { type: 'slug', from: 'title' } } } } }),
    ).toThrow(/slug field/);
    expect(() =>
      defineConfig({ ...base, globals: { site: { label: 'S', fields: { page: { type: 'relation', to: 'pages' } } } } }),
    ).toThrow(/pages/);
    expect(() =>
      defineConfig({
        ...base,
        globals: { site: { label: 'S', fields: { page: { type: 'relation', to: 'global:site' } } } },
      }),
    ).toThrow(/cannot point to a global/);
  });

  it('refuses a collection whose name starts with the prefix of the globals', () => {
    const journal = testConfig.collections.journal;
    expect(() => defineConfig({ ...base, collections: { 'global:x': journal } })).toThrow(/global:/);
  });
});

describe('globals', () => {
  const ctx = useGenga({ publicApi: { rateLimit: 100_000 } });

  async function sessionOf(role: 'admin' | 'editor' | 'author') {
    const user = await createUser(ctx.genga, role);
    return { user, cookie: await ctx.genga.auth.createSession(user.id, request('/')) };
  }

  const view = (pathname: string, cookie: string) =>
    ctx.genga.handle(request(`/admin/api/views${pathname}`, { cookie })) as Promise<Response>;

  const api = (pathname: string) => ctx.genga.handle(request(`/api/v1${pathname}`)) as Promise<Response>;

  async function openGlobal(role: 'admin' | 'editor' = 'editor') {
    const { user, cookie } = await sessionOf(role);
    const response = await view('/global/site-settings', cookie);
    expect(response.status).toBe(200);
    const body = await response.json();
    return { user, cookie, id: body.document.id as string, body };
  }

  it('creates the document of a global once, with the default values, at the first read', async () => {
    const { user, cookie } = await sessionOf('editor');
    const answers = await Promise.all([1, 2, 3, 4].map(() => view('/global/site-settings', cookie)));
    const ids = await Promise.all(answers.map(async (answer) => (await answer.json()).document.id));
    expect(new Set(ids).size).toBe(1);
    const rows = await ctx.genga.sql`SELECT slug, created_by, draft FROM genga_documents WHERE collection = ${GLOBAL}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ slug: 'site-settings', created_by: null, draft: { tagline: 'A site' } });

    const doc = await ctx.genga.documents.get(user, ids[0]);
    expect(doc).toMatchObject({ title: 'Site settings', canDelete: false, preview: null });
    expect((await view('/global/unknown', cookie)).status).toBe(404);
  });

  it('hides a global from an author: the global has no author, and authors read only their own documents', async () => {
    const { cookie } = await sessionOf('author');
    expect((await view('/global/site-settings', cookie)).status).toBe(403);
    const layout = await (await view('/layout', cookie)).json();
    expect(layout.globals).toEqual([]);
  });

  it('publishes a global with a global event, and reads it from both sources', async () => {
    const { user, id } = await openGlobal();
    const { media } = await ctx.genga.media.upload(user, await pngFile('logo.png', { r: 1, g: 2, b: 3 }), 'Logo');
    const saved = await ctx.genga.documents.saveDraft(user, id, { tagline: 'Hello', logo: media.id }, 1);
    expect(await ctx.genga.getGlobal('site-settings')).toBeNull();
    await ctx.genga.documents.publish(user, id, saved.draftRev);

    const [row] = await ctx.genga.sql<{ event: Record<string, unknown> }[]>`
      SELECT event FROM genga_events ORDER BY seq DESC LIMIT 1
    `;
    expect(row.event).toMatchObject({
      type: 'global.published',
      global: 'site-settings',
      collection: null,
      slug: null,
      path: null,
      documentId: id,
      tags: ['genga:g:site-settings'],
    });

    const remote = createRemoteSource({
      url: SITE,
      fetch: async (url, init) =>
        (await ctx.genga.handle(new Request(url, init))) ?? new Response(null, { status: 404 }),
    });
    const embedded = await ctx.genga.getGlobal<{ tagline: string; logo: { url: string } }>('site-settings');
    expect(embedded).toMatchObject({ name: 'site-settings', data: { tagline: 'Hello' } });
    expect(embedded?.data.logo.url).toMatch(/^http:\/\/genga\.test\/media\//);
    expect(await remote.getGlobal('site-settings')).toEqual(embedded);
    expect(await remote.getGlobal('unknown')).toBeNull();
    expect(globalTagsFor('site-settings')).toEqual(['genga', 'genga:g:site-settings']);
  });

  it('cannot delete a global, and unpublishes it with a global event', async () => {
    const { user, id } = await openGlobal();
    await ctx.genga.documents.publish(user, id, 1);
    await expect(ctx.genga.documents.remove(user, id)).rejects.toMatchObject({ status: 400 });
    await ctx.genga.documents.unpublish(user, id);
    const [row] = await ctx.genga.sql<{ event: Record<string, unknown> }[]>`
      SELECT event FROM genga_events ORDER BY seq DESC LIMIT 1
    `;
    expect(row.event).toMatchObject({ type: 'global.unpublished', global: 'site-settings' });
    expect(await ctx.genga.getGlobal('site-settings')).toBeNull();
  });

  it('refreshes a global that embeds a document after a publish of that document', async () => {
    const { user, id } = await openGlobal();
    const post = await ctx.genga.documents.create(user, 'journal', { title: 'First' });
    await ctx.genga.documents.publish(user, post.id, 1);
    const saved = await ctx.genga.documents.saveDraft(user, id, { tagline: 'Hi', featured: post.id }, 1);
    await ctx.genga.documents.publish(user, id, saved.draftRev);
    const before = await ctx.genga.getGlobal<{ featured: { title: string } }>('site-settings');
    expect(before?.data.featured.title).toBe('First');

    const renamed = await ctx.genga.documents.saveDraft(user, post.id, { title: 'Second', slug: 'first' }, 1);
    await ctx.genga.documents.publish(user, post.id, renamed.draftRev);
    const after = await ctx.genga.getGlobal<{ featured: { title: string } }>('site-settings');
    expect(after?.data.featured.title).toBe('Second');
  });

  it('keeps globals out of the collections, the lists, the routes and the sitemap', async () => {
    const { user, cookie, id } = await openGlobal('admin');
    await ctx.genga.documents.publish(user, id, 1);

    const layout = await (await view('/layout', cookie)).json();
    expect(layout.collections.map((c: { name: string }) => c.name)).toEqual(['journal']);
    expect(layout.globals).toEqual([{ name: 'site-settings', label: 'Site settings' }]);
    expect(Object.keys(await ctx.genga.documents.counts(user))).toEqual(['journal']);
    await expect(ctx.genga.documents.list(user, GLOBAL)).rejects.toMatchObject({ status: 404 });
    await expect(ctx.genga.documents.create(user, GLOBAL, {})).rejects.toMatchObject({ status: 404 });

    expect(await ctx.genga.sitemap()).toEqual([]);
    expect(await ctx.genga.getDocument(GLOBAL, 'site-settings')).toBeNull();
    expect((await ctx.genga.resolveRoute(request('/'), GLOBAL, 'site-settings')).kind).toBe('not-found');

    const schema = await (await api('/collections')).json();
    expect(schema.collections.map((c: { name: string }) => c.name)).toEqual(['journal']);
    expect(schema.globals).toMatchObject([{ name: 'site-settings', label: 'Site settings' }]);
    expect((await api(`/collections/${encodeURIComponent(GLOBAL)}/documents`)).status).toBe(404);
    expect((await api(`/documents/${id}`)).status).toBe(404);
    expect((await api('/globals/site-settings')).status).toBe(200);
    expect((await api('/globals/unknown')).status).toBe(404);
  });
});
