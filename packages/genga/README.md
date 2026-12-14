<p align="center">
  <img src="https://raw.githubusercontent.com/sakuga-software/genga/main/docs/assets/logo-light.svg" alt="Genga" height="72">
</p>

<h1 align="center">Genga 原画</h1>

<p align="center">
  <strong>A React CMS that lives inside your app, and edits your real components live.</strong>
</p>

Genga gives your site an admin, roles, drafts, versions, a media library, and a live editor
that renders **your own React components** as you type. It stores content in Postgres.

Use it in two ways:

- **As a library** inside a React Router, Next.js or Node app: the site and the CMS share one
  server, one deploy and one Postgres database.
- **As a headless CMS** with the Docker image `ghcr.io/sakuga-software/genga`: a public JSON
  API and a live preview bridge for a site in any stack.

<p align="center">
  <img src="https://raw.githubusercontent.com/sakuga-software/genga/main/docs/assets/live-preview.gif" alt="The Genga editor: the author types a new title and text in the form, and the page preview on the right updates at each keystroke, then switches to a mobile width." width="960">
</p>

> **Status:** 0.x, early. The admin UI is in English and French.

## Install

```sh
npm install genga react react-dom
```

Requirements: Node 22.12 or later, React 19, Postgres 14 or later. `react-router` is an optional
peer dependency: install React Router 7.18 or 8.5 and later only for a React Router site or for
the deprecated admin route modules (React Router 8 needs Node 22.22). `genga-migrate` applies the database migrations
(`DATABASE_URL` must be set).

## Entries

| Entry             | Content                                                                         |
| ----------------- | ------------------------------------------------------------------------------- |
| `genga`           | `defineConfig`, `defineBlock`, field builders, access rules, `richTextToHtml`   |
| `genga/server`    | `createGenga()`, `genga.handle`: the admin app, its API, media, auth, reads     |
| `genga/remote`    | `createRemoteSource()`: reads a Genga server with `fetch` only, edge-safe       |
| `genga/admin`     | the admin route components of 0.3 (deprecated: `genga.handle` serves the admin) |
| `genga/admin.css` | the style sheet of those route components (deprecated)                          |
| `genga/client`    | `RenderBlocks`, `RichText`, `usePreviewData`, the preview bridge, `apiRequest`  |
| `genga/render`    | `RenderBlocks`, `RichText`, `usePreviewData`                                    |
| `genga/preview`   | `connectPreview` for any framework, no React                                    |

## A block

A block is one React component of your site plus its field schema. The editor renders that
component, on the real route, with the draft data.

```tsx
import { defineBlock, text, textarea } from 'genga';

export const heroBlock = defineBlock({
  type: 'hero',
  label: 'Hero',
  fields: {
    title: text({ label: 'Title', required: true, maxLength: 120 }),
    text: textarea({ label: 'Text', rows: 2 }),
  },
  component: ({ title, text: body }) => (
    <section className="hero">
      <h2>{title}</h2>
      {body && <p>{body}</p>}
    </section>
  ),
});
```

The [quick start](https://github.com/sakuga-software/genga#quick-start-inside-a-react-router-app)
shows the config, the instance, the route for `genga.handle` and a page with live preview. The
[example app](https://github.com/sakuga-software/genga/tree/main/examples/react-router) is a
complete site.

## New in 0.4

The [changelog](https://github.com/sakuga-software/genga/blob/main/CHANGELOG.md) lists every change. The main ones:

- **The admin is a prebuilt app**, served by `genga.handle` under `adminPath`, with a Content
  Security Policy without `'unsafe-inline'`. Your site needs no admin route modules, and
  `react-router` is now an optional peer dependency. The route modules of 0.3 still work until
  1.0, with a deprecation warning. Read the
  [migration guide](https://github.com/sakuga-software/genga/blob/main/docs/migrate-to-admin-app.md).
- **The admin in English and French.** English is the default: set `adminLocale: 'fr'` to keep
  the French admin of 0.3.
- **`genga.getUser(request)`**: the signed-in admin user of a request, for a site that runs
  Genga in the same process.

## New in 0.3

The [changelog](https://github.com/sakuga-software/genga/blob/main/CHANGELOG.md) lists every change. The main ones:

- **`genga.handle(request, context?)`**: one Fetch handler for the admin API, the media files,
  the public API and the MCP endpoint. It returns `null` for the other paths.
  `genga.api`, `genga.mcp` and `genga.media.serve` are deprecated.
  Read [configuration](https://github.com/sakuga-software/genga/blob/main/docs/configuration.md#one-handler-gengahandle).
- **Publish events and webhooks**: `genga.events.on()` in process, and signed webhooks in the
  Standard Webhooks format, with the cache tags to invalidate. `tagsFor()` gives the same tags
  to your reads, and `verifyWebhook()` checks a webhook on Node and edge runtimes. Read
  [events](https://github.com/sakuga-software/genga/blob/main/docs/events.md).
- **`genga/remote`**: `createRemoteSource()` reads the public API of a Genga server with the
  same `GengaSource` interface as `createGenga()`: `getDocument`, `listDocuments`,
  `resolveRoute`, `getDraft`, `sitemap` and `tagsFor`. Read
  [content source](https://github.com/sakuga-software/genga/blob/main/docs/content-source.md).

## Documentation

- [README with the full quick start](https://github.com/sakuga-software/genga#readme)
- [Architecture](https://github.com/sakuga-software/genga/blob/main/docs/architecture.md)
- [Configuration](https://github.com/sakuga-software/genga/blob/main/docs/configuration.md)
- [Blocks](https://github.com/sakuga-software/genga/blob/main/docs/blocks.md)
- [Preview bridge](https://github.com/sakuga-software/genga/blob/main/docs/preview-bridge.md)
- [Headless server](https://github.com/sakuga-software/genga/blob/main/docs/headless-server.md)
- [Public API](https://github.com/sakuga-software/genga/blob/main/docs/api.md)
- [MCP for AI agents](https://github.com/sakuga-software/genga/blob/main/docs/mcp.md)
- [Framework adapters](https://github.com/sakuga-software/genga/blob/main/docs/adapters.md)
- [Security model](https://github.com/sakuga-software/genga/blob/main/docs/security.md)

## License

[MIT](https://github.com/sakuga-software/genga/blob/main/LICENSE) © Sakuga Software
