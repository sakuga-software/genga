---
'genga': patch
---

pr: TBD

Media fields with `accept: 'image'` now take images only (GNG-44). Before, nothing read the option: a PDF could go in an image field, and the site rendered a broken `<img>`. A save whose image field holds a PDF answers 400, and a publish answers 422, with the path of the field in `details`. In the editor, the picker of an image field shows the images only and its upload refuses other files; a media field without `accept` now shows the PDFs too. An upload no longer keeps a transaction and a pool connection open while the storage (S3) writes its files: it writes them first, then inserts the row in a short transaction. Two uploads of the same file at once still give one media item, and a delete of the same bytes during an upload cannot leave the new item without its files. Migration `0008_media_file_deletes` adds a sequence.
