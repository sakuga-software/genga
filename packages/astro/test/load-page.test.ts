import type { GengaRouteResult, GengaSource, PreviewInput } from 'genga/remote';
import { tagsFor } from 'genga/remote';
import { describe, expect, it, vi } from 'vitest';
import { loadPage } from '../src/load-page';
import { fakeCache } from './context';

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
  const resolveRoute = vi.fn(async (input: Request | PreviewInput): Promise<GengaRouteResult> => {
    const preview = input instanceof Request && new URL(input.url).searchParams.has('genga-preview');
    if (preview) {
      return {
        kind: 'document',
        doc,
        preview: true,
        cache: 'no-store',
        headers: new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }),
      };
    }
    return {
      kind: 'document',
      doc,
      preview: false,
      cache: { tags: tagsFor('posts', 'hello'), etag: '"v1"' },
      headers: new Headers({ 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"v1"' }),
    };
  });
  return { resolveRoute, tagsFor } as unknown as GengaSource & { resolveRoute: typeof resolveRoute };
}

function astro(url: string, cacheEnabled = true) {
  return { request: new Request(url), cache: fakeCache(cacheEnabled), response: { headers: new Headers() } };
}

describe('loadPage', () => {
  it('caches a published page with its tags, and copies its headers', async () => {
    const page = astro('https://www.example.com/blog/hello');
    const result = await loadPage(page, fakeSource(), 'posts', 'hello', { maxAge: 600 });
    expect(result.kind).toBe('document');
    expect(page.cache.set).toHaveBeenCalledWith({ maxAge: 600, tags: tagsFor('posts', 'hello') });
    expect(page.response.headers.get('etag')).toBe('"v1"');
    expect(page.response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });

  it('keeps a preview out of the cache', async () => {
    const page = astro('https://www.example.com/blog/hello?genga-preview=doc&genga-token=t');
    const result = await loadPage(page, fakeSource(), 'posts', 'hello');
    expect(result.kind === 'document' && result.preview).toBe(true);
    expect(page.cache.set).toHaveBeenCalledWith(false);
    expect(page.response.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('asks nothing of the Genga server for a slug that no document can have', async () => {
    const source = fakeSource();
    const page = astro('https://www.example.com/blog/Not%20a%20slug');
    const result = await loadPage(page, source, 'posts', 'Not a slug');
    expect(result.kind).toBe('not-found');
    expect(source.resolveRoute).not.toHaveBeenCalled();
  });

  it('sets no cache option when the site has no route cache', async () => {
    const page = astro('https://www.example.com/blog/hello', false);
    await loadPage(page, fakeSource(), 'posts', 'hello');
    expect(page.cache.set).not.toHaveBeenCalled();
  });

  it('refuses a maxAge that is not a positive number of seconds', async () => {
    await expect(
      loadPage(astro('https://www.example.com/blog/hello'), fakeSource(), 'posts', 'hello', { maxAge: 0 }),
    ).rejects.toThrow(/maxAge/);
  });
});
