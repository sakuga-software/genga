---
'genga': patch
'@genga-cms/react': patch
---

pr: 93

`usePreviewData` keeps the preview token: it takes it from the address bar and keeps each fresh token of the editor, so `previewToken(doc.id)` stays valid after 10 minutes. It also takes `onToken`. In the preview frame, a click in a block selects the block, but buttons and other controls of the block keep their click; only a link does not navigate. New export `connectDocumentPreview` in `genga/preview`.
