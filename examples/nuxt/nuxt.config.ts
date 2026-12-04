export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@genga-cms/nuxt'],
  genga: { source: '~~/server/genga', collections: ['pages', 'posts'], handlePaths: ['/admin', '/media'] },
  css: ['~/assets/site.css'],
  app: { head: { htmlAttrs: { lang: 'en' }, title: 'Genga example' } },
  // Embedded mode: Genga loads its admin app, `postgres` and `sharp` from node_modules at run time.
  nitro: { externals: { external: ['genga'] } },
  devServer: { port: 3300 },
});
