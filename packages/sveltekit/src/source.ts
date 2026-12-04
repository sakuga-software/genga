import { createRemoteSource as createCoreRemoteSource, type GengaSource, type RemoteSourceOptions } from 'genga/remote';
import { cachedSource, createTagCache, type TagCacheOptions } from './tag-cache';

export type SvelteKitRemoteSourceOptions = RemoteSourceOptions &
  Pick<TagCacheOptions, 'maxAge' | 'maxEntries'> & {
    /**
     * The origin of the Genga admin in the browser, when the site reads the API at another
     * address (for example a private network address). Default: the origin of `url`.
     */
    adminOrigin?: string;
  };

/** A remote source whose published reads stay in memory until a publish webhook purges their tags. */
export type GengaSvelteKitSource = ReturnType<typeof cachedSource> & {
  /** The origin of the Genga server. */
  readonly url: string;
  /** The origin of the Genga admin. The preview bridge accepts messages only from it. */
  readonly adminOrigin: string;
  /** Removes every cached read that has one of `tags`. */
  purge(tags: readonly string[]): void;
};

/**
 * The remote source of `genga/remote`, with an in-memory cache of the published reads, by
 * Genga cache tag. `gengaHandle` purges the tags of each publish webhook.
 */
export function createRemoteSource(options: SvelteKitRemoteSourceOptions): GengaSvelteKitSource {
  const { adminOrigin, maxAge, maxEntries, ...rest } = options;
  const cache = createTagCache({ maxAge, maxEntries });
  const url = new URL(options.url).origin;
  return Object.assign(cachedSource(createCoreRemoteSource(rest), cache), {
    url,
    adminOrigin: adminOrigin ? new URL(adminOrigin).origin : url,
    purge: cache.purge,
  });
}

export function isCachedSource(source: GengaSource): source is GengaSvelteKitSource {
  return typeof (source as Partial<GengaSvelteKitSource>).purge === 'function';
}
