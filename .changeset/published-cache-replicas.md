---
'genga': patch
---

pr: 65

The published cache with several server replicas (GNG-35). A publish, an unpublish, a delete or a change of alt text now clears the cache of all the processes on the database, through Postgres `LISTEN/NOTIFY` on a dedicated connection. Before, the other replicas served the old content for up to 5 minutes, and a site that reloaded a page on a webhook could keep the old content until the next publish. Each process uses one more database connection. `genga.close()` stops it. If the listen fails, `ready()` still resolves: Genga logs a warning and tries again every 30 seconds.
