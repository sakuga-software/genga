import { Alert, Button, Description, Input, Label, TextField } from '@heroui/react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import type { FormResult, SetupPageData } from '../../types';
import { AuthLayout } from './auth-layout';
import { adminPath, setAdminPath } from '../../client/admin-path';
import { messages, setConfiguredLocale } from '../../i18n/admin';

const text = messages({
  en: {
    invalidLink: 'Invalid link',
    linkUsed: 'This link has expired or was already used. Ask an administrator for a new link.',
    backToSignIn: 'Back to sign in',
    setupTitle: 'Create the first administrator',
    inviteTitle: 'Choose a password',
    setupDescription: 'This account will have all rights.',
    inviteDescription: 'This link works only once.',
    name: 'Name',
    email: 'Email',
    password: 'Password',
    passwordHint: '12 characters minimum.',
    confirm: 'Confirm the password',
    createAccount: 'Create the account',
    save: 'Save',
  },
  fr: {
    invalidLink: 'Lien invalide',
    linkUsed: 'Ce lien a expiré ou a déjà servi. Demandez un nouveau lien à un administrateur.',
    backToSignIn: 'Retour à la connexion',
    setupTitle: 'Créer le premier administrateur',
    inviteTitle: 'Choisir un mot de passe',
    setupDescription: 'Ce compte aura tous les droits.',
    inviteDescription: 'Ce lien ne sert qu’une fois.',
    name: 'Nom',
    email: 'Email',
    password: 'Mot de passe',
    passwordHint: '12 caractères minimum.',
    confirm: 'Confirmer le mot de passe',
    createAccount: 'Créer le compte',
    save: 'Enregistrer',
  },
});

export function SetupPage() {
  const data = useLoaderData() as SetupPageData;
  setAdminPath(data.adminPath);
  setConfiguredLocale(data.locale);
  const t = text();
  const result = useActionData() as FormResult | undefined;
  const busy = useNavigation().state !== 'idle';

  if (!data.valid) {
    return (
      <AuthLayout title={t.invalidLink}>
        <p className="text-sm text-[var(--muted)]">{t.linkUsed}</p>
        <a
          href={adminPath('/login')}
          className="mt-4 inline-block text-sm text-[var(--link)] underline underline-offset-4"
        >
          {t.backToSignIn}
        </a>
      </AuthLayout>
    );
  }

  const isSetup = data.kind === 'setup';
  return (
    <AuthLayout
      title={isSetup ? t.setupTitle : t.inviteTitle}
      description={isSetup ? t.setupDescription : t.inviteDescription}
    >
      <Form method="post" className="flex flex-col gap-4">
        <input type="hidden" name="token" value={data.token} />
        {result?.error && (
          <Alert status="danger">
            <Alert.Content>
              <Alert.Description>{result.error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        <TextField name="name" defaultValue={data.name} autoComplete="name">
          <Label>{t.name}</Label>
          <Input />
        </TextField>
        <TextField
          name="email"
          type="email"
          isRequired
          isReadOnly={Boolean(data.email)}
          defaultValue={data.email ?? ''}
          autoComplete="username"
        >
          <Label>{t.email}</Label>
          <Input />
        </TextField>
        <TextField name="password" type="password" isRequired minLength={12} autoComplete="new-password">
          <Label>{t.password}</Label>
          <Input />
          <Description>{t.passwordHint}</Description>
        </TextField>
        <TextField name="confirm" type="password" isRequired minLength={12} autoComplete="new-password">
          <Label>{t.confirm}</Label>
          <Input />
        </TextField>
        <Button type="submit" variant="primary" fullWidth isPending={busy}>
          {isSetup ? t.createAccount : t.save}
        </Button>
      </Form>
    </AuthLayout>
  );
}
