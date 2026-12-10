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

type SyncContext = Pick<GengaContext, 'sql' | 'cache' | 'log'>;

/** Time between two tries to listen, after a failure. */
export const CACHE_SYNC_RETRY_MS = 30_000;

/**
 * Clears the cache of each collection that another process announces. While the listen
 * connection is down, notifications get lost: each new connection clears the whole cache.
 * Returns the function that stops to listen.
 */
export async function listenCacheChanges(ctx: SyncContext): Promise<() => Promise<void>> {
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

export type CacheSync = { stop(): Promise<void> };

/**
 * Starts `listenCacheChanges` and never rejects. A failure to listen (a pooler that refuses
 * `LISTEN`, a connection limit) must not stop the server: the cache then expires after its TTL,
 * and the listener tries again every `retryMs`. The first success after a failure clears the
 * whole cache, because the changes made in between were not announced.
 */
export async function startCacheSync(ctx: SyncContext, retryMs = CACHE_SYNC_RETRY_MS): Promise<CacheSync> {
  let stopped = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: Promise<void> | null = null;
  let unlisten: (() => Promise<void>) | null = null;

  async function attempt() {
    try {
      const stopListening = await listenCacheChanges(ctx);
      if (stopped) return await stopListening();
      unlisten = stopListening;
      if (failed) {
        ctx.cache.clear();
        ctx.log.info('[genga] Listening for the cache changes of other processes again.');
      }
    } catch (error) {
      if (stopped) return;
      if (!failed) {
        const reason = error instanceof Error ? error.message : String(error);
        ctx.log.warn(`[genga] Cannot listen for the cache changes of other processes (${reason}). Trying again.`);
      }
      failed = true;
      timer = setTimeout(retry, retryMs);
      timer.unref?.();
    }
  }

  function retry() {
    timer = null;
    pending = attempt();
  }

  pending = attempt();
  await pending;
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
      await pending;
      await unlisten?.();
      unlisten = null;
    },
  };
}
