---
'genga': minor
---

pr: 68

The admin lists of documents and media now come in pages (GNG-37). Before, a collection showed its 100 newest documents and the library its 200 newest files, and the others could not be reached. A "Load more" button adds the next page in the collection, the media library and the media picker. The screen reader hears how many items came, and the focus goes to the first new item. The admin API and the views take `cursor` and `limit` (1 to 200) and give `nextCursor`; the views also give `total`. The cursors hold a position (keyset), so a change between two pages makes no item show twice or not at all. MCP `list_documents` uses the same cursors: its `nextCursor` stays opaque, and an old offset cursor gets a 400. New `genga.documents.page` and `genga.media.page`; `list` does not change.
