# Genga example: Astro 7

A site in on-demand rendering that reads a Genga server (remote mode), or runs Genga in the Astro
server (embedded mode, when `GENGA_URL` is empty): two collections (`pages` at `/:slug`, `posts` at
`/blog/:slug`) and four `.astro` blocks. The route cache keeps each page until a publish.

```sh
pnpm build
# The Genga server (apps/server), with the config of this site:
GENGA_CONFIG=$PWD/examples/astro/genga.config.mjs GENGA_SITE_URL=http://localhost:3200 \
GENGA_PREVIEW_ORIGINS=http://localhost:3200 GENGA_SECRET="$(openssl rand -base64 48)" \
GENGA_WEBHOOKS='[{"url":"http://localhost:3200/api/genga/webhook","secret":"whsec_…"}]' \
GENGA_MEDIA_DIR=/tmp/genga-media DATABASE_URL=postgres://genga:genga@localhost:54329/genga \
  node apps/server/dist/server.mjs
# The site, with the same webhook secret:
GENGA_URL=http://localhost:3000 GENGA_WEBHOOK_SECRET=whsec_… PORT=3200 pnpm --filter genga-example-astro start
```

| File                          | Role                                                      |
| ----------------------------- | --------------------------------------------------------- |
| `genga.config.mjs`            | collections and blocks, for the site and the server       |
| `src/lib/genga.ts`            | the remote source, or Genga in the site (embedded mode)   |
| `src/blocks/*`                | the components of the blocks                              |
| `src/pages/blog/[slug].astro` | a post, cached by tag, with the preview                   |
| `src/pages/api/genga/*`       | the webhook receiver                                      |
| `src/pages/{admin,media}/*`   | the admin and the media, in embedded mode                 |
| `e2e/*`                       | Playwright tests against a Genga server (`pnpm test:e2e`) |
