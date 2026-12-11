# @genga-cms/next

## 0.5.0

### Minor Changes

- [#55](https://github.com/sakuga-software/genga/pull/55) [`840b747`](https://github.com/sakuga-software/genga/commit/840b747f794727866dda286473b7b40e686f58c0) - Embedded mode of `@genga-cms/next` (GNG-28): Genga runs inside the Next.js server. `withGenga(nextConfig)` (from `@genga-cms/next/config`), `gengaRoute(genga)` for the admin, media and MCP route handlers, `gengaInstance(create)` for one instance per process, and `createEmbeddedSource(genga)`: published reads in the Data Cache with the Genga cache tags, and a `revalidateTag` at each publish. The preview uses the admin session of the same origin: the `genga-preview` cookie holds the document id only. `examples/next` runs in both modes (`GENGA_URL` chooses remote mode), and its end-to-end tests run in both modes in CI (`E2E_MODE`).

### Patch Changes

- Updated dependencies [[`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`d006f62`](https://github.com/sakuga-software/genga/commit/d006f62c794030863c4b83fca9979ef4dad1b32b), [`de275b4`](https://github.com/sakuga-software/genga/commit/de275b4947a4ab6972605ff75f619cf595c4b1b5), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`25f7054`](https://github.com/sakuga-software/genga/commit/25f70540e0bff40075656e5daec40950f340cc76), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`09dc1e1`](https://github.com/sakuga-software/genga/commit/09dc1e113bf88a65e0da7b3c1f8eed6866778ea7), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`68bb8ba`](https://github.com/sakuga-software/genga/commit/68bb8bad7c072672af578c3fd3841dab7d3dd6c7)]:
  - genga@0.5.0
