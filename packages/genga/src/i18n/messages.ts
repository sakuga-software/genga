import type { Catalog, Locale } from './index';

const en = {
  notFound: 'Not found.',
  forbidden: 'Action not allowed.',
  internal: 'Internal error. Try again.',
  badOrigin: 'Origin refused.',
  sessionExpired: 'Session expired. Sign in again.',
  databaseDown: 'The CMS cannot reach its database.',
  tooLarge: 'The request is too large.',
  badForm: 'The form is not valid.',
  jsonExpected: 'A JSON body is expected.',
  jsonInvalid: 'The JSON body is not valid.',
  jsonObjectExpected: 'A JSON object is expected.',
  draftRevMissing: 'draftRev is missing.',
  unknownApiRoute: 'Unknown API route.',
  noFile: 'No file received.',
  emptyFile: 'The file is empty.',
  fileTypeRefused: 'File type refused. Accepted formats: JPEG, PNG, WebP, AVIF, GIF, PDF.',
  imageUnreadable: 'This image could not be read.',
  mediaNotFound: 'Media not found.',
  mediaInUse: (titles: string) =>
    `This media is used by: ${titles}. Remove it from these documents before you delete it.`,
  unknownCollection: 'Unknown collection.',
  documentNotFound: 'Document not found.',
  versionNotFound: 'Version not found.',
  documentChanged: 'This document changed after you last read it.',
  slugInvalid: 'Slug not valid: lowercase letters, digits and hyphens.',
  slugReserved: (slug: string) => `The slug “${slug}” is reserved.`,
  slugTaken: (slug: string) => `The slug “${slug}” is already in use.`,
  dataInvalid: 'The data is not valid.',
  fixFieldsBeforePublish: 'Fix the fields with an error before you publish.',
  mediaDeletedBeforePublish: 'A media file of this document was deleted. Replace it before you publish.',
  relationMissingBeforePublish:
    'A linked document was deleted or is not in its collection. Replace it before you publish.',
  publishDateInPast: 'Choose a publish date in the future.',
  unpublishDateInPast: 'Choose an unpublish date in the future.',
  unpublishBeforePublish: 'The unpublish date must come after the publish date.',
  scheduleDateInvalid: (action: 'publish' | 'unpublish'): string =>
    `The ${action} date is not valid: give an ISO date with its time zone, for example 2026-12-01T09:00:00Z.`,
  scheduleDraftChanged:
    'The draft changed after the schedule, by a person who cannot publish. Read it again, then schedule again.',
  scheduleNoAccount: 'The person who scheduled this action has no active account now. Schedule it again.',
  scheduleFailed: (attempts: number) => `The action failed ${attempts} times on a server error. Schedule it again.`,
  restoredFrom: (version: string) => `Restored from ${version}`,
  passwordsDiffer: 'The two passwords are different.',
  passwordTooShort: (length: number) => `The password must have at least ${length} characters.`,
  passwordTooLong: 'The password is too long.',
  tooManyAttempts: 'Too many attempts. Try again in a few minutes.',
  invalidCredentials: 'Wrong email or password.',
  linkInvalid: 'This link expired or was already used.',
  adminExists: 'An administrator already exists.',
  emailInvalid: 'The email address is not valid.',
  roleUnknown: 'Unknown role.',
  emailTaken: 'An account with this email already exists.',
  userNotFound: 'User not found.',
  cannotRemoveOwnRights: 'You cannot remove your own rights.',
  keepOneAdmin: 'At least one active administrator must stay.',
  tokenScopesMissing: 'Choose at least one scope: read, write or publish.',
  tokenExpiryInPast: 'The expiry date must be in the future.',
  tokenExpiryTooFar: 'The expiry cannot be more than 5 years away.',
  tokenNameInvalid: 'Give the token a name of 1 to 100 characters.',
  tooManyTokens: (count: number) => `You already have ${count} active tokens. Revoke one first.`,
  tokenNotFound: 'Token not found.',
  appNotFound: 'App not found.',
  chooseScope: 'Choose at least one scope.',
  chooseAllowOrDeny: 'Choose “Allow” or “Deny”.',
  consentNoClient: 'The request names no app (client_id).',
  consentUnknownClient:
    'Genga does not know this app, or cannot read its description. Start the connection again from the app.',
  consentManyRedirects: 'The request has more than one redirect address.',
  consentNoRedirect: 'The request gives no redirect address.',
  consentForeignRedirect: 'The redirect address of the request is not an address of this app.',
  consentRefused: (reason: 'consentResponseType' | 'consentPkce' | 'consentResource' | 'consentScope'): string =>
    `The app sent a request that Genga refuses: ${en[reason]}`,
  consentResponseType: 'unknown response type.',
  consentPkce: 'the PKCE protection (S256) is missing.',
  consentResource: 'it targets another server.',
  consentScope: 'it asks for unknown rights.',
  fieldRequired: 'This field is required.',
  slugFormat: 'Use lowercase letters, digits and hyphens.',
  dateFormat: 'Date in the format YYYY-MM-DD.',
  urlRefused: 'Address refused: http, https, mailto, tel or a relative path.',
  optionUnknown: 'Unknown option.',
  chooseOneDocument: 'Choose at least one document.',
  documentTwice: 'A document is chosen twice.',
  addOneTag: 'Add at least one tag.',
  blockUnknown: (type: string) => `Unknown block: ${type || '(empty)'}`,
  untitled: 'Untitled',
  untitledSlug: 'untitled',
};

export type ServerMessages = typeof en;

export const SERVER_MESSAGES: Catalog<ServerMessages> = {
  en,
  fr: {
    notFound: 'Introuvable.',
    forbidden: 'Action non autorisée.',
    internal: 'Erreur interne. Réessayez.',
    badOrigin: 'Origine refusée.',
    sessionExpired: 'Session expirée. Reconnectez-vous.',
    databaseDown: 'Le CMS ne joint pas sa base de données.',
    tooLarge: 'Requête trop volumineuse.',
    badForm: 'Formulaire invalide.',
    jsonExpected: 'Corps JSON attendu.',
    jsonInvalid: 'Corps JSON invalide.',
    jsonObjectExpected: 'Objet JSON attendu.',
    draftRevMissing: 'draftRev manquant.',
    unknownApiRoute: 'Route API inconnue.',
    noFile: 'Aucun fichier reçu.',
    emptyFile: 'Le fichier est vide.',
    fileTypeRefused: 'Type de fichier refusé. Formats acceptés : JPEG, PNG, WebP, AVIF, GIF, PDF.',
    imageUnreadable: "Cette image n'a pas pu être lue.",
    mediaNotFound: 'Média introuvable.',
    mediaInUse: (titles) => `Ce média est utilisé par : ${titles}. Retirez-le de ces documents avant de le supprimer.`,
    unknownCollection: 'Collection inconnue.',
    documentNotFound: 'Document introuvable.',
    versionNotFound: 'Version introuvable.',
    documentChanged: 'Ce document a changé depuis votre dernière lecture.',
    slugInvalid: 'Slug invalide : minuscules, chiffres et tirets.',
    slugReserved: (slug) => `Le slug « ${slug} » est réservé.`,
    slugTaken: (slug) => `Le slug « ${slug} » est déjà utilisé.`,
    dataInvalid: 'Données invalides.',
    fixFieldsBeforePublish: 'Corrigez les champs signalés avant de publier.',
    mediaDeletedBeforePublish: 'Un média de ce document a été supprimé. Remplacez-le avant de publier.',
    relationMissingBeforePublish:
      'Un document lié a été supprimé ou n’existe pas dans sa collection. Remplacez-le avant de publier.',
    publishDateInPast: 'Choisissez une date de publication dans le futur.',
    unpublishDateInPast: 'Choisissez une date de dépublication dans le futur.',
    unpublishBeforePublish: 'La dépublication doit venir après la publication.',
    scheduleDateInvalid: (action) =>
      `Date de ${action === 'publish' ? 'publication' : 'dépublication'} invalide : donnez une date ISO avec son fuseau, par exemple 2026-12-01T09:00:00Z.`,
    scheduleDraftChanged:
      'Le brouillon a changé après la programmation, par une personne qui ne peut pas publier. Relisez-le, puis programmez à nouveau.',
    scheduleNoAccount: 'La personne qui a programmé cette action n’a plus de compte actif. Programmez-la à nouveau.',
    scheduleFailed: (attempts) =>
      `L’action a échoué ${attempts} fois sur une erreur du serveur. Programmez-la à nouveau.`,
    restoredFrom: (version) => `Restaurée depuis ${version}`,
    passwordsDiffer: 'Les deux mots de passe diffèrent.',
    passwordTooShort: (length) => `Le mot de passe doit contenir au moins ${length} caractères.`,
    passwordTooLong: 'Le mot de passe est trop long.',
    tooManyAttempts: 'Trop de tentatives. Réessayez dans quelques minutes.',
    invalidCredentials: 'Email ou mot de passe incorrect.',
    linkInvalid: 'Ce lien a expiré ou a déjà servi.',
    adminExists: 'Un administrateur existe déjà.',
    emailInvalid: 'Adresse email invalide.',
    roleUnknown: 'Rôle inconnu.',
    emailTaken: 'Un compte existe déjà avec cet email.',
    userNotFound: 'Utilisateur introuvable.',
    cannotRemoveOwnRights: 'Vous ne pouvez pas retirer vos propres droits.',
    keepOneAdmin: 'Il faut garder au moins un administrateur actif.',
    tokenScopesMissing: 'Choisissez au moins une portée : read, write ou publish.',
    tokenExpiryInPast: "La date d'expiration doit être dans le futur.",
    tokenExpiryTooFar: "L'expiration ne peut pas dépasser 5 ans.",
    tokenNameInvalid: 'Donnez un nom de 1 à 100 caractères au jeton.',
    tooManyTokens: (count) => `Vous avez déjà ${count} jetons actifs. Révoquez-en un d'abord.`,
    tokenNotFound: 'Jeton introuvable.',
    appNotFound: 'Application introuvable.',
    chooseScope: 'Choisissez au moins une portée.',
    chooseAllowOrDeny: 'Choisissez « Autoriser » ou « Refuser ».',
    consentNoClient: 'La demande ne nomme pas d’application (client_id).',
    consentUnknownClient:
      'Genga ne connaît pas cette application, ou ne peut pas lire sa description. Relancez la connexion depuis l’application.',
    consentManyRedirects: 'La demande contient plusieurs adresses de retour.',
    consentNoRedirect: 'La demande ne donne pas d’adresse de retour.',
    consentForeignRedirect: 'L’adresse de retour de la demande n’est pas une adresse de cette application.',
    consentRefused: (reason) => `L’application a envoyé une demande que Genga refuse : ${SERVER_MESSAGES.fr[reason]}`,
    consentResponseType: 'type de réponse inconnu.',
    consentPkce: 'la protection PKCE (S256) manque.',
    consentResource: 'elle vise un autre serveur.',
    consentScope: 'elle demande des droits inconnus.',
    fieldRequired: 'Ce champ est requis.',
    slugFormat: 'Utilisez des minuscules, des chiffres et des tirets.',
    dateFormat: 'Date au format AAAA-MM-JJ.',
    urlRefused: 'Adresse refusée : http, https, mailto, tel ou chemin relatif.',
    optionUnknown: 'Option inconnue.',
    chooseOneDocument: 'Choisissez au moins un document.',
    documentTwice: 'Un document est choisi deux fois.',
    addOneTag: 'Ajoutez au moins une étiquette.',
    blockUnknown: (type) => `Bloc inconnu : ${type || '(vide)'}`,
    untitled: 'Sans titre',
    untitledSlug: 'sans-titre',
  },
};

export type IssueArgs<K extends keyof ServerMessages> = Args<K>;

type Args<K extends keyof ServerMessages> = ServerMessages[K] extends (...args: infer A) => string ? A : [];

/** A message of the server that each exit renders in the language of its reader. */
export type LocalText = { readonly key: keyof ServerMessages; readonly args: readonly unknown[] };

export function text<K extends keyof ServerMessages>(key: K, ...args: Args<K>): LocalText {
  return { key, args };
}

export function render(message: LocalText, locale: Locale): string {
  const entry = SERVER_MESSAGES[locale][message.key] as string | ((...args: unknown[]) => string);
  return typeof entry === 'function' ? entry(...message.args) : entry;
}

const ISSUE_PREFIX = 'genga:';

/** A zod issue message that carries a message key. The exits render it with `renderIssue`. */
export function issueText<K extends keyof ServerMessages>(key: K, ...args: Args<K>): string {
  return `${ISSUE_PREFIX}${JSON.stringify([key, ...args])}`;
}

/** Renders an issue message of `issueText`. Any other message (a default zod message) stays as it is. */
export function renderIssue(message: string, locale: Locale): string {
  if (!message.startsWith(ISSUE_PREFIX)) return message;
  try {
    const [key, ...args] = JSON.parse(message.slice(ISSUE_PREFIX.length)) as [keyof ServerMessages, ...unknown[]];
    if (!(key in SERVER_MESSAGES.en)) return message;
    return render({ key, args }, locale);
  } catch {
    return message;
  }
}
