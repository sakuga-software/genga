import type { GengaConfig } from '../config';
import { ALL_TAG, globalTagsFor, tagsFor } from '../events';
import {
  GengaSourceError,
  previewHeaders,
  previewInputOf,
  publishedHeaders,
  type DocumentPage,
  type GengaRouteResult,
  type GengaSource,
  type ListQuery,
  type PreviewInput,
  type PublicDocument,
  type PublicGlobal,
  type SitemapEntry,
  documentEtag,
} from '../source';

/** What a read is for. An adapter uses it to add framework cache hints, for example Next `next.tags`. */
export type RemoteFetchHints = { tags: string[]; preview: boolean };

export type RemoteFetch = (url: string, init: RequestInit, hints: RemoteFetchHints) => Promise<Response>;

export type RemoteSourceOptions = {
  /** The origin of the Genga server, for example `https://cms.example.com`. */
  url: string;
  /**
   * The config of the site. Its collections give the cache tags of `sitemap()`. It also gives the
   * paths of renamed slugs when an older server does not send them.
   */
  schema?: Pick<GengaConfig, 'collections'>;
  /** Default: the global `fetch`. */
  fetch?: RemoteFetch;
  /** Milliseconds before a read fails with a 504 `GengaSourceError`, body included. Default: 10000. */
  timeout?: number;
};

const DEFAULT_TIMEOUT_MS = 10_000;

const API = '/api/v1';

type ErrorBody = { error?: string; message?: string };
type MovedBody = { slug: string; path?: string };

/** The origin of `url`. It refuses a URL with a path, a query, a fragment or credentials. */
function originOf(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    parsed = new URL('invalid:');
  }
  const isOrigin =
    (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
    parsed.pathname === '/' &&
    !parsed.search &&
    !parsed.hash &&
    !parsed.username &&
    !parsed.password;
  if (!isOrigin) {
    throw new Error(
      'Genga: the url of createRemoteSource must be an origin like https://cms.example.com, with no path, query or credentials.',
    );
  }
  return parsed.origin;
}

/**
 * Rejects with the reason of `signal` when it aborts first. A custom `fetch` can ignore
 * `init.signal`, and the timeout must apply to it too.
 */
function beforeAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * The content source of remote mode. It reads the public API of a Genga server with `fetch`
 * only, so it runs on Node and on edge runtimes. It never holds the preview secret: the
 * server checks each preview token.
 */
export function createRemoteSource(options: RemoteSourceOptions): GengaSource {
  const base = originOf(options.url);
  const timeout = options.timeout ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 1) {
    throw new Error('Genga: the timeout of createRemoteSource must be a positive number of milliseconds.');
  }
  const send: RemoteFetch = options.fetch ?? ((url, init) => fetch(url, init));

  function path(...segments: string[]) {
    return `${base}${API}/${segments.map(encodeURIComponent).join('/')}`;
  }

  /** Turns a failure of the network, of the timeout or of the body into a `GengaSourceError`. */
  function sourceError(error: unknown, bad: string): GengaSourceError {
    if (error instanceof GengaSourceError) return error;
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return new GengaSourceError(504, 'network_error', `The Genga server did not answer within ${timeout} ms.`);
    }
    if (error instanceof SyntaxError) return new GengaSourceError(502, 'bad_response', bad);
    return new GengaSourceError(502, 'network_error', 'The Genga server cannot be reached.');
  }

  /** The timeout signal of each read, for the read of its body. */
  const signals = new WeakMap<Response, AbortSignal>();

  async function request(url: string, hints: RemoteFetchHints): Promise<Response> {
    const signal = AbortSignal.timeout(timeout);
    try {
      const response = await beforeAbort(send(url, { headers: { Accept: 'application/json' }, signal }, hints), signal);
      signals.set(response, signal);
      return response;
    } catch (error) {
      throw sourceError(error, 'The Genga server gave no response.');
    }
  }

  async function json<T>(response: Response): Promise<T> {
    try {
      return (await beforeAbort(response.json(), signals.get(response))) as T;
    } catch (error) {
      throw sourceError(error, 'The Genga server did not answer with JSON.');
    }
  }

  async function fail(response: Response): Promise<never> {
    const signal = signals.get(response);
    const body = (await beforeAbort(response.json(), signal).catch((error: unknown) => {
      if (signal?.aborted) throw sourceError(error, '');
      return {};
    })) as ErrorBody;
    throw new GengaSourceError(
      response.status,
      body.error ?? 'http_error',
      body.message ?? `The Genga server answered ${response.status}.`,
    );
  }

  async function bySlug<T>(
    collection: string,
    slug: string,
  ): Promise<{ document: PublicDocument<T> } | { moved: { slug: string; path: string } } | null> {
    const response = await request(path('collections', collection, 'documents', slug), {
      tags: tagsFor(collection, slug),
      preview: false,
    });
    if (response.status === 200) {
      const { document } = await json<{ document: PublicDocument<T> }>(response);
      // A fetch that follows the 301 of a renamed slug returns the document of the new slug.
      if (document.slug !== slug) return { moved: { slug: document.slug, path: document.path } };
      return { document };
    }
    if (response.status === 301) {
      const moved = await json<MovedBody>(response);
      const pathOf = options.schema?.collections[collection]?.path;
      const location = moved.path ?? pathOf?.(moved.slug);
      if (!location) throw new GengaSourceError(502, 'bad_response', 'The Genga server gave no path for the new slug.');
      return { moved: { slug: moved.slug, path: location } };
    }
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    return fail(response);
  }

  async function draft<T>(documentId: string, token: string): Promise<PublicDocument<T> | null> {
    const url = `${path('preview', documentId)}?token=${encodeURIComponent(token)}`;
    const response = await request(url, { tags: [], preview: true });
    if (response.status === 200) return (await json<{ document: PublicDocument<T> }>(response)).document;
    if (response.status === 401 || response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    return fail(response);
  }

  return {
    mode: 'remote',

    async getDocument<T>(collection: string, slug: string) {
      const found = await bySlug<T>(collection, slug);
      return found && 'document' in found ? found.document : null;
    },

    async listDocuments<T>(collection: string, query: ListQuery = {}): Promise<DocumentPage<T>> {
      const params = new URLSearchParams();
      if (query.limit !== undefined) params.set('limit', String(query.limit));
      if (query.cursor) params.set('cursor', query.cursor);
      if (query.tag !== undefined && query.tag !== null) params.set('tag', query.tag);
      if (query.sort) params.set('sort', query.sort);
      const search = params.toString() ? `?${params}` : '';
      const response = await request(`${path('collections', collection, 'documents')}${search}`, {
        tags: tagsFor(collection),
        preview: false,
      });
      if (response.status !== 200) return fail(response);
      return json<DocumentPage<T>>(response);
    },

    async resolveRoute<T>(
      input: Request | PreviewInput,
      collection: string,
      slug: string,
    ): Promise<GengaRouteResult<T>> {
      const preview = previewInputOf(input);
      if (preview) {
        const doc = preview.token ? await draft<T>(preview.documentId, preview.token) : null;
        if (!doc || doc.collection !== collection || doc.slug !== slug) {
          return { kind: 'not-found', cache: 'no-store', headers: previewHeaders() };
        }
        return { kind: 'document', doc, preview: true, cache: 'no-store', headers: previewHeaders() };
      }
      const tags = tagsFor(collection, slug);
      const found = await bySlug<T>(collection, slug);
      if (found && 'document' in found) {
        const etag = documentEtag(found.document);
        return {
          kind: 'document',
          doc: found.document,
          preview: false,
          cache: { tags, etag },
          headers: publishedHeaders(etag),
        };
      }
      if (found) {
        return {
          kind: 'redirect',
          location: found.moved.path,
          status: 301,
          cache: { tags: [...tagsFor(collection, found.moved.slug), `genga:d:${collection}:${slug}`] },
          headers: publishedHeaders(),
        };
      }
      return { kind: 'not-found', cache: { tags }, headers: publishedHeaders() };
    },

    getDraft: draft,

    async sitemap(): Promise<SitemapEntry[]> {
      // Document events invalidate collection tags, not `genga`: the tags of the sitemap need the collections.
      const collections = Object.keys(options.schema?.collections ?? {});
      const tags = [ALL_TAG, ...collections.map((name) => tagsFor(name)[1])];
      const response = await request(path('sitemap'), { tags, preview: false });
      if (response.status !== 200) return fail(response);
      return (await json<{ entries: SitemapEntry[] }>(response)).entries;
    },

    async getGlobal<T>(name: string): Promise<PublicGlobal<T> | null> {
      const response = await request(path('globals', name), { tags: globalTagsFor(name), preview: false });
      if (response.status === 200) return ((await response.json()) as { global: PublicGlobal<T> }).global;
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      return fail(response);
    },

    tagsFor,
  };
}
