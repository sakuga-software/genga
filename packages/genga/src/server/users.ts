import type { TransactionSql } from 'postgres';
import { can, isRole } from '../access';
import type { PublicUser } from '../types';
import { isUuid } from '../uuid';
import { audit, toPublicUser, type GengaAuth } from './auth';
import type { GengaContext } from './context';
import { badRequest, forbidden, GengaError, isUniqueViolation, notFound } from './errors';
import { text } from '../i18n/messages';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createUsers(ctx: GengaContext, auth: GengaAuth) {
  const { sql } = ctx;

  function assertManager(user: PublicUser) {
    if (!can(user, 'users.manage')) throw forbidden();
  }

  async function list(user: PublicUser): Promise<PublicUser[]> {
    assertManager(user);
    const rows = await sql<Parameters<typeof toPublicUser>[0][]>`
      SELECT id, email, name, role, created_at, disabled_at FROM genga_users ORDER BY created_at
    `;
    return rows.map(toPublicUser);
  }

  function inviteUrl(token: string) {
    return `${ctx.siteUrl}${ctx.adminPath}/setup?token=${token}`;
  }

  async function invite(user: PublicUser, input: { email?: unknown; name?: unknown; role?: unknown }) {
    assertManager(user);
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
    if (!EMAIL_PATTERN.test(email)) throw badRequest(text('emailInvalid'));
    if (!isRole(input.role)) throw badRequest(text('roleUnknown'));
    try {
      const role = input.role;
      const { user: invited, token } = await sql.begin(async (tx) => {
        const created = await auth.invite(email, name, role, tx);
        await audit(tx, user.id, 'user.invite', { detail: { userId: created.user.id, role: created.user.role } });
        return created;
      });
      return { user: invited, link: inviteUrl(token) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new GengaError(409, 'email_taken', text('emailTaken'));
      throw error;
    }
  }

  /**
   * Closes the sessions of a disabled user, and revokes its API tokens and OAuth grants. The OAuth
   * tokens of the revoked grants go out too: a revoked grant has no use for them.
   */
  async function revokeAccess(tx: TransactionSql, userId: string) {
    await tx`DELETE FROM genga_sessions WHERE user_id = ${userId}`;
    const tokens = await tx`
      UPDATE genga_api_tokens SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL RETURNING id
    `;
    const grants = await tx<{ id: string }[]>`
      UPDATE genga_oauth_grants SET revoked_at = now() WHERE user_id = ${userId} AND revoked_at IS NULL RETURNING id
    `;
    if (grants.length) {
      await tx`DELETE FROM genga_oauth_tokens WHERE grant_id IN ${tx(grants.map((grant) => grant.id))}`;
    }
    return { revokedTokens: tokens.length, revokedGrants: grants.length };
  }

  /**
   * One transaction locks the target, the actor and all active admins, in id order.
   * Two admins who demote each other at the same time cannot leave zero admins.
   */
  async function update(user: PublicUser, id: string, input: { role?: unknown; disabled?: unknown }) {
    assertManager(user);
    if (!isUuid(id)) throw notFound(text('userNotFound'));
    if (input.role !== undefined && !isRole(input.role)) throw badRequest(text('roleUnknown'));
    const row = await sql.begin(async (tx) => {
      const locked = await tx<{ id: string; role: string; disabled_at: Date | null }[]>`
        SELECT id, role, disabled_at FROM genga_users
        WHERE id = ${id} OR id = ${user.id} OR (role = 'admin' AND disabled_at IS NULL)
        ORDER BY id FOR UPDATE
      `;
      const actor = locked.find((candidate) => candidate.id === user.id);
      if (
        !actor ||
        actor.disabled_at ||
        !isRole(actor.role) ||
        !can({ id: actor.id, role: actor.role }, 'users.manage')
      ) {
        throw forbidden();
      }
      const target = locked.find((candidate) => candidate.id === id);
      if (!target) throw notFound(text('userNotFound'));
      const demotes = input.role !== undefined && input.role !== 'admin' && target.role === 'admin';
      const disables = input.disabled === true && !target.disabled_at;
      if (id === user.id && (demotes || disables)) {
        throw badRequest(text('cannotRemoveOwnRights'));
      }
      const activeAdmins = locked.filter((candidate) => candidate.role === 'admin' && !candidate.disabled_at).length;
      if ((demotes || disables) && target.role === 'admin' && !target.disabled_at && activeAdmins <= 1) {
        throw badRequest(text('keepOneAdmin'));
      }
      if (input.role !== undefined) await tx`UPDATE genga_users SET role = ${input.role as string} WHERE id = ${id}`;
      if (typeof input.disabled === 'boolean') {
        await tx`UPDATE genga_users SET disabled_at = ${input.disabled ? tx`now()` : null} WHERE id = ${id}`;
      }
      const revoked = input.disabled === true ? await revokeAccess(tx, id) : {};
      await audit(tx, user.id, 'user.update', {
        detail: { userId: id, role: input.role, disabled: input.disabled, ...revoked },
      });
      const [updated] = await tx<Parameters<typeof toPublicUser>[0][]>`
        SELECT id, email, name, role, created_at, disabled_at FROM genga_users WHERE id = ${id}
      `;
      return updated;
    });
    return toPublicUser(row);
  }

  async function resetLink(user: PublicUser, id: string) {
    assertManager(user);
    if (!isUuid(id)) throw notFound(text('userNotFound'));
    const [target] = await sql`SELECT id FROM genga_users WHERE id = ${id}`;
    if (!target) throw notFound(text('userNotFound'));
    return { link: inviteUrl(await auth.resetLink(id)) };
  }

  return { list, invite, update, resetLink };
}

export type GengaUsers = ReturnType<typeof createUsers>;
