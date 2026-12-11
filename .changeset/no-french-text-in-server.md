---
'genga': patch
---

pr: 67

French text left in the server and the renderer (GNG-39). The messages of an unknown collection, of a collection without a tags field and of a file that is too large now come from the message catalog, in the language of the reader. A file without a name is now `file`. The block error of `RenderBlocks` in a preview is in English, as in `@genga-cms/react`. Genga no longer writes localized text in the database: the note of the version kept before a restore and the "restored from" note are rendered in the language of each reader, the old French rows too, and a registered MCP client without `client_name` keeps no name (the admin shows "Unnamed application").
