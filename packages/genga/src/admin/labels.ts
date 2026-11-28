import type { ApiScope, Role } from '../access';
import { messages } from '../i18n/admin';
import type { DocumentStatus } from '../types';

/** The labels that several screens of the admin share. */
export const labels = messages<{
  roles: Record<Role, string>;
  statuses: Record<DocumentStatus, string>;
  scopes: Record<ApiScope, { label: string; description: string }>;
}>({
  en: {
    roles: { admin: 'Administrator', editor: 'Editor', author: 'Author' },
    statuses: { draft: 'Draft', published: 'Published', changed: 'Changed' },
    scopes: {
      read: { label: 'Read', description: 'Read the collections, the documents, the versions and the media.' },
      write: { label: 'Write', description: 'Create and change drafts, upload media.' },
      publish: { label: 'Publish', description: 'Publish and unpublish documents.' },
    },
  },
  fr: {
    roles: { admin: 'Administrateur', editor: 'Éditeur', author: 'Auteur' },
    statuses: { draft: 'Brouillon', published: 'Publié', changed: 'Modifié' },
    scopes: {
      read: { label: 'Lecture', description: 'Lire les collections, les documents, les versions et les médias.' },
      write: { label: 'Écriture', description: 'Créer et modifier des brouillons, envoyer des médias.' },
      publish: { label: 'Publication', description: 'Publier et dépublier des documents.' },
    },
  },
});
