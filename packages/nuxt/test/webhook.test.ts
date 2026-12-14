import { signWebhook, type GengaEvent } from 'genga';
import { describe, expect, it, vi } from 'vitest';
import { createTagCache } from '../src/runtime/server/tag-cache';
import { createWebhookReceiver } from '../src/runtime/server/webhook-receiver';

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

function cacheWithPost() {
  const cache = createTagCache();
  void cache.get('post', ['genga', 'genga:c:posts', 'genga:d:posts:hello'], async () => 'post');
  void cache.get('page', ['genga', 'genga:c:pages', 'genga:d:pages:about'], async () => 'page');
  return cache;
}

describe('the webhook receiver', () => {
  it('purges the tags of a signed event, then calls onEvent', async () => {
    const cache = cacheWithPost();
    const onEvent = vi.fn();
    expect(await createWebhookReceiver()(await delivery(), SECRET, cache, onEvent)).toBe(204);
    expect(cache.size).toBe(1);
    expect(onEvent).toHaveBeenCalledWith(event);
  });

  it('handles a retry of the same event one time', async () => {
    const receive = createWebhookReceiver();
    const onEvent = vi.fn();
    await receive(await delivery(), SECRET, null, onEvent);
    expect(await receive(await delivery(), SECRET, null, onEvent)).toBe(204);
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('handles the event again after a failed onEvent', async () => {
    const receive = createWebhookReceiver();
    await expect(receive(await delivery(), SECRET, null, () => Promise.reject(new Error('cdn')))).rejects.toThrow();
    const onEvent = vi.fn();
    await receive(await delivery(), SECRET, null, onEvent);
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('calls onEvent one time for two concurrent deliveries of the same event', async () => {
    const receive = createWebhookReceiver();
    const onEvent = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    const [first, second] = await Promise.all([
      receive(await delivery(), SECRET, null, onEvent),
      receive(await delivery(), SECRET, null, onEvent),
    ]);
    expect([first, second]).toEqual([204, 204]);
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('fails a concurrent delivery when the first onEvent fails', async () => {
    const receive = createWebhookReceiver();
    const onEvent = vi.fn(
      () => new Promise<void>((_resolve, reject) => setTimeout(() => reject(new Error('cdn')), 10)),
    );
    const results = await Promise.allSettled([
      receive(await delivery(), SECRET, null, onEvent),
      receive(await delivery(), SECRET, null, onEvent),
    ]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('answers 401 for a bad signature, and purges nothing', async () => {
    const cache = cacheWithPost();
    const request = await delivery();
    request.headers.set('webhook-signature', 'v1,AAAA');
    expect(await createWebhookReceiver()(request, SECRET, cache)).toBe(401);
    expect(cache.size).toBe(2);
  });

  it('answers 401 for an old timestamp', async () => {
    const old = Math.floor(Date.now() / 1000) - 600;
    expect(await createWebhookReceiver()(await delivery(undefined, old), SECRET, null)).toBe(401);
  });

  it('answers 413 for a large body', async () => {
    const body = JSON.stringify({ ...event, padding: 'x'.repeat(70_000) });
    expect(await createWebhookReceiver()(await delivery(body), SECRET, null)).toBe(413);
  });

  it('answers 500 without a secret', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await createWebhookReceiver()(await delivery(), undefined, null)).toBe(500);
    error.mockRestore();
  });
});
