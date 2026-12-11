# @genga-cms/astro

## 0.5.0

### Minor Changes

- [#52](https://github.com/sakuga-software/genga/pull/52) [`082a0d3`](https://github.com/sakuga-software/genga/commit/082a0d3aab0465ec89c74c10e68aff4382bf43c6) - `@genga-cms/astro`, the Astro adapter (GNG-5). `loadPage` reads a page in the frontmatter, forwards the Genga headers and puts the page in the route cache of Astro with its cache tags. `webhookEndpoint` checks the signed publish webhooks and purges the tags. `<Blocks>`, `<RichText>` and `<GengaPreview>` render the blocks and connect the preview, which renders the draft on the server after each autosave. `gengaEndpoint` serves the admin app and the media from the Astro server in embedded mode. See `packages/astro/README.md` and `examples/astro`.

### Patch Changes

- Updated dependencies [[`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`d006f62`](https://github.com/sakuga-software/genga/commit/d006f62c794030863c4b83fca9979ef4dad1b32b), [`de275b4`](https://github.com/sakuga-software/genga/commit/de275b4947a4ab6972605ff75f619cf595c4b1b5), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`25f7054`](https://github.com/sakuga-software/genga/commit/25f70540e0bff40075656e5daec40950f340cc76), [`375c9f9`](https://github.com/sakuga-software/genga/commit/375c9f99a1e0bc7225f6b64987da91ab3e01f53b), [`09dc1e1`](https://github.com/sakuga-software/genga/commit/09dc1e113bf88a65e0da7b3c1f8eed6866778ea7), [`ee48c06`](https://github.com/sakuga-software/genga/commit/ee48c0654bd2b8187886ceed87dbbf500049abc0), [`68bb8ba`](https://github.com/sakuga-software/genga/commit/68bb8bad7c072672af578c3fd3841dab7d3dd6c7)]:
  - genga@0.5.0
