import { Alert, Button, Input, Label, TextField } from '@heroui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { setAdminPath } from '../../client/admin-path';
import { messages, setConfiguredLocale } from '../../i18n/admin';
import type { FormResult, LoginPageData } from '../../types';
import { AuthLayout } from './auth-layout';
import en from '../../i18n/locales/en/login.json';
import fr from '../../i18n/locales/fr/login.json';

const text = messages(en, fr);

export function LoginPage() {
  const { needsSetup, next, adminPath, locale } = useLoaderData() as LoginPageData;
  setAdminPath(adminPath);
  setConfiguredLocale(locale);
  const t = text();
  const result = useActionData() as FormResult | undefined;
  const busy = useNavigation().state !== 'idle';

  if (needsSetup) {
    return (
      <AuthLayout title={t('firstStart')} description={t('noAccount')}>
        <p className="text-sm text-[var(--muted)]">{t('openSetupLink')}</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('title')} description={t('description')}>
      <Form method="post" className="flex flex-col gap-4" aria-describedby={result?.error ? 'login-error' : undefined}>
        <input type="hidden" name="next" value={next} />
        {result?.error && (
          <Alert status="danger" id="login-error">
            <Alert.Content>
              <Alert.Description>{result.error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        <TextField name="email" type="email" isRequired autoComplete="username">
          <Label>{t('email')}</Label>
          <Input />
        </TextField>
        <TextField name="password" type="password" isRequired autoComplete="current-password">
          <Label>{t('password')}</Label>
          <Input />
        </TextField>
        <Button type="submit" variant="primary" fullWidth isPending={busy}>
          {t('submit')}
        </Button>
      </Form>
    </AuthLayout>
  );
}
