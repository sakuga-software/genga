import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { blocks, defineConfig, slug, text } from 'genga';
import { createGenga, type Genga } from 'genga/server';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toNodeListener } from '../src';
import { TEST_URL } from './global-setup';

const SITE = 'http://genga.test';
const AGENT = 'https://agent.example';

const config = defineConfig({
  collections: {
    posts: {
      label: 'Posts',
      labelSingular: 'Post',
      titleField: 'title',
      path: (value) => `/blog/${value}`,
      fields: { title: text({ required: true }), slug: slug({ from: 'title' }), body: blocks() },
    },
  },
  blocks: [],
});

let genga: Genga;
let mediaDir: string;
const servers: http.Server[] = [];

async function listen(listener: http.RequestListener): Promise<string> {
  const server = http.createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function png(): Promise<File> {
  const [r, g, b] = crypto.getRandomValues(new Uint8Array(3));
  const body = await sharp({ create: { width: 64, height: 32, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();
  return new File([new Uint8Array(body)], 'node.png', { type: 'image/png' });
}

async function adminCookie(): Promise<string> {
  const { user } = await genga.auth.invite(`node-${crypto.randomUUID()}@genga.test`, 'Admin', 'admin');
  return (await genga.auth.createSession(user.id, new Request(SITE))).split(';')[0];
}

beforeAll(async () => {
  mediaDir = await mkdtemp(path.join(tmpdir(), 'genga-node-'));
  genga = createGenga(config, {
    databaseUrl: TEST_URL,
    siteUrl: SITE,
    mediaDir,
    secureCookies: false,
    scheduler: false,
    trustedProxies: 0,
    allowedOrigins: [AGENT],
    mcp: { path: '/mcp', oauth: false },
    logger: { info: () => {}, warn: () => {}, error: console.error },
  });
  await genga.ready();
});

afterAll(async () => {
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  await genga.close();
  await rm(mediaDir, { recursive: true, force: true });
});

describe('toNodeListener with node:http', () => {
  let base: string;
  beforeAll(async () => {
    base = await listen(
      toNodeListener(genga, {
        fallback: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/plain' });
          res.end('site');
        },
      }) as http.RequestListener,
    );
  });

  // The tests run before the build: the admin API stands for the admin paths, not the admin app.
  it('serves the admin API and gives the other paths to the fallback', async () => {
    const admin = await fetch(`${base}/admin/api/session`);
    expect(admin.status).toBe(200);
    expect(admin.headers.get('cache-control')).toContain('no-store');
    const site = await fetch(`${base}/blog/hello`);
    expect(await site.text()).toBe('site');
  });

  it('uploads a file as a multipart stream, then serves it, also for HEAD', async () => {
    const cookie = await adminCookie();
    const form = new FormData();
    form.set('file', await png());
    form.set('alt', 'Through Node');
    const upload = await fetch(`${base}/admin/api/media`, {
      method: 'POST',
      body: form,
      headers: { cookie, origin: SITE },
    });
    expect(upload.status).toBe(201);
    const { media } = (await upload.json()) as { media: { url: string; alt: string } };
    expect(media.alt).toBe('Through Node');
    const file = await fetch(`${base}${media.url}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('image/png');
    expect((await file.arrayBuffer()).byteLength).toBeGreaterThan(0);
    const head = await fetch(`${base}${media.url}`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  it('answers 413 to a chunked body over the limit, and keeps the connection usable', async () => {
    const cookie = await adminCookie();
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        // About 3 MB, over the 2 MB limit of a JSON body, without a Content-Length.
        if (sent >= 48) controller.close();
        else {
          sent += 1;
          controller.enqueue(chunk);
        }
      },
    });
    const response = await fetch(`${base}/admin/api/documents`, {
      method: 'POST',
      headers: { cookie, origin: SITE, 'content-type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit);
    expect(response.status).toBe(413);
    expect((await fetch(`${base}/admin/api/session`)).status).toBe(200);
  });

  it('answers MCP through the listener', async () => {
    const { user } = await genga.auth.invite(`mcp-${crypto.randomUUID()}@genga.test`, 'Agent', 'editor');
    const { token } = await genga.tokens.create(user, { name: 'agent', scopes: ['read'] });
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        origin: AGENT,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'node', version: '1.0.0' } },
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"serverInfo"');
  });

  it('signs out with a 303 and the cookie that clears the session', async () => {
    const response = await fetch(`${base}/admin/api/logout`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: await adminCookie(), origin: SITE },
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/admin/login');
    expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(/^genga=;/)]);
  });

  it('sends each chunk of a streamed response when it arrives, and each cookie in its own header', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const url = await listen(
      toNodeListener({
        handle: async () => {
          const encoder = new TextEncoder();
          const body = new ReadableStream<Uint8Array>({
            async start(controller) {
              controller.enqueue(encoder.encode('event: message\ndata: first\n\n'));
              await held;
              controller.enqueue(encoder.encode('event: message\ndata: second\n\n'));
              controller.close();
            },
          });
          const headers = new Headers({ 'content-type': 'text/event-stream' });
          headers.append('set-cookie', 'a=1; Path=/');
          headers.append('set-cookie', 'b=2; Path=/');
          return new Response(body, { headers });
        },
      }) as http.RequestListener,
    );
    const response = await fetch(url);
    expect(response.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe('event: message\ndata: first\n\n');
    release();
    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      rest += new TextDecoder().decode(chunk.value);
    }
    expect(rest).toBe('event: message\ndata: second\n\n');
  });

  it('gives the socket address to Genga as one more proxy hop', async () => {
    const seen: (string | undefined)[] = [];
    const url = await listen(
      toNodeListener({
        handle: async (_request, context) => {
          seen.push(context?.peerAddress);
          return new Response('ok');
        },
      }) as http.RequestListener,
    );
    await fetch(`${url}/`);
    expect(seen).toEqual(['127.0.0.1']);
  });

  it('leaves the response of the fallback without its close listener', async () => {
    let listeners = -1;
    const url = await listen(
      toNodeListener(
        { handle: async () => null },
        {
          fallback: (_req, res) => {
            listeners = res.listenerCount('close');
            res.end('site');
          },
        },
      ) as http.RequestListener,
    );
    const before = await new Promise<number>((resolve) => {
      const probe = http.createServer((_req, res) => {
        resolve(res.listenerCount('close'));
        res.end();
      });
      probe.listen(0, '127.0.0.1', () => {
        void fetch(`http://127.0.0.1:${(probe.address() as AddressInfo).port}/`).finally(() => probe.close());
      });
    });
    expect(await (await fetch(`${url}/`)).text()).toBe('site');
    expect(listeners).toBe(before);
  });

  it('answers 400 to a header that a Fetch request cannot carry', async () => {
    const written: { status?: number } = {};
    const req = {
      method: 'POST',
      url: '/admin/api/media',
      headers: { host: 'cms.test' },
      rawHeaders: ['Host', 'cms.test', 'X-Bad', 'a\u0100b'],
      socket: {},
    } as unknown as http.IncomingMessage;
    const res = {
      once: () => {},
      writeHead: (status: number) => (written.status = status),
      end: () => {},
    } as unknown as http.ServerResponse;
    let called = false;
    await toNodeListener({
      handle: async () => {
        called = true;
        return null;
      },
    })(req, res);
    expect(written.status).toBe(400);
    expect(called).toBe(false);
  });

  it('answers 404 without a fallback, and 500 when the handler throws', async () => {
    const url = await listen(
      toNodeListener({
        handle: async (request) => {
          if (new URL(request.url).pathname === '/boom') throw new Error('boom');
          return null;
        },
      }) as http.RequestListener,
    );
    expect((await fetch(`${url}/missing`)).status).toBe(404);
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      expect((await fetch(`${url}/boom`)).status).toBe(500);
    } finally {
      console.error = original;
    }
    expect(errors).toHaveLength(1);
  });
});

describe('toNodeListener in Express', () => {
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.use(toNodeListener(genga));
    app.use(express.json({ limit: '2mb' }));
    app.post('/echo', (req, res) => {
      res.json({ size: (req.body as { text: string }).text.length });
    });
    app.use('/cms', express.Router().use(toNodeListener({ handle: async (request) => new Response(request.url) })));
    base = await listen(app);
  });

  it('leaves the body of a site request to the body parser', async () => {
    const big = 'x'.repeat(1_000_000);
    const response = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: big }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ size: big.length });
  });

  it('answers the Genga paths before the routes of the app', async () => {
    const cookie = await adminCookie();
    const form = new FormData();
    form.set('file', await png());
    const upload = await fetch(`${base}/admin/api/media`, {
      method: 'POST',
      body: form,
      headers: { cookie, origin: SITE },
    });
    expect(upload.status).toBe(201);
  });

  it('gives Genga the full path under a mount path', async () => {
    const response = await fetch(`${base}/cms/admin?x=1`);
    expect(new URL(await response.text()).pathname).toBe('/cms/admin');
  });
});
