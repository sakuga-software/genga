import { vi, type Mock } from 'vitest';

export type FakeCache = {
  enabled: boolean;
  set: Mock<(input: unknown) => void>;
  invalidate: Mock<(options: { tags?: string | string[]; path?: string }) => Promise<void>>;
  tags: string[];
  options: Record<string, never>;
};

/** A fake of `Astro.cache`. */
export function fakeCache(enabled = true): FakeCache {
  return { enabled, set: vi.fn(), invalidate: vi.fn(async () => {}), tags: [], options: {} };
}
