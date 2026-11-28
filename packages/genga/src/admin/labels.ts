import type { ApiScope, Role } from '../access';
import { messages } from '../i18n/admin';
import en from '../i18n/locales/en/labels.json';
import fr from '../i18n/locales/fr/labels.json';
import type { DocumentStatus } from '../types';

const text = messages(en, fr);

/** The labels that several screens of the admin share, in the language of the admin. */
export const labels = () => {
  const t = text();
  return {
    role: (role: Role) => t(`roles.${role}`),
    status: (status: DocumentStatus) => t(`statuses.${status}`),
    scope: (scope: ApiScope) => ({ label: t(`scopes.${scope}.label`), description: t(`scopes.${scope}.description`) }),
  };
};
