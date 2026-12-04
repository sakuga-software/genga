import { cpSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { GengaEvent } from 'genga/remote';
import type { NitroConfig } from 'nitropack';
import {
  addComponent,
  addImports,
  addServerHandler,
  addServerImports,
  createResolver,
  defineNuxtModule,
  resolveAlias,
} from '@nuxt/kit';

export type ModuleOptions = {
  /**
   * The server module whose default export is the content source: `createRemoteSource()` of
   * `@genga-cms/nuxt/remote` (remote mode) or `createGenga()` of `genga/server` (embedded mode).
   * Default: `~~/server/genga`.
   */
  source: string;
  /** The collections that `useGengaPage` can read. The page route refuses the others. */
  collections: string[];
  /** The route of `useGengaPage`. Default: `/api/_genga/page`. */
  pageRoute: string;
  /** The route of the publish webhook, or false. Default: `/api/genga/webhook`. */
  webhookRoute: string | false;
  /**
   * Embedded mode: the paths that `genga.handle` serves (the admin app, the admin API and the
   * media files). Use the `adminPath` and `mediaPath` of `createGenga`. Default: none.
   */
  handlePaths: string[];
  /** Seconds before a cached remote read expires without a webhook. Default: one hour. */
  maxAge: number;
};

declare module 'nitropack' {
  interface NitroRuntimeHooks {
    /** A new publish event, after the webhook purged its cache tags: purge a CDN, or start a build. */
    'genga:event': (event: GengaEvent) => void | Promise<void>;
  }
}

/** The directory of the prebuilt admin app in the `genga` package of the site. */
function adminAppDir(rootDir: string): string {
  const genga = dirname(createRequire(join(rootDir, 'package.json')).resolve('genga/package.json'));
  return join(genga, 'dist/admin-app');
}

export default defineNuxtModule<ModuleOptions>({
  meta: { name: '@genga-cms/nuxt', configKey: 'genga', compatibility: { nuxt: '>=4.2.0' } },
  defaults: {
    source: '~~/server/genga',
    collections: [],
    pageRoute: '/api/_genga/page',
    webhookRoute: '/api/genga/webhook',
    handlePaths: [],
    maxAge: 60 * 60,
  },
  setup(options, nuxt) {
    const { resolve } = createResolver(import.meta.url);
    const runtimeDir = resolve('./runtime');
    const source = resolve(nuxt.options.rootDir, resolveAlias(options.source, nuxt.options.alias));

    nuxt.options.build.transpile.push(runtimeDir);
    nuxt.options.runtimeConfig.genga = {
      webhookSecret: '',
      maxAge: options.maxAge,
      collections: options.collections,
    };
    nuxt.options.runtimeConfig.public.genga = { pageRoute: options.pageRoute };
    nuxt.hook('nitro:config', (config) => {
      const nitro = config as unknown as Pick<NitroConfig, 'alias' | 'externals'>;
      nitro.alias = { ...nitro.alias, '#genga-source': source };
      nitro.externals = {
        ...nitro.externals,
        inline: [...(nitro.externals?.inline ?? []), runtimeDir],
      };
    });

    if (options.handlePaths.length) {
      // `genga.handle` reads the admin app at run time: the trace of the server build does not copy it.
      nuxt.hook('nitro:init', (nitro) => {
        nitro.hooks.hook('compiled', () => {
          const target = join(nitro.options.output.serverDir, 'node_modules/genga');
          if (existsSync(join(target, 'package.json'))) {
            cpSync(adminAppDir(nuxt.options.rootDir), join(target, 'dist/admin-app'), { recursive: true });
          }
        });
      });
    }
    addServerHandler({ route: options.pageRoute, method: 'get', handler: resolve('./runtime/server/page') });
    if (options.webhookRoute) {
      addServerHandler({ route: options.webhookRoute, method: 'post', handler: resolve('./runtime/server/webhook') });
    }
    for (const path of options.handlePaths) {
      const base = path.replace(/\/+$/, '');
      addServerHandler({ route: base, handler: resolve('./runtime/server/handle') });
      addServerHandler({ route: `${base}/**`, handler: resolve('./runtime/server/handle') });
    }

    addServerImports([{ name: 'useGengaSource', from: resolve('./runtime/server/source') }]);
    addImports([
      { name: 'useGengaPage', from: resolve('./runtime/app/use-genga-page') },
      { name: 'defineBlockComponents', from: resolve('./runtime/app/blocks') },
    ]);
    addComponent({ name: 'GengaBlocks', filePath: resolve('./runtime/app/genga-blocks') });
    addComponent({ name: 'GengaRichText', filePath: resolve('./runtime/app/genga-rich-text') });
  },
});
