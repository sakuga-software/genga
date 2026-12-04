# Genga example: Next.js 16 (embedded and remote mode)

A site on the App Router with Genga: two collections (`pages` at `/:slug`,
`posts` at `/blog/:slug`) and four blocks. `hero` and `quote` are Client Components, so they
follow each keystroke in the preview; `rich-text` and `image` are Server Components, refreshed
after each autosave.

Embedded mode is the default: Genga runs inside the Next.js server, and the admin is at
`http://localhost:3100/admin`. The server logs a one-time setup link for the first admin.

```sh
pnpm build
DATABASE_URL=postgres://genga:genga@localhost:54329/genga pnpm --filter genga-example-next start
```

Remote mode reads a Genga server. `GENGA_URL` turns it on:

```sh
pnpm build
# The Genga server (apps/server), with the config of this site:
GENGA_CONFIG=$PWD/examples/next/genga.config.mjs GENGA_SITE_URL=http://localhost:3100 \
GENGA_PREVIEW_ORIGINS=http://localhost:3100 GENGA_SECRET="$(openssl rand -base64 48)" \
GENGA_WEBHOOKS='[{"url":"http://localhost:3100/api/genga/webhook","secret":"whsec_…"}]' \
GENGA_MEDIA_DIR=/tmp/genga-media DATABASE_URL=postgres://genga:genga@localhost:54329/genga \
  node apps/server/server.mjs
# The site, with the same webhook secret:
GENGA_URL=http://localhost:3000 GENGA_WEBHOOK_SECRET=whsec_… pnpm --filter genga-example-next start
```

| File                       | Role                                                         |
| -------------------------- | ------------------------------------------------------------ |
| `genga.config.mjs`         | collections and blocks, for the site and the server          |
| `lib/genga.ts`             | the embedded or the remote source, by `GENGA_URL`            |
| `app/admin`, `app/media`   | the Genga routes of embedded mode                            |
| `instrumentation.ts`       | the migrations at start, in embedded mode                    |
| `blocks/*`                 | the components of the blocks                                 |
| `app/blog/[slug]/page.tsx` | a post, static, with the preview                             |
| `app/api/genga/*`          | the preview entry route and the webhook receiver             |
| `e2e/*`                    | Playwright tests in both modes (`E2E_MODE`, `pnpm test:e2e`) |
