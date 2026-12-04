import { createRemoteSource } from '@genga-cms/nuxt/remote';
import config from '../genga.config.mjs';

/** Remote mode when GENGA_URL is set. Else embedded mode: Genga runs in this server, with its admin at /admin. */
async function connect() {
  if (process.env.GENGA_URL) return createRemoteSource({ url: process.env.GENGA_URL, schema: config });
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set GENGA_URL (remote mode) or DATABASE_URL (embedded mode).');
  const { createGenga } = await import('genga/server');
  const genga = createGenga(config, {
    databaseUrl,
    siteUrl: process.env.GENGA_SITE_URL ?? 'http://localhost:3300',
    mediaDir: process.env.GENGA_MEDIA_DIR ?? './data/media',
  });
  await genga.ready();
  return genga;
}

export default connect();
