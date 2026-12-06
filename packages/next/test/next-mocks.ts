import { vi } from 'vitest';
import { nextState } from './next-state';

vi.mock('next/headers', () => ({
  draftMode: async () => ({
    get isEnabled() {
      return nextState.draftMode;
    },
    enable() {
      nextState.draftMode = true;
      nextState.cookies.set('__prerender_bypass', { value: 'build-preview-id', options: { sameSite: 'none' } });
    },
    disable() {
      nextState.draftMode = false;
      nextState.cookies.delete('__prerender_bypass');
    },
  }),
  headers: async () => new Headers(nextState.requestCookie ? { cookie: nextState.requestCookie } : {}),
  cookies: async () => ({
    get: (name: string) => {
      const cookie = nextState.cookies.get(name);
      return cookie ? { name, value: cookie.value } : undefined;
    },
    set: (name: string, value: string, options: Record<string, unknown> = {}) => {
      nextState.cookies.set(name, { value, options });
    },
    delete: (options: { name: string }) => {
      nextState.cookies.delete(options.name);
    },
  }),
}));

vi.mock('next/cache', () => ({
  revalidateTag: (tag: string, profile: unknown) => {
    if (tag === nextState.refuseTag) throw new Error('Invariant: static generation store missing');
    nextState.revalidated.push({ tag, profile });
  },
  unstable_cache: (read: () => Promise<unknown>, keys: string[], options: { tags: string[]; revalidate: number }) => {
    return async () => {
      // The Data Cache stores JSON: the mock gives back a copy, as a cache hit would. A read that
      // throws stores nothing.
      const value = JSON.parse(JSON.stringify(await read())) as unknown;
      nextState.cached.push({ keys, tags: options.tags, revalidate: options.revalidate });
      return value;
    };
  },
}));
