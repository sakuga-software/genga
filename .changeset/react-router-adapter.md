---
'@genga-cms/react-router': minor
---

pr: 53

`@genga-cms/react-router` (GNG-29): `gengaResourceRoute(genga)` gives the `loader` and the `action` of one splat resource route per Genga path, and `loadPage(genga, request, collection, slug)` gives the document of a page in the public shape, a 301 for a renamed slug, or a 404, with the cache headers. Peer `react-router` `^7.18.4 || ^8.5.2`. `examples/react-router` uses `@genga-cms/react-router` and `@genga-cms/react`, and gives the block components with `defineBlockComponents`.
