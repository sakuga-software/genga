import { useState } from 'react';
import { Alert, Button, Description, Input, Label, Modal, TextField, toast } from '@heroui/react';
import { Image } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { ApiError, apiRequest } from '../../client/api';
import type { MediaItem, MediaPageData } from '../../types';
import { focusWhenRendered } from '../components/focus-when-rendered';
import { formatBytes, formatDate, formatNumber } from '../components/format';
import { MediaThumb } from '../components/media-thumb';
import { MediaUpload } from '../components/media-upload';
import { PageHeader } from '../components/page-header';
import { EmptyState } from '../ui/empty-state';
import { LiveRegion } from '../components/live-region';
import { messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/media.json';
import fr from '../../i18n/locales/fr/media.json';

const text = messages(en, fr);

export function MediaPage() {
  const data = useLoaderData() as MediaPageData;
  const { canDelete, canUpload } = data;
  const [loaded, setLoaded] = useState(() => loadedFrom(data));
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [alt, setAlt] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = text();

  if (loaded.from !== data) setLoaded(loadedFrom(data));
  const { media, total } = loaded;

  async function loadMore() {
    if (!loaded.nextCursor) return;
    const from = loaded.from;
    setLoadingMore(true);
    setListError(null);
    try {
      const next = await apiRequest<MediaPageData>(`views/media?cursor=${encodeURIComponent(loaded.nextCursor)}`);
      const shown = appendNew(media, next.media).length;
      setLoaded((current) =>
        current.from === from
          ? { ...current, media: appendNew(current.media, next.media), nextCursor: next.nextCursor }
          : current,
      );
      setAnnouncement(t('loadedMore', { n: next.media.length, shown, total }));
      const first = next.media[0];
      if (first) focusWhenRendered(`#${CSS.escape(`genga-media-${first.id}`)}`);
    } catch (caught) {
      setListError(caught instanceof ApiError ? caught.message : t('loadMoreFailed'));
    } finally {
      setLoadingMore(false);
    }
  }

  // In place, like the alt text and the delete: a reload would show the first page only.
  function addUploaded(item: MediaItem, deduplicated: boolean) {
    setLoaded((current) => ({
      ...current,
      media: [item, ...current.media.filter((existing) => existing.id !== item.id)],
      total: deduplicated ? current.total : current.total + 1,
    }));
  }

  function open(item: MediaItem) {
    setSelected(item);
    setAlt(item.alt);
    setError(null);
  }

  async function saveAlt() {
    if (!selected) return;
    setSaving(true);
    try {
      const { media: saved } = await apiRequest<{ media: MediaItem }>(`media/${selected.id}`, {
        method: 'PATCH',
        json: { alt },
      });
      toast.success(t('altSaved'));
      setSelected(null);
      setLoaded((current) => ({
        ...current,
        media: current.media.map((item) => (item.id === saved.id ? saved : item)),
      }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!selected) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`media/${selected.id}`, { method: 'DELETE' });
      toast(t('deleted'));
      const deletedId = selected.id;
      setSelected(null);
      setLoaded((current) => ({
        ...current,
        media: current.media.filter((item) => item.id !== deletedId),
        total: current.total - 1,
      }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('deleteFailed'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="p-6 md:p-10">
      <LiveRegion message={announcement} minIntervalMs={0} />
      <PageHeader title={t('title')} description={t('fileCount', { n: total })} />
      {canUpload && (
        <div className="mb-8">
          <MediaUpload onUploaded={addUploaded} />
        </div>
      )}
      {media.length === 0 ? (
        <EmptyState icon={<Image className="size-5" />} title={t('emptyTitle')} description={t('emptyDescription')} />
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" aria-label={t('files')}>
          {media.map((item) => (
            <li key={item.id}>
              <button
                id={`genga-media-${item.id}`}
                type="button"
                onClick={() => open(item)}
                className="block w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] text-left hover:border-[var(--accent)]"
              >
                <MediaThumb media={item} className="aspect-square w-full" />
                <span className="block px-3 py-2">
                  <span className="block truncate text-sm">{item.filename}</span>
                  <span className="block text-xs text-[var(--muted)]">
                    {item.width && item.height ? `${formatNumber(item.width)}×${formatNumber(item.height)} · ` : ''}
                    {formatBytes(item.size)}
                  </span>
                  {!item.alt && item.mime.startsWith('image/') && (
                    <span className="block text-xs text-[var(--warning)]">{t('noAlt')}</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {media.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-[var(--muted)]">{t('shownOf', { shown: media.length, total })}</p>
          {loaded.nextCursor && (
            <Button variant="secondary" onPress={loadMore} isPending={loadingMore}>
              {t('loadMore')}
            </Button>
          )}
        </div>
      )}
      {listError && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {listError}
        </p>
      )}

      <Modal.Backdrop isOpen={selected !== null} onOpenChange={(isOpen) => !isOpen && setSelected(null)}>
        <Modal.Container size="md">
          <Modal.Dialog aria-label={t('details')}>
            <Modal.CloseTrigger aria-label={t('close')} />
            <Modal.Header>
              <Modal.Heading className="genga-display truncate">{selected?.filename}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              {selected && (
                <>
                  <MediaThumb media={selected} className="max-h-72 w-full rounded-lg object-contain" />
                  <p className="text-xs text-[var(--muted)]">
                    {selected.mime} · {formatBytes(selected.size)} ·{' '}
                    {t('addedOn', { date: formatDate(selected.createdAt) })}
                  </p>
                  <TextField value={alt} onChange={setAlt} maxLength={500} fullWidth>
                    <Label>{t('altText')}</Label>
                    <Input />
                    <Description>{t('altDescription')}</Description>
                  </TextField>
                  {error && (
                    <Alert status="danger">
                      <Alert.Content>
                        <Alert.Description>{error}</Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}
                </>
              )}
            </Modal.Body>
            <Modal.Footer>
              {canDelete && (
                <Button variant="danger-soft" onPress={remove} isPending={deleting} className="mr-auto">
                  {t('delete')}
                </Button>
              )}
              <Button slot="close" variant="tertiary">
                {t('cancel')}
              </Button>
              <Button variant="primary" onPress={saveAlt} isPending={saving}>
                {t('save')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}

function loadedFrom(data: MediaPageData) {
  return { from: data, media: data.media, nextCursor: data.nextCursor, total: data.total };
}

/** A deduplicated upload can be an older file that is already at the top: a later page must not show it again. */
function appendNew(current: MediaItem[], next: MediaItem[]): MediaItem[] {
  const shown = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !shown.has(item.id))];
}
