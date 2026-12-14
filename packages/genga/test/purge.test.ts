import { describe, expect, it } from 'vitest';
import { purgeEndedAccess } from '../src/server/purge';
import { createUser, useGenga } from './helpers';

const DAY = 86_400_000;

describe('purgeEndedAccess', () => {
  const ctx = useGenga();

  it('deletes the access rows that ended, and keeps the live ones', async () => {
    const { sql } = ctx.genga;
    const user = await createUser(ctx.genga, 'admin', `${crypto.randomUUID()}@genga.test`);
    const now = new Date();
    const ago = (days: number) => new Date(now.getTime() - days * DAY);
    const later = new Date(now.getTime() + DAY);
    const hash = () => crypto.randomUUID();

    await sql`
      INSERT INTO genga_sessions (user_id, token_hash, expires_at) VALUES
        (${user.id}, 'session-expired', ${ago(1)}),
        (${user.id}, 'session-live', ${later})
    `;
    await sql`
      INSERT INTO genga_tokens (kind, token_hash, user_id, email, expires_at, used_at) VALUES
        ('invite', 'link-used-long-ago', ${user.id}, null, ${later}, ${ago(31)}),
        ('invite', 'link-expired-long-ago', ${user.id}, null, ${ago(31)}, null),
        ('invite', 'link-used-recently', ${user.id}, null, ${later}, ${ago(2)}),
        ('invite', 'link-expired-recently', ${user.id}, null, ${ago(2)}, null),
        ('invite', 'link-live', ${user.id}, null, ${later}, null)
    `;
    await sql`
      INSERT INTO genga_oauth_clients (id, kind, name, redirect_uris, auth_method)
      VALUES ('client-purge', 'registered', 'Purge test', ${['https://app.example/callback']}, 'none')
    `;
    const grant = async (revokedAt: Date | null) => {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO genga_oauth_grants (user_id, client_id, scopes, resource, revoked_at)
        VALUES (${user.id}, 'client-purge', ${['read']}, 'https://cms.example/mcp', ${revokedAt})
        RETURNING id
      `;
      return row.id;
    };
    const revokedLongAgo = await grant(ago(31));
    const revokedRecently = await grant(ago(2));
    const live = await grant(null);
    await sql`
      INSERT INTO genga_oauth_tokens (token_hash, grant_id, kind, scopes, expires_at) VALUES
        ('token-of-old-grant', ${revokedLongAgo}, 'refresh', ${['read']}, ${later}),
        ('token-expired', ${live}, 'access', ${['read']}, ${ago(1)}),
        ('token-live', ${live}, 'refresh', ${['read']}, ${later}),
        ('token-of-recent-grant', ${revokedRecently}, 'refresh', ${['read']}, ${later})
    `;
    await sql`
      INSERT INTO genga_oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, scopes, resource, expires_at)
      VALUES
        (${hash()}, 'client-purge', ${user.id}, 'https://app.example/callback', 'c', ${['read']}, 'r', ${ago(31)}),
        ('code-recent', 'client-purge', ${user.id}, 'https://app.example/callback', 'c', ${['read']}, 'r', ${ago(2)})
    `;

    await purgeEndedAccess(sql, now);
    await purgeEndedAccess(sql, now);

    const column = async (query: Promise<{ key: string }[]>) => (await query).map((row) => row.key).sort();
    expect(await column(sql`SELECT token_hash AS key FROM genga_sessions WHERE user_id = ${user.id}`)).toEqual([
      'session-live',
    ]);
    expect(await column(sql`SELECT token_hash AS key FROM genga_tokens WHERE token_hash LIKE 'link-%'`)).toEqual([
      'link-expired-recently',
      'link-live',
      'link-used-recently',
    ]);
    expect(await column(sql`SELECT id::text AS key FROM genga_oauth_grants WHERE client_id = 'client-purge'`)).toEqual(
      [live, revokedRecently].sort(),
    );
    expect(
      await column(
        sql`SELECT token_hash AS key FROM genga_oauth_tokens WHERE grant_id IN (${live}, ${revokedRecently}, ${revokedLongAgo})`,
      ),
    ).toEqual(['token-live', 'token-of-recent-grant']);
    expect(await column(sql`SELECT code_hash AS key FROM genga_oauth_codes WHERE client_id = 'client-purge'`)).toEqual([
      'code-recent',
    ]);
  });
});
