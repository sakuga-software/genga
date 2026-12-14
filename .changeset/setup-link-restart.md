---
'genga': patch
---

pr: 90

A setup link stays valid after a restart or on another replica: each start adds a link and removes only the expired ones. The first admin ends every setup link. `auth.userCount()` becomes `auth.activeAdminCount()`; the old name stays as a deprecated alias.
