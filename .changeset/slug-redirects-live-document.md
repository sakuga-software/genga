---
'genga': patch
---

pr: 64

Slug redirects (GNG-36). A redirect now belongs to its document (migration `0007_redirect_document`). The old URL of a deleted document no longer sends visitors with a 301 to a new document that took its slug, and the old URL of an unpublished document gives 404, not a 301 to a 404. The public API and `loadForRoute` use the same check, and the public API caches it.
