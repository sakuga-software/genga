---
'@genga-cms/nuxt': minor
---

pr: 54

`@genga-cms/nuxt`, the Nuxt module (GNG-6). `useGengaPage(collection, slug)` reads a page through a server route of the module, forwards the Genga headers, answers 301 for a renamed slug and 404 for a missing page. In a preview, the document follows each keystroke of the editor. Remote reads stay in an in-memory cache with their Genga cache tags; the webhook route checks the signed publish webhooks, purges the tags and calls the Nitro hook `genga:event`. `<GengaBlocks>` and `<GengaRichText>` render the blocks, each in its own error boundary. `handlePaths` serves the admin app and the media from the Nuxt server in embedded mode. See `packages/nuxt/README.md` and `examples/nuxt`.
