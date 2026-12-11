# @genga-cms/sveltekit

## 0.5.0

### Minor Changes

- [#56](https://github.com/sakuga-software/genga/pull/56) [`970c151`](https://github.com/sakuga-software/genga/commit/970c151679d60a21d4b33611665fe409380c360e) - `@genga-cms/sveltekit`, the SvelteKit adapter (GNG-7). `gengaHandle(source)` is the `handle` hook: it receives the signed publish webhooks and purges their cache tags, and in embedded mode it serves the admin app and the media with `genga.handle`. `loadPage` reads a page in a `load` function, sets the Genga headers, redirects a renamed slug with 301 and throws a 404. `createRemoteSource` keeps the published reads in memory with their cache tags. `<Blocks>` renders each block in a `<svelte:boundary>`, and `gengaPreview` gives the live draft of the editor to Svelte blocks. See `packages/sveltekit/README.md` and `examples/sveltekit`.

### Patch Changes

- Updated dependencies [[`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`d006f62`](https://github.com/sakuga-software/genga/commit/d006f62c794030863c4b83fca9979ef4dad1b32b), [`de275b4`](https://github.com/sakuga-software/genga/commit/de275b4947a4ab6972605ff75f619cf595c4b1b5), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`25f7054`](https://github.com/sakuga-software/genga/commit/25f70540e0bff40075656e5daec40950f340cc76), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`09dc1e1`](https://github.com/sakuga-software/genga/commit/09dc1e113bf88a65e0da7b3c1f8eed6866778ea7), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`68bb8ba`](https://github.com/sakuga-software/genga/commit/68bb8bad7c072672af578c3fd3841dab7d3dd6c7)]:
  - genga@0.5.0
