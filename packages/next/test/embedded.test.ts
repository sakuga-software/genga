import { tagsFor, type GengaEvent, type GengaRouteResult, type PreviewInput } from 'genga/remote';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withGenga } from '../src/config';
import { createEmbeddedSource, gengaInstance, gengaRoute, type EmbeddedGenga } from '../src/embedded';
import { loadPage } from '../src/load-page';
import { decodePreviewCookie } from '../src/preview-cookie';
import { previewRoute } from '../src/preview-route';
import { doc, DOC_ID } from './fake-source';
import { nextState } from './next-state';

const SITE = 'http://localhost:3100';
const SESSION = 'genga=session';

/** An embedded Genga with one post. The cookie `SESSION` is the session of an editor. */
function fakeGenga() {
  const listeners: ((event: GengaEvent) => void)[] = [];
  const resolveRoute = vi.fn(
    async (input: Request | PreviewInput, collection: string, slug: string): Promise<GengaRouteResult> => {
      const preview = input instanceof Request || !input.documentId ? null : input;
      if (preview) {
        if (preview.cookie !== SESSION || preview.documentId !== DOC_ID || slug !== 'hello') {
          return {
            kind: 'not-found',
            cache: 'no-store',
            headers: new Headers({ 'Cache-Control': 'private, no-store' }),
          };
        }
        const draft = doc({ versionId: null, data: { title: 'Draft' } });
        return { kind: 'document', doc: draft, preview: true, cache: 'no-store', headers: new Headers() };
      }
      if (slug === 'hello') {
        return {
          kind: 'document',
          doc: doc(),
          preview: false,
          cache: { tags: tagsFor(collection, slug), etag: '"v1"' },
          headers: new Headers({ ETag: '"v1"' }),
        };
      }
      if (slug === 'old') {
        return { kind: 'redirect', location: '/blog/hello', status: 301, cache: { tags: [] }, headers: new Headers() };
      }
      return { kind: 'not-found', cache: { tags: [] }, headers: new Headers() };
    },
  );
  const genga = {
    mode: 'embedded',
    handle: vi.fn(async (request: Request) =>
      new URL(request.url).pathname.startsWith('/admin') ? new Response('admin') : null,
    ),
    events: {
      on: vi.fn((_type: string, listener: (event: GengaEvent) => void) => {
        listeners.push(listener);
        return () => {};
      }),
    },
    getUser: vi.fn(async (request: Request) => (request.headers.get('cookie') === SESSION ? { id: 'u1' } : null)),
    ready: vi.fn(async () => {}),
    getDocument: vi.fn(async () => doc()),
    listDocuments: vi.fn(async () => ({ documents: [doc()], total: 1, nextCursor: null })),
    resolveRoute,
    getDraft: vi.fn(async () => null),
    sitemap: vi.fn(async () => [{ path: '/blog/hello', lastModified: null }]),
    tagsFor,
  } as unknown as EmbeddedGenga;
  const publish = (tags: string[]) => {
    for (const listener of listeners) listener({ tags } as GengaEvent);
  };
  return { genga, resolveRoute, listeners, publish };
}

beforeEach(() => nextState.reset());

describe('withGenga', () => {
  it('adds genga and postgres to the external packages, and keeps the others', () => {
    expect(withGenga({ serverExternalPackages: ['pg-boss'], reactStrictMode: true })).toEqual({
      serverExternalPackages: ['pg-boss', 'genga', 'postgres'],
      reactStrictMode: true,
    });
    expect(withGenga().serverExternalPackages).toEqual(['genga', 'postgres']);
  });
});

describe('gengaInstance', () => {
  it('creates the instance at the first call only, and keeps it on globalThis', () => {
    const nothing = vi.fn(() => null);
    const off = gengaInstance(nothing, 'test-off');
    expect([off(), off()]).toEqual([null, null]);
    expect(nothing).toHaveBeenCalledTimes(1);
    const create = vi.fn(() => ({ id: 1 }));
    const first = gengaInstance(create, 'test-instance');
    const second = gengaInstance(() => ({ id: 2 }), 'test-instance');
    expect(create).not.toHaveBeenCalled();
    expect(first()).toEqual({ id: 1 });
    expect(second()).toBe(first());
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('gengaRoute', () => {
  it('answers with genga.handle, 404 for another path, and 404 when the instance is off', async () => {
    const { genga } = fakeGenga();
    const route = gengaRoute(genga);
    expect(await (await route.GET(new Request(`${SITE}/admin/login`))).text()).toBe('admin');
    expect((await route.POST(new Request(`${SITE}/other`, { method: 'POST' }))).status).toBe(404);
    expect((await gengaRoute(() => null).GET(new Request(`${SITE}/admin`))).status).toBe(404);
  });

  it('expires the other tags when Next.js refuses one, outside a request', async () => {
    const { genga, publish } = fakeGenga();
    await gengaRoute(genga).GET(new Request(`${SITE}/admin`));
    nextState.refuseTag = 'genga:c:posts';
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    publish(['genga:c:posts', 'genga:d:posts:hello']);
    expect(nextState.revalidated.map(({ tag }) => tag)).toEqual(['genga:d:posts:hello']);
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  it('expires the tags of each publish, with one listener per instance', async () => {
    const { genga, listeners, publish } = fakeGenga();
    await gengaRoute(genga).GET(new Request(`${SITE}/admin`));
    await gengaRoute(() => genga).PUT(new Request(`${SITE}/admin/api/x`, { method: 'PUT' }));
    expect(listeners).toHaveLength(1);
    publish(['genga:c:posts', 'genga:d:posts:hello']);
    expect(nextState.revalidated).toEqual([
      { tag: 'genga:c:posts', profile: { expire: 0 } },
      { tag: 'genga:d:posts:hello', profile: { expire: 0 } },
    ]);
  });
});

describe('createEmbeddedSource', () => {
  it('caches published reads with the Genga tags, and rebuilds the headers', async () => {
    const { genga } = fakeGenga();
    const source = createEmbeddedSource(genga, { maxAge: 120 });
    expect(source.mode).toBe('embedded');
    expect(source.adminOrigin).toBeNull();
    const page = await source.resolveRoute({ documentId: '' }, 'posts', 'hello');
    expect(page.kind).toBe('document');
    expect(page.headers.get('etag')).toBe('"v1"');
    expect(nextState.cached[0]).toEqual({
      keys: ['genga', 'route', 'posts', 'hello'],
      tags: ['genga', 'genga:c:posts', 'genga:d:posts:hello'],
      revalidate: 120,
    });
    const moved = await source.resolveRoute({ documentId: '' }, 'posts', 'old');
    expect(moved).toMatchObject({ kind: 'redirect', location: '/blog/hello', status: 301 });
    await source.listDocuments('posts', { limit: 5 });
    expect(nextState.cached.at(-1)?.tags).toEqual(['genga', 'genga:c:posts']);
  });

  it('stores no missing document: a random slug leaves no cache entry', async () => {
    const { genga } = fakeGenga();
    const source = createEmbeddedSource(genga);
    const missing = await source.resolveRoute({ documentId: '' }, 'posts', 'random-slug');
    expect(missing.kind).toBe('not-found');
    (genga.getDocument as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    expect(await source.getDocument('posts', 'random-slug')).toBeNull();
    expect(nextState.cached).toHaveLength(0);
    await source.getDocument('posts', 'hello');
    expect(nextState.cached).toHaveLength(1);
  });

  it('listens to the publishes from the first read, before any admin request', async () => {
    const { genga, listeners, publish } = fakeGenga();
    const source = createEmbeddedSource(genga);
    await source.getDocument('posts', 'hello');
    await gengaRoute(genga).GET(new Request(`${SITE}/admin`));
    expect(listeners).toHaveLength(1);
    publish(['genga:c:posts']);
    expect(nextState.revalidated.map(({ tag }) => tag)).toEqual(['genga:c:posts']);
  });

  it('never caches a preview read', async () => {
    const { genga } = fakeGenga();
    const source = createEmbeddedSource(genga);
    const page = await source.resolveRoute({ documentId: DOC_ID, cookie: SESSION }, 'posts', 'hello');
    expect(page).toMatchObject({ kind: 'document', preview: true });
    expect(nextState.cached).toHaveLength(0);
  });

  it('reads the instance at the first read, and throws when it is off', async () => {
    const source = createEmbeddedSource(() => null);
    await expect(source.getDocument('posts', 'hello')).rejects.toThrow('the embedded instance is off');
  });
});

describe('loadPage in embedded mode', () => {
  it('gives the draft with the admin session of the request in Draft Mode', async () => {
    const { genga, resolveRoute } = fakeGenga();
    const source = createEmbeddedSource(genga);
    nextState.draftMode = true;
    nextState.cookies.set('genga-preview', { value: DOC_ID, options: {} });
    nextState.requestCookie = SESSION;
    const page = await loadPage(source, 'posts', 'hello');
    expect(page).toMatchObject({ kind: 'document', preview: true, doc: { data: { title: 'Draft' } } });
    expect(resolveRoute).toHaveBeenCalledWith({ documentId: DOC_ID, cookie: SESSION }, 'posts', 'hello');
  });

  it('gives the published document without a session', async () => {
    const { genga } = fakeGenga();
    nextState.draftMode = true;
    nextState.cookies.set('genga-preview', { value: DOC_ID, options: {} });
    const page = await loadPage(createEmbeddedSource(genga), 'posts', 'hello');
    expect(page).toMatchObject({ kind: 'document', preview: false, doc: { data: { title: 'Published' } } });
  });
});

describe('previewRoute in embedded mode', () => {
  const entry = (cookie?: string, path = '/blog/hello') =>
    new Request(`${SITE}/api/genga/preview?genga-preview=${DOC_ID}&path=${encodeURIComponent(path)}`, {
      headers: cookie ? { cookie } : {},
    });

  it('needs the admin session', async () => {
    const { genga } = fakeGenga();
    const response = await previewRoute(createEmbeddedSource(genga)).GET(entry());
    expect(response.status).toBe(401);
    expect(nextState.draftMode).toBe(false);
  });

  it('turns Draft Mode on with a cookie that holds the document id only', async () => {
    const { genga } = fakeGenga();
    const response = await previewRoute(createEmbeddedSource(genga)).GET(entry(SESSION));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/blog/hello');
    expect(nextState.draftMode).toBe(true);
    const cookie = nextState.cookies.get('genga-preview')?.value;
    expect(cookie).toBe(DOC_ID);
    expect(decodePreviewCookie(cookie)).toEqual({ documentId: DOC_ID, token: null });
  });

  it('refuses a path of another site, and a token renewal', async () => {
    const { genga } = fakeGenga();
    const route = previewRoute(createEmbeddedSource(genga));
    expect((await route.GET(entry(SESSION, '//evil.example/x'))).status).toBe(400);
    const renewal = new Request(`${SITE}/api/genga/preview`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: '{}',
    });
    expect((await route.POST(renewal)).status).toBe(405);
  });
});
