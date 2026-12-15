import type { Locale } from './i18n';
import type { ApiScope, Role } from './access';
import type { MediaObject, RelatedDocument } from './fields/types';

/**
 * - `draft`: never published.
 * - `published`: the published version matches the draft.
 * - `changed`: published, and the draft has later changes.
 */
export type DocumentStatus = 'draft' | 'published' | 'changed';

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  disabled: boolean;
  createdAt: string;
};

export type DocumentSummary = {
  id: string;
  collection: string;
  slug: string;
  title: string;
  status: DocumentStatus;
  updatedAt: string;
  publishedAt: string | null;
  createdBy: string | null;
  authorName: string | null;
};

/** A document that a relation field can point to, as the picker of the admin lists it. */
export type RelationOption = {
  id: string;
  collection: string;
  title: string;
  status: DocumentStatus;
  /** The published version, when the picker asks for it by id. Null when the document is not live. */
  related: RelatedDocument | null;
};

/** Where the editor loads the preview. `origin` is null when the preview has the origin of the admin. */
export type PreviewTarget = { url: string; origin: string | null };

export type AdminDocument = DocumentSummary & {
  draft: Record<string, unknown>;
  draftRev: number;
  /**
   * The slug of the URL that the last publish made live, also after an unpublish.
   * After the first publish, a new slug in the draft waits for the next publish.
   */
  publishedSlug: string | null;
  previewPath: string;
  /** The URL of the preview frame, or null when the collection has no preview. */
  preview: PreviewTarget | null;
  media: Record<string, MediaObject>;
  /** The published targets of the relation fields of the draft, by `<collection>\u0000<id>`. */
  related: Record<string, RelatedDocument>;
  /** False: the editor shows the document read-only, with no autosave. */
  canUpdate: boolean;
  canPublish: boolean;
  canDelete: boolean;
  schedule: DocumentSchedule;
};

export type ScheduleAction = 'publish' | 'unpublish';

/** A publish or unpublish that waits for its date. */
export type ScheduledAction = {
  at: string;
  /** Set when the action could not run. It does not run again until somebody saves the schedule. */
  failedAt: string | null;
  error: string | null;
};

export type DocumentSchedule = { publish: ScheduledAction | null; unpublish: ScheduledAction | null };

export type VersionSummary = {
  id: string;
  kind: 'draft' | 'published' | 'restored';
  note: string | null;
  createdAt: string;
  authorName: string | null;
  isPublished: boolean;
};

/** A published document, or a draft in preview mode, with media objects in place of ids. */
export type PublishedDocument<T = Record<string, unknown>> = {
  id: string;
  collection: string;
  slug: string;
  versionId: string | null;
  publishedAt: string | null;
  data: T;
};

/** The published version of a global, with media objects. */
export type PublishedGlobal<T = Record<string, unknown>> = {
  name: string;
  versionId: string;
  publishedAt: string | null;
  data: T;
};

export type MediaItem = MediaObject & {
  size: number;
  createdAt: string;
};

export type PreviewMessage =
  | { type: 'genga:ready'; documentId: string }
  | { type: 'genga:hello'; documentId: string }
  | { type: 'genga:draft'; documentId: string; data: Record<string, unknown> }
  | { type: 'genga:select'; documentId: string; blockId: string; index: number }
  | { type: 'genga:focus'; documentId: string; blockId: string | null }
  /** The autosave stored the draft. Server-rendered pages refresh. */
  | { type: 'genga:saved'; documentId: string; draftRev: number }
  /** A fresh preview token, before the current one expires (preview on another origin). */
  | { type: 'genga:token'; documentId: string; token: string };

export type CollectionNav = {
  name: string;
  label: string;
  labelSingular: string;
  canCreate: boolean;
};

export type GlobalNav = { name: string; label: string };

export type AppLayoutData = {
  /** Base path of the admin, for example `/admin`. */
  adminPath: string;
  /** The language of the config (`adminLocale`). */
  locale: Locale;
  /** The link "View the site", or null to hide it. */
  siteLink: string | null;
  user: PublicUser;
  collections: CollectionNav[];
  /** The globals that the user can read. */
  globals: GlobalNav[];
  canManageUsers: boolean;
  canDeleteMedia: boolean;
};

export type DashboardData = {
  counts: Record<string, Record<DocumentStatus, number>>;
  recent: DocumentSummary[];
  mediaCount: number;
};

export type CollectionPageData = {
  collection: CollectionNav;
  documents: DocumentSummary[];
  /** The cursor of the next page, or null on the last page. */
  nextCursor: string | null;
  /** The number of documents that match the search and the filter. */
  total: number;
  search: string;
  status: DocumentStatus | 'all';
};

export type DocumentPageData = {
  document: AdminDocument;
  versions: VersionSummary[];
  schema: import('./config').SerializedSchema;
};

export type MediaPageData = {
  media: MediaItem[];
  /** The cursor of the next page, or null on the last page. */
  nextCursor: string | null;
  total: number;
  canDelete: boolean;
  canUpload: boolean;
};

export type UsersPageData = { users: PublicUser[]; currentUserId: string };

export type LoginPageData = { needsSetup: boolean; next: string; adminPath: string; locale: Locale };

/** The consent screen of an OAuth authorization request. */
export type OAuthConsentPageData = { adminPath: string; locale: Locale } & (
  | {
      valid: true;
      client: {
        name: string;
        /** The URL of the client metadata document, or null for a client that registered itself. */
        metadataUrl: string | null;
        /** The host of `client_uri`, when the client gives one. */
        siteHost: string | null;
      };
      /** Where the browser goes after the answer: scheme and host, or the scheme alone. */
      redirectTarget: string;
      /** True when the redirect URI goes to an app on the computer (loopback or private-use scheme). */
      nativeRedirect: boolean;
      scopes: ApiScope[];
      canPublish: boolean;
      user: { name: string; email: string };
      /** The query string of the authorization request. The form posts it back as is. */
      query: string;
      error: string | null;
    }
  | {
      valid: false;
      message: string;
      /** The redirect URI of the client with the error, when the client is valid. The page shows it as a link. */
      returnUrl: string | null;
    }
);

export type SetupPageData = { adminPath: string; locale: Locale } & (
  | { valid: true; kind: 'setup' | 'invite'; email: string | null; name: string; token: string }
  | { valid: false }
);

export type FormResult = { error: string } | null;

/** An API token as the admin lists it. The clear token shows only once, at creation. */
export type ApiTokenItem = {
  id: string;
  name: string;
  scopes: ApiScope[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  expired: boolean;
  user: { id: string; email: string; name: string };
};

/** An OAuth grant as the admin lists it: one consent of a user to an MCP client. */
export type OAuthGrantItem = {
  id: string;
  clientId: string;
  clientName: string;
  /** The host of the client metadata document, for a client that has one. Null for a registered client. */
  clientHost: string | null;
  scopes: ApiScope[];
  createdAt: string;
  lastUsedAt: string | null;
  user: { id: string; email: string; name: string };
};

export type TokensPageData = {
  tokens: ApiTokenItem[];
  /** The tokens of every user, for a user manager. Null for the other roles. */
  allTokens: ApiTokenItem[] | null;
  /** The OAuth grants of the user. Empty when OAuth is off. */
  grants: OAuthGrantItem[];
  /** The grants of every user, for a user manager. Null for the other roles. */
  allGrants: OAuthGrantItem[] | null;
  /** The URL of the MCP endpoint when MCP clients can connect with OAuth. Null otherwise. */
  mcpUrl: string | null;
  currentUserId: string;
  /** True when the role of the user can publish in at least one collection. */
  canPublish: boolean;
};
