import type { TransactionSql } from 'postgres';
import type { GengaContext } from './context';

const CHANNEL = 'genga_cache';

/**
 * Tells the other processes on the database to clear the cache of these collections. Call it
 * inside the transaction of the change: Postgres sends the notification at commit only.
 */
export async function announceCacheChange(tx: TransactionSql, collections: string[]): Promise<void> {
  if (!collections.length) return;
  await tx`SELECT pg_notify(${CHANNEL}, ${JSON.stringify(collections)})`;
}

function collectionsOf(payload: string): string[] | null {
  try {
    const value: unknown = JSON.parse(payload);
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
  } catch {
    // An unknown payload clears the whole cache, below.
  }
  return null;
}

/**
 * Clears the cache of each collection that another process announces. While the listen
 * connection is down, notifications get lost: each new connection clears the whole cache.
 * Returns the function that stops to listen.
 */
export async function listenCacheChanges(ctx: GengaContext): Promise<() => Promise<void>> {
  let connected = false;
  const { unlisten } = await ctx.sql.listen(
    CHANNEL,
    (payload) => {
      const collections = collectionsOf(payload);
      if (!collections) return ctx.cache.clear();
      for (const name of collections) ctx.cache.invalidate(name);
    },
    () => {
      if (connected) ctx.cache.clear();
      connected = true;
    },
  );
  return unlisten;
}
