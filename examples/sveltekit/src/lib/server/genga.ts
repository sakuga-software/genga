import { createRemoteSource } from '@genga-cms/sveltekit';
import type { GengaSource } from 'genga/remote';
import config from '../../../genga.config.mjs';

/**
 * Embedded mode when DATABASE_URL is set and GENGA_URL is empty: Genga runs in this server, with
 * its admin at /admin. Else remote mode. The build loads this module too, without either.
 */
async function connect(): Promise<GengaSource> {
  const databaseUrl = process.env.DATABASE_URL;
  if (process.env.GENGA_URL || !databaseUrl) {
    return createRemoteSource({ url: process.env.GENGA_URL || 'http://localhost:3000', schema: config });
  }
  const { createGenga } = await import('genga/server');
  const genga = createGenga(config, {
    databaseUrl,
    siteUrl: process.env.GENGA_SITE_URL ?? 'http://localhost:3400',
    mediaDir: process.env.GENGA_MEDIA_DIR ?? './data/media',
  });
  await genga.ready();
  return genga;
}

export const genga = await connect();
