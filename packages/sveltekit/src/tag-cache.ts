import {
  globalTagsFor,
  type GengaRouteResult,
  type GengaSource,
  type ListQuery,
  type PreviewInput,
} from 'genga/remote';

/** Cached reads expire after this time, also when no webhook arrives. */
export const DEFAULT_MAX_AGE_SECONDS = 60 * 60;
const DEFAULT_MAX_ENTRIES = 1000;

type Entry = { value: Promise<unknown>; tags: readonly string[]; expiresAt: number };

export type TagCacheOptions = {
  /** Seconds before a cached read expires without a webhook. Default: one hour. */
  maxAge?: number;
  /** The number of reads to keep. The oldest read leaves first. Default: 1000. */
  maxEntries?: number;
  now?: () => number;
};

/** An in-memory cache of reads, purged by cache tag. */
export function createTagCache({
  maxAge = DEFAULT_MAX_AGE_SECONDS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  now = Date.now,
}: TagCacheOptions = {}) {
  if (!Number.isInteger(maxAge) || maxAge < 1) throw new Error('Genga: maxAge must be a positive number of seconds.');
  const entries = new Map<string, Entry>();

  return {
    /** The cached value of `key`, or the value of `load`, kept with `tags`. A failed load is not kept. */
    get<T>(key: string, tags: readonly string[], load: () => Promise<T>): { value: Promise<T>; hit: boolean } {
      const cached = entries.get(key);
      if (cached && cached.expiresAt > now()) return { value: cached.value as Promise<T>, hit: true };
      entries.delete(key);
      const value = load();
      const entry = { value, tags, expiresAt: now() + maxAge * 1000 };
      entries.set(key, entry);
      if (entries.size > maxEntries) entries.delete(entries.keys().next().value as string);
      value.catch(() => {
        if (entries.get(key) === entry) entries.delete(key);
      });
      return { value, hit: false };
    },

    /** Removes every read that has one of `tags`. */
    purge(tags: readonly string[]) {
      const purged = new Set(tags);
      for (const [key, entry] of entries) {
        if (entry.tags.some((tag) => purged.has(tag))) entries.delete(key);
      }
    },

    get size() {
      return entries.size;
    },
  };
}

export type TagCache = ReturnType<typeof createTagCache>;

/** The answer of a cached read, and whether it came from the cache. */
export type CachedRouteResult<T> = { result: GengaRouteResult<T>; hit: boolean };

function isPreview(input: Request | PreviewInput): boolean {
  if (input instanceof Request) return new URL(input.url).searchParams.has('genga-preview');
  return Boolean(input.documentId);
}

/**
 * A remote source whose published reads stay in `cache` with their Genga cache tags. Preview
 * reads and drafts are never cached. The publish webhook purges the tags.
 */
export function cachedSource(source: GengaSource, cache: TagCache) {
  return {
    ...source,
    getDocument<T>(collection: string, slug: string) {
      const key = JSON.stringify(['getDocument', collection, slug]);
      return cache.get(key, source.tagsFor(collection, slug), () => source.getDocument<T>(collection, slug)).value;
    },
    listDocuments<T>(collection: string, query: ListQuery = {}) {
      const key = JSON.stringify(['listDocuments', collection, query]);
      return cache.get(key, source.tagsFor(collection), () => source.listDocuments<T>(collection, query)).value;
    },
    sitemap() {
      return cache.get(JSON.stringify(['sitemap']), ['genga'], () => source.sitemap()).value;
    },
    getGlobal<T>(name: string) {
      const key = JSON.stringify(['getGlobal', name]);
      return cache.get(key, globalTagsFor(name), () => source.getGlobal<T>(name)).value;
    },
    async resolveRoute<T>(input: Request | PreviewInput, collection: string, slug: string) {
      return (await this.resolveCached<T>(input, collection, slug)).result;
    },
    /** `resolveRoute`, and whether the published answer came from the cache. */
    async resolveCached<T>(
      input: Request | PreviewInput,
      collection: string,
      slug: string,
    ): Promise<CachedRouteResult<T>> {
      if (isPreview(input)) return { result: await source.resolveRoute<T>(input, collection, slug), hit: false };
      const key = JSON.stringify(['resolveRoute', collection, slug]);
      const published: PreviewInput = { documentId: '' };
      // The tags of a redirect hold the new slug too: keep the tags of the old slug and of the collection.
      const { value, hit } = cache.get(key, source.tagsFor(collection, slug), () =>
        source.resolveRoute<T>(published, collection, slug),
      );
      return { result: await value, hit };
    },
  };
}
