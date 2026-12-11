import { readdir } from 'node:fs/promises';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/server';
import { createUser, pngFile, request, SITE, useGenga } from './helpers';

const PASSWORD = 'a-long-test-password';

type AuditRow = { user_id: string | null; action: string; detail: Record<string, unknown> };

describe('audit log', () => {
  const ctx = useGenga();

  /** Makes each insert of `action` into genga_audit fail, as a full disk or a lost connection would. */
  async function breakAuditOf(action: string) {
    await ctx.genga.sql.unsafe(`
      CREATE OR REPLACE FUNCTION genga_test_audit_fails() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'audit insert failed'; END $$;
      CREATE TRIGGER genga_test_audit_fails BEFORE INSERT ON genga_audit FOR EACH ROW
      WHEN (NEW.action = '${action.replace(/[^a-z._]/g, '')}') EXECUTE FUNCTION genga_test_audit_fails();
    `);
  }

  afterEach(async () => {
    await ctx.genga.sql.unsafe(`
      DROP TRIGGER IF EXISTS genga_test_audit_fails ON genga_audit;
      DROP FUNCTION IF EXISTS genga_test_audit_fails();
    `);
  });

  async function auditRows(action: string): Promise<AuditRow[]> {
    return ctx.genga.sql<
      AuditRow[]
    >`SELECT user_id, action, detail FROM genga_audit WHERE action = ${action} ORDER BY id`;
  }

  async function userWithPassword() {
    const email = `${crypto.randomUUID()}@genga.test`;
    const user = await createUser(ctx.genga, 'editor', email);
    await ctx.genga.sql`UPDATE genga_users SET password_hash = ${await hashPassword(PASSWORD)} WHERE id = ${user.id}`;
    return { user, email };
  }

  const loginRequest = () => request('/admin/login', { headers: { 'x-forwarded-for': '203.0.113.7' } });

  describe('an audit entry commits or rolls back with its action', () => {
    it('rolls back an upload when its audit entry fails, and deletes its files', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const files = async () =>
        (await readdir(ctx.mediaDir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
      const before = (await files()).length;
      await breakAuditOf('media.upload');

      const file = await pngFile('orphan.png', { r: 9, g: 8, b: 7 });
      await expect(ctx.genga.media.upload(editor, file)).rejects.toThrow('audit insert failed');

      expect(await ctx.genga.sql`SELECT 1 FROM genga_media`).toHaveLength(0);
      expect(await files()).toHaveLength(before);
    });

    it('rolls back a publish when its audit entry fails', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Atomic' });
      await breakAuditOf('document.publish');

      await expect(ctx.genga.documents.publish(editor, id, 1)).rejects.toThrow('audit insert failed');

      const [row] = await ctx.genga.sql<{ published_version_id: string | null }[]>`
        SELECT published_version_id FROM genga_documents WHERE id = ${id}
      `;
      expect(row.published_version_id).toBeNull();
      const versions = await ctx.genga.sql`SELECT 1 FROM genga_versions WHERE document_id = ${id}`;
      expect(versions).toHaveLength(0);
      const events = await ctx.genga.sql`SELECT 1 FROM genga_events`;
      expect(events).toHaveLength(0);
    });

    it('keeps the schedule of a scheduled publish when its audit entry fails', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Scheduled' });
      await ctx.genga.documents.schedule(editor, id, { publishAt: new Date(Date.now() + 3_600_000).toISOString() });
      await ctx.genga.sql`UPDATE genga_schedules SET run_at = now() - interval '1 second' WHERE document_id = ${id}`;
      await breakAuditOf('document.publish');

      await expect(ctx.genga.documents.runScheduled(editor, id, 'publish')).rejects.toThrow('audit insert failed');

      expect(await ctx.genga.sql`SELECT 1 FROM genga_schedules WHERE document_id = ${id}`).toHaveLength(1);
      expect((await ctx.genga.documents.get(editor, id)).status).toBe('draft');
    });

    it('rolls back a delete when its audit entry fails', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Kept' });
      await breakAuditOf('document.delete');

      await expect(ctx.genga.documents.remove(editor, id)).rejects.toThrow('audit insert failed');

      const [row] = await ctx.genga.sql<{ deleted_at: Date | null }[]>`
        SELECT deleted_at FROM genga_documents WHERE id = ${id}
      `;
      expect(row.deleted_at).toBeNull();
    });

    it('creates no session when the audit entry of a login fails', async () => {
      const { email } = await userWithPassword();
      await breakAuditOf('login');

      await expect(ctx.genga.auth.login(loginRequest(), email, PASSWORD)).rejects.toThrow('audit insert failed');

      expect(await ctx.genga.sql`SELECT 1 FROM genga_sessions`).toHaveLength(0);
    });

    it('keeps a user enabled when the audit entry of the disable fails', async () => {
      const admin = await createUser(ctx.genga, 'admin');
      const target = await createUser(ctx.genga, 'editor');
      await ctx.genga.tokens.create(target, { name: 'CI', scopes: ['read'] });
      await breakAuditOf('user.update');

      await expect(ctx.genga.users.update(admin, target.id, { disabled: true })).rejects.toThrow('audit insert failed');

      const [row] = await ctx.genga.sql<{ disabled_at: Date | null }[]>`
        SELECT disabled_at FROM genga_users WHERE id = ${target.id}
      `;
      expect(row.disabled_at).toBeNull();
      expect(await ctx.genga.sql`SELECT 1 FROM genga_api_tokens WHERE revoked_at IS NULL`).toHaveLength(1);
    });
  });

  describe('best-effort entries', () => {
    it('answers 401 to a failed login, also when its audit entry fails', async () => {
      const { email } = await userWithPassword();
      await breakAuditOf('login_failed');

      await expect(ctx.genga.auth.login(loginRequest(), email, 'not-the-password')).rejects.toMatchObject({
        status: 401,
      });
    });

    it('logs out, also when its audit entry fails', async () => {
      const { email } = await userWithPassword();
      const { cookie } = await ctx.genga.auth.login(loginRequest(), email, PASSWORD);
      await breakAuditOf('logout');

      const cleared = await ctx.genga.auth.logout(request('/admin', { cookie }));

      expect(cleared).toContain('Max-Age=0');
      expect(await ctx.genga.sql`SELECT 1 FROM genga_sessions`).toHaveLength(0);
    });
  });

  describe('new entries', () => {
    it('records a failed login with the normalized email and the address, never the password', async () => {
      const { user, email } = await userWithPassword();

      await expect(
        ctx.genga.auth.login(loginRequest(), ` ${email.toUpperCase()} `, 'not-the-password'),
      ).rejects.toMatchObject({
        status: 401,
      });
      await expect(ctx.genga.auth.login(loginRequest(), 'nobody@genga.test', 'not-the-password')).rejects.toMatchObject(
        {
          status: 401,
        },
      );

      const rows = await auditRows('login_failed');
      expect(rows).toEqual([
        { user_id: user.id, action: 'login_failed', detail: { email, ip: '203.0.113.7' } },
        { user_id: null, action: 'login_failed', detail: { email: 'nobody@genga.test', ip: '203.0.113.7' } },
      ]);
      expect(JSON.stringify(rows)).not.toContain('not-the-password');
    });

    it('records a logout from the admin API', async () => {
      const { user, email } = await userWithPassword();
      const { cookie } = await ctx.genga.auth.login(loginRequest(), email, PASSWORD);

      const response = (await ctx.genga.handle(
        request('/admin/api/logout', { method: 'POST', cookie, headers: { origin: SITE } }),
      )) as Response;

      expect(response.status).toBe(303);
      expect(await auditRows('logout')).toEqual([{ user_id: user.id, action: 'logout', detail: {} }]);
    });

    it('records an alt text change from the admin API as media.update', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const cookie = await ctx.genga.auth.createSession(editor.id, request('/'));
      const { media } = await ctx.genga.media.upload(editor, await pngFile());

      const response = (await ctx.genga.handle(
        request(`/admin/api/media/${media.id}`, {
          method: 'PATCH',
          cookie,
          headers: { origin: SITE, 'content-type': 'application/json' },
          body: JSON.stringify({ alt: 'A new alt' }),
        }),
      )) as Response;

      expect(response.status).toBe(200);
      expect(await auditRows('media.update')).toEqual([
        { user_id: editor.id, action: 'media.update', detail: { mediaId: media.id } },
      ]);
    });

    it('records the explicit save of a version, not the autosave of the draft', async () => {
      const editor = await createUser(ctx.genga, 'editor');
      const { id } = await ctx.genga.documents.create(editor, 'journal', { title: 'Versioned' });
      await ctx.genga.documents.saveDraft(editor, id, { title: 'Versioned', slug: 'versioned' }, 1);

      const version = await ctx.genga.documents.saveVersion(editor, id, 'Before the review');

      const rows = await ctx.genga.sql<{ action: string; detail: Record<string, unknown> }[]>`
        SELECT action, detail FROM genga_audit WHERE document_id = ${id} ORDER BY id
      `;
      expect(rows).toEqual([
        { action: 'document.create', detail: {} },
        { action: 'document.save_version', detail: { versionId: version.id } },
      ]);
    });

    it('counts the revoked tokens and grants of a disabled user, and deletes the OAuth tokens', async () => {
      const admin = await createUser(ctx.genga, 'admin');
      const target = await createUser(ctx.genga, 'editor');
      await ctx.genga.tokens.create(target, { name: 'CI', scopes: ['read'] });
      await ctx.genga.tokens.create(target, { name: 'Deploy', scopes: ['read', 'write'] });
      await ctx.genga.sql`
        INSERT INTO genga_oauth_clients (id, kind, name, redirect_uris, auth_method)
        VALUES ('client-1', 'registered', 'An app', ${['https://app.example/callback']}, 'none')
      `;
      const [grant] = await ctx.genga.sql<{ id: string }[]>`
        INSERT INTO genga_oauth_grants (user_id, client_id, scopes, resource)
        VALUES (${target.id}, 'client-1', ${['read']}, ${`${SITE}/mcp`}) RETURNING id
      `;
      await ctx.genga.sql`
        INSERT INTO genga_oauth_tokens (token_hash, grant_id, kind, scopes, expires_at)
        VALUES ('hash-access', ${grant.id}, 'access', ${['read']}, now() + interval '1 hour'),
          ('hash-refresh', ${grant.id}, 'refresh', ${['read']}, now() + interval '30 days')
      `;

      await ctx.genga.users.update(admin, target.id, { disabled: true });

      expect(await auditRows('user.update')).toEqual([
        {
          user_id: admin.id,
          action: 'user.update',
          detail: { userId: target.id, disabled: true, revokedTokens: 2, revokedGrants: 1 },
        },
      ]);
      expect(await ctx.genga.sql`SELECT 1 FROM genga_oauth_tokens`).toHaveLength(0);
    });
  });
});
