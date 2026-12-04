# Genga example: Nuxt 4

A Nuxt site that reads a Genga server (remote mode), or runs Genga in the Nuxt server (embedded
mode, when `GENGA_URL` is empty): two collections (`pages` at `/:slug`, `posts` at
`/blog/:slug`) and four Vue blocks, which follow each keystroke in the preview.

```sh
pnpm build
# The Genga server (apps/server), with the config of this site:
GENGA_CONFIG=$PWD/examples/nuxt/genga.config.mjs GENGA_SITE_URL=http://localhost:3300 \
GENGA_PREVIEW_ORIGINS=http://localhost:3300 GENGA_SECRET="$(openssl rand -base64 48)" \
GENGA_WEBHOOKS='[{"url":"http://localhost:3300/api/genga/webhook","secret":"whsec_…"}]' \
GENGA_MEDIA_DIR=/tmp/genga-media DATABASE_URL=postgres://genga:genga@localhost:54329/genga \
  node apps/server/dist/server.mjs
# The site, with the same webhook secret:
GENGA_URL=http://localhost:3000 NUXT_GENGA_WEBHOOK_SECRET=whsec_… PORT=3300 pnpm --filter genga-example-nuxt start
```

| File                        | Role                                                      |
| --------------------------- | --------------------------------------------------------- |
| `genga.config.mjs`          | collections and blocks, for the site and the server       |
| `nuxt.config.ts`            | the module, its collections and its embedded paths        |
| `server/genga.ts`           | the remote source, or Genga in the site (embedded mode)   |
| `server/api/home.get.ts`    | the lists of the home page, through the cached source     |
| `app/blocks/*`              | the components of the blocks                              |
| `app/pages/blog/[slug].vue` | a post, with the live preview                             |
| `e2e/*`                     | Playwright tests against a Genga server (`pnpm test:e2e`) |
