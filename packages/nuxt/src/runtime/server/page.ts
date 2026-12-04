import { SLUG_PATTERN } from 'genga';
import { PREVIEW_PARAM, PREVIEW_TOKEN_PARAM, type GengaRouteResult, type PreviewInput } from 'genga/remote';
import {
  createError,
  defineEventHandler,
  getQuery,
  getRequestHeader,
  setResponseHeaders,
  useRuntimeConfig,
} from '#imports';
import { useGengaServer } from './source';

/** The answer of the page route, read by `useGengaPage`. */
export type GengaPagePayload<T = Record<string, unknown>> =
  | {
      kind: 'document';
      doc: Extract<GengaRouteResult<T>, { kind: 'document' }>['doc'];
      preview: boolean;
      /** In a preview, the origin of the Genga admin. Null in embedded mode: the admin is on this origin. */
      adminOrigin: string | null;
      headers: Record<string, string>;
    }
  | { kind: 'redirect'; location: string; headers: Record<string, string> }
  | { kind: 'not-found'; headers: Record<string, string> };

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 200 ? value : null;
}

/**
 * `GET <route>?collection=&slug=`: the page of a slug for `useGengaPage`, with the preview
 * parameters of the editor. It answers only for the collections of the `collections` option.
 */
export default defineEventHandler(async (event): Promise<GengaPagePayload> => {
  const query = getQuery(event);
  const collection = text(query.collection);
  const slug = text(query.slug);
  const allowed: string[] = useRuntimeConfig().genga.collections;
  if (!collection || !allowed.includes(collection)) throw createError({ statusCode: 404 });
  const { source, embedded } = await useGengaServer();
  const documentId = text(query[PREVIEW_PARAM]);
  const preview: PreviewInput | null = documentId
    ? {
        documentId,
        token: text(query[PREVIEW_TOKEN_PARAM]),
        cookie: embedded ? (getRequestHeader(event, 'cookie') ?? null) : null,
      }
    : null;
  if (!slug || !SLUG_PATTERN.test(slug)) {
    setResponseHeaders(event, { 'Cache-Control': 'private, no-store' });
    return { kind: 'not-found', headers: {} };
  }
  let result: GengaRouteResult;
  let hit = false;
  if ('resolveCached' in source) {
    ({ result, hit } = await source.resolveCached<Record<string, unknown>>(
      preview ?? { documentId: '' },
      collection,
      slug,
    ));
  } else {
    result = await source.resolveRoute(preview ?? { documentId: '' }, collection, slug);
  }
  const headers = Object.fromEntries(result.headers);
  // A URL with a preview id is never shared, whatever the answer.
  if (preview) Object.assign(headers, { 'Cache-Control': 'private, no-store', Vary: 'Cookie' });
  setResponseHeaders(event, { ...headers, 'X-Genga-Cache': hit ? 'HIT' : 'MISS' });
  if (result.kind === 'redirect') return { kind: 'redirect', location: result.location, headers };
  if (result.kind === 'not-found') return { kind: 'not-found', headers };
  const adminOrigin = result.preview && !embedded ? ((source as { adminOrigin?: string }).adminOrigin ?? null) : null;
  return { kind: 'document', doc: result.doc, preview: result.preview, adminOrigin, headers };
});
