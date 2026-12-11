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
import en from '../../i18n/locales/en/oauth-consent.json';
import fr from '../../i18n/locales/fr/oauth-consent.json';

const text = messages(en, fr);

export function OAuthConsentPage() {
  const loaded = useLoaderData() as OAuthConsentPageData;
  const answered = useActionData() as OAuthConsentPageData | undefined;
  const page = answered ?? loaded;
  setAdminPath(page.adminPath);
  setConfiguredLocale(page.locale);
  const t = text();
  const busy = useNavigation().state !== 'idle';
  // The route module answers with a 302 to the client. The admin app opens the client URL itself.
  const reloadDocument = useAdminHost() === 'routes';
  const [scopes, setScopes] = useState<string[]>(page.valid ? page.scopes : []);

  if (!page.valid) {
    return (
      <AuthLayout title={t('impossibleTitle')} description={t('impossibleDescription')}>
        <p role="alert" className="text-sm">
          {page.message}
        </p>
        {page.returnUrl && (
          <p className="mt-4 text-sm">
            <a href={page.returnUrl} className="text-[var(--link)] underline underline-offset-2">
              {t('backToApp')}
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
      title={t('title')}
      description={
        <>
          <strong className="text-[var(--foreground)]">{client.name || t('unnamedClient')}</strong>
          {t('asksToAct')}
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
          <dt className="text-[var(--muted)]">{t('account')}</dt>
          <dd className="min-w-0 break-words">
            {page.user.name ? `${page.user.name} (${page.user.email})` : page.user.email}
          </dd>
          <dt className="text-[var(--muted)]">{t('application')}</dt>
          <dd className="min-w-0 break-words">
            {client.metadataUrl ? (
              <>
                {t('describedBy')}
                <span className="genga-mono text-xs">{client.metadataUrl}</span>
              </>
            ) : (
              t('selfRegistered')
            )}
            {client.siteHost && (
              <span className="block text-[var(--muted)]">{t('announcedSite', { host: client.siteHost })}</span>
            )}
          </dd>
          <dt className="text-[var(--muted)]">{t('returnTo')}</dt>
          <dd className="genga-mono min-w-0 break-all text-xs leading-5">{page.redirectTarget}</dd>
        </dl>

        {page.nativeRedirect && (
          <Alert status="warning">
            <Alert.Content>
              <Alert.Title>{t('nativeTitle')}</Alert.Title>
              <Alert.Description>{t('nativeDescription')}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        <CheckboxGroup value={scopes} onChange={setScopes} name="scope">
          <Label>{t('grantedRights')}</Label>
          <Description>{t('grantedRightsDescription')}</Description>
          <div className="mt-2 flex flex-col gap-3">
            {API_SCOPES.map((scope) => (
              <Checkbox key={scope} value={scope}>
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <Label>{labels().scope(scope).label}</Label>
                </Checkbox.Content>
                <Description>
                  {labels().scope(scope).description}
                  {scope === 'publish' && !page.canPublish ? t('publishWithoutEffect') : ''}
                </Description>
              </Checkbox>
            ))}
          </div>
        </CheckboxGroup>

        <p className="text-xs text-[var(--muted)]">{t('revokeHint')}</p>

        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            name="decision"
            value="allow"
            variant="primary"
            isPending={busy}
            isDisabled={!scopes.length}
          >
            {t('allow')}
          </Button>
          <Button type="submit" name="decision" value="deny" variant="tertiary" isDisabled={busy}>
            {t('deny')}
          </Button>
        </div>
      </Form>
    </AuthLayout>
  );
}
