# Architecture

Genga (原画, the key drawings of an animation) is a content system for JavaScript sites. It gives
the site an admin, access control, versions, a media library and a live editor of the site's own
components. It runs in two modes:

- **Embedded.** Genga runs in the process of the site: a React Router, Next.js or Node app calls
  `createGenga()` and routes `<adminPath>/*` and the media to `genga.handle(request)`.
- **Remote.** The [headless server](./headless-server.md) runs Genga. The site reads the public API
  over HTTP with `genga/remote`, for example from Astro, Nuxt or SvelteKit.

The [framework adapters](./adapters.md) package both modes for each framework.

## Goals

- **Accessible.** The admin follows WCAG 2.2 AA: keyboard first, real form controls,
  visible focus, labels, and live regions for the save and publish status.
- **Access control.** Roles with permissions per collection and per action.
- **Designed.** The admin has its own look, light and dark, on HeroUI v3 tokens, not a generic
  dashboard kit. It uses only open-source components.
- **Live edit of components.** Pages are lists of blocks. A block is a React component of
  the site with a field schema. The editor shows the real site in a frame and updates it at
  each keystroke.
- **SSR.** The site renders published content on the server. Drafts render in preview mode
  for signed-in users only.
- **Versions and publication.** A document has one draft and at most one published version.
  Publish, unpublish and restore a version.
- **Files.** A media library with upload, alt text, image sizes and a storage adapter.

## Non-goals for v1

Localization of the content, GraphQL, plugins, multi-tenant, real-time co-editing, nested blocks,
video. Scheduled publication, relation fields and the S3 adapter shipped in 0.3.

## Package layout

```
packages/genga
  src/
    index.ts           entry "genga": field builders, defineConfig, defineBlock, access, schemas
    config.ts          defineConfig, defineBlock, serializeSchema
    fields/            field builders -> zod schema, default values, tolerant reads
    access.ts          roles, can(user, action, collection, doc?)
    rich-text.ts       TipTap JSON schema, sanitizer, URL rule
    populate.ts        resolves media and relation ids to objects
    source.ts          the content source contract, shared by the embedded and the remote source
    events.ts          publish event types; webhooks.ts signs and verifies them
    i18n/              message catalogs of the admin and the server (English, French)
    server/            entry "genga/server": createGenga()
      handle.ts        genga.handle(request): the one Fetch handler
      admin-app.ts     serves the prebuilt admin app and its HTML shell
      api.ts           admin API under <adminPath>/api/*
      auth.ts          scrypt password hash, sessions, setup and invite tokens
      documents.ts     create, saveDraft, publish, unpublish, restore, list, delete
      published.ts     findPublished, list, sitemap (preview aware)
      relations.ts     relation fields: targets, checks, population
      schedules.ts     scheduled publish and unpublish
      events.ts        outbox of publish events, listeners and webhook delivery
      media.ts         upload, sizes with sharp, serve, delete
      storage/         StorageAdapter interface, local and S3 adapters
      public-api.ts    public read API under /api/v1
      mcp.ts           MCP endpoint; api-tokens.ts and oauth.ts authenticate it
      admin.ts         loaders and actions of the deprecated admin route modules
    remote/            entry "genga/remote": the content source over the public API
    admin/             the admin app
      app/             the single-page app: data router, routes, loaders
      shell/           app shell (sidebar, top bar, command palette)
      ui/              own components: split pane, segmented control, KPI, empty state
      editor/          document editor, field inputs, rich text editor, preview pane
      index.ts         entry "genga/admin": the deprecated route modules
      admin.css        compiled to dist/admin.css with Tailwind v4 at build time
    render/            entry "genga/render": RenderBlocks, RichText, usePreviewData
    client/            entry "genga/client": the same renderers, the preview bridge, apiRequest
    preview/           entry "genga/preview": connectPreview and the bridge, no React
    rich-text-html.ts  TipTap JSON to an HTML string, the same markup as <RichText>
    public-data.ts     the public API shape: absolute media URLs, rich text HTML
  migrations/          plain .mjs migrations and their runner (shipped as is)
  bin/genga-migrate.mjs
packages/react         @genga-cms/react: blocks, rich text and the live preview for React
packages/react-router  @genga-cms/react-router: one resource route, loadPage
packages/next          @genga-cms/next: embedded and remote modes for the App Router
packages/node          @genga-cms/node: toNodeListener for node:http and Express
packages/astro, nuxt, sveltekit   adapters of the remote mode
apps/server            the headless server (Docker image)
```

The app owns the config: its collections, its blocks (components of the site) and its access
overrides. `genga.handle(request)` serves the admin app under `/admin/*` (the `adminPath`
option), its API under `/admin/api/*`, the media under `/media/*` (the `mediaPath` option), and
when they are on, the public API and the MCP endpoint. See
[examples/react-router](../examples/react-router) for a complete app.

## Data model (Postgres)

Content is JSONB, validated by the config at write time. A new field needs no SQL migration.
Reads tolerate old JSONB: unknown keys are ignored, missing keys take their defaults.

- `genga_users(id, email, name, password_hash, role, created_at, disabled_at)`
- `genga_sessions(id, user_id, token_hash, expires_at, refreshed_at, created_at, user_agent)`
- `genga_documents(id, collection, slug, draft, draft_rev, published_version_id, published_at, first_published_at, created_by, deleted_at, …)`,
  unique `(collection, slug)` among the rows that are not deleted
- `genga_versions(id, document_id, data, created_at, created_by, kind, note)`
- `genga_media(id, key, filename, mime, size, width, height, alt, sizes, lqip, created_at, created_by)`
- `genga_tokens`: one-time setup, invite and password links (hashed)
- `genga_redirects(collection, from_slug, to_slug, document_id)`
- `genga_audit(id, at, user_id, action, collection, document_id, detail)`
- `genga_api_tokens(id, user_id, name, token_hash, scopes, created_at, last_used_at, expires_at, revoked_at)`:
  personal access tokens of the [MCP endpoint](./mcp.md) (hashed)
- `genga_events(seq, id, type, at, event)`: the outbox of [publish events](./events.md), kept 8 days
- `genga_webhook_deliveries(event_seq, url, attempts, next_attempt_at, delivered_at, failed_at, last_status, last_error)`:
  one row per event and webhook URL, with the retry state
- `genga_schedules(document_id, action, run_at, created_by, created_at, failed_at, last_error, attempts)`:
  scheduled publish and unpublish, one row per document and action
- `genga_oauth_clients`, `genga_oauth_grants`, `genga_oauth_codes`, `genga_oauth_tokens`: OAuth 2.1
  of the [MCP endpoint](./mcp-oauth.md). The database keeps the sha256 of codes, tokens and secrets only.
- `genga_media_file_deletes`: a sequence that counts the file deletes of the media (see [media](#media))

`findPublished(collection, slug)` reads the version that `published_version_id` points to.
The site never reads `draft` outside preview mode.

Migrations are expand-only (add tables, columns and indexes; never drop or rename in place).
They run in one transaction under a Postgres advisory lock, from `genga-migrate` or from
`genga.ready()`. Two processes that start together apply each migration once.

## Access control

Roles: `admin`, `editor`, `author`. Actions: `read`, `create`, `update`, `publish`, `delete`,
`media.upload`, `media.delete`, `users.manage`. A collection can override the matrix.
An `author` updates only the documents it created (checked in SQL) and cannot publish.

The services of the server (documents, media, users, tokens) call `can` for each operation, so the
admin API, MCP and the deprecated route modules share the same checks. See [security](./security.md).

## Fields

`text`, `textarea`, `slug` (from another field), `number`, `boolean`, `select`, `date`,
`url`, `tags`, `media`, `relation`, `richText`, `array`, `blocks`, `group`. See
[configuration](./configuration.md).

## Versions and slugs

- Autosave writes `genga_documents.draft` only, with a `draft_rev` compare-and-set. A
  conflict answers 409, and the editor offers to reload or to keep its version.
- Version rows are written on publish, on restore and on an explicit "save a version".
  `publish` takes a `draft_rev`.
- The slug lives on the row. It is editable until the first publish. After that, a slug
  change takes effect at publish and writes a `genga_redirects` row; the site answers 301.
  The site follows a redirect only while its document is published under the new slug. An
  unpublished document gives 404 from its old URLs, and 301 again when it is published.
- Delete unpublishes first and removes the redirects of the document. The slug becomes free again.

## Blocks and the live editor

See [blocks](./blocks.md) and [preview bridge](./preview-bridge.md).

## Media

- Upload with `multipart/form-data`. The server sniffs the magic bytes (`file-type`).
  Allowed: JPEG, PNG, WebP, AVIF, GIF, PDF. No SVG.
- Images get `width`, `height` and WebP sizes (480, 960, 1600) with sharp, which uses
  `limitInputPixels` and drops metadata. They also get `lqip`, a blurred preview 16 pixels wide
  as a WebP data URI, except an animated GIF.
- The images of before Genga 0.6 have no `lqip`. Run `await genga.media.backfillLqip()` once
  after the upgrade: it reads each original from the storage and returns how many images got a
  preview. A file that cannot be read keeps `lqip: null`, and the run logs a warning.
- Keys are content hashes, so uploads dedupe. `/media/<key>` serves the file with long cache
  headers, `nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`, and
  `Content-Disposition: attachment` for PDF. A key resolves only through its database row.
- A media item cannot be deleted while a draft or a published version references it.
- An upload writes its files with no transaction open, then inserts the row in a short
  transaction under an advisory lock on the hash. Two uploads of the same bytes write the same
  keys: the second gets the first row (`deduplicated`). The delete of a media item and the cleanup
  of a failed upload remove the files under the same lock and count it in the
  `genga_media_file_deletes` sequence. An upload that sees a new count when it takes the lock
  writes its files again before the insert.

## Cache

An in-process cache keeps the published documents per `(collection, slug)` and per list.
Publish and unpublish invalidate it. It serves stale data if the database fails.
The change also sends `NOTIFY genga_cache` at commit. Each process listens on a dedicated
connection and clears the collections it receives, so the other replicas do not serve old
content. When that connection comes back after a cut, the process clears its whole cache. The browser
gets `Cache-Control: public, max-age=0, must-revalidate` with an `ETag` made of the version id and
a hash of the populated data, so a change of a linked media item changes it too. The public API
sends an `ETag` from the sha256 of the response body.

## Operations

- Embedded mode: one replica. The rate limits and the local media volume are local to the
  process. The headless server can run several replicas with S3 storage: see
  [its operations](./headless-server.md#operations).
- Back up the database (`pg_dump`) and the media directory together. A media row without its
  file answers 404; a file without its row is never served.
- Without `DATABASE_URL`, the app can keep the CMS off: content routes use a fallback and
  `/admin` answers 503 (see the example's `.server/genga.ts`).

## The admin UI

The admin is a single-page app, built with Vite into `dist/admin-app` of the package
(`src/admin/app`). `genga.handle` serves its HTML shell and its assets, and the app reads its
data from the admin API: there is no server rendering. The app uses React Router in data mode,
bundled, so the pages keep their loaders and actions. The deprecated route modules render the
same page components. The admin uses HeroUI v3 (open source), React Aria Components and TipTap.
Genga's own components fill the gaps:

| Need                 | Component                                                                         |
| -------------------- | --------------------------------------------------------------------------------- |
| App shell            | `admin/shell/app-shell.tsx`: sidebar (collapsible, ⌘B), top bar, drawer on mobile |
| Command palette (⌘K) | `admin/shell/command-palette.tsx`: HeroUI `Modal` + RAC `Autocomplete` + `Menu`   |
| Key figures          | `admin/ui/kpi.tsx`: a description list in one surface                             |
| Empty state          | `admin/ui/empty-state.tsx`                                                        |
| Drop zone            | `admin/components/media-upload.tsx`: RAC `DropZone` + `FileTrigger`               |
| Resizable split      | `admin/ui/split-pane.tsx`: window splitter, pointer and keyboard                  |
| Segmented control    | `admin/ui/segmented-control.tsx`: HeroUI `ToggleButtonGroup`                      |
| Rich text editor     | `admin/editor/rich-text-input.tsx`: TipTap + HeroUI `Toolbar`/`ToggleButton`      |

## The headless server

`apps/server` runs Genga as a standalone headless CMS, published as the Docker image
`ghcr.io/sakuga-software/genga`. It is a small `node:http` server that imports `genga` like any
consumer, without React Router. It answers the health checks and redirects `/` to the admin, then
calls `genga.handle` through `toNodeListener` of `@genga-cms/node`, with the public API and MCP on:
the admin app, its API, the media, the public API and MCP.
The config is a JSON or `.mjs` file, with blocks as schemas only. See
[headless server](./headless-server.md) and [public API](./api.md).
