import 'server-only';
import { createEmbeddedSource, createRemoteSource, gengaInstance } from '@genga-cms/next';
import { createGenga } from 'genga/server';
import config from '@/genga.config.mjs';

/**
 * Embedded mode: Genga runs inside this Next.js server, on the database of DATABASE_URL. Null in
 * remote mode (GENGA_URL), or without a database: the admin routes then answer 404.
 */
export const embeddedGenga = gengaInstance(() => {
  const databaseUrl = process.env.DATABASE_URL;
  if (process.env.GENGA_URL || !databaseUrl) return null;
  return createGenga(config, {
    databaseUrl,
    siteUrl: process.env.GENGA_SITE_URL ?? 'http://localhost:3100',
    mediaDir: process.env.GENGA_MEDIA_DIR ?? './data/media',
  });
});

/** Remote mode when GENGA_URL is set: the site reads a Genga server over its public API. */
export const genga = process.env.GENGA_URL
  ? createRemoteSource({ url: process.env.GENGA_URL, schema: config })
  : createEmbeddedSource(embeddedGenga);
