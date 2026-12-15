---
'genga': patch
---

pr: 89

Fix two uploads of the same file at once with the local storage: they used one temporary file, and one upload failed with ENOENT.
