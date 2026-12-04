import type { GengaEvent } from 'genga/remote';
import { describe, expect, it, vi } from 'vitest';
import { gengaEndpoint, type GengaHandler } from '../src/handler';
import { fakeCache } from './context';

function fakeGenga() {
  let listener: ((event: GengaEvent) => void) | null = null;
  const genga = {
    handle: vi.fn(async (request: Request): Promise<Response | null> => {
      const { pathname } = new URL(request.url);
      if (pathname === '/admin/api/documents/1/publish') {
        listener?.({ tags: ['genga:c:posts', 'genga:d:posts:hello'] } as GengaEvent);
        return new Response('{}', { status: 200 });
      }
      return pathname.startsWith('/admin') ? new Response('admin') : null;
    }),
    events: {
      on: vi.fn((_type: '*', next: (event: GengaEvent) => void) => {
        listener = next;
        return () => {};
      }),
    },
  } satisfies GengaHandler;
  return genga;
}

describe('gengaEndpoint', () => {
  it('passes the request and the client address to genga.handle', async () => {
    const genga = fakeGenga();
    const request = new Request('https://www.example.com/admin/login');
    const response = await gengaEndpoint(genga)({ request, clientAddress: '203.0.113.7', cache: fakeCache() });
    expect(await response.text()).toBe('admin');
    expect(genga.handle).toHaveBeenCalledWith(request, { peerAddress: '203.0.113.7' });
  });

  it('answers 404 for a path that Genga does not serve', async () => {
    const request = new Request('https://www.example.com/media-kit');
    const response = await gengaEndpoint(fakeGenga())({ request, clientAddress: '::1', cache: fakeCache() });
    expect(response.status).toBe(404);
  });

  it('purges the tags of the events of a publish from the route cache', async () => {
    const genga = fakeGenga();
    const cache = fakeCache();
    const ALL = gengaEndpoint(genga);
    const publish = new Request('https://www.example.com/admin/api/documents/1/publish', { method: 'POST' });
    await ALL({ request: publish, clientAddress: '::1', cache });
    expect(cache.invalidate).toHaveBeenCalledWith({ tags: ['genga:c:posts', 'genga:d:posts:hello'] });

    await ALL({ request: new Request('https://www.example.com/admin'), clientAddress: '::1', cache });
    expect(cache.invalidate).toHaveBeenCalledOnce();
    expect(genga.events.on).toHaveBeenCalledOnce();
  });
});
