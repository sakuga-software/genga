---
'@genga-cms/astro': minor
---

pr: 52

`@genga-cms/astro`, the Astro adapter (GNG-5). `loadPage` reads a page in the frontmatter, forwards the Genga headers and puts the page in the route cache of Astro with its cache tags. `webhookEndpoint` checks the signed publish webhooks and purges the tags. `<Blocks>`, `<RichText>` and `<GengaPreview>` render the blocks and connect the preview, which renders the draft on the server after each autosave. `gengaEndpoint` serves the admin app and the media from the Astro server in embedded mode. See `packages/astro/README.md` and `examples/astro`.
