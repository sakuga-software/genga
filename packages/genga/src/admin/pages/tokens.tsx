import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertDialog,
  Button,
  Checkbox,
  CheckboxGroup,
  Chip,
  Description,
  Input,
  Label,
  ListBox,
  Select,
  Table,
  TextField,
  toast,
} from '@heroui/react';
import { Copy } from 'lucide-react';
import { Form, useLoaderData, useRevalidator } from 'react-router';
import { API_SCOPES, type ApiScope } from '../../access';
import { ApiError, apiRequest } from '../../client/api';
import type { ApiTokenItem, OAuthGrantItem, TokensPageData } from '../../types';
import { messages } from '../../i18n/admin';
import { formatDate, formatDateTime, formatTime } from '../components/format';
import { LiveRegion } from '../components/live-region';
import { PageHeader } from '../components/page-header';
import { labels } from '../labels';

const EXPIRY_OPTIONS = [
  { id: '30', days: 30 },
  { id: '90', days: 90 },
  { id: '365', days: 365 },
  { id: 'never', days: null },
] as const;

type ExpiryId = (typeof EXPIRY_OPTIONS)[number]['id'];

const text = messages<{
  expiryOptions: Record<ExpiryId, string>;
  tokenCreated: string;
  copyNow: string;
  copied: (time: string) => string;
  copyFailed: string;
  copyToken: string;
  tokenCopiedDone: string;
  expired: string;
  never: string;
  noActiveToken: string;
  name: string;
  person: string;
  scopes: string;
  lastUsed: string;
  createdOn: string;
  expiration: string;
  actions: string;
  application: string;
  connectedOn: string;
  revokeTokenLabel: (name: string, owner: string | null) => string;
  disconnectLabel: (client: string, owner: string | null) => string;
  revoke: string;
  disconnect: string;
  selfRegistered: string;
  createFailed: string;
  tokenRevoked: (name: string) => string;
  grantDisconnected: (client: string) => string;
  revokeFailed: string;
  title: string;
  description: string;
  connectedApps: string;
  addAddressBefore: string;
  addAddressAfter: string;
  noConnectedApp: string;
  newToken: string;
  namePlaceholder: string;
  nameDescription: string;
  publishWithoutEffect: string;
  createToken: string;
  myTokens: string;
  othersTokens: string;
  othersTokensDescription: string;
  othersApps: string;
  othersAppsDescription: string;
  confirmTitle: (kind: 'token' | 'grant', name: string) => string;
  confirmGrant: string;
  confirmToken: string;
  cancel: string;
}>({
  en: {
    expiryOptions: { '30': '30 days', '90': '90 days', '365': '1 year', never: 'Never' },
    tokenCreated: 'Token created',
    copyNow: 'Copy this token now: it will not show again. Keep it like a password.',
    copied: (time) => `Token copied to the clipboard at ${time}.`,
    copyFailed: 'The copy failed. Select the token and copy it by hand.',
    copyToken: 'Copy the token',
    tokenCopiedDone: 'I copied the token',
    expired: 'Expired',
    never: 'Never',
    noActiveToken: 'No active token.',
    name: 'Name',
    person: 'Person',
    scopes: 'Scopes',
    lastUsed: 'Last used',
    createdOn: 'Created on',
    expiration: 'Expiration',
    actions: 'Actions',
    application: 'Application',
    connectedOn: 'Connected on',
    revokeTokenLabel: (name, owner) => `Revoke the token ${name}${owner ? ` of ${owner}` : ''}`,
    disconnectLabel: (client, owner) => `Disconnect ${client}${owner ? ` for ${owner}` : ''}`,
    revoke: 'Revoke',
    disconnect: 'Disconnect',
    selfRegistered: 'Registered automatically',
    createFailed: 'Could not create the token.',
    tokenRevoked: (name) => `The token “${name}” is revoked.`,
    grantDisconnected: (client) => `“${client}” is disconnected.`,
    revokeFailed: 'Could not revoke.',
    title: 'Access tokens',
    description:
      'An MCP client (Claude, Cursor, VS Code) acts on your behalf with an OAuth connection or with a token. Its rights are its scopes, within the limits of your role.',
    connectedApps: 'Connected applications',
    addAddressBefore: 'Add the address ',
    addAddressAfter: ' to your MCP client. It opens a Genga page that asks for your consent: no token to copy.',
    noConnectedApp: 'No connected application.',
    newToken: 'New token',
    namePlaceholder: 'Claude Code, laptop',
    nameDescription: 'To recognize the token in the list.',
    publishWithoutEffect: ' Your role does not allow publishing: this scope will have no effect.',
    createToken: 'Create the token',
    myTokens: 'My tokens',
    othersTokens: 'Tokens of other people',
    othersTokensDescription: 'As an administrator, you can revoke the token of any person.',
    othersApps: 'Applications of other people',
    othersAppsDescription: 'As an administrator, you can disconnect the application of any person.',
    confirmTitle: (kind, name) => `${kind === 'grant' ? 'Disconnect' : 'Revoke'} “${name}”?`,
    confirmGrant: 'The application loses access immediately. To connect it again, you must allow it again.',
    confirmToken: 'The clients that use this token lose access immediately. This action is permanent.',
    cancel: 'Cancel',
  },
  fr: {
    expiryOptions: { '30': '30 jours', '90': '90 jours', '365': '1 an', never: 'Jamais' },
    tokenCreated: 'Jeton créé',
    copyNow: 'Copiez ce jeton maintenant : il ne s’affichera plus. Gardez-le comme un mot de passe.',
    copied: (time) => `Jeton copié dans le presse-papiers à ${time}.`,
    copyFailed: 'La copie a échoué. Sélectionnez le jeton et copiez-le à la main.',
    copyToken: 'Copier le jeton',
    tokenCopiedDone: 'J’ai copié le jeton',
    expired: 'Expiré',
    never: 'Jamais',
    noActiveToken: 'Aucun jeton actif.',
    name: 'Nom',
    person: 'Personne',
    scopes: 'Portées',
    lastUsed: 'Dernière utilisation',
    createdOn: 'Créé le',
    expiration: 'Expiration',
    actions: 'Actions',
    application: 'Application',
    connectedOn: 'Connectée le',
    revokeTokenLabel: (name, owner) => `Révoquer le jeton ${name}${owner ? ` de ${owner}` : ''}`,
    disconnectLabel: (client, owner) => `Déconnecter ${client}${owner ? ` de ${owner}` : ''}`,
    revoke: 'Révoquer',
    disconnect: 'Déconnecter',
    selfRegistered: 'Enregistrée automatiquement',
    createFailed: 'Création impossible.',
    tokenRevoked: (name) => `Le jeton « ${name} » est révoqué.`,
    grantDisconnected: (client) => `« ${client} » est déconnectée.`,
    revokeFailed: 'Révocation impossible.',
    title: 'Jetons d’accès',
    description:
      'Un client MCP (Claude, Cursor, VS Code) agit en votre nom avec une connexion OAuth ou avec un jeton. Ses droits sont ses portées, dans la limite de votre rôle.',
    connectedApps: 'Applications connectées',
    addAddressBefore: 'Ajoutez l’adresse ',
    addAddressAfter:
      ' dans votre client MCP. Il ouvre une page de Genga qui demande votre accord : aucun jeton à copier.',
    noConnectedApp: 'Aucune application connectée.',
    newToken: 'Nouveau jeton',
    namePlaceholder: 'Claude Code, portable',
    nameDescription: 'Pour reconnaître le jeton dans la liste.',
    publishWithoutEffect: ' Votre rôle ne permet pas de publier : cette portée restera sans effet.',
    createToken: 'Créer le jeton',
    myTokens: 'Mes jetons',
    othersTokens: 'Jetons des autres personnes',
    othersTokensDescription: 'En tant qu’administrateur, vous pouvez révoquer le jeton de toute personne.',
    othersApps: 'Applications des autres personnes',
    othersAppsDescription: 'En tant qu’administrateur, vous pouvez déconnecter l’application de toute personne.',
    confirmTitle: (kind, name) => `${kind === 'grant' ? 'Déconnecter' : 'Révoquer'} « ${name} » ?`,
    confirmGrant: 'L’application perd l’accès tout de suite. Pour la reconnecter, il faudra l’autoriser à nouveau.',
    confirmToken: 'Les clients qui utilisent ce jeton perdent l’accès tout de suite. Cette action est définitive.',
    cancel: 'Annuler',
  },
});

function NewToken({ token, onDone }: { token: string; onDone: () => void }) {
  const t = text();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <Alert status="success" className="mb-6">
      <Alert.Content>
        <Alert.Title>
          <span ref={titleRef} tabIndex={-1} className="outline-none">
            {t.tokenCreated}
          </span>
        </Alert.Title>
        <Alert.Description>
          {t.copyNow}
          <span className="genga-mono mt-2 block break-all rounded bg-[var(--surface-secondary)] p-2 text-xs">
            {token}
          </span>
          <span className="mt-2 flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                void navigator.clipboard.writeText(token).then(
                  () => setAnnouncement(t.copied(formatTime(new Date()))),
                  () => setAnnouncement(t.copyFailed),
                );
              }}
            >
              <Copy aria-hidden className="size-4" /> {t.copyToken}
            </Button>
            <Button size="sm" variant="ghost" onPress={onDone}>
              {t.tokenCopiedDone}
            </Button>
          </span>
        </Alert.Description>
      </Alert.Content>
      <LiveRegion message={announcement} minIntervalMs={0} />
    </Alert>
  );
}

function ScopeChips({ scopes }: { scopes: ApiScope[] }) {
  const scopeLabels = labels().scopes;
  return (
    <span className="flex flex-wrap gap-1">
      {scopes.map((scope) => (
        <Chip key={scope} size="sm" variant="soft">
          {scopeLabels[scope].label}
        </Chip>
      ))}
    </span>
  );
}

function Expiry({ token }: { token: ApiTokenItem }) {
  const t = text();
  if (token.expired) {
    return (
      <Chip size="sm" variant="soft" color="danger">
        {t.expired}
      </Chip>
    );
  }
  return <>{token.expiresAt ? formatDate(token.expiresAt) : t.never}</>;
}

function TokensTable({
  label,
  tokens,
  showOwner,
  onRevoke,
}: {
  label: string;
  tokens: ApiTokenItem[];
  showOwner: boolean;
  onRevoke: (token: ApiTokenItem) => void;
}) {
  const t = text();
  if (!tokens.length) {
    return <p className="text-sm text-[var(--muted)]">{t.noActiveToken}</p>;
  }
  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content aria-label={label} className="min-w-[760px]">
          <Table.Header>
            <Table.Column isRowHeader>{t.name}</Table.Column>
            {showOwner ? <Table.Column>{t.person}</Table.Column> : null}
            <Table.Column>{t.scopes}</Table.Column>
            <Table.Column>{t.lastUsed}</Table.Column>
            <Table.Column>{t.createdOn}</Table.Column>
            <Table.Column>{t.expiration}</Table.Column>
            <Table.Column>{t.actions}</Table.Column>
          </Table.Header>
          <Table.Body>
            {tokens.map((token) => (
              <Table.Row key={token.id} id={token.id}>
                <Table.Cell>
                  <span className="font-medium">{token.name}</span>
                </Table.Cell>
                {showOwner ? <Table.Cell>{token.user.name || token.user.email}</Table.Cell> : null}
                <Table.Cell>
                  <ScopeChips scopes={token.scopes} />
                </Table.Cell>
                <Table.Cell>{token.lastUsedAt ? formatDateTime(token.lastUsedAt) : t.never}</Table.Cell>
                <Table.Cell>{formatDate(token.createdAt)}</Table.Cell>
                <Table.Cell>
                  <Expiry token={token} />
                </Table.Cell>
                <Table.Cell>
                  <Button
                    size="sm"
                    variant="danger-soft"
                    onPress={() => onRevoke(token)}
                    aria-label={t.revokeTokenLabel(token.name, showOwner ? token.user.email : null)}
                  >
                    {t.revoke}
                  </Button>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}

function GrantsTable({
  label,
  grants,
  showOwner,
  onRevoke,
}: {
  label: string;
  grants: OAuthGrantItem[];
  showOwner: boolean;
  onRevoke: (grant: OAuthGrantItem) => void;
}) {
  const t = text();
  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content aria-label={label} className="min-w-[760px]">
          <Table.Header>
            <Table.Column isRowHeader>{t.application}</Table.Column>
            {showOwner ? <Table.Column>{t.person}</Table.Column> : null}
            <Table.Column>{t.scopes}</Table.Column>
            <Table.Column>{t.lastUsed}</Table.Column>
            <Table.Column>{t.connectedOn}</Table.Column>
            <Table.Column>{t.actions}</Table.Column>
          </Table.Header>
          <Table.Body>
            {grants.map((grant) => (
              <Table.Row key={grant.id} id={grant.id}>
                <Table.Cell>
                  <span className="font-medium">{grant.clientName}</span>
                  <span className="block text-xs text-[var(--muted)]">{grant.clientHost ?? t.selfRegistered}</span>
                </Table.Cell>
                {showOwner ? <Table.Cell>{grant.user.name || grant.user.email}</Table.Cell> : null}
                <Table.Cell>
                  <ScopeChips scopes={grant.scopes} />
                </Table.Cell>
                <Table.Cell>{grant.lastUsedAt ? formatDateTime(grant.lastUsedAt) : t.never}</Table.Cell>
                <Table.Cell>{formatDate(grant.createdAt)}</Table.Cell>
                <Table.Cell>
                  <Button
                    size="sm"
                    variant="danger-soft"
                    onPress={() => onRevoke(grant)}
                    aria-label={t.disconnectLabel(grant.clientName, showOwner ? grant.user.email : null)}
                  >
                    {t.disconnect}
                  </Button>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}

type Revocation = { kind: 'token'; item: ApiTokenItem } | { kind: 'grant'; item: OAuthGrantItem };

function revocationName(revocation: Revocation | null): string {
  if (!revocation) return '';
  return revocation.kind === 'token' ? revocation.item.name : revocation.item.clientName;
}

export function TokensPage() {
  const { tokens, allTokens, grants, allGrants, mcpUrl, currentUserId, canPublish } = useLoaderData() as TokensPageData;
  const t = text();
  const scopeLabels = labels().scopes;
  const revalidator = useRevalidator();
  const [scopes, setScopes] = useState<string[]>(['read', 'write']);
  const [expiry, setExpiry] = useState<string>('90');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The dialog keeps its target after it closes, so its title stays during the exit animation.
  const [confirm, setConfirm] = useState<Revocation | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  async function create(form: HTMLFormElement) {
    const data = new FormData(form);
    const days = EXPIRY_OPTIONS.find((option) => option.id === expiry)?.days ?? null;
    setCreating(true);
    setError(null);
    try {
      const result = await apiRequest<{ token: string }>('tokens', {
        method: 'POST',
        json: {
          name: data.get('name'),
          scopes,
          expiresAt: days === null ? null : new Date(Date.now() + days * 24 * 60 * 60_000).toISOString(),
        },
      });
      setCreated(result.token);
      form.reset();
      revalidator.revalidate();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.createFailed);
    } finally {
      setCreating(false);
    }
  }

  async function revoke(revocation: Revocation) {
    setRevoking(true);
    try {
      if (revocation.kind === 'token') {
        await apiRequest(`tokens/${revocation.item.id}`, { method: 'DELETE' });
        toast.success(t.tokenRevoked(revocation.item.name));
      } else {
        await apiRequest(`grants/${revocation.item.id}`, { method: 'DELETE' });
        toast.success(t.grantDisconnected(revocation.item.clientName));
      }
      setConfirmOpen(false);
      revalidator.revalidate();
    } catch (caught) {
      toast.danger(caught instanceof ApiError ? caught.message : t.revokeFailed);
    } finally {
      setRevoking(false);
    }
  }

  function askRevoke(revocation: Revocation) {
    setConfirm(revocation);
    setConfirmOpen(true);
  }

  const askRevokeToken = (item: ApiTokenItem) => askRevoke({ kind: 'token', item });
  const askRevokeGrant = (item: OAuthGrantItem) => askRevoke({ kind: 'grant', item });
  const others = allTokens?.filter((token) => token.user.id !== currentUserId) ?? null;
  const otherGrants = allGrants?.filter((grant) => grant.user.id !== currentUserId) ?? null;

  return (
    <div className="p-6 md:p-10">
      <PageHeader title={t.title} description={t.description} />
      {mcpUrl && (
        <section
          aria-labelledby="apps-heading"
          className="mb-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
        >
          <h2 id="apps-heading" className="genga-display mb-1 text-lg font-semibold">
            {t.connectedApps}
          </h2>
          <p className="mb-4 text-sm text-[var(--muted)]">
            {t.addAddressBefore}
            <span className="genga-mono break-all text-[var(--foreground)]">{mcpUrl}</span>
            {t.addAddressAfter}
          </p>
          {grants.length ? (
            <GrantsTable label={t.connectedApps} grants={grants} showOwner={false} onRevoke={askRevokeGrant} />
          ) : (
            <p className="text-sm text-[var(--muted)]">{t.noConnectedApp}</p>
          )}
        </section>
      )}
      {created && <NewToken token={created} onDone={() => setCreated(null)} />}
      <section
        aria-labelledby="new-token-heading"
        className="mb-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 id="new-token-heading" className="genga-display mb-4 text-lg font-semibold">
          {t.newToken}
        </h2>
        <Form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void create(event.currentTarget);
          }}
        >
          <div className="flex flex-wrap items-start gap-3">
            <TextField name="name" isRequired maxLength={100} className="min-w-64 flex-1">
              <Label>{t.name}</Label>
              <Input placeholder={t.namePlaceholder} />
              <Description>{t.nameDescription}</Description>
            </TextField>
            <Select value={expiry} onChange={(key) => key && setExpiry(String(key))} className="w-44">
              <Label>{t.expiration}</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {EXPIRY_OPTIONS.map((option) => (
                    <ListBox.Item key={option.id} id={option.id} textValue={t.expiryOptions[option.id]}>
                      {t.expiryOptions[option.id]}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>
          <CheckboxGroup value={scopes} onChange={setScopes} isRequired name="scopes">
            <Label>{t.scopes}</Label>
            <div className="mt-2 flex flex-col gap-3">
              {API_SCOPES.map((scope) => (
                <Checkbox key={scope} value={scope}>
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Label>{scopeLabels[scope].label}</Label>
                  </Checkbox.Content>
                  <Description>
                    {scopeLabels[scope].description}
                    {scope === 'publish' && !canPublish ? t.publishWithoutEffect : ''}
                  </Description>
                </Checkbox>
              ))}
            </div>
          </CheckboxGroup>
          <div>
            <Button type="submit" variant="primary" isPending={creating} isDisabled={!scopes.length}>
              {t.createToken}
            </Button>
          </div>
        </Form>
        {error && (
          <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </section>

      <section aria-labelledby="my-tokens-heading" className="mb-10">
        <h2 id="my-tokens-heading" className="genga-display mb-4 text-lg font-semibold">
          {t.myTokens}
        </h2>
        <TokensTable label={t.myTokens} tokens={tokens} showOwner={false} onRevoke={askRevokeToken} />
      </section>

      {others && (
        <section aria-labelledby="all-tokens-heading">
          <h2 id="all-tokens-heading" className="genga-display mb-1 text-lg font-semibold">
            {t.othersTokens}
          </h2>
          <p className="mb-4 text-sm text-[var(--muted)]">{t.othersTokensDescription}</p>
          <TokensTable label={t.othersTokens} tokens={others} showOwner onRevoke={askRevokeToken} />
        </section>
      )}

      {otherGrants && mcpUrl && (
        <section aria-labelledby="all-grants-heading" className="mt-10">
          <h2 id="all-grants-heading" className="genga-display mb-1 text-lg font-semibold">
            {t.othersApps}
          </h2>
          <p className="mb-4 text-sm text-[var(--muted)]">{t.othersAppsDescription}</p>
          {otherGrants.length ? (
            <GrantsTable label={t.othersApps} grants={otherGrants} showOwner onRevoke={askRevokeGrant} />
          ) : (
            <p className="text-sm text-[var(--muted)]">{t.noConnectedApp}</p>
          )}
        </section>
      )}

      <AlertDialog.Backdrop isOpen={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>
                {t.confirmTitle(confirm?.kind ?? 'token', revocationName(confirm))}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{confirm?.kind === 'grant' ? t.confirmGrant : t.confirmToken}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {t.cancel}
              </Button>
              <Button variant="danger" isPending={revoking} onPress={() => confirm && void revoke(confirm)}>
                {confirm?.kind === 'grant' ? t.disconnect : t.revoke}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
