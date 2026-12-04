import { createRemoteSource, type GengaHandler } from '@genga-cms/astro';
import type { GengaSource } from 'genga/remote';
import config from '../../genga.config.mjs';

type Site = { source: GengaSource; adminOrigin: string | undefined; embedded: GengaHandler | null };

/** Remote mode when GENGA_URL is set. Else embedded mode: Genga runs in this server. */
async function connect(): Promise<Site> {
  if (process.env.GENGA_URL) {
    const source = createRemoteSource({ url: process.env.GENGA_URL, schema: config });
    return { source, adminOrigin: source.adminOrigin, embedded: null };
  }
  const { createGenga } = await import('genga/server');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set GENGA_URL (remote mode) or DATABASE_URL (embedded mode).');
  // One instance per process: the dev server can load this module again.
  const global = globalThis as { genga?: ReturnType<typeof createGenga> };
  global.genga ??= createGenga(config, {
    databaseUrl,
    siteUrl: process.env.GENGA_SITE_URL ?? 'http://localhost:3200',
    mediaDir: process.env.GENGA_MEDIA_DIR ?? './data/media',
  });
  await global.genga.ready();
  return { source: global.genga, adminOrigin: undefined, embedded: global.genga };
}

export const { source: genga, adminOrigin, embedded } = await connect();
