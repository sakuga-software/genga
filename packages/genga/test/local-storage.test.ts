import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localStorageAdapter } from '../src/server/storage/local';

describe('localStorageAdapter', () => {
  let directory = '';

  afterEach(async () => {
    vi.restoreAllMocks();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('writes one key from two puts in the same millisecond, and leaves no temporary file', async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'genga-local-'));
    const storage = localStorageAdapter(directory);
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    const body = new TextEncoder().encode('same bytes');
    await Promise.all([storage.put('ab-key.webp', body, 'image/webp'), storage.put('ab-key.webp', body, 'image/webp')]);
    expect(await readdir(path.join(directory, 'ab'))).toEqual(['ab-key.webp']);
  });
});
