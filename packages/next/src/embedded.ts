import {
  PREVIEW_PARAM,
  globalTagsFor,
  tagsFor,
  type GengaEvent,
  type GengaRouteResult,
  type GengaSource,
  type ListQuery,
  type PreviewInput,
} from 'genga/remote';
import type { Genga } from 'genga/server';
import { revalidateTag, unstable_cache } from 'next/cache';
import { DEFAULT_MAX_AGE_SECONDS } from './source';

/** What the adapter needs from a Genga instance of `createGenga` (embedded mode). */
export type EmbeddedGenga = Pick<
  Genga,
  | 'mode'
  | 'handle'
  | 'events'
  | 'getUser'
  | 'ready'
  | 'getDocument'
  | 'listDocuments'
  | 'resolveRoute'
  | 'getDraft'
  | 'sitemap'
  | 'getGlobal'
  | 'tagsFor'
>;

/** A Genga instance, or a function that gives it. A function can give null when Genga is off. */
export type EmbeddedGengaInstance = EmbeddedGenga | (() => EmbeddedGenga | null);

function resolve(genga: EmbeddedGengaInstance): EmbeddedGenga | null {
  return typeof genga === 'function' ? genga() : genga;
}

function required(genga: EmbeddedGengaInstance): EmbeddedGenga {
  const instance = resolve(genga);
  if (!instance) throw new Error('Genga: the embedded instance is off. Set DATABASE_URL.');
  return instance;
}

/**
 * One instance per process. Next.js can load a module more than one time (instrumentation, each
 * route bundle, development reloads): the instance stays on `globalThis`, and the database pool
 * stays one pool. `create` runs at the first call, not at the import, so `next build` needs no
 * database.
 */
export function gengaInstance<T extends object | null>(create: () => T, name = 'default'): () => T {
  const key = Symbol.for(`@genga-cms/next.instance.${name}`);
  const store = globalThis as typeof globalThis & Record<symbol, T | undefined>;
  return () => {
    if (!(key in store)) store[key] = create();
    return store[key] as T;
  };
}

const LISTENING = Symbol.for('@genga-cms/next.revalidate');

/** Expires the cache tags of each publish event. Each instance gets one listener only. */
function listenToPublishes(genga: EmbeddedGenga) {
  const flagged = genga as EmbeddedGenga & { [LISTENING]?: true };
  if (flagged[LISTENING]) return;
  flagged[LISTENING] = true;
  genga.events.on('*', (event: GengaEvent) => {
    for (const tag of event.tags) {
      try {
        revalidateTag(tag, { expire: 0 });
      } catch (error) {
        // A scheduled publish runs outside a request, where Next.js refuses `revalidateTag`.
        console.error(`[genga] The cache tag ${tag} was not expired. It expires after maxAge.`, error);
      }
    }
  });
}

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

type RouteHandler = (request: Request) => Promise<Response>;

/**
 * The route handlers of the Genga paths, for `app/admin/[[...path]]/route.ts`,
 * `app/media/[...key]/route.ts` and `app/mcp/route.ts`. They call `genga.handle`, and expire the
 * cache tags of each publish: the publish runs in the request of the admin, where Next.js allows
 * `revalidateTag`.
 */
export function gengaRoute(
  genga: EmbeddedGengaInstance,
): Record<'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS', RouteHandler> {
  const handle: RouteHandler = async (request) => {
    const instance = resolve(genga);
    if (!instance) return NOT_FOUND();
    listenToPublishes(instance);
    return (await instance.handle(request)) ?? NOT_FOUND();
  };
  return { GET: handle, HEAD: handle, POST: handle, PUT: handle, PATCH: handle, DELETE: handle, OPTIONS: handle };
}

export type EmbeddedSourceOptions = {
  /** Seconds before a cached read expires without a publish event. Default: one hour. */
  maxAge?: number;
};

/** The source of embedded mode, for `loadPage`, `previewRoute` and `GengaPreviewBridge`. */
export type GengaNextEmbeddedSource = GengaSource & {
  readonly mode: 'embedded';
  /** The admin is on the origin of the site. */
  readonly adminOrigin: null;
  /** The Genga instance. It throws when the instance is off. */
  genga(): EmbeddedGenga;
};

type CachedRoute = {
  kind: GengaRouteResult['kind'];
  doc?: Extract<GengaRouteResult, { kind: 'document' }>['doc'];
  location?: string;
  cache: GengaRouteResult['cache'];
  headers: [string, string][];
};

const PUBLISHED: PreviewInput = { documentId: '' };

/** A read that found nothing. It leaves `unstable_cache` by a throw, so nothing is stored. */
class Missing {
  constructor(readonly value: unknown) {}
}

/**
 * The embedded Genga as a source of Next.js. Published reads go to the Data Cache of Next.js
 * with the Genga cache tags, so `revalidateTag` after a publish clears the pages that read them.
 * Preview reads are never cached.
 */
export function createEmbeddedSource(
  genga: EmbeddedGengaInstance,
  options: EmbeddedSourceOptions = {},
): GengaNextEmbeddedSource {
  const { maxAge = DEFAULT_MAX_AGE_SECONDS } = options;
  if (!Number.isInteger(maxAge) || maxAge < 1) throw new Error('Genga: maxAge must be a positive number of seconds.');
  const instance = () => {
    const embedded = required(genga);
    listenToPublishes(embedded);
    return embedded;
  };

  function cached<T>(key: string[], tags: string[], read: () => Promise<T>): Promise<T> {
    return unstable_cache(read, ['genga', ...key], { tags, revalidate: maxAge })();
  }

  /**
   * Like `cached`, but a missing document is not stored: as with the remote source, a random slug
   * leaves no entry in the Data Cache. `unstable_cache` stores nothing when the read throws.
   */
  async function cachedUnlessMissing<T>(
    key: string[],
    tags: string[],
    read: () => Promise<T>,
    isMissing: (value: T) => boolean,
  ): Promise<T> {
    try {
      return await cached(key, tags, async () => {
        const value = await read();
        if (isMissing(value)) throw new Missing(value);
        return value;
      });
    } catch (error) {
      if (error instanceof Missing) return error.value as T;
      throw error;
    }
  }

  async function publishedRoute<T>(collection: string, slug: string): Promise<GengaRouteResult<T>> {
    const stored = await cachedUnlessMissing<CachedRoute>(
      ['route', collection, slug],
      tagsFor(collection, slug),
      async () => {
        const result = await instance().resolveRoute(PUBLISHED, collection, slug);
        return {
          kind: result.kind,
          doc: result.kind === 'document' ? result.doc : undefined,
          location: result.kind === 'redirect' ? result.location : undefined,
          cache: result.cache,
          headers: [...result.headers],
        };
      },
      (route) => route.kind === 'not-found',
    );
    const headers = new Headers(stored.headers);
    if (stored.kind === 'document') {
      return { kind: 'document', doc: stored.doc as never, preview: false, cache: stored.cache, headers };
    }
    if (stored.kind === 'redirect') {
      return { kind: 'redirect', location: stored.location as string, status: 301, cache: stored.cache, headers };
    }
    return { kind: 'not-found', cache: stored.cache, headers };
  }

  return {
    mode: 'embedded',
    adminOrigin: null,
    genga: instance,
    getDocument: async <T>(collection: string, slug: string) =>
      cachedUnlessMissing(
        ['document', collection, slug],
        tagsFor(collection, slug),
        () => instance().getDocument<T>(collection, slug),
        (doc) => doc === null,
      ),
    listDocuments: async <T>(collection: string, query: ListQuery = {}) =>
      cached(['list', collection, JSON.stringify(query)], tagsFor(collection), () =>
        instance().listDocuments<T>(collection, query),
      ),
    async resolveRoute<T>(request: Request | PreviewInput, collection: string, slug: string) {
      const isPreview =
        request instanceof Request ? new URL(request.url).searchParams.has(PREVIEW_PARAM) : Boolean(request.documentId);
      if (isPreview) return instance().resolveRoute<T>(request, collection, slug);
      return publishedRoute<T>(collection, slug);
    },
    getDraft: async (documentId, token) => instance().getDraft(documentId, token),
    sitemap: async () => cached(['sitemap'], ['genga'], () => instance().sitemap()),
    getGlobal: async <T>(name: string) =>
      cachedUnlessMissing(
        ['global', name],
        globalTagsFor(name),
        () => instance().getGlobal<T>(name),
        (global) => global === null,
      ),
    tagsFor,
  };
}
