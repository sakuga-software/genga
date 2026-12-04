import type { GengaRouteResult, GengaSource, PublicDocument } from 'genga/remote';
import { createStaticHandler, isRouteErrorResponse, type StaticHandlerContext } from 'react-router';
import { describe, expect, it } from 'vitest';
import { gengaResourceRoute, loadPage } from '../src';

const doc: PublicDocument<{ title: string }> = {
  id: 'd1',
  collection: 'posts',
  slug: 'hello',
  path: '/blog/hello',
  versionId: 'v1',
  publishedAt: '2026-12-01T00:00:00.000Z',
  data: { title: 'Hello' },
};

function sourceOf(result: GengaRouteResult): Pick<GengaSource, 'resolveRoute'> & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    resolveRoute: async <T>(...args: unknown[]) => {
      calls.push(args);
      return result as GengaRouteResult<T>;
    },
  };
}

function handler(source: Pick<GengaSource, 'resolveRoute'>) {
  return createStaticHandler([
    {
      id: 'post',
      path: '/blog/:slug',
      loader: ({ request, params }) => loadPage(source, request, 'posts', params.slug),
      ErrorBoundary: () => null,
    },
  ]);
}

describe('loadPage', () => {
  it('gives the document and its headers', async () => {
    const headers = new Headers({ 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"v1.x"' });
    const source = sourceOf({ kind: 'document', doc, preview: false, cache: { tags: [] }, headers });
    const context = (await handler(source).query(new Request('http://site.test/blog/hello'))) as StaticHandlerContext;
    expect(context.loaderData.post).toEqual({ doc, preview: false });
    expect(context.loaderHeaders.post.get('etag')).toBe('"v1.x"');
    expect(source.calls[0].slice(1)).toEqual(['posts', 'hello']);
  });

  it('throws a 301 to the new path of a renamed slug', async () => {
    const source = sourceOf({
      kind: 'redirect',
      location: '/blog/new',
      status: 301,
      cache: { tags: [] },
      headers: new Headers({ 'Cache-Control': 'public, max-age=0, must-revalidate' }),
    });
    const response = (await handler(source).query(new Request('http://site.test/blog/old'))) as Response;
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/blog/new');
    expect(response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });

  it('throws a 404 with the headers of the result', async () => {
    const headers = new Headers({ 'Cache-Control': 'private, no-store' });
    const source = sourceOf({ kind: 'not-found', cache: 'no-store', headers });
    const context = (await handler(source).query(new Request('http://site.test/blog/none'))) as StaticHandlerContext;
    expect(context.statusCode).toBe(404);
    const error = context.errors?.post;
    expect(isRouteErrorResponse(error) && error.status).toBe(404);
    expect(context.loaderHeaders.post.get('cache-control')).toBe('private, no-store');
  });

  it('answers 404 without a slug', async () => {
    const source = sourceOf({ kind: 'not-found', cache: 'no-store', headers: new Headers() });
    await expect(loadPage(source, new Request('http://site.test/'), 'posts', undefined)).rejects.toMatchObject({
      init: { status: 404 },
    });
    expect(source.calls).toHaveLength(0);
  });
});

describe('gengaResourceRoute', () => {
  const request = new Request('http://site.test/admin/login');

  it('answers with genga.handle, and 404 for a path that Genga does not serve', async () => {
    const { loader, action } = gengaResourceRoute({
      handle: async (incoming) => (new URL(incoming.url).pathname === '/admin/login' ? new Response('admin') : null),
    });
    expect(await (await loader({ request })).text()).toBe('admin');
    const missing = await action({ request: new Request('http://site.test/admin-x', { method: 'POST' }) });
    expect(missing.status).toBe(404);
  });

  it('reads the instance from a function, and answers 503 when it gives null', async () => {
    let instance: { handle: () => Promise<Response> } | null = null;
    const { loader } = gengaResourceRoute(() => instance);
    expect((await loader({ request })).status).toBe(503);
    instance = { handle: async () => new Response('on') };
    expect(await (await loader({ request })).text()).toBe('on');
  });

  it('uses the answer of the unavailable option', async () => {
    const { loader } = gengaResourceRoute(async () => null, {
      unavailable: () => new Response('off', { status: 418 }),
    });
    expect((await loader({ request })).status).toBe(418);
  });
});
