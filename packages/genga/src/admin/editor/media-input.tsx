import { useId, useState } from 'react';
import { Button } from '@heroui/react';
import { ImagePlus, X } from 'lucide-react';
import { messages } from '../../i18n/admin';
import { MediaPicker } from '../components/media-picker';
import { MediaThumb } from '../components/media-thumb';
import { pathKey, useEditor } from './editor-context';

const text = messages({
  en: {
    notFound: 'Media not found',
    empty: 'No media',
    missingAlt: 'No alternative text: add it in the media library.',
    replace: 'Replace',
    choose: 'Choose',
    remove: 'Remove',
    replaceField: (label: string) => `Replace: ${label}`,
    chooseField: (label: string) => `Choose: ${label}`,
    removeField: (label: string) => `Remove: ${label}`,
  },
  fr: {
    notFound: 'Média introuvable',
    empty: 'Aucun média',
    missingAlt: 'Sans texte alternatif : ajoutez-le dans la médiathèque.',
    replace: 'Remplacer',
    choose: 'Choisir',
    remove: 'Retirer',
    replaceField: (label) => `Remplacer : ${label}`,
    chooseField: (label) => `Choisir : ${label}`,
    removeField: (label) => `Retirer : ${label}`,
  },
});

type MediaInputProps = {
  label: string;
  required?: boolean;
  description?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  path: (string | number)[];
};

export function MediaInput({ label, required, description, value, onChange, path }: MediaInputProps) {
  const { media, rememberMedia, errors, readOnly } = useEditor();
  const t = text();
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const current = value ? media.get(value) : undefined;
  const error = errors[pathKey(path)];
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
      <span id={labelId} className="text-sm font-medium">
        {label}
        {required && (
          <span aria-hidden className="text-[var(--danger)]">
            {' '}
            *
          </span>
        )}
      </span>
      <div className="flex items-center gap-4 rounded-xl border border-dashed border-[var(--border)] p-3">
        {current ? (
          <MediaThumb media={current} className="size-20 shrink-0 rounded-lg" />
        ) : (
          <div className="grid size-20 shrink-0 place-items-center rounded-lg bg-[var(--surface-secondary)] text-[var(--muted)]">
            <ImagePlus aria-hidden className="size-6" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{current?.filename ?? (value ? t.notFound : t.empty)}</p>
          {current && !current.alt && current.mime.startsWith('image/') && (
            <p className="text-xs text-[var(--warning)]">{t.missingAlt}</p>
          )}
          {description && <p className="text-xs text-[var(--muted)]">{description}</p>}
          {!readOnly && (
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => setOpen(true)}
                aria-label={current ? t.replaceField(label) : t.chooseField(label)}
              >
                {current ? t.replace : t.choose}
              </Button>
              {value && (
                <Button size="sm" variant="ghost" onPress={() => onChange(null)} aria-label={t.removeField(label)}>
                  <X aria-hidden className="size-4" /> {t.remove}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <MediaPicker
        isOpen={open}
        onOpenChange={setOpen}
        imagesOnly
        onSelect={(item) => {
          rememberMedia(item);
          onChange(item.id);
        }}
      />
    </div>
  );
}
