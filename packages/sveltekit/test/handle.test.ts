import { signWebhook, type GengaEvent } from 'genga';
import type { GengaSource } from 'genga/remote';
import { describe, expect, it, vi } from 'vitest';
import { gengaHandle } from '../src/handle';

const SECRET = `whsec_${btoa('a-webhook-secret-of-32-bytes-ok!')}`;

const event: GengaEvent = {
  id: '6f1c2b0e-2b1d-4f0e-8a51-0d2c4e6f8a10',
  type: 'document.published',
  at: '2026-11-26T10:00:00.000Z',
  collection: 'posts',
  global: null,
  documentId: 'doc',
  slug: 'hello',
  path: '/blog/hello',
  previous: null,
  versionId: 'v1',
  tags: ['genga:c:posts', 'genga:d:posts:hello'],
};

function requestEvent(request: Request) {
  return { request, url: new URL(request.url), getClientAddress: () => '203.0.113.7' };
}

async function run(source: GengaSource, request: Request) {
  const resolve = vi.fn(async () => new Response('site'));
  const handle = gengaHandle(source, { webhookSecret: SECRET });
  const response = await handle({ event: requestEvent(request), resolve } as never);
  return { response, resolve };
}

describe('gengaHandle', () => {
  it('purges the tags of a signed webhook from the remote source', async () => {
    const purge = vi.fn();
    const body = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const request = new Request('https://www.example.com/api/genga/webhook', {
      method: 'POST',
      headers: {
        'webhook-id': event.id,
        'webhook-timestamp': String(timestamp),
        'webhook-signature': await signWebhook(SECRET, event.id, timestamp, body),
      },
      body,
    });
    const { response, resolve } = await run({ purge } as unknown as GengaSource, request);
    expect(response.status).toBe(204);
    expect(purge).toHaveBeenCalledWith(event.tags);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('answers 500 when onEvent fails, so the Genga server sends the event again', async () => {
    const body = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const request = new Request('https://www.example.com/api/genga/webhook', {
      method: 'POST',
      headers: {
        'webhook-id': event.id,
        'webhook-timestamp': String(timestamp),
        'webhook-signature': await signWebhook(SECRET, event.id, timestamp, body),
      },
      body,
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = gengaHandle({ purge: vi.fn() } as unknown as GengaSource, {
      webhookSecret: SECRET,
      onEvent: () => Promise.reject(new Error('cdn')),
    });
    const resolve = vi.fn();
    const response = await handle({ event: requestEvent(request), resolve } as never);
    expect(response.status).toBe(500);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('answers 401 for a bad signature', async () => {
    const purge = vi.fn();
    const request = new Request('https://www.example.com/api/genga/webhook', {
      method: 'POST',
      headers: { 'webhook-id': event.id, 'webhook-timestamp': '1', 'webhook-signature': 'v1,AAAA' },
      body: JSON.stringify(event),
    });
    const { response } = await run({ purge } as unknown as GengaSource, request);
    expect(response.status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it('serves the Genga paths in embedded mode, with the client address', async () => {
    const handle = vi.fn(async (request: Request, _context?: { peerAddress?: string }) =>
      new URL(request.url).pathname.startsWith('/admin') ? new Response('admin') : null,
    );
    const source = { mode: 'embedded', handle } as unknown as GengaSource;
    const admin = await run(source, new Request('https://www.example.com/admin/login'));
    expect(await admin.response.text()).toBe('admin');
    expect(handle.mock.calls[0][1]).toEqual({ peerAddress: '203.0.113.7' });
    const site = await run(source, new Request('https://www.example.com/blog/hello'));
    expect(await site.response.text()).toBe('site');
  });

  it('leaves the other paths to the site in remote mode', async () => {
    const { response } = await run(
      { purge: vi.fn() } as unknown as GengaSource,
      new Request('https://www.example.com/'),
    );
    expect(await response.text()).toBe('site');
  });
});
