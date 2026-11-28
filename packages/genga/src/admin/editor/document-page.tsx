import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertDialog,
  Alert,
  Button,
  Description,
  Dropdown,
  FieldError,
  Input,
  Label,
  TextField,
  toast,
} from '@heroui/react';
import { ArrowLeft, Check, CircleAlert, CloudUpload, EllipsisVertical, History, Loader2, Wand2 } from 'lucide-react';
import { Link, useLoaderData, useNavigate } from 'react-router';
import { ApiError, apiRequest } from '../../client/api';
import { blockSchemasFromSerialized } from '../../config';
import type { MediaObject, RelatedDocument } from '../../fields/types';
import { populate } from '../../populate';
import { toPublicData } from '../../public-data';
import { slugify } from '../../slugify';
import type { AdminDocument, DocumentPageData, DocumentStatus, PreviewTarget, VersionSummary } from '../../types';
import { formatDateTime } from '../components/format';
import { LiveRegion } from '../components/live-region';
import { StatusChip } from '../components/status-chip';
import { SplitPane } from '../ui/split-pane';
import { EditorContext, type EditorContextValue } from './editor-context';
import { FieldInput } from './field-input';
import { PreviewPane } from './preview-pane';
import { ScheduleControl, ScheduleSummary } from './schedule-control';
import { PREVIEW_TOKEN_PARAM } from '../../preview/bridge';
import { issuesToErrors, useDraft, type SaveState } from './use-draft';
import { VersionsDrawer } from './versions-drawer';
import { adminPath } from '../../client/admin-path';
import { messages } from '../../i18n/admin';

const text = messages<{
  saveStates: Record<SaveState, string>;
  lastSaved: (date: string) => string;
  resizePreview: string;
  untitled: string;
  publishedWithRedirect: (previousSlug: string) => string;
  publishedOnSite: string;
  issue: (path: string, message: string) => string;
  publishFailed: string;
  error: (message: string) => string;
  unpublishedAnnouncement: string;
  unpublished: string;
  actionFailed: string;
  deleted: string;
  deleteFailed: string;
  restoreFailed: string;
  restoreConflict: string;
  versionRestored: string;
  versionRestoredHint: string;
  versionSaved: string;
  back: (collection: string) => string;
  versions: string;
  unpublish: string;
  publish: string;
  publishChanges: string;
  editorWillPublish: string;
  moreActions: string;
  documentActions: string;
  delete: string;
  deleteMenuItem: string;
  editForm: (title: string) => string;
  saveFailedTitle: string;
  fixFieldsTitle: string;
  slug: string;
  generateSlug: string;
  slugPending: (publishedSlug: string) => string;
  address: (path: string) => string;
  unsavedTitle: string;
  unsavedBody: string;
  stay: string;
  leaveWithoutSaving: string;
  conflictTitle: string;
  conflictBody: string;
  reloadTheirs: string;
  keepMine: string;
  deleteTitle: (title: string) => string;
  deleteBody: string;
  cancel: string;
}>({
  en: {
    saveStates: {
      saved: 'Saved',
      dirty: 'Unsaved changes',
      saving: 'Saving…',
      error: 'Not saved',
      conflict: 'Version conflict',
    },
    lastSaved: (date) => `Last saved: ${date}`,
    resizePreview: 'Resize the preview',
    untitled: 'Untitled',
    publishedWithRedirect: (previousSlug) => `Published. The old address /${previousSlug} redirects to the new one.`,
    publishedOnSite: 'Published on the site.',
    issue: (path, message) => `${path}: ${message}`,
    publishFailed: 'Could not publish.',
    error: (message) => `Error: ${message}`,
    unpublishedAnnouncement: 'Unpublished: the page is no longer visible on the site.',
    unpublished: 'Unpublished',
    actionFailed: 'Could not do this action.',
    deleted: 'Document deleted',
    deleteFailed: 'Could not delete.',
    restoreFailed: 'Could not restore.',
    restoreConflict: 'The document changed in the meantime. Reload it before you restore.',
    versionRestored: 'Version restored in the draft.',
    versionRestoredHint: 'Version restored in the draft. Publish to put it online.',
    versionSaved: 'Version saved',
    back: (collection) => `Back: ${collection}`,
    versions: 'Versions',
    unpublish: 'Unpublish',
    publish: 'Publish',
    publishChanges: 'Publish changes',
    editorWillPublish: 'An editor will publish this document.',
    moreActions: 'More actions',
    documentActions: 'Document actions',
    delete: 'Delete',
    deleteMenuItem: 'Delete…',
    editForm: (title) => `Edit: ${title}`,
    saveFailedTitle: 'Could not save',
    fixFieldsTitle: 'Fix these fields before you publish',
    slug: 'Slug',
    generateSlug: 'Generate the slug from the title',
    slugPending: (publishedSlug) =>
      `Current address: ${publishedSlug}. The new address takes effect when you publish, and the old one will redirect.`,
    address: (path) => `Address: ${path}`,
    unsavedTitle: 'Unsaved changes',
    unsavedBody: 'Your last changes could not be saved. If you leave the page, you will lose them.',
    stay: 'Stay',
    leaveWithoutSaving: 'Leave without saving',
    conflictTitle: 'This document changed somewhere else',
    conflictBody:
      'Someone saved another version while you were writing. Reload to see their version, or keep yours and replace theirs.',
    reloadTheirs: 'Reload their version',
    keepMine: 'Keep my version',
    deleteTitle: (title) => `Delete “${title}”?`,
    deleteBody: 'The document leaves the site and the list. Its address becomes free again.',
    cancel: 'Cancel',
  },
  fr: {
    saveStates: {
      saved: 'Enregistré',
      dirty: 'Modifications non enregistrées',
      saving: 'Enregistrement…',
      error: 'Échec de l’enregistrement',
      conflict: 'Conflit de version',
    },
    lastSaved: (date) => `Dernier enregistrement : ${date}`,
    resizePreview: 'Redimensionner l’aperçu',
    untitled: 'Sans titre',
    publishedWithRedirect: (previousSlug) => `Publié. L’ancienne adresse /${previousSlug} redirige vers la nouvelle.`,
    publishedOnSite: 'Publié sur le site.',
    issue: (path, message) => `${path} : ${message}`,
    publishFailed: 'Publication impossible.',
    error: (message) => `Erreur : ${message}`,
    unpublishedAnnouncement: 'Dépublié : la page n’est plus visible sur le site.',
    unpublished: 'Dépublié',
    actionFailed: 'Action impossible.',
    deleted: 'Document supprimé',
    deleteFailed: 'Suppression impossible.',
    restoreFailed: 'Restauration impossible.',
    restoreConflict: 'Le document a changé entre-temps. Rechargez-le avant de restaurer.',
    versionRestored: 'Version restaurée dans le brouillon.',
    versionRestoredHint: 'Version restaurée dans le brouillon. Publiez pour la mettre en ligne.',
    versionSaved: 'Version enregistrée',
    back: (collection) => `Retour : ${collection}`,
    versions: 'Versions',
    unpublish: 'Dépublier',
    publish: 'Publier',
    publishChanges: 'Publier les modifications',
    editorWillPublish: 'Un éditeur publiera ce document.',
    moreActions: 'Plus d’actions',
    documentActions: 'Actions du document',
    delete: 'Supprimer',
    deleteMenuItem: 'Supprimer…',
    editForm: (title) => `Modifier : ${title}`,
    saveFailedTitle: 'Enregistrement impossible',
    fixFieldsTitle: 'Corrigez ces champs avant de publier',
    slug: 'Slug',
    generateSlug: 'Générer le slug depuis le titre',
    slugPending: (publishedSlug) =>
      `Adresse actuelle : ${publishedSlug}. La nouvelle adresse prendra effet à la publication, et l’ancienne redirigera.`,
    address: (path) => `Adresse : ${path}`,
    unsavedTitle: 'Modifications non enregistrées',
    unsavedBody:
      'Vos dernières modifications n’ont pas pu être enregistrées. Si vous quittez la page, elles seront perdues.',
    stay: 'Rester',
    leaveWithoutSaving: 'Quitter sans enregistrer',
    conflictTitle: 'Ce document a changé ailleurs',
    conflictBody:
      'Quelqu’un a enregistré une autre version pendant que vous écriviez. Rechargez pour voir sa version, ou gardez la vôtre et remplacez la sienne.',
    reloadTheirs: 'Recharger sa version',
    keepMine: 'Garder ma version',
    deleteTitle: (title) => `Supprimer « ${title} » ?`,
    deleteBody: 'Le document quitte le site et la liste. Son adresse redevient libre.',
    cancel: 'Annuler',
  },
});

function SaveIndicator({ state, savedAt }: { state: SaveState; savedAt: string | null }) {
  const t = text();
  const icons: Record<SaveState, typeof Check> = {
    saved: Check,
    dirty: CloudUpload,
    saving: Loader2,
    error: CircleAlert,
    conflict: CircleAlert,
  };
  const Icon = icons[state];
  const tone = state === 'error' || state === 'conflict' ? 'text-[var(--danger)]' : 'text-[var(--muted)]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs ${tone}`}
      title={savedAt ? t.lastSaved(formatDateTime(savedAt)) : undefined}
    >
      <Icon aria-hidden className={`size-3.5 ${state === 'saving' ? 'animate-spin' : ''}`} />
      {t.saveStates[state]}
    </span>
  );
}

function EditorLayout({ form, preview }: { form: ReactNode; preview: ReactNode }) {
  const t = text();
  if (!preview) return <div className="min-h-0 flex-1">{form}</div>;
  return (
    <SplitPane
      className="flex-1"
      storageKey="editor"
      defaultSize={48}
      minStart={30}
      minEnd={25}
      separatorLabel={t.resizePreview}
      start={form}
      end={preview}
    />
  );
}

export function DocumentPage() {
  const loaded = useLoaderData() as DocumentPageData;
  return <DocumentEditor key={loaded.document.id} loaded={loaded} />;
}

function DocumentEditor({ loaded }: { loaded: DocumentPageData }) {
  const t = text();
  const navigate = useNavigate();
  const { schema } = loaded;
  const [doc, setDoc] = useState<AdminDocument>(loaded.document);
  const [versions, setVersions] = useState<VersionSummary[]>(loaded.versions);
  const collection = schema.collections[doc.collection];
  const blocks = useMemo(() => blockSchemasFromSerialized(schema), [schema]);
  const [media, setMedia] = useState<Map<string, MediaObject>>(() => new Map(Object.entries(doc.media)));
  const [related, setRelated] = useState<Map<string, RelatedDocument>>(() => new Map(Object.entries(doc.related)));
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState<'publish' | 'unpublish' | 'delete' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [publishErrors, setPublishErrors] = useState<string[]>([]);
  const [slugTouched, setSlugTouched] = useState(() => {
    const initialTitle = String(doc.draft[collection.titleField] ?? '');
    return Boolean(doc.publishedSlug) || (initialTitle !== '' && doc.draft.slug !== slugify(initialTitle));
  });

  const draft = useDraft({
    documentId: doc.id,
    initialData: doc.draft,
    initialRev: doc.draftRev,
    initialStatus: doc.status,
    initialSlug: doc.slug,
    initialPreviewPath: doc.previewPath,
  });

  const rememberMedia = useCallback((item: MediaObject) => {
    setMedia((current) => new Map(current).set(item.id, item));
  }, []);

  const rememberRelated = useCallback((item: RelatedDocument) => {
    setRelated((current) => new Map(current).set(`${item.collection}\u0000${item.id}`, item));
  }, []);

  const selectBlock = useCallback((id: string | null) => setSelectedBlockId(id), []);

  const context: EditorContextValue = {
    documentId: doc.id,
    schema,
    media,
    rememberMedia,
    related,
    rememberRelated,
    errors: draft.fieldErrors,
    selectedBlockId,
    selectBlock,
    epoch,
    readOnly: false,
  };

  const [preview, setPreview] = useState<PreviewTarget | null>(doc.preview);
  const populated = useMemo(() => {
    const data = populate<Record<string, unknown>>(
      collection.fields,
      draft.data,
      blocks,
      media,
      (field, id) => related.get(`${field.to}\u0000${id}`) ?? null,
    );
    // A preview on another origin gets the shape of the public API: absolute media URLs and rich text HTML.
    if (!preview?.origin || typeof window === 'undefined') return data;
    return toPublicData(collection.fields, data, blocks, window.location.origin, schema.collections);
  }, [collection.fields, draft.data, blocks, media, related, preview?.origin, schema.collections]);

  const refreshPreview = useCallback(async () => {
    const result = await apiRequest<{ preview: PreviewTarget | null }>(`documents/${doc.id}/preview`);
    setPreview(result.preview);
    return result.preview?.url ?? null;
  }, [doc.id]);

  const renewPreviewToken = useCallback(async () => {
    const result = await apiRequest<{ preview: PreviewTarget | null }>(`documents/${doc.id}/preview`);
    return result.preview?.origin ? new URL(result.preview.url).searchParams.get(PREVIEW_TOKEN_PARAM) : null;
  }, [doc.id]);

  const shownPreviewPath = useRef(draft.previewPath);
  useEffect(() => {
    if (shownPreviewPath.current === draft.previewPath) return;
    shownPreviewPath.current = draft.previewPath;
    void refreshPreview().catch(() => undefined);
  }, [draft.previewPath, refreshPreview]);

  const title = String(draft.data[collection.titleField] ?? '') || t.untitled;
  const draftSlug = String(draft.data.slug ?? '');

  function setField(name: string, value: unknown) {
    const next = { ...draft.data, [name]: value };
    if (name === collection.titleField && !slugTouched && !doc.publishedSlug) next.slug = slugify(String(value));
    draft.change(next);
  }

  async function publish() {
    setBusy('publish');
    setPublishErrors([]);
    try {
      if (!(await draft.save())) return;
      const result = await apiRequest<{
        status: DocumentStatus;
        slug: string;
        previousSlug: string | null;
        previewPath: string;
        publishedAt: string;
      }>(`documents/${doc.id}/publish`, { method: 'POST', json: { draftRev: draft.rev.current } });
      draft.setStatus(result.status);
      draft.setSlug(result.slug);
      draft.setPreviewPath(result.previewPath);
      setDoc((current) => ({
        ...current,
        publishedSlug: result.slug,
        slug: result.slug,
        publishedAt: result.publishedAt,
        schedule: { ...current.schedule, publish: null },
      }));
      setSlugTouched(true);
      const message = result.previousSlug ? t.publishedWithRedirect(result.previousSlug) : t.publishedOnSite;
      setAnnouncement(message);
      toast.success(message);
      void refreshVersions();
    } catch (error) {
      if (error instanceof ApiError && error.status === 422 && Array.isArray(error.details)) {
        draft.setFieldErrors(issuesToErrors(error.details));
        setPublishErrors(
          (error.details as { message: string; path: (string | number)[] }[]).map((issue) =>
            t.issue(issue.path.join(' › '), issue.message),
          ),
        );
      }
      const message = error instanceof ApiError ? error.message : t.publishFailed;
      setAnnouncement(t.error(message));
      toast.danger(message);
    } finally {
      setBusy(null);
    }
  }

  async function unpublish() {
    setBusy('unpublish');
    try {
      const result = await apiRequest<{ status: DocumentStatus }>(`documents/${doc.id}/unpublish`, { method: 'POST' });
      draft.setStatus(result.status);
      setDoc((current) => ({ ...current, publishedAt: null, schedule: { ...current.schedule, unpublish: null } }));
      setAnnouncement(t.unpublishedAnnouncement);
      toast(t.unpublished);
    } catch (error) {
      toast.danger(error instanceof ApiError ? error.message : t.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy('delete');
    try {
      await apiRequest(`documents/${doc.id}`, { method: 'DELETE' });
      toast(t.deleted);
      draft.discard();
      navigate(`${adminPath()}/collections/${doc.collection}`);
    } catch (error) {
      toast.danger(error instanceof ApiError ? error.message : t.deleteFailed);
      setBusy(null);
    }
  }

  async function refreshVersions() {
    const result = await apiRequest<{ versions: VersionSummary[] }>(`documents/${doc.id}/versions`).catch(() => null);
    if (result) setVersions(result.versions);
  }

  async function restore(versionId: string) {
    if (!(await draft.save())) return;
    let result: {
      draftRev: number;
      status: DocumentStatus;
      draft: Record<string, unknown>;
      media: Record<string, MediaObject>;
      related: Record<string, RelatedDocument>;
    };
    try {
      result = await apiRequest(`documents/${doc.id}/restore`, {
        method: 'POST',
        json: { versionId, draftRev: draft.rev.current },
      });
    } catch (error) {
      let message = error instanceof ApiError ? error.message : t.restoreFailed;
      if (error instanceof ApiError && error.status === 409) {
        message = t.restoreConflict;
      }
      setAnnouncement(t.error(message));
      toast.danger(message);
      return;
    }
    setMedia((current) => new Map([...current, ...Object.entries(result.media)]));
    setRelated((current) => new Map([...current, ...Object.entries(result.related)]));
    draft.replace(result.draft, result.draftRev, result.status);
    setEpoch((value) => value + 1);
    setAnnouncement(t.versionRestored);
    toast.success(t.versionRestoredHint);
    void refreshVersions();
  }

  async function saveVersion(note: string) {
    if (!(await draft.save())) return;
    await apiRequest(`documents/${doc.id}/versions`, { method: 'POST', json: { note } });
    toast.success(t.versionSaved);
    void refreshVersions();
  }

  async function reloadFromServer() {
    const result = await apiRequest<{ document: AdminDocument }>(`documents/${doc.id}`);
    setMedia((current) => new Map([...current, ...Object.entries(result.document.media)]));
    setRelated((current) => new Map([...current, ...Object.entries(result.document.related)]));
    draft.replace(result.document.draft, result.document.draftRev, result.document.status);
    setEpoch((value) => value + 1);
  }

  const saveAnnouncement =
    draft.saveState === 'dirty' || draft.saveState === 'saving' ? '' : t.saveStates[draft.saveState];
  const slugPending = Boolean(doc.publishedSlug) && draftSlug !== '' && draftSlug !== doc.publishedSlug;

  return (
    <EditorContext.Provider value={context}>
      <LiveRegion message={announcement || saveAnnouncement} />
      <div className="flex h-[calc(100dvh-4rem)] min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-4 py-3 md:px-6">
          <Link
            to={`${adminPath()}/collections/${doc.collection}`}
            className="inline-flex size-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]"
            aria-label={t.back(collection.label)}
          >
            <ArrowLeft aria-hidden className="size-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="genga-display truncate text-xl font-semibold">{title}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-3">
              <StatusChip status={draft.status} />
              <SaveIndicator state={draft.saveState} savedAt={draft.savedAt} />
              <ScheduleSummary schedule={doc.schedule} />
            </div>
          </div>
          <Button variant="ghost" size="sm" onPress={() => setVersionsOpen(true)}>
            <History aria-hidden className="size-4" /> {t.versions}
          </Button>
          {doc.canPublish ? (
            <>
              <ScheduleControl
                documentId={doc.id}
                schedule={doc.schedule}
                onSaved={(schedule, message) => {
                  setDoc((current) => ({ ...current, schedule }));
                  setAnnouncement(message);
                  toast.success(message);
                }}
              />
              {draft.status !== 'draft' && (
                <Button variant="secondary" size="sm" onPress={unpublish} isPending={busy === 'unpublish'}>
                  {t.unpublish}
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onPress={publish}
                isPending={busy === 'publish'}
                isDisabled={draft.status === 'published' && draft.saveState === 'saved'}
              >
                {draft.status === 'draft' ? t.publish : t.publishChanges}
              </Button>
            </>
          ) : (
            <span className="text-xs text-[var(--muted)]">{t.editorWillPublish}</span>
          )}
          {doc.canDelete && (
            <Dropdown>
              <Button isIconOnly size="sm" variant="ghost" aria-label={t.moreActions}>
                <EllipsisVertical aria-hidden className="size-4" />
              </Button>
              <Dropdown.Popover>
                <Dropdown.Menu
                  aria-label={t.documentActions}
                  onAction={(key) => key === 'delete' && setDeleteOpen(true)}
                >
                  <Dropdown.Item id="delete" textValue={t.delete} variant="danger">
                    <Label>{t.deleteMenuItem}</Label>
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          )}
        </div>

        <EditorLayout
          preview={
            preview && (
              <PreviewPane
                documentId={doc.id}
                src={preview.url}
                targetOrigin={preview.origin}
                refreshSrc={refreshPreview}
                renewToken={renewPreviewToken}
                savedAt={draft.savedAt}
                draftRev={draft.rev}
                data={populated}
                selectedBlockId={selectedBlockId}
                onSelectBlock={(id) => selectBlock(id)}
              />
            )
          }
          form={
            <form
              aria-label={t.editForm(title)}
              className="h-full overflow-y-auto px-4 py-6 md:px-8"
              onSubmit={(event) => {
                event.preventDefault();
                void draft.save();
              }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null) && draft.isDirty())
                  void draft.save();
              }}
            >
              <div className="mx-auto flex max-w-2xl flex-col gap-6">
                {draft.saveState === 'error' && draft.errorMessage && (
                  <Alert status="danger">
                    <Alert.Content>
                      <Alert.Title>{t.saveFailedTitle}</Alert.Title>
                      <Alert.Description>{draft.errorMessage}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
                {publishErrors.length > 0 && (
                  <Alert status="danger">
                    <Alert.Content>
                      <Alert.Title>{t.fixFieldsTitle}</Alert.Title>
                      <Alert.Description>
                        <ul className="mt-1 list-disc pl-5">
                          {publishErrors.map((message) => (
                            <li key={message}>{message}</li>
                          ))}
                        </ul>
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
                {Object.entries(collection.fields).map(([name, field]) =>
                  field.type === 'slug' ? (
                    <TextField
                      key={name}
                      value={draftSlug}
                      onChange={(value) => {
                        setSlugTouched(true);
                        draft.change({ ...draft.data, slug: value.toLowerCase().replace(/[^a-z0-9-]/g, '-') });
                      }}
                      isRequired
                      isInvalid={Boolean(draft.slugError || draft.fieldErrors.slug)}
                      fullWidth
                    >
                      <Label>{field.label ?? t.slug}</Label>
                      <div className="flex gap-2">
                        <Input className="genga-mono flex-1" />
                        <Button
                          isIconOnly
                          variant="secondary"
                          aria-label={t.generateSlug}
                          onPress={() => {
                            setSlugTouched(true);
                            draft.change({ ...draft.data, slug: slugify(title) });
                          }}
                        >
                          <Wand2 aria-hidden className="size-4" />
                        </Button>
                      </div>
                      <Description>
                        {slugPending ? t.slugPending(doc.publishedSlug ?? '') : t.address(draft.previewPath)}
                      </Description>
                      <FieldError>{draft.slugError ?? draft.fieldErrors.slug}</FieldError>
                    </TextField>
                  ) : (
                    <FieldInput
                      key={name}
                      name={name}
                      field={field}
                      value={draft.data[name]}
                      path={[name]}
                      onChange={(value) => setField(name, value)}
                    />
                  ),
                )}
              </div>
            </form>
          }
        />
      </div>

      <VersionsDrawer
        isOpen={versionsOpen}
        onOpenChange={setVersionsOpen}
        versions={versions}
        onRestore={restore}
        onSaveVersion={saveVersion}
      />

      <AlertDialog.Backdrop
        isOpen={draft.leavePrompt !== null}
        onOpenChange={(open) => !open && draft.leavePrompt?.stay()}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>{t.unsavedTitle}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t.unsavedBody}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" onPress={() => draft.leavePrompt?.stay()}>
                {t.stay}
              </Button>
              <Button variant="danger" onPress={() => draft.leavePrompt?.leave()}>
                {t.leaveWithoutSaving}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>

      <AlertDialog.Backdrop
        isOpen={draft.saveState === 'conflict' && draft.leavePrompt === null}
        onOpenChange={() => undefined}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>{t.conflictTitle}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t.conflictBody}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" onPress={() => void reloadFromServer()}>
                {t.reloadTheirs}
              </Button>
              <Button variant="danger" onPress={() => void draft.overwrite()}>
                {t.keepMine}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>

      <AlertDialog.Backdrop isOpen={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>{t.deleteTitle(title)}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t.deleteBody}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {t.cancel}
              </Button>
              <Button variant="danger" onPress={remove} isPending={busy === 'delete'}>
                {t.delete}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </EditorContext.Provider>
  );
}
