---
'genga': patch
---

pr: 70

OAuth refresh tokens (GNG-46). A refresh token that another client presents now revokes its grant at once, with the reason `refresh_wrong_client` in the audit. Before, the token was used up first, and the grant ended only when the right client came back after 30 seconds. A refresh also ends the access tokens of the grant from before, so an access token with more scopes does not stay valid for up to one hour after a refresh that asks for fewer.
