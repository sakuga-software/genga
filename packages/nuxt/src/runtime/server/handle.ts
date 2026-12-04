import { createError, defineEventHandler, toWebRequest } from '#imports';
import { useGengaServer } from './source';

/** Embedded mode: the admin app, the admin API and the media files, served by `genga.handle`. */
export default defineEventHandler(async (event) => {
  const { embedded } = await useGengaServer();
  if (!embedded) throw createError({ statusCode: 404 });
  const peerAddress = event.node.req.socket.remoteAddress;
  const response = await embedded.handle(toWebRequest(event), peerAddress ? { peerAddress } : {});
  return response ?? new Response('Not found', { status: 404 });
});
