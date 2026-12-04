import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, type GengaServer } from '../src/boot';
import { createListener } from '../src/server';
import { TEST_URL } from './global-setup';

const AGENT = 'https://agent.example';
const INITIALIZE = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'browser', version: '1.0.0' } },
});

let server: GengaServer;
let httpServer: http.Server;
let mediaDir: string;
let base: string;
let token: string;

beforeAll(async () => {
  mediaDir = await mkdtemp(path.join(tmpdir(), 'genga-server-listener-'));
  server = await boot({
    DATABASE_URL: TEST_URL,
    GENGA_CONFIG: path.resolve(import.meta.dirname, '../config.example.json'),
    GENGA_PUBLIC_URL: 'http://cms.test',
    GENGA_ADMIN_PATH: '/cms',
    GENGA_MEDIA_DIR: mediaDir,
    GENGA_ALLOWED_ORIGINS: AGENT,
    GENGA_PREVIEW_ORIGINS: 'http://localhost:4321',
    GENGA_SECRET: 'a-test-secret-that-is-long-enough-for-hmac',
    GENGA_MCP_PATH: '/agents',
    GENGA_TRUSTED_PROXIES: '0',
  });
  await server.genga.ready();
  await server.genga.sql`TRUNCATE genga_audit, genga_api_tokens, genga_documents, genga_users CASCADE`;
  const { user } = await server.genga.auth.invite('listener@genga.test', 'Editor', 'editor');
  ({ token } = await server.genga.tokens.create(user, { name: 'browser', scopes: ['read'] }));
  const listener = createListener(server);
  httpServer = http.createServer((req, res) => void listener(req, res));
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => httpServer.close(resolve));
  await server.genga.close();
  await rm(mediaDir, { recursive: true, force: true });
});

function mcp(pathname: string, headers: Record<string, string>) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: INITIALIZE,
  });
}

describe('the listener of the headless server', () => {
  it('answers the health routes', async () => {
    const health = await fetch(`${base}/healthz`);
    expect(health.status).toBe(200);
    expect(health.headers.get('cache-control')).toBe('no-store');
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(await (await fetch(`${base}/readyz`)).json()).toEqual({ status: 'ready' });
    expect((await fetch(`${base}/healthz/`)).status).toBe(200);
  });

  // The tests run before the build: the admin API stands for the admin paths, not the admin app.
  it('redirects / to the admin path, and serves the admin API there', async () => {
    const root = await fetch(`${base}/`, { redirect: 'manual' });
    expect(root.status).toBe(302);
    expect(root.headers.get('location')).toBe('/cms');
    const admin = await fetch(`${base}/cms/api/session`);
    expect(admin.status).toBe(200);
    expect(admin.headers.get('content-type')).toContain('application/json');
  });

  it('serves the public API, and 404 for other paths', async () => {
    const collections = await fetch(`${base}/api/v1/collections`);
    expect(collections.status).toBe(200);
    expect((await collections.json()).collections.map((c: { name: string }) => c.name)).toEqual(['posts', 'pages']);
    const missing = await fetch(`${base}/blog/hello`);
    expect(missing.status).toBe(404);
    expect((await fetch(`${base}/healthz`, { method: 'POST' })).status).toBe(404);
  });

  it('lets the origin check of MCP answer a cross-origin POST', async () => {
    const allowed = await mcp('/agents', { origin: AGENT, authorization: `Bearer ${token}` });
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toContain('"serverInfo"');
    const refused = await mcp('/agents/', { origin: 'https://evil.example', authorization: `Bearer ${token}` });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { message: 'Origin not allowed.' } });
    expect((await mcp('/AGENTS', { origin: AGENT })).status).toBe(401);
  });
});
