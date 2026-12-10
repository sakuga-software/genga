---
'@genga-cms/sveltekit': minor
---

pr: 56

`@genga-cms/sveltekit`, the SvelteKit adapter (GNG-7). `gengaHandle(source)` is the `handle` hook: it receives the signed publish webhooks and purges their cache tags, and in embedded mode it serves the admin app and the media with `genga.handle`. `loadPage` reads a page in a `load` function, sets the Genga headers, redirects a renamed slug with 301 and throws a 404. `createRemoteSource` keeps the published reads in memory with their cache tags. `<Blocks>` renders each block in a `<svelte:boundary>`, and `gengaPreview` gives the live draft of the editor to Svelte blocks. See `packages/sveltekit/README.md` and `examples/sveltekit`.
