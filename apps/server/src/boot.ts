import { createGenga, s3StorageAdapter, type Genga } from 'genga/server';
import { loadConfigFile } from './config-file';
import { readSettings, SettingsError, type Settings } from './settings';

export type GengaServer = {
  settings: Settings;
  genga: Genga;
};

function startGenga(...args: Parameters<typeof createGenga>): Genga {
  try {
    return createGenga(...args);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Genga: ')) {
      throw new SettingsError([error.message.slice('Genga: '.length)]);
    }
    throw error;
  }
}

/**
 * Reads the settings and the config, then starts Genga. It throws a `SettingsError` or a
 * `ConfigError` that lists every problem.
 */
export async function boot(env: NodeJS.ProcessEnv = process.env): Promise<GengaServer> {
  const settings = readSettings(env);
  const config = await loadConfigFile(settings.configPath);
  const genga = startGenga(config, {
    databaseUrl: settings.databaseUrl,
    siteUrl: settings.publicUrl,
    adminPath: settings.adminPath,
    siteLink: settings.siteUrl,
    allowedOrigins: settings.allowedOrigins,
    previewOrigins: settings.previewOrigins,
    previewSecret: settings.secret,
    mediaDir: settings.mediaDir,
    storage: settings.s3 ? s3StorageAdapter(settings.s3) : undefined,
    mediaResourcePolicy: 'cross-origin',
    adminEmail: settings.adminEmail,
    secureCookies: settings.publicUrl.startsWith('https:'),
    // The listener gives the socket address to Genga, which counts it as one more proxy.
    trustedProxies: settings.trustedProxies,
    publicApi: { corsOrigins: settings.corsOrigins, rateLimit: settings.rateLimit },
    mcp: settings.mcp.enabled
      ? {
          path: settings.mcp.path,
          oauth: settings.mcp.oauth ? {} : false,
          ...(settings.mcp.uploadPorts && { uploadPorts: settings.mcp.uploadPorts }),
        }
      : false,
  });
  genga.ready().catch((error) => console.error('[genga] Start failed:', error));
  return { settings, genga };
}
