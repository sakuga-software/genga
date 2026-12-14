# @genga-cms/nuxt

## 0.5.0

### Minor Changes

- [#54](https://github.com/sakuga-software/genga/pull/54) [`f6e7f8f`](https://github.com/sakuga-software/genga/commit/f6e7f8fbd450e0a98be3a837dc28a479c8fa0c2b) - `@genga-cms/nuxt`, the Nuxt module (GNG-6). `useGengaPage(collection, slug)` reads a page through a server route of the module, forwards the Genga headers, answers 301 for a renamed slug and 404 for a missing page. In a preview, the document follows each keystroke of the editor. Remote reads stay in an in-memory cache with their Genga cache tags; the webhook route checks the signed publish webhooks, purges the tags and calls the Nitro hook `genga:event`. `<GengaBlocks>` and `<GengaRichText>` render the blocks, each in its own error boundary. `handlePaths` serves the admin app and the media from the Nuxt server in embedded mode. See `packages/nuxt/README.md` and `examples/nuxt`.

### Patch Changes

- Updated dependencies [[`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`d006f62`](https://github.com/sakuga-software/genga/commit/d006f62c794030863c4b83fca9979ef4dad1b32b), [`12dc3e4`](https://github.com/sakuga-software/genga/commit/12dc3e422199fadfba1140645d1122b6a472ddaf), [`de275b4`](https://github.com/sakuga-software/genga/commit/de275b4947a4ab6972605ff75f619cf595c4b1b5), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`cb4a9e5`](https://github.com/sakuga-software/genga/commit/cb4a9e5c406176814e2cfb53ded0a180ab377587), [`25f7054`](https://github.com/sakuga-software/genga/commit/25f70540e0bff40075656e5daec40950f340cc76), [`3b19f5c`](https://github.com/sakuga-software/genga/commit/3b19f5c7a7e787ca7720a0d79ecee5bc3bd63afe), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`09dc1e1`](https://github.com/sakuga-software/genga/commit/09dc1e113bf88a65e0da7b3c1f8eed6866778ea7), [`2078504`](https://github.com/sakuga-software/genga/commit/2078504b48197b9bbe7c61a61e7a3ca24dc84664), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`68bb8ba`](https://github.com/sakuga-software/genga/commit/68bb8bad7c072672af578c3fd3841dab7d3dd6c7)]:
  - genga@0.5.0
