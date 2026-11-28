import { useState } from 'react';
import { Alert, Button, Checkbox, CheckboxGroup, Description, Label } from '@heroui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { API_SCOPES } from '../../access';
import { setAdminPath } from '../../client/admin-path';
import { messages, setConfiguredLocale } from '../../i18n/admin';
import type { OAuthConsentPageData } from '../../types';
import { useAdminHost } from '../host';
import { AuthLayout } from './auth-layout';
import { labels } from '../labels';

const text = messages({
  en: {
    impossibleTitle: 'Request not possible',
    impossibleDescription: 'Genga cannot give access to this application.',
    backToApp: 'Back to the application',
    title: 'Allow access',
    asksToAct: ' asks to act on this site on your behalf.',
    account: 'Account',
    application: 'Application',
    describedBy: 'Described by ',
    selfRegistered: 'Registered automatically. Genga cannot check its name.',
    announcedSite: (host: string) => `Announced site: ${host}`,
    returnTo: 'Return to',
    nativeTitle: 'Application on your computer',
    nativeDescription:
      'Genga cannot check the identity of an application installed on a computer. Continue only if you started this sign-in yourself.',
    grantedRights: 'Granted rights',
    grantedRightsDescription:
      'The rights that the application asks for are checked. They stay within the limits of your role.',
    publishWithoutEffect: ' Your role does not allow publishing: this right will have no effect.',
    revokeHint: 'You can remove this access at any time in Settings › Access tokens.',
    allow: 'Allow',
    deny: 'Deny',
  },
  fr: {
    impossibleTitle: 'Demande impossible',
    impossibleDescription: 'Genga ne peut pas donner accès à cette application.',
    backToApp: 'Revenir à l’application',
    title: 'Autoriser l’accès',
    asksToAct: ' demande à agir sur ce site en votre nom.',
    account: 'Compte',
    application: 'Application',
    describedBy: 'Décrite par ',
    selfRegistered: 'Enregistrée automatiquement. Genga ne peut pas vérifier son nom.',
    announcedSite: (host) => `Site annoncé : ${host}`,
    returnTo: 'Retour vers',
    nativeTitle: 'Application sur votre ordinateur',
    nativeDescription:
      'Genga ne peut pas vérifier l’identité d’une application installée sur un ordinateur. Continuez seulement si vous venez de lancer cette connexion vous-même.',
    grantedRights: 'Droits accordés',
    grantedRightsDescription:
      'Les droits demandés par l’application sont cochés. Ils restent dans la limite de votre rôle.',
    publishWithoutEffect: ' Votre rôle ne permet pas de publier : ce droit restera sans effet.',
    revokeHint: 'Vous pourrez retirer cet accès à tout moment dans Réglages › Jetons d’accès.',
    allow: 'Autoriser',
    deny: 'Refuser',
  },
});

export function OAuthConsentPage() {
  const loaded = useLoaderData() as OAuthConsentPageData;
  const answered = useActionData() as OAuthConsentPageData | undefined;
  const page = answered ?? loaded;
  setAdminPath(page.adminPath);
  setConfiguredLocale(page.locale);
  const t = text();
  const scopeLabels = labels().scopes;
  const busy = useNavigation().state !== 'idle';
  // The route module answers with a 302 to the client. The admin app opens the client URL itself.
  const reloadDocument = useAdminHost() === 'routes';
  const [scopes, setScopes] = useState<string[]>(page.valid ? page.scopes : []);

  if (!page.valid) {
    return (
      <AuthLayout title={t.impossibleTitle} description={t.impossibleDescription}>
        <p role="alert" className="text-sm">
          {page.message}
        </p>
        {page.returnUrl && (
          <p className="mt-4 text-sm">
            <a href={page.returnUrl} className="text-[var(--link)] underline underline-offset-2">
              {t.backToApp}
            </a>
          </p>
        )}
      </AuthLayout>
    );
  }

  const { client } = page;
  return (
    <AuthLayout
      wide
      title={t.title}
      description={
        <>
          <strong className="text-[var(--foreground)]">{client.name}</strong>
          {t.asksToAct}
        </>
      }
    >
      <Form
        method="post"
        reloadDocument={reloadDocument}
        action={`${page.adminPath}/oauth/authorize?${page.query}`}
        className="flex flex-col gap-5"
        aria-describedby={page.error ? 'consent-error' : undefined}
      >
        {page.error && (
          <Alert status="danger" id="consent-error">
            <Alert.Content>
              <Alert.Description>{page.error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-[var(--muted)]">{t.account}</dt>
          <dd className="min-w-0 break-words">
            {page.user.name ? `${page.user.name} (${page.user.email})` : page.user.email}
          </dd>
          <dt className="text-[var(--muted)]">{t.application}</dt>
          <dd className="min-w-0 break-words">
            {client.metadataUrl ? (
              <>
                {t.describedBy}
                <span className="genga-mono text-xs">{client.metadataUrl}</span>
              </>
            ) : (
              t.selfRegistered
            )}
            {client.siteHost && <span className="block text-[var(--muted)]">{t.announcedSite(client.siteHost)}</span>}
          </dd>
          <dt className="text-[var(--muted)]">{t.returnTo}</dt>
          <dd className="genga-mono min-w-0 break-all text-xs leading-5">{page.redirectTarget}</dd>
        </dl>

        {page.nativeRedirect && (
          <Alert status="warning">
            <Alert.Content>
              <Alert.Title>{t.nativeTitle}</Alert.Title>
              <Alert.Description>{t.nativeDescription}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        <CheckboxGroup value={scopes} onChange={setScopes} name="scope">
          <Label>{t.grantedRights}</Label>
          <Description>{t.grantedRightsDescription}</Description>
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
                  {scope === 'publish' && !page.canPublish ? t.publishWithoutEffect : ''}
                </Description>
              </Checkbox>
            ))}
          </div>
        </CheckboxGroup>

        <p className="text-xs text-[var(--muted)]">{t.revokeHint}</p>

        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            name="decision"
            value="allow"
            variant="primary"
            isPending={busy}
            isDisabled={!scopes.length}
          >
            {t.allow}
          </Button>
          <Button type="submit" name="decision" value="deny" variant="tertiary" isDisabled={busy}>
            {t.deny}
          </Button>
        </div>
      </Form>
    </AuthLayout>
  );
}
