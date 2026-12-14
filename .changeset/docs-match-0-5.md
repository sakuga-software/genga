---
'genga': patch
'@genga-cms/next': patch
---

pr: 87

The README and the description on npm match Genga 0.5 (GNG-51): `react-router` is an optional peer dependency, `genga/admin` and `genga/admin.css` are deprecated, and Genga runs in React Router, Next.js and Node apps, or as a headless server. The README of `@genga-cms/next` says that `onEvent` must be idempotent: `webhookRoute` remembers the handled ids in one instance only.
