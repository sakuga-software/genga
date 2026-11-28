import { useEffect, useState } from 'react';
import { Button, Modal, SearchField, Spinner } from '@heroui/react';
import { apiRequest } from '../../client/api';
import type { MediaItem } from '../../types';
import { MediaThumb } from './media-thumb';
import { MediaUpload } from './media-upload';
import { messages } from '../../i18n/admin';

const text = messages({
  en: {
    title: 'Choose a media file',
    close: 'Close',
    searchLabel: 'Search for a media file',
    searchPlaceholder: 'Search by name or alt text',
    loading: 'Loading',
    media: 'Media',
    noAlt: ', no alt text',
    noMedia: 'No media.',
    cancel: 'Cancel',
  },
  fr: {
    title: 'Choisir un média',
    close: 'Fermer',
    searchLabel: 'Rechercher un média',
    searchPlaceholder: 'Rechercher par nom ou texte alternatif',
    loading: 'Chargement',
    media: 'Médias',
    noAlt: ', sans texte alternatif',
    noMedia: 'Aucun média.',
    cancel: 'Annuler',
  },
});

type MediaPickerProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (media: MediaItem) => void;
  imagesOnly?: boolean;
};

export function MediaPicker({ isOpen, onOpenChange, onSelect, imagesOnly = false }: MediaPickerProps) {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [search, setSearch] = useState('');
  const t = text();

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      apiRequest<{ media: MediaItem[] }>(`media?q=${encodeURIComponent(search)}`)
        .then((result) => !cancelled && setItems(result.media))
        .catch(() => !cancelled && setItems([]));
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, search]);

  const visible = (items ?? []).filter((item) => !imagesOnly || item.mime.startsWith('image/'));

  function choose(media: MediaItem) {
    onSelect(media);
    onOpenChange(false);
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog aria-label={t.title}>
          <Modal.CloseTrigger aria-label={t.close} />
          <Modal.Header>
            <Modal.Heading className="genga-display">{t.title}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            <MediaUpload compact onUploaded={(media) => choose(media)} />
            <SearchField value={search} onChange={setSearch} aria-label={t.searchLabel}>
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder={t.searchPlaceholder} />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>
            {items === null ? (
              <div className="grid place-items-center py-10">
                <Spinner aria-label={t.loading} />
              </div>
            ) : (
              <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3" aria-label={t.media}>
                {visible.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => choose(item)}
                      className="group block w-full overflow-hidden rounded-lg border border-[var(--border)] text-left hover:border-[var(--accent)]"
                    >
                      <MediaThumb media={item} className="aspect-[4/3] w-full" />
                      <span className="block truncate px-2 py-1.5 text-xs">{item.filename}</span>
                      <span className="sr-only">{item.alt ? `, ${item.alt}` : t.noAlt}</span>
                    </button>
                  </li>
                ))}
                {visible.length === 0 && (
                  <li className="col-span-full py-8 text-center text-sm text-[var(--muted)]">{t.noMedia}</li>
                )}
              </ul>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" slot="close">
              {t.cancel}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
