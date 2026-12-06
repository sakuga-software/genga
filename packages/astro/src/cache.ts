import type { APIContext } from 'astro';

/** Cached pages expire after this time, also when no webhook arrives. */
export const DEFAULT_MAX_AGE_SECONDS = 60 * 60;

export type CacheOptions = {
  /** Seconds before a cached page expires without a webhook. Default: one hour. */
  maxAge?: number;
};

type CacheContext = Pick<APIContext, 'cache'>;

function checkMaxAge(maxAge: number) {
  if (!Number.isInteger(maxAge) || maxAge < 1) throw new Error('Genga: maxAge must be a positive number of seconds.');
}

/**
 * Puts the response in the route cache of Astro with Genga cache tags. A publish webhook
 * purges these tags. It does nothing when the site has no cache provider, and in `astro dev`.
 */
export function cacheTags(
  context: CacheContext,
  tags: readonly string[],
  { maxAge = DEFAULT_MAX_AGE_SECONDS }: CacheOptions = {},
) {
  checkMaxAge(maxAge);
  if (context.cache.enabled) context.cache.set({ maxAge, tags: [...tags] });
}

/** Keeps the response out of the route cache: a preview is never shared. */
export function noCache(context: CacheContext) {
  if (context.cache.enabled) context.cache.set(false);
}
