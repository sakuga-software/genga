---
'genga': minor
---

pr: 96

Media: each uploaded image gets `lqip`, a blurred preview 16 pixels wide as a WebP data URI of less than 1 KB, to show while the image loads. It travels with every media object: populated fields, `getDocument`, the public API, the remote source and MCP. It is `null` for other files and animated GIFs. Migration `0009_media_lqip` adds the column; `await genga.media.backfillLqip()` computes it for the images of before, from their stored files.
