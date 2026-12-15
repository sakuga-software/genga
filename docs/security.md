# Security model

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## Sessions

- Passwords: scrypt. Minimum length: `MIN_PASSWORD_LENGTH`.
- The session token is opaque and random. The database stores its sha256 only.
- Cookie `__Host-genga` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`) in production, and
  `genga` in development.
- 30-day sliding expiry. A new token at each login. Disabling a user closes all its sessions.
- Setup, invite and password links are one-time tokens, stored hashed, with an expiry.

## CSRF

Every request to the admin API that is not `GET`, `HEAD` or `OPTIONS` must carry an `Origin`
header from the allowed origins, or `Sec-Fetch-Site: same-origin`. A request with neither is
refused. The allowed origins are the origin of `siteUrl` plus `allowedOrigins`.

Two paths use no cookie, so they have other rules:

- The OAuth endpoints under `<adminPath>/api/oauth/*` (token, registration, revocation) have no
  origin check and answer `Access-Control-Allow-Origin: *`. A client authenticates with its code,
  its PKCE verifier, its refresh token or its secret, never with a cookie. The consent page is
  part of the admin app and needs a session.
- The MCP endpoint accepts a request without `Origin`, from a CLI or a desktop client. A request
  with an `Origin` must come from `mcp.allowedOrigins` (default: the allowed origins of the
  admin). A bearer token authenticates every request.

## Login limits

In memory, per process:

- Per address: 20 attempts in 15 minutes.
- Per email and address: 5 failures in 15 minutes.
- Per email from all addresses: after 5 failures, each attempt waits (up to 4 s), and 1,000
  failures in one hour give a 429. A correct password is never refused because of failures
  from other addresses.
- The setup form: 10 attempts per address in 15 minutes.

The client address is the one that the last trusted proxy added to `X-Forwarded-For`. Set
`trustedProxies` to the real number of proxies, or an attacker can choose its address.

## Admin responses

The admin (`/admin` by default) sends `X-Robots-Tag: noindex` and `Cache-Control: private, no-store`. The
API sends `Content-Security-Policy: frame-ancestors 'self'`.

The pages of the admin app have their own Content Security Policy, set by `genga.handle`:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: <media origins>;
font-src 'self'; connect-src 'self'; frame-src 'self' <site origin> <preview origins>;
frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
```

- No `'unsafe-inline'`, no `'unsafe-eval'`, no nonce. The HTML shell has no inline script and no
  inline style. See the result of the prototype in [adapters, section 14](./adapters.md#14-risks-to-prototype-and-open-questions).
- No site can frame the admin (`frame-ancestors 'none'`), so no page can frame the OAuth consent
  page. The consent page also refuses to load in a frame in a browser without CSP.
- The media origins come from the storage: its `publicBaseUrl`, and its `deliveryOrigins` for
  signed URLs. A custom adapter with `signedUrl` and no `deliveryOrigins` adds `https:`.
- The assets under `<adminPath>/_app/` have hashed names: `Cache-Control: public, max-age=31536000, immutable`
  and `X-Content-Type-Options: nosniff`. Only the files of the build are served; any other name gives 404.
- The site must not add its own CSP to the admin responses: mount `genga.handle` before the CSP layer of the
  framework, or exclude the admin path from it.

## Content

- Every write is validated by the config schema (zod).
- Rich text is sanitized at write time and rendered from an allowlist. See [blocks](./blocks.md).
- `url` fields and links accept only `http`, `https`, `mailto`, `tel` and relative URLs.
  The check removes control characters first, so `java\tscript:` is refused.

## Media

- The server sniffs the real type of the file. SVG is refused.
- sharp limits the input pixels and drops the metadata.
- `/media/*` answers only for keys that match `^[a-f0-9]{64}(-w\d+)?\.[a-z0-9]+$` and have a
  database row. It sends `X-Content-Type-Options: nosniff` and
  `Content-Security-Policy: sandbox; default-src 'none'`. PDF files download as attachments.
- With S3 storage, `proxy` keeps these headers. `signed` redirects to a presigned URL after the
  same key check. `public` serves the files from the bucket or a CDN, without these two headers:
  use another domain than the admin.

## Preview

On the same origin, drafts render only for a signed-in user who can read the collection, and
only on the route of the document. Preview responses are never cached by a shared cache.

On another origin:

- The preview URL carries a token: an HMAC-SHA256 of the document id and an expiry, signed
  with `GENGA_SECRET`. It is valid 10 minutes and for one document. The comparison is in
  constant time.
- `GET /api/v1/preview/:id` answers `Cache-Control: no-store`, with CORS for the preview
  origins only, and needs no cookie.
- The editor sends `postMessage` to the exact origin of the preview URL and accepts messages
  only from that origin and that window. The frame does the same with the admin origin.
- Genga refuses to start if a `previewUrl` has an origin outside the preview origins, or if
  the secret is missing or shorter than 32 characters.
- The preview origins and the CORS origins never get write access: the CSRF check uses
  only the allowed origins.

## API tokens and MCP

Personal access tokens (`gga_…`) authenticate the [MCP endpoint](./mcp.md). The database
stores their SHA-256 only. Their rights are their scopes and the role of their user, both.
Disabling a user revokes its tokens. Only a signed-in session of the admin can create or revoke a token, never a token.
Writes through MCP add `via: "mcp"` to the audit entry, with `tokenId` for a personal access
token, or `grantId` and `clientId` for an OAuth token. `upload_media` downloads a URL only from
public addresses, on the ports of `mcp.uploadPorts` (default: 80 and 443), and checks each
redirect again. See [the security model of the MCP server](./mcp.md#security-model).

## OAuth for MCP

An MCP client can also get a token through OAuth 2.1 instead of a personal access token. OAuth
is on when MCP is on. `mcp.oauth: false` (`GENGA_MCP_OAUTH=off` on the headless server) turns it
off. See [the design note](./mcp-oauth.md).

- Access tokens (`ggo_…`) last one hour. Refresh tokens (`ggr_…`) last 30 days and rotate at each
  use. A refresh token used twice, after a grace of 30 seconds, revokes its grant. The database
  stores the SHA-256 of codes, tokens and client secrets only.
- PKCE with `S256` is required. An authorization code lasts 5 minutes and works once. A code used
  twice revokes the grant of its first use.
- Dynamic client registration is open, as the MCP specification asks. A registration gives no
  access: a signed-in user must approve the client on the consent page. Each address can register
  30 clients per hour, and a registered client that no user approved goes away after 24 hours.
  The consent page shows where the browser goes after the consent, because any client can
  register any name.
- A grant is one consent of a user to a client. The user can revoke it in the admin, and an admin
  who manages users can revoke the grants of all users. A token never has more rights than its scopes and the role
  of its user, both.
- The OAuth endpoints answer `Access-Control-Allow-Origin: *` (see [CSRF](#csrf)). No site can
  frame the consent page.

## Audit log

`genga_audit` keeps one entry for each change: documents, media, users, tokens, OAuth grants,
logins. The entry goes in the transaction of its change. If the entry fails, the change rolls back
and the request fails. A change is never done without its entry, and a request never fails after
its change is done.

Two entries are best-effort: `logout` and `login_failed`. They have no change to roll back. If one
fails, Genga logs the error, and the answer to the request does not change. `login_failed` keeps
the email (trimmed, in lower case) and the client address, never the password. The login limits
above also limit these entries.

The revocation of an OAuth grant is the exception to the rule above. It ends an access that can be
leaked: a replayed code, a refresh token from another client or used twice. If its `oauth.revoke`
entry fails, the revocation stays and Genga logs the error.

The autosave of a draft writes no entry. An explicit save of a version writes
`document.save_version`. A draft change through MCP writes `document.update`.

Disabling a user closes its sessions, revokes its API tokens and OAuth grants, and deletes the
OAuth tokens of these grants. Its `user.update` entry gives the counts: `revokedTokens` and
`revokedGrants`.

## Data retention

Once an hour, each server deletes the rows that can never work again. Two replicas can run this at the
same time with the same result.

| Rows                                    | Deleted                                 |
| --------------------------------------- | --------------------------------------- |
| Sessions                                | At their expiry                         |
| OAuth access and refresh tokens         | At their expiry                         |
| Setup and invitation links              | 30 days after their use or their expiry |
| OAuth codes                             | 30 days after their expiry              |
| Revoked OAuth grants, with their tokens | 30 days after the revocation            |
| Publish events (`genga_events`)         | After 8 days                            |

Genga deletes no version (`genga_versions`) and no audit entry (`genga_audit`). A document that you
delete keeps its versions in the database. To apply your own retention rule, for example for the
GDPR, delete these rows with your own job:

- old audit entries: no part of Genga reads them;
- the versions of deleted documents (`genga_documents.deleted_at` is set): no part of Genga reads them.

Do not delete a version of a live document: the published version and the history of the editor use
them.

## Public API

The public API (the `publicApi` option, on by default on the headless server) serves published
content only. It limits each client address with a token bucket (`publicApi.rateLimit` per minute,
default 300; `GENGA_RATE_LIMIT` on the headless server) and sends CORS headers only to
`publicApi.corsOrigins` (`GENGA_CORS_ORIGINS`). Media files of the server send
`Cross-Origin-Resource-Policy: cross-origin`, so that other origins can show them.

## Webhooks

[Publish webhooks](./events.md) are signed with HMAC-SHA256 in the Standard Webhooks format,
with a secret per receiver. Genga refuses to start if a webhook secret is `GENGA_SECRET`: the
receiver holds its secret, and the preview secret would let it sign a preview token for any
draft. The secret stays out of logs and error messages. Receivers reject a timestamp more than
5 minutes away, answer `401` on a bad signature, and ignore a `webhook-id` that they already
handled. The events endpoint and the webhooks carry only content that was live: a draft that
was never published gives no event.
