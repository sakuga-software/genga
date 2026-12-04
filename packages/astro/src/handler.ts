import type { GengaEvent } from 'genga/remote';
import type { APIContext } from 'astro';

/** The part of an embedded `createGenga()` instance that the endpoint uses. */
export type GengaHandler = {
  handle(request: Request, context?: { peerAddress?: string }): Promise<Response | null>;
  events?: { on(type: '*', listener: (event: GengaEvent) => void): () => void };
};

const pendingTags = new WeakMap<GengaHandler, Set<string>>();

/** The tags of the events of this instance, from the first call on. */
function pendingOf(genga: GengaHandler): Set<string> {
  let pending = pendingTags.get(genga);
  if (!pending) {
    const tags = new Set<string>();
    pending = tags;
    pendingTags.set(genga, tags);
    genga.events?.on('*', (event) => {
      for (const tag of event.tags) tags.add(tag);
    });
  }
  return pending;
}

/**
 * The endpoint of the Genga paths in embedded mode, for `src/pages/admin/[...path].ts` and
 * `src/pages/media/[...path].ts`: the admin app, the admin API and the media files.
 *
 * After a request that publishes, it purges the cache tags of the events from the route cache.
 * A scheduled publish has no request: its tags are purged at the next request of the admin.
 */
export function gengaEndpoint(genga: GengaHandler) {
  return async function ALL({
    request,
    clientAddress,
    cache,
  }: Pick<APIContext, 'request' | 'clientAddress' | 'cache'>): Promise<Response> {
    const pending = pendingOf(genga);
    const response =
      (await genga.handle(request, { peerAddress: clientAddress })) ?? new Response(null, { status: 404 });
    if (pending.size && cache.enabled) {
      const tags = [...pending];
      try {
        await cache.invalidate({ tags });
        for (const tag of tags) pending.delete(tag);
      } catch (error) {
        // The publish succeeded: keep its answer, and try the tags again at the next admin request.
        console.error('[genga] The purge of the route cache failed.', error);
      }
    }
    return response;
  };
}
