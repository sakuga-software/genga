---
'genga': patch
---

pr: 92

`createRemoteSource` refuses a `url` that is not an http origin (a path such as `/cms` was dropped in silence), stops a read after `timeout` milliseconds (default 10000), and turns network failures, timeouts and answers that are not JSON into a `GengaSourceError` (502 or 504).
