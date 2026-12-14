import { signWebhook, type GengaEvent } from 'genga';
import { describe, expect, it, vi } from 'vitest';
import { webhookEndpoint } from '../src/webhook';
import { fakeCache } from './context';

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

async function delivery(body = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000)) {
  return new Request('https://www.example.com/api/genga/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'webhook-id': event.id,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': await signWebhook(SECRET, event.id, timestamp, body),
    },
    body,
  });
}

describe('webhookEndpoint', () => {
  it('purges the tags of a signed event from the route cache', async () => {
    const cache = fakeCache();
    const onEvent = vi.fn();
    const response = await webhookEndpoint({ secret: SECRET, onEvent })({ request: await delivery(), cache });
    expect(response.status).toBe(204);
    expect(cache.invalidate).toHaveBeenCalledWith({ tags: event.tags });
    expect(onEvent).toHaveBeenCalledWith(event);
  });

  it('handles a retry of the same event one time', async () => {
    const cache = fakeCache();
    const POST = webhookEndpoint({ secret: SECRET });
    await POST({ request: await delivery(), cache });
    const response = await POST({ request: await delivery(), cache });
    expect(response.status).toBe(204);
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
  });

  it('purges one time for two concurrent deliveries of the same event', async () => {
    const cache = fakeCache();
    const POST = webhookEndpoint({ secret: SECRET });
    await Promise.all([POST({ request: await delivery(), cache }), POST({ request: await delivery(), cache })]);
    expect(cache.invalidate).toHaveBeenCalledOnce();
  });

  it('fails a concurrent delivery when the first onEvent fails', async () => {
    const onEvent = vi.fn(
      () => new Promise<void>((_resolve, reject) => setTimeout(() => reject(new Error('cdn')), 10)),
    );
    const POST = webhookEndpoint({ secret: SECRET, onEvent });
    const results = await Promise.allSettled([
      POST({ request: await delivery(), cache: fakeCache() }),
      POST({ request: await delivery(), cache: fakeCache() }),
    ]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('handles the event again after a failed onEvent', async () => {
    const onEvent = vi.fn().mockRejectedValueOnce(new Error('cdn'));
    const POST = webhookEndpoint({ secret: SECRET, onEvent });
    await expect(POST({ request: await delivery(), cache: fakeCache() })).rejects.toThrow('cdn');
    const cache = fakeCache();
    expect((await POST({ request: await delivery(), cache })).status).toBe(204);
    expect(cache.invalidate).toHaveBeenCalledOnce();
    expect(onEvent).toHaveBeenCalledTimes(2);
  });

  it('answers 401 for a bad signature', async () => {
    const cache = fakeCache();
    const request = await delivery();
    request.headers.set('webhook-signature', 'v1,AAAA');
    const response = await webhookEndpoint({ secret: SECRET })({ request, cache });
    expect(response.status).toBe(401);
    expect(cache.invalidate).not.toHaveBeenCalled();
  });

  it('answers 401 for an old timestamp', async () => {
    const old = Math.floor(Date.now() / 1000) - 600;
    const response = await webhookEndpoint({ secret: SECRET })({
      request: await delivery(undefined, old),
      cache: fakeCache(),
    });
    expect(response.status).toBe(401);
  });

  it('answers 413 for a large body', async () => {
    const body = JSON.stringify({ ...event, padding: 'x'.repeat(70_000) });
    const response = await webhookEndpoint({ secret: SECRET })({ request: await delivery(body), cache: fakeCache() });
    expect(response.status).toBe(413);
  });

  it('calls onEvent without a purge when the site has no route cache', async () => {
    const cache = fakeCache(false);
    const onEvent = vi.fn();
    const response = await webhookEndpoint({ secret: SECRET, onEvent })({ request: await delivery(), cache });
    expect(response.status).toBe(204);
    expect(cache.invalidate).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('reads the secret from GENGA_WEBHOOK_SECRET', async () => {
    vi.stubEnv('GENGA_WEBHOOK_SECRET', SECRET);
    const response = await webhookEndpoint()({ request: await delivery(), cache: fakeCache() });
    vi.unstubAllEnvs();
    expect(response.status).toBe(204);
  });

  it('answers 500 without a secret', async () => {
    vi.stubEnv('GENGA_WEBHOOK_SECRET', '');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await webhookEndpoint()({ request: await delivery(), cache: fakeCache() });
    vi.unstubAllEnvs();
    expect(response.status).toBe(500);
    error.mockRestore();
  });
});
