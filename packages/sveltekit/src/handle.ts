import type { Handle } from '@sveltejs/kit/hooks';
import type { GengaEvent, GengaSource } from 'genga/remote';
import { isCachedSource } from './source';
import { createWebhookReceiver } from './webhook-receiver';

/** The part of an embedded `createGenga()` instance that the hook uses. */
type EmbeddedGenga = GengaSource & {
  handle(request: Request, context?: { peerAddress?: string }): Promise<Response | null>;
};

export type GengaHandleOptions = {
  /** The path of the publish webhook, or false. Default: `/api/genga/webhook`. */
  webhookPath?: string | false;
  /** The secret of the webhook on the Genga server. Default: `GENGA_WEBHOOK_SECRET`. */
  webhookSecret?: string;
  /** Called after the purge of each new event: purge a CDN, or start a build of a static site. */
  onEvent?: (event: GengaEvent) => void | Promise<void>;
};

function isEmbedded(source: GengaSource): source is EmbeddedGenga {
  return typeof (source as Partial<EmbeddedGenga>).handle === 'function';
}

/**
 * The `handle` hook of Genga, first in `sequence`.
 *
 * - The publish webhook: it checks the Standard Webhooks signature, then purges the cache tags
 *   of the event from the remote source. A bad signature gets 401.
 * - Embedded mode (`createGenga()`): `genga.handle` serves the admin app, the admin API and the
 *   media files. Other paths go to the routes of the site.
 */
export function gengaHandle(source: GengaSource, options: GengaHandleOptions = {}): Handle {
  const { webhookPath = '/api/genga/webhook', onEvent } = options;
  const receive = createWebhookReceiver();
  return async ({ event, resolve }) => {
    if (webhookPath && event.url.pathname === webhookPath && event.request.method === 'POST') {
      const secret = options.webhookSecret ?? process.env.GENGA_WEBHOOK_SECRET;
      try {
        const status = await receive(event.request, secret, isCachedSource(source) ? source : null, onEvent);
        return new Response(null, { status });
      } catch (error) {
        // The Genga server sends the event again after a 500.
        console.error('[genga] The publish webhook failed.', error);
        return new Response(null, { status: 500 });
      }
    }
    if (isEmbedded(source)) {
      const response = await source.handle(event.request, { peerAddress: event.getClientAddress() });
      if (response) return response;
    }
    return resolve(event);
  };
}
