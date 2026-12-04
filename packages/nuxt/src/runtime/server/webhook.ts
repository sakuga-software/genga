import { defineEventHandler, toWebRequest, useNitroApp, useRuntimeConfig } from '#imports';
import { useGengaServer } from './source';
import { createWebhookReceiver } from './webhook-receiver';

const receive = createWebhookReceiver();

/**
 * The receiver of the publish webhooks. It checks the Standard Webhooks signature, then purges
 * each cache tag of the event. The Nitro hook `genga:event` gets each new event.
 * A bad signature gets 401, and the route logs nothing of the body.
 */
export default defineEventHandler(async (event) => {
  const { cache } = await useGengaServer();
  // `NUXT_GENGA_WEBHOOK_SECRET` fills the runtime config on every preset; `process.env` exists on Node only.
  const secret =
    useRuntimeConfig().genga.webhookSecret ||
    (typeof process === 'undefined' ? undefined : process.env.GENGA_WEBHOOK_SECRET);
  const status = await receive(toWebRequest(event), secret, cache, (gengaEvent) =>
    useNitroApp().hooks.callHook('genga:event', gengaEvent),
  );
  return new Response(null, { status });
});
