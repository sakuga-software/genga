# @genga-cms/next

## 0.6.0

### Minor Changes

- [#88](https://github.com/sakuga-software/genga/pull/88) [`06ee6ca`](https://github.com/sakuga-software/genga/commit/06ee6ca7c3199984fa6059fdbb5355a5a9b96c4d) - Add globals: single documents without a slug or a URL, for the settings of a site. Declare them in `globals` of the config, edit them under **Site** in the admin, and read them with `getGlobal(name)` in both modes or with `GET /api/v1/globals/{name}`. A publish gives a `global.published` event with the tag `genga:g:<name>`; `globalTagsFor(name)` gives the tags of the read. Events now have a `global` field, `null` for document and media events.

### Patch Changes

- [#87](https://github.com/sakuga-software/genga/pull/87) [`e04ce17`](https://github.com/sakuga-software/genga/commit/e04ce17cf5ed74b129b26b4be7a0048f771c903a) - The README and the description on npm match Genga 0.5 (GNG-51): `react-router` is an optional peer dependency, `genga/admin` and `genga/admin.css` are deprecated, and Genga runs in React Router, Next.js and Node apps, or as a headless server. The README of `@genga-cms/next` says that `onEvent` must be idempotent: `webhookRoute` remembers the handled ids in one instance only.
- Updated dependencies [[`cd78365`](https://github.com/sakuga-software/genga/commit/cd7836594ba09652b6a1a73a5ba4677c433ceca0), [`e04ce17`](https://github.com/sakuga-software/genga/commit/e04ce17cf5ed74b129b26b4be7a0048f771c903a), [`82aa0a0`](https://github.com/sakuga-software/genga/commit/82aa0a05f32e5f5af4545de10a9d7ced93c2e170), [`06ee6ca`](https://github.com/sakuga-software/genga/commit/06ee6ca7c3199984fa6059fdbb5355a5a9b96c4d), [`b775e3e`](https://github.com/sakuga-software/genga/commit/b775e3e1f87a62f839a630c984b3d18a94db0943), [`1ec85e1`](https://github.com/sakuga-software/genga/commit/1ec85e19be4cbc88d8461e49ec69929af61f2848), [`38cbd81`](https://github.com/sakuga-software/genga/commit/38cbd81acacac7eaa44be7dd067e1a2c437acd32), [`4e3d9a3`](https://github.com/sakuga-software/genga/commit/4e3d9a3e9b6e4f6dc4d991f55f6de7fef8cafdf5), [`666b246`](https://github.com/sakuga-software/genga/commit/666b246ab4d30c864e6b2a5102fc8fe4da9b0eb0), [`361c779`](https://github.com/sakuga-software/genga/commit/361c77947a94fda9552c93b2f1863b154b93dd93), [`991edc8`](https://github.com/sakuga-software/genga/commit/991edc803536530957d9bd85ead7ab020d4240f4)]:
  - genga@0.6.0

## 0.5.0

### Minor Changes

- [#55](https://github.com/sakuga-software/genga/pull/55) [`840b747`](https://github.com/sakuga-software/genga/commit/840b747f794727866dda286473b7b40e686f58c0) - Embedded mode of `@genga-cms/next` (GNG-28): Genga runs inside the Next.js server. `withGenga(nextConfig)` (from `@genga-cms/next/config`), `gengaRoute(genga)` for the admin, media and MCP route handlers, `gengaInstance(create)` for one instance per process, and `createEmbeddedSource(genga)`: published reads in the Data Cache with the Genga cache tags, and a `revalidateTag` at each publish. The preview uses the admin session of the same origin: the `genga-preview` cookie holds the document id only. `examples/next` runs in both modes (`GENGA_URL` chooses remote mode), and its end-to-end tests run in both modes in CI (`E2E_MODE`).

### Patch Changes

- Updated dependencies [[`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`d006f62`](https://github.com/sakuga-software/genga/commit/d006f62c794030863c4b83fca9979ef4dad1b32b), [`12dc3e4`](https://github.com/sakuga-software/genga/commit/12dc3e422199fadfba1140645d1122b6a472ddaf), [`de275b4`](https://github.com/sakuga-software/genga/commit/de275b4947a4ab6972605ff75f619cf595c4b1b5), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`cb4a9e5`](https://github.com/sakuga-software/genga/commit/cb4a9e5c406176814e2cfb53ded0a180ab377587), [`25f7054`](https://github.com/sakuga-software/genga/commit/25f70540e0bff40075656e5daec40950f340cc76), [`3b19f5c`](https://github.com/sakuga-software/genga/commit/3b19f5c7a7e787ca7720a0d79ecee5bc3bd63afe), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`09dc1e1`](https://github.com/sakuga-software/genga/commit/09dc1e113bf88a65e0da7b3c1f8eed6866778ea7), [`2078504`](https://github.com/sakuga-software/genga/commit/2078504b48197b9bbe7c61a61e7a3ca24dc84664), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`68bb8ba`](https://github.com/sakuga-software/genga/commit/68bb8bad7c072672af578c3fd3841dab7d3dd6c7)]:
  - genga@0.5.0
