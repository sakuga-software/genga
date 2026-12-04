import type { GengaEvent, GengaSource } from 'genga/remote';
import { useRuntimeConfig } from '#imports';
import provided from '#genga-source';
import { cachedSource, createTagCache, type TagCache } from './tag-cache';

/** The part of an embedded `createGenga()` instance that the module uses. */
export type EmbeddedGenga = GengaSource & {
  handle(request: Request, context?: { peerAddress?: string }): Promise<Response | null>;
  events: { on(type: '*', listener: (event: GengaEvent) => void): () => void };
};

export type ServerSource = ReturnType<typeof cachedSource> | GengaSource;

type State = { source: ServerSource; cache: TagCache | null; embedded: EmbeddedGenga | null };

let state: Promise<State> | null = null;

function isEmbedded(source: GengaSource): source is EmbeddedGenga {
  return source.mode === 'embedded' && typeof (source as EmbeddedGenga).handle === 'function';
}

/**
 * The source of the `source` module of the site. A remote source gets the tag cache of the
 * module. An embedded source keeps the cache of the core.
 */
export function useGengaServer(): Promise<State> {
  state ??= Promise.resolve(provided).then((source) => {
    if (isEmbedded(source)) return { source, cache: null, embedded: source };
    const cache = createTagCache({ maxAge: useRuntimeConfig().genga.maxAge });
    return { source: cachedSource(source, cache), cache, embedded: null };
  });
  return state;
}

/**
 * The content source in a server route of the site, for the reads that `useGengaPage` does not
 * do: lists, a sitemap. In remote mode its published reads go through the tag cache.
 */
export async function useGengaSource(): Promise<GengaSource> {
  return (await useGengaServer()).source;
}
