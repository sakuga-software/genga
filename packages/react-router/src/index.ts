import type { GengaSource, PublicDocument } from 'genga/remote';
import { data, redirect } from 'react-router';

/** What `gengaResourceRoute` needs from a Genga instance: its Fetch handler. */
export type GengaHandlerSource = {
  handle(request: Request): Promise<Response | null>;
};

/** A Genga instance, or a function that gives it. A function can give null when the CMS is off. */
export type GengaInstance<T> = T | (() => T | null | undefined | Promise<T | null | undefined>);

export type GengaResourceRouteOptions = {
  /** The answer when the function of `genga` gives null. Default: a 503. */
  unavailable?: (request: Request) => Response;
};

type RouteArgs = { request: Request };

const NO_STORE = { 'Cache-Control': 'no-store' };

function unavailable(): Response {
  return new Response('Genga is not available.', {
    status: 503,
    headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}

async function resolve<T>(genga: GengaInstance<T>): Promise<T | null> {
  return (typeof genga === 'function' ? await (genga as () => T | null | undefined)() : genga) ?? null;
}

/**
 * The `loader` and the `action` of a splat resource route for the Genga paths: the admin app
 * and its API, the media files, MCP and its OAuth metadata. Mount one route per path:
 *
 * ```ts
 * route('/admin/*', 'routes/genga.ts', { id: 'genga-admin' }),
 * route('/media/*', 'routes/genga.ts', { id: 'genga-media' }),
 * ```
 */
export function gengaResourceRoute(
  genga: GengaInstance<GengaHandlerSource>,
  options: GengaResourceRouteOptions = {},
): { loader: (args: RouteArgs) => Promise<Response>; action: (args: RouteArgs) => Promise<Response> } {
  async function handle({ request }: RouteArgs): Promise<Response> {
    const instance = await resolve(genga);
    if (!instance) return (options.unavailable ?? unavailable)(request);
    return (await instance.handle(request)) ?? new Response('Not found', { status: 404, headers: NO_STORE });
  }
  return { loader: handle, action: handle };
}

/** The loader data of a page: the document, and true in a preview. */
export type PageData<T> = { doc: PublicDocument<T>; preview: boolean };

/**
 * Loads the document of a page in a loader. It returns the document with its cache headers, or
 * throws a 301 to the new path of a renamed slug, or a 404. With `?genga-preview=<id>`, it gives
 * the draft to a signed-in editor (same origin), or for a valid preview token (remote mode).
 *
 * Forward the headers in the route: `export const headers = ({ loaderHeaders }) => loaderHeaders`.
 */
export async function loadPage<T = Record<string, unknown>>(
  genga: Pick<GengaSource, 'resolveRoute'>,
  request: Request,
  collection: string,
  slug: string | undefined,
) {
  if (slug === undefined) throw data(null, { status: 404, statusText: 'Not Found', headers: NO_STORE });
  const result = await genga.resolveRoute<T>(request, collection, slug);
  if (result.kind === 'redirect') throw redirect(result.location, { status: 301, headers: result.headers });
  if (result.kind === 'not-found') throw data(null, { status: 404, statusText: 'Not Found', headers: result.headers });
  const page: PageData<T> = { doc: result.doc, preview: result.preview };
  return data(page, { headers: result.headers });
}

export type { PublicDocument } from 'genga/remote';
