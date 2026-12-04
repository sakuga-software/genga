import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { SLUG_PATTERN } from 'genga';
import type { GengaSource, PublicDocument } from 'genga/remote';
import { isCachedSource } from './source';

export type GengaPageData<T> = {
  doc: PublicDocument<T>;
  preview: boolean;
  /** In a preview, the origin of the Genga admin. Null in embedded mode: the admin is on this origin. */
  adminOrigin: string | null;
};

/**
 * The page of a slug, in a `load` function of `+page.server.ts`: the published document, or
 * the draft when the editor opens the page. It sets the Genga headers on the response,
 * redirects a renamed slug with 301, and throws a 404 for a missing page.
 */
export async function loadPage<T = Record<string, unknown>>(
  event: Pick<RequestEvent, 'request' | 'setHeaders'>,
  source: GengaSource,
  collection: string,
  slug: string | undefined,
): Promise<GengaPageData<T>> {
  if (!slug || !SLUG_PATTERN.test(slug)) error(404, 'Not found');
  let result;
  let hit = false;
  if (isCachedSource(source)) ({ result, hit } = await source.resolveCached<T>(event.request, collection, slug));
  else result = await source.resolveRoute<T>(event.request, collection, slug);
  event.setHeaders({ ...Object.fromEntries(result.headers), 'X-Genga-Cache': hit ? 'HIT' : 'MISS' });
  if (result.kind === 'redirect') redirect(301, result.location);
  if (result.kind === 'not-found') error(404, 'Not found');
  const adminOrigin = result.preview && isCachedSource(source) ? source.adminOrigin : null;
  return { doc: result.doc, preview: result.preview, adminOrigin };
}
