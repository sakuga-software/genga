---
'@genga-cms/next': minor
---

pr: 55

Embedded mode of `@genga-cms/next` (GNG-28): Genga runs inside the Next.js server. `withGenga(nextConfig)` (from `@genga-cms/next/config`), `gengaRoute(genga)` for the admin, media and MCP route handlers, `gengaInstance(create)` for one instance per process, and `createEmbeddedSource(genga)`: published reads in the Data Cache with the Genga cache tags, and a `revalidateTag` at each publish. The preview uses the admin session of the same origin: the `genga-preview` cookie holds the document id only. `examples/next` runs in both modes (`GENGA_URL` chooses remote mode), and its end-to-end tests run in both modes in CI (`E2E_MODE`).
