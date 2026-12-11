---
'genga': minor
---

pr: TBD

The public lists are now read one page at a time in SQL (GNG-49). Before, `GET /api/v1/collections/{collection}/documents` and `listDocuments` loaded every published document of the collection, then filtered, sorted and cut the list in memory. Now the tag filter, the sort and the limit (1 to 100) run in the query, and the cache keeps each page in its own bounded map, cleared at each publish as before. The cursors hold a position (keyset), not an offset: a document that is published, changed or removed between two pages makes no other document show twice or not at all. `nextCursor` stays opaque. An offset cursor of 0.4, or a cursor sent with another `sort`, now gets a 400: read the list again from the first page. Equal sort values now come by title, then by id, in the collation of the database, in every order (the default order compared titles in French before). A CORS preflight (`OPTIONS`) no longer takes a token of the rate limit, so a browser read with `If-None-Match` costs one token, not two. New `genga.published.page`; `genga.published.list` gives the same documents as before, read page by page.
