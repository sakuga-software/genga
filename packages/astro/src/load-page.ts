import { SLUG_PATTERN } from 'genga';
import type { GengaRouteResult, GengaSource } from 'genga/remote';
import type { APIContext } from 'astro';
import { cacheTags, noCache, type CacheOptions } from './cache';

/** The parts of `Astro` that `loadPage` uses. */
export type PageContext = Pick<APIContext, 'request' | 'cache'> & { response: { readonly headers: Headers } };

/**
 * The page of a slug, in the frontmatter of an on-demand page: the published document, a
 * redirect, or not found. A preview URL of the editor gives the draft. The function copies the
 * headers of the result to the response, and puts a published result in the route cache with
 * its Genga cache tags.
 */
export async function loadPage<T = Record<string, unknown>>(
  Astro: PageContext,
  source: GengaSource,
  collection: string,
  slug: string | undefined,
  options: CacheOptions = {},
): Promise<GengaRouteResult<T>> {
  const result: GengaRouteResult<T> =
    slug && SLUG_PATTERN.test(slug)
      ? await source.resolveRoute<T>(Astro.request, collection, slug)
      : { kind: 'not-found', cache: { tags: source.tagsFor(collection) }, headers: new Headers() };
  for (const [name, value] of result.headers) Astro.response.headers.set(name, value);
  if (result.cache === 'no-store') noCache(Astro);
  else cacheTags(Astro, result.cache.tags, options);
  return result;
}
