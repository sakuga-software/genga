# Genga example: SvelteKit 3

A SvelteKit site that reads a Genga server (remote mode), or runs Genga in the SvelteKit server
(embedded mode, when `GENGA_URL` is empty): two collections (`pages` at `/:slug`, `posts` at
`/blog/:slug`) and four Svelte blocks, which follow each keystroke in the preview.

```sh
pnpm build
# The Genga server (apps/server), with the config of this site:
GENGA_CONFIG=$PWD/examples/sveltekit/genga.config.mjs GENGA_SITE_URL=http://localhost:3400 \
GENGA_PREVIEW_ORIGINS=http://localhost:3400 GENGA_SECRET="$(openssl rand -base64 48)" \
GENGA_WEBHOOKS='[{"url":"http://localhost:3400/api/genga/webhook","secret":"whsec_…"}]' \
GENGA_MEDIA_DIR=/tmp/genga-media DATABASE_URL=postgres://genga:genga@localhost:54329/genga \
  node apps/server/dist/server.mjs
# The site, with the same webhook secret:
GENGA_URL=http://localhost:3000 GENGA_WEBHOOK_SECRET=whsec_… PORT=3400 ORIGIN=http://localhost:3400 \
  pnpm --filter genga-example-sveltekit start
```

| File                                  | Role                                                      |
| ------------------------------------- | --------------------------------------------------------- |
| `genga.config.mjs`                    | collections and blocks, for the site and the server       |
| `src/lib/server/genga.ts`             | the remote source, or Genga in the site (embedded mode)   |
| `src/hooks.server.ts`                 | the webhook, and the admin in embedded mode               |
| `src/lib/blocks/*`                    | the components of the blocks                              |
| `src/routes/blog/[slug]/+page.svelte` | a post, with the live preview                             |
| `e2e/*`                               | Playwright tests against a Genga server (`pnpm test:e2e`) |
