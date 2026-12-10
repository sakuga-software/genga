---
'@genga-cms/node': minor
---

pr: 53

`@genga-cms/node`: `toNodeListener(genga, { fallback })`, a listener for `node:http` and a middleware for Express. It reads the body as a stream, so mount it before any body parser.
