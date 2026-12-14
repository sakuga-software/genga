---
'genga': patch
---

pr: 95

A slug is reserved when its path is under a path that `genga.handle` serves: the admin path, the media path, `/api/v1`, the MCP path and `/.well-known`. With `adminPath: '/cms'`, a root page can no longer take the slug `cms`; under `/blog/`, the slug `admin` is now free. `RESERVED_SLUGS` is deprecated.
