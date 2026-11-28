import { useState } from 'react';
import { Alert, Button, Chip, Input, Label, ListBox, Select, Table, TextField, toast } from '@heroui/react';
import { Copy } from 'lucide-react';
import { Form, useLoaderData, useRevalidator } from 'react-router';
import { ROLES, type Role } from '../../access';
import { ApiError, apiRequest } from '../../client/api';
import type { PublicUser, UsersPageData } from '../../types';
import { messages } from '../../i18n/admin';
import { formatDate } from '../components/format';
import { PageHeader } from '../components/page-header';
import { labels } from '../labels';

const text = messages({
  en: {
    oneTimeLink: 'One-time link',
    sendLink: 'Send this link to the person. It expires in 7 days and works only once. It will not show again.',
    linkCopied: 'Link copied',
    copy: 'Copy',
    close: 'Close',
    inviteFailed: 'Could not invite.',
    disabled: (email: string) => `${email} is disabled. Their sessions are closed.`,
    userUpdated: 'User updated',
    actionFailed: 'Could not do this action.',
    title: 'Users',
    description: 'Authors write and change their own documents. Editors publish.',
    invite: 'Invite',
    email: 'Email',
    name: 'Name',
    role: 'Role',
    invitedRole: 'Role of the invited person',
    createInviteLink: 'Create the invitation link',
    person: 'Person',
    state: 'Status',
    actions: 'Actions',
    since: (date: string) => `since ${date}`,
    roleOf: (email: string) => `Role of ${email}`,
    disabledState: 'Disabled',
    active: 'Active',
    newPasswordLinkFor: (email: string) => `New password link for ${email}`,
    passwordLink: 'Password link',
    enable: 'Enable again',
    disable: 'Disable',
  },
  fr: {
    oneTimeLink: 'Lien à usage unique',
    sendLink: 'Envoyez ce lien à la personne. Il expire dans 7 jours et ne sert qu’une fois. Il ne s’affichera plus.',
    linkCopied: 'Lien copié',
    copy: 'Copier',
    close: 'Fermer',
    inviteFailed: 'Invitation impossible.',
    disabled: (email) => `${email} est désactivé. Ses sessions sont fermées.`,
    userUpdated: 'Utilisateur mis à jour',
    actionFailed: 'Action impossible.',
    title: 'Utilisateurs',
    description: 'Les auteurs écrivent et modifient leurs propres documents. Les éditeurs publient.',
    invite: 'Inviter',
    email: 'Email',
    name: 'Nom',
    role: 'Rôle',
    invitedRole: 'Rôle de la personne invitée',
    createInviteLink: 'Créer le lien d’invitation',
    person: 'Personne',
    state: 'État',
    actions: 'Actions',
    since: (date) => `depuis le ${date}`,
    roleOf: (email) => `Rôle de ${email}`,
    disabledState: 'Désactivé',
    active: 'Actif',
    newPasswordLinkFor: (email) => `Nouveau lien de mot de passe pour ${email}`,
    passwordLink: 'Lien de mot de passe',
    enable: 'Réactiver',
    disable: 'Désactiver',
  },
});

function RoleSelect({
  value,
  onChange,
  label,
  isDisabled,
}: {
  value: Role;
  onChange: (role: Role) => void;
  label: string;
  isDisabled?: boolean;
}) {
  const roleLabels = labels().roles;
  return (
    <Select
      value={value}
      onChange={(key) => key && onChange(key as Role)}
      isDisabled={isDisabled}
      aria-label={label}
      className="w-44"
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {ROLES.map((role) => (
            <ListBox.Item key={role} id={role} textValue={roleLabels[role]}>
              {roleLabels[role]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

function OneTimeLink({ link, onDone }: { link: string; onDone: () => void }) {
  const t = text();
  return (
    <Alert status="success" className="mb-6">
      <Alert.Content>
        <Alert.Title>{t.oneTimeLink}</Alert.Title>
        <Alert.Description>
          {t.sendLink}
          <span className="genga-mono mt-2 block break-all rounded bg-[var(--surface-secondary)] p-2 text-xs">
            {link}
          </span>
          <span className="mt-2 flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                void navigator.clipboard.writeText(link).then(() => toast.success(t.linkCopied));
              }}
            >
              <Copy aria-hidden className="size-4" /> {t.copy}
            </Button>
            <Button size="sm" variant="ghost" onPress={onDone}>
              {t.close}
            </Button>
          </span>
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

export function UsersPage() {
  const { users, currentUserId } = useLoaderData() as UsersPageData;
  const t = text();
  const revalidator = useRevalidator();
  const [role, setRole] = useState<Role>('author');
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function invite(form: HTMLFormElement) {
    const data = new FormData(form);
    setInviting(true);
    setError(null);
    try {
      const result = await apiRequest<{ link: string }>('users', {
        method: 'POST',
        json: { email: data.get('email'), name: data.get('name'), role },
      });
      setLink(result.link);
      form.reset();
      revalidator.revalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.inviteFailed);
    } finally {
      setInviting(false);
    }
  }

  async function update(user: PublicUser, change: { role?: Role; disabled?: boolean }) {
    try {
      await apiRequest(`users/${user.id}`, { method: 'PATCH', json: change });
      toast.success(change.disabled === true ? t.disabled(user.email) : t.userUpdated);
      revalidator.revalidate();
    } catch (caught) {
      toast.danger(caught instanceof ApiError ? caught.message : t.actionFailed);
    }
  }

  async function reset(user: PublicUser) {
    try {
      const result = await apiRequest<{ link: string }>(`users/${user.id}/reset`, { method: 'POST' });
      setLink(result.link);
    } catch (caught) {
      toast.danger(caught instanceof ApiError ? caught.message : t.actionFailed);
    }
  }

  return (
    <div className="p-6 md:p-10">
      <PageHeader title={t.title} description={t.description} />
      {link && <OneTimeLink link={link} onDone={() => setLink(null)} />}
      <section
        aria-labelledby="invite-heading"
        className="mb-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 id="invite-heading" className="genga-display mb-4 text-lg font-semibold">
          {t.invite}
        </h2>
        <Form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void invite(event.currentTarget);
          }}
        >
          <TextField name="email" type="email" isRequired className="min-w-64 flex-1">
            <Label>{t.email}</Label>
            <Input />
          </TextField>
          <TextField name="name" className="min-w-48 flex-1">
            <Label>{t.name}</Label>
            <Input />
          </TextField>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium" id="invite-role">
              {t.role}
            </span>
            <RoleSelect value={role} onChange={setRole} label={t.invitedRole} />
          </div>
          <Button type="submit" variant="primary" isPending={inviting}>
            {t.createInviteLink}
          </Button>
        </Form>
        {error && (
          <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </section>
      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t.title} className="min-w-[720px]">
            <Table.Header>
              <Table.Column isRowHeader>{t.person}</Table.Column>
              <Table.Column>{t.role}</Table.Column>
              <Table.Column>{t.state}</Table.Column>
              <Table.Column>{t.actions}</Table.Column>
            </Table.Header>
            <Table.Body>
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                return (
                  <Table.Row key={user.id} id={user.id}>
                    <Table.Cell>
                      <span className="block font-medium">{user.name || user.email}</span>
                      <span className="block text-xs text-[var(--muted)]">
                        {user.email} · {t.since(formatDate(user.createdAt))}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <RoleSelect
                        value={user.role}
                        onChange={(next) => void update(user, { role: next })}
                        label={t.roleOf(user.email)}
                        isDisabled={isSelf}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <Chip size="sm" variant="soft" color={user.disabled ? 'danger' : 'success'}>
                        {user.disabled ? t.disabledState : t.active}
                      </Chip>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onPress={() => void reset(user)}
                          aria-label={t.newPasswordLinkFor(user.email)}
                        >
                          {t.passwordLink}
                        </Button>
                        {!isSelf && (
                          <Button
                            size="sm"
                            variant={user.disabled ? 'secondary' : 'danger-soft'}
                            onPress={() => void update(user, { disabled: !user.disabled })}
                          >
                            {user.disabled ? t.enable : t.disable}
                          </Button>
                        )}
                      </div>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
    </div>
  );
}
