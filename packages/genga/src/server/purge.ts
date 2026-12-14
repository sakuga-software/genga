import type { Sql } from 'postgres';

/** Days that a used or expired link, an expired OAuth code and a revoked grant stay, for an investigation. */
export const ENDED_ACCESS_KEEP_DAYS = 30;

/**
 * Deletes the access rows that can never work again:
 *
 * - expired sessions and expired OAuth tokens, at once;
 * - setup and invitation links, 30 days after their use or their expiry;
 * - OAuth codes, 30 days after their expiry;
 * - revoked OAuth grants, 30 days after the revocation, with their tokens and codes.
 *
 * Each statement gives the same result if two replicas run it at the same time.
 */
export async function purgeEndedAccess(sql: Sql, now: Date): Promise<void> {
  const before = new Date(now.getTime() - ENDED_ACCESS_KEEP_DAYS * 86_400_000);
  await sql`DELETE FROM genga_sessions WHERE expires_at < ${now}`;
  await sql`DELETE FROM genga_tokens WHERE used_at < ${before} OR expires_at < ${before}`;
  await sql`DELETE FROM genga_oauth_codes WHERE expires_at < ${before}`;
  await sql`DELETE FROM genga_oauth_grants WHERE revoked_at < ${before}`;
  await sql`DELETE FROM genga_oauth_tokens WHERE expires_at < ${now}`;
}
