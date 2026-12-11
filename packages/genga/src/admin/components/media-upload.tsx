import { useState } from 'react';
import { Button } from '@heroui/react';
import { CircleAlert, CircleCheck, CloudUpload, Loader2 } from 'lucide-react';
import { DropZone, FileTrigger, Text, type DropItem } from 'react-aria-components';
import { ApiError, apiRequest } from '../../client/api';
import type { MediaItem } from '../../types';
import { messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/media-upload.json';
import fr from '../../i18n/locales/fr/media-upload.json';

const text = messages(en, fr);

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
const ACCEPTED_TYPES = [...IMAGE_TYPES, 'application/pdf'];
export const ACCEPT = ACCEPTED_TYPES.join(',');

type UploadState = { name: string; status: 'uploading' | 'complete' | 'failed'; message?: string };

export async function uploadFile(file: File): Promise<{ media: MediaItem; deduplicated: boolean }> {
  const form = new FormData();
  form.append('file', file);
  return apiRequest('media', { method: 'POST', body: form });
}

async function filesOf(items: DropItem[]): Promise<File[]> {
  const files: File[] = [];
  for (const item of items) {
    if (item.kind === 'file') files.push(await item.getFile());
  }
  return files;
}

const STATUS_ICONS = { uploading: Loader2, complete: CircleCheck, failed: CircleAlert };

/**
 * Upload area: drag and drop, paste, or file picker. The server checks the real type of each file.
 * With `imagesOnly`, as for a field with `accept: 'image'`, another file fails and is not chosen.
 */
export function MediaUpload({
  onUploaded,
  compact = false,
  imagesOnly = false,
}: {
  /** `deduplicated` is true when the library already held the same file: no new item was added. */
  onUploaded: (media: MediaItem, deduplicated: boolean) => void;
  compact?: boolean;
  imagesOnly?: boolean;
}) {
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const t = text();
  const acceptedTypes = imagesOnly ? IMAGE_TYPES : ACCEPTED_TYPES;

  function fail(name: string, message: string) {
    setUploads((current) =>
      current.map((item) => (item.name === name ? { ...item, status: 'failed', message } : item)),
    );
  }

  async function send(files: File[]) {
    for (const file of files) {
      setUploads((current) => [
        { name: file.name, status: 'uploading' },
        ...current.filter((item) => item.name !== file.name),
      ]);
      // The browser can give no type: the server then tells the type, and the check below runs.
      if (imagesOnly && file.type && !file.type.startsWith('image/')) {
        fail(file.name, t('imagesOnly'));
        continue;
      }
      try {
        const result = await uploadFile(file);
        if (imagesOnly && !result.media.mime.startsWith('image/')) {
          fail(file.name, t('imagesOnly'));
          continue;
        }
        onUploaded(result.media, result.deduplicated);
        setUploads((current) =>
          current.map((item) =>
            item.name === file.name
              ? { ...item, status: 'complete', message: result.deduplicated ? t('alreadyInLibrary') : t('uploaded') }
              : item,
          ),
        );
      } catch (error) {
        fail(file.name, error instanceof ApiError ? error.message : t('uploadFailed'));
      }
    }
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <DropZone
        getDropOperation={(types) => (acceptedTypes.some((type) => types.has(type)) ? 'copy' : 'cancel')}
        onDrop={async (event) => void send(await filesOf(event.items))}
        className={({ isDropTarget, isFocusVisible }) =>
          `flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 text-center transition-colors ${
            compact ? 'py-6' : 'py-10'
          } ${
            isDropTarget
              ? 'border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]'
              : 'border-[var(--border)] bg-[var(--surface)]'
          } ${isFocusVisible ? 'outline-2 outline-offset-2 outline-[var(--focus)]' : ''}`
        }
      >
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-full bg-[var(--surface-secondary)] text-[var(--muted)]"
        >
          <CloudUpload className="size-5" />
        </span>
        <Text slot="label" className="font-medium">
          {t('dropHere')}
        </Text>
        <p className="text-sm text-[var(--muted)]">{imagesOnly ? t('acceptedImages') : t('accepted')}</p>
        <FileTrigger
          acceptedFileTypes={acceptedTypes}
          allowsMultiple
          onSelect={(files) => void send(Array.from(files ?? []))}
        >
          <Button variant="secondary" size="sm" className="mt-1">
            {t('browse')}
          </Button>
        </FileTrigger>
      </DropZone>
      <ul aria-live="polite" aria-label={t('uploads')} className={uploads.length ? 'flex flex-col gap-2' : 'sr-only'}>
        {uploads.map((item) => {
          const Icon = STATUS_ICONS[item.status];
          return (
            <li
              key={item.name}
              className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <Icon
                aria-hidden
                className={`size-4 shrink-0 ${item.status === 'uploading' ? 'animate-spin text-[var(--muted)]' : ''} ${
                  item.status === 'complete' ? 'text-[var(--success)]' : ''
                } ${item.status === 'failed' ? 'text-[var(--danger)]' : ''}`}
              />
              <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
              <span className="text-xs text-[var(--muted)]">
                {item.status === 'uploading' ? t('uploading') : item.message}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
