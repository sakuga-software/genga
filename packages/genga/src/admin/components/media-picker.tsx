import { useEffect, useRef, useState } from 'react';
import { Button, Modal, SearchField, Spinner } from '@heroui/react';
import { ApiError, apiRequest } from '../../client/api';
import type { MediaItem } from '../../types';
import { focusWhenRendered } from './focus-when-rendered';
import { LiveRegion } from './live-region';
import { MediaThumb } from './media-thumb';
import { MediaUpload } from './media-upload';
import { messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/media-picker.json';
import fr from '../../i18n/locales/fr/media-picker.json';

const text = messages(en, fr);

type PickerPage = { media: MediaItem[]; nextCursor: string | null };
/** A list keeps the query of its first page: its cursor is valid for that query only. */
type PickerList = PickerPage & { query: string };

type MediaPickerProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (media: MediaItem) => void;
  imagesOnly?: boolean;
};

export function MediaPicker({ isOpen, onOpenChange, onSelect, imagesOnly = false }: MediaPickerProps) {
  const [page, setPage] = useState<PickerList | null>(null);
  const [search, setSearch] = useState('');
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // Changes when a search starts and when its first page comes: a later page of the old list is dropped.
  const listVersion = useRef(0);
  const t = text();

  useEffect(() => {
    listVersion.current += 1;
    if (!isOpen) return;
    let cancelled = false;
    const query = pickerQuery(search, imagesOnly);
    const show = (first: PickerPage) => {
      if (cancelled) return;
      listVersion.current += 1;
      setPage({ ...first, query });
    };
    const timer = window.setTimeout(() => {
      apiRequest<PickerPage>(`media?${query}`)
        .then(show)
        .catch(() => show({ media: [], nextCursor: null }));
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, search, imagesOnly]);

  const visible = page?.media ?? [];

  async function loadMore() {
    if (!page?.nextCursor) return;
    const from = page;
    const version = listVersion.current;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const next = await apiRequest<PickerPage>(`media?${from.query}&cursor=${encodeURIComponent(page.nextCursor)}`);
      if (version !== listVersion.current) return;
      const added = appendNew(from.media, next.media).slice(from.media.length);
      setPage({ ...from, media: [...from.media, ...added], nextCursor: next.nextCursor });
      setAnnouncement(t('loadedMore', { n: added.length, shown: from.media.length + added.length }));
      focusMedia(added[0]);
    } catch (caught) {
      if (version === listVersion.current)
        setLoadError(caught instanceof ApiError ? caught.message : t('loadMoreFailed'));
    } finally {
      setLoadingMore(false);
    }
  }

  function choose(media: MediaItem) {
    onSelect(media);
    onOpenChange(false);
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-label={t('title')}>
          <Modal.CloseTrigger aria-label={t('close')} />
          <Modal.Header>
            <Modal.Heading className="genga-display">{t('title')}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            <MediaUpload compact imagesOnly={imagesOnly} onUploaded={(media) => choose(media)} />
            <SearchField value={search} onChange={setSearch} aria-label={t('searchLabel')}>
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder={t('searchPlaceholder')} />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>
            {page === null ? (
              <div className="grid place-items-center py-10">
                <Spinner aria-label={t('loading')} />
              </div>
            ) : (
              <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3" aria-label={t('media')}>
                {visible.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      id={`genga-picker-media-${item.id}`}
                      onClick={() => choose(item)}
                      className="group block w-full overflow-hidden rounded-lg border border-[var(--border)] text-left hover:border-[var(--accent)]"
                    >
                      <MediaThumb media={item} className="aspect-[4/3] w-full" />
                      <span className="block truncate px-2 py-1.5 text-xs">{item.filename}</span>
                      <span className="sr-only">{item.alt ? `, ${item.alt}` : t('noAlt')}</span>
                    </button>
                  </li>
                ))}
                {visible.length === 0 && (
                  <li className="col-span-full py-8 text-center text-sm text-[var(--muted)]">{t('noMedia')}</li>
                )}
              </ul>
            )}
            {loadError && (
              <p role="alert" className="text-sm text-[var(--danger)]">
                {loadError}
              </p>
            )}
            {page?.nextCursor && (
              <Button variant="secondary" className="self-center" isPending={isLoadingMore} onPress={loadMore}>
                {t('loadMore')}
              </Button>
            )}
            <LiveRegion message={announcement} minIntervalMs={0} />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" slot="close">
              {t('cancel')}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function appendNew(current: MediaItem[], next: MediaItem[]): MediaItem[] {
  const shown = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !shown.has(item.id))];
}

function focusMedia(item: MediaItem | undefined) {
  if (!item) return;
  focusWhenRendered(`#${CSS.escape(`genga-picker-media-${item.id}`)}`);
}

/** The server filters the images: a page of PDFs would show as an empty page. */
function pickerQuery(search: string, imagesOnly: boolean): string {
  const query = new URLSearchParams({ q: search });
  if (imagesOnly) query.set('kind', 'image');
  return query.toString();
}
