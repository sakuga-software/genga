import { verifyWebhook, WebhookVerificationError, type GengaEvent } from 'genga/remote';
import type { APIContext } from 'astro';
import { readText } from './body';

/** A Genga event is a small JSON object. A larger body is not one. */
const MAX_BODY_BYTES = 64 * 1024;
const REMEMBERED_IDS = 1000;

export type WebhookEndpointOptions = {
  /** The secret of the webhook on the Genga server. Default: `GENGA_WEBHOOK_SECRET`. */
  secret?: string;
  /** Called after the purge of each new event: purge a CDN, or start a build of a static site. */
  onEvent?: (event: GengaEvent) => void | Promise<void>;
};

/**
 * The receiver of the publish webhooks, `src/pages/api/genga/webhook.ts`. It checks the
 * Standard Webhooks signature, then purges each cache tag of the event from the route cache.
 * A bad signature gets 401, and the endpoint logs nothing of the body.
 */
export function webhookEndpoint(options: WebhookEndpointOptions = {}) {
  const handled = new Set<string>();
  const running = new Map<string, Promise<void>>();

  async function handle(event: GengaEvent, cache: APIContext['cache']) {
    if (cache.enabled && event.tags.length) await cache.invalidate({ tags: event.tags });
    await options.onEvent?.(event);
    handled.add(event.id);
    if (handled.size > REMEMBERED_IDS) handled.delete(handled.values().next().value as string);
  }

  return async function POST({ request, cache }: Pick<APIContext, 'request' | 'cache'>): Promise<Response> {
    const secret = options.secret ?? process.env.GENGA_WEBHOOK_SECRET;
    if (!secret) {
      console.error('[genga] The webhook endpoint has no secret. Set GENGA_WEBHOOK_SECRET.');
      return new Response(null, { status: 500 });
    }
    const body = await readText(request, MAX_BODY_BYTES);
    if (body === null) return new Response(null, { status: 413 });
    let event: GengaEvent;
    try {
      event = await verifyWebhook(new Request(request.url, { method: 'POST', headers: request.headers, body }), secret);
    } catch (error) {
      if (error instanceof WebhookVerificationError) return new Response(null, { status: 401 });
      // The core throws a plain error for a secret of a bad format. The message names the format, never the value.
      if (error instanceof Error && error.message.startsWith('Genga: a webhook secret')) {
        console.error(`[genga] GENGA_WEBHOOK_SECRET is not valid. ${error.message.slice('Genga: '.length)}`);
        return new Response(null, { status: 500 });
      }
      throw error;
    }
    // Delivery is at least once: a retry of a handled event changes nothing. A concurrent retry
    // waits for the first delivery and gets its result, so a failed `onEvent` fails both.
    if (handled.has(event.id)) return new Response(null, { status: 204 });
    let work = running.get(event.id);
    if (!work) {
      work = handle(event, cache).finally(() => running.delete(event.id));
      running.set(event.id, work);
    }
    await work;
    return new Response(null, { status: 204 });
  };
}
