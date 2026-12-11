---
'genga': patch
---

pr: 72

The audit log is now written in the transaction of each action (GNG-40). A failed audit entry rolls back its publish, unpublish, delete, login, user change, token change or media change, so the request never fails after the action is done. Disabling a user also deletes the OAuth tokens of its revoked grants, and its `user.update` entry counts the revoked tokens and grants (`revokedTokens`, `revokedGrants`). New audit entries: `document.save_version` (an explicit save of a version, not the autosave), `media.update` from the admin, `logout` and `login_failed` (the email and the client address, never the password). A failure of these two last entries goes to the log and does not change the answer. An OAuth grant revocation is also kept when its `oauth.revoke` entry fails: the error goes to the log, and a leaked grant never stays alive.
