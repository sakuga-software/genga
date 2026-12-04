import { verifyWebhook, WebhookVerificationError, type GengaEvent } from 'genga/remote';
import { readText } from './body';
import type { TagCache } from './tag-cache';

/** A Genga event is a small JSON object. A larger body is not one. */
const MAX_BODY_BYTES = 64 * 1024;
const REMEMBERED_IDS = 1000;

/**
 * Checks a publish webhook, purges the tags of the event from `cache`, then calls `onEvent`
 * for a new event. Returns the status of the answer.
 */
export function createWebhookReceiver(handled = new Set<string>()) {
  return async function receive(
    request: Request,
    secret: string | undefined,
    cache: Pick<TagCache, 'purge'> | null,
    onEvent?: (event: GengaEvent) => void | Promise<void>,
  ): Promise<number> {
    if (!secret) {
      console.error('[genga] The webhook route has no secret. Set GENGA_WEBHOOK_SECRET.');
      return 500;
    }
    const body = await readText(request, MAX_BODY_BYTES);
    if (body === null) return 413;
    let event: GengaEvent;
    try {
      event = await verifyWebhook(new Request(request.url, { method: 'POST', headers: request.headers, body }), secret);
    } catch (error) {
      if (error instanceof WebhookVerificationError) return 401;
      // The core throws a plain error for a secret of a bad format. The message names the format, never the value.
      if (error instanceof Error && error.message.startsWith('Genga: a webhook secret')) {
        console.error(`[genga] GENGA_WEBHOOK_SECRET is not valid. ${error.message.slice('Genga: '.length)}`);
        return 500;
      }
      throw error;
    }
    // Delivery is at least once: a retry of a handled event changes nothing.
    if (handled.has(event.id)) return 204;
    // The id goes in before the `await`: a concurrent retry of the same event changes nothing.
    handled.add(event.id);
    if (handled.size > REMEMBERED_IDS) handled.delete(handled.values().next().value as string);
    cache?.purge(event.tags);
    try {
      await onEvent?.(event);
    } catch (error) {
      handled.delete(event.id);
      throw error;
    }
    return 204;
  };
}
