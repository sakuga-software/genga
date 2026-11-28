import { useEffect, useId, useRef, useState } from 'react';
import { Button, ComboBox, Description, Input, Label, ListBox } from '@heroui/react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { apiRequest } from '../../client/api';
import type { RelationField } from '../../fields/types';
import type { DocumentStatus, RelationOption } from '../../types';
import { messages } from '../../i18n/admin';
import { StatusChip } from '../components/status-chip';
import { pathKey, useEditor } from './editor-context';

const SEARCH_DELAY_MS = 200;

const text = messages({
  en: {
    unavailable: 'Document unavailable',
    loading: 'Loading…',
    document: 'Document',
    added: (title: string) => `${title} added.`,
    maxReached: (max: number) => `Maximum of ${max} document${max === 1 ? '' : 's'} reached.`,
    removed: (title: string) => `${title} removed.`,
    moved: (title: string, position: number, total: number) => `${title} moved to position ${position} of ${total}.`,
    chosen: (label: string) => `${label}: chosen documents`,
    moveUp: (title: string) => `Move ${title} up`,
    moveDown: (title: string) => `Move ${title} down`,
    remove: (title: string) => `Remove ${title}`,
    removeToChoose: 'Remove one to choose another.',
    add: (target: string) => `Add: ${target}`,
    replace: (target: string) => `Replace: ${target}`,
    searchIn: (collection: string) => `Search in ${collection.toLowerCase()}…`,
    searchAny: 'Search for a document…',
    searching: 'Searching…',
    noMatch: 'No document matches.',
    publishedOnly: 'The site shows only published documents.',
  },
  fr: {
    unavailable: 'Document indisponible',
    loading: 'Chargement…',
    document: 'Document',
    added: (title) => `${title} ajouté.`,
    maxReached: (max) => `Maximum de ${max} documents atteint.`,
    removed: (title) => `${title} retiré.`,
    moved: (title, position, total) => `${title} déplacé en position ${position} sur ${total}.`,
    chosen: (label) => `${label} : documents choisis`,
    moveUp: (title) => `Monter ${title}`,
    moveDown: (title) => `Descendre ${title}`,
    remove: (title) => `Retirer ${title}`,
    removeToChoose: 'Retirez-en un pour en choisir un autre.',
    add: (target) => `Ajouter : ${target}`,
    replace: (target) => `Remplacer : ${target}`,
    searchIn: (collection) => `Rechercher dans ${collection.toLowerCase()}…`,
    searchAny: 'Rechercher un document…',
    searching: 'Recherche…',
    noMatch: 'Aucun document ne correspond.',
    publishedOnly: 'Le site montre seulement les documents publiés.',
  },
});

type RelationInputProps = {
  label: string;
  field: RelationField;
  value: unknown;
  onChange: (value: string | string[] | null) => void;
  path: (string | number)[];
};

type TargetLabel = { title: string; status: DocumentStatus } | null;

function idsOf(field: RelationField, value: unknown): string[] {
  if (!field.multiple) return typeof value === 'string' && value !== '' ? [value] : [];
  const values = Array.isArray(value) ? value : [];
  return values.filter((id): id is string => typeof id === 'string' && id !== '');
}

function query(collection: string, params: Record<string, string>) {
  return `relations?${new URLSearchParams({ collection, ...params })}`;
}

/**
 * A relation field: the chosen documents, then a combobox that searches the target collection.
 * The preview shows the published version of each target; a draft target shows nothing on the site.
 */
export function RelationInput({ label, field, value, onChange, path }: RelationInputProps) {
  const { documentId, errors, readOnly, rememberRelated, schema } = useEditor();
  const t = text();
  const ids = idsOf(field, value);
  const [labels, setLabels] = useState<Map<string, TargetLabel>>(new Map());
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<RelationOption[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const labelId = useId();
  const errorId = useId();
  const prefix = pathKey(path);
  const error = [
    errors[prefix],
    ...Object.entries(errors)
      .filter(([key]) => key.startsWith(`${prefix}.`))
      .map(([, message]) => message),
  ]
    .filter(Boolean)
    .join(' ');
  const baseId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [active, setActive] = useState(false);
  const target = schema.collections[field.to];
  const maxItems = field.maxItems ?? 100;
  const full = field.multiple ? ids.length >= maxItems : false;
  const missingKey = ids.filter((id) => !labels.has(id)).join(',');
  const searchRun = useRef(0);
  // A new key after each choice gives a closed combobox with an empty input, and keeps the focus in it.
  const [round, setRound] = useState(0);
  const [focusInput, setFocusInput] = useState(false);

  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    void apiRequest<{ options: RelationOption[] }>(query(field.to, { ids: missingKey })).then(
      (result) => {
        if (cancelled) return;
        for (const option of result.options) if (option.related) rememberRelated(option.related);
        setLabels((current) => {
          const next = new Map(current);
          for (const id of missingKey.split(',')) next.set(id, null);
          for (const option of result.options) next.set(option.id, { title: option.title, status: option.status });
          return next;
        });
      },
      () => {
        if (cancelled) return;
        setLabels((current) => {
          const next = new Map(current);
          for (const id of missingKey.split(',')) if (!next.has(id)) next.set(id, null);
          return next;
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [field.to, missingKey, rememberRelated]);

  // Each change that sets pendingFocus also changes the value of the field, so a render follows it.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'group') groupRef.current?.focus();
    else document.getElementById(target)?.focus();
  });

  const searchKey = `${field.to}\n${search}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = active && loadedKey !== searchKey;
  // The search starts when the person first reaches the input: a page with many fields loads nothing more.
  useEffect(() => {
    if (!active) return;
    const run = (searchRun.current += 1);
    const timer = setTimeout(() => {
      void apiRequest<{ options: RelationOption[] }>(query(field.to, { q: search })).then(
        (result) => {
          if (run !== searchRun.current) return;
          setOptions(result.options);
          setLoadedKey(searchKey);
        },
        () => {
          if (run === searchRun.current) setLoadedKey(searchKey);
        },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [active, field.to, search, searchKey]);

  function titleOf(id: string) {
    return labels.get(id)?.title ?? (labels.has(id) ? t.unavailable : t.loading);
  }

  function buttonId(id: string, action: 'up' | 'down' | 'remove') {
    return `${baseId}-${id}-${action}`;
  }

  function commit(next: string[]) {
    onChange(field.multiple ? next : (next[0] ?? null));
  }

  function choose(id: string) {
    const option = options.find((item) => item.id === id);
    if (option) setLabels((current) => new Map(current).set(id, { title: option.title, status: option.status }));
    const next = field.multiple ? [...ids.filter((item) => item !== id), id] : [id];
    commit(next);
    const nowFull = field.multiple && next.length >= maxItems;
    void apiRequest<{ options: RelationOption[] }>(query(field.to, { ids: id })).then(
      (result) => result.options[0]?.related && rememberRelated(result.options[0].related),
      () => {},
    );
    setSearch('');
    setRound((value) => value + 1);
    // At the maximum, the input goes away: the focus goes to the group of the field.
    if (nowFull) pendingFocus.current = 'group';
    else setFocusInput(true);
    const added = t.added(option?.title ?? t.document);
    setAnnouncement(nowFull ? `${added} ${t.maxReached(maxItems)}` : added);
  }

  function remove(id: string) {
    commit(ids.filter((item) => item !== id));
    // The button of the item goes away: the focus goes to the search input.
    setRound((value) => value + 1);
    setFocusInput(true);
    setAnnouncement(t.removed(titleOf(id)));
  }

  function move(index: number, offset: number) {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + offset, 0, item);
    commit(next);
    const position = index + offset;
    // A move to the first or last place disables the pressed button: the focus goes to the other arrow.
    const pressedDisabled = offset < 0 ? position === 0 : position === next.length - 1;
    const up = offset < 0 !== pressedDisabled;
    pendingFocus.current = buttonId(item, up ? 'up' : 'down');
    setAnnouncement(t.moved(titleOf(item), position + 1, next.length));
  }

  const available = options.filter((option) => option.id !== documentId && !ids.includes(option.id));

  return (
    <div
      ref={groupRef}
      tabIndex={-1}
      role="group"
      aria-labelledby={labelId}
      className="flex flex-col gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4"
    >
      <span id={labelId} className="text-sm font-medium">
        {label}
        {field.required && (
          <span aria-hidden className="text-[var(--danger)]">
            {' '}
            *
          </span>
        )}
      </span>
      {field.description && <p className="text-xs text-[var(--muted)]">{field.description}</p>}

      {ids.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t.chosen(label)}>
          {ids.map((id, index) => {
            const current = labels.get(id);
            return (
              <li
                key={id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              >
                <span className="min-w-32 flex-1 break-words text-sm font-medium">{titleOf(id)}</span>
                <span className="flex flex-wrap items-center gap-1">
                  {current && <StatusChip status={current.status} />}
                  {!readOnly && field.multiple && ids.length > 1 && (
                    <>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        id={buttonId(id, 'up')}
                        aria-label={t.moveUp(titleOf(id))}
                        isDisabled={index === 0}
                        onPress={() => move(index, -1)}
                      >
                        <ArrowUp aria-hidden className="size-4" />
                      </Button>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        id={buttonId(id, 'down')}
                        aria-label={t.moveDown(titleOf(id))}
                        isDisabled={index === ids.length - 1}
                        onPress={() => move(index, 1)}
                      >
                        <ArrowDown aria-hidden className="size-4" />
                      </Button>
                    </>
                  )}
                  {!readOnly && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      id={buttonId(id, 'remove')}
                      aria-label={t.remove(titleOf(id))}
                      onPress={() => remove(id)}
                    >
                      <X aria-hidden className="size-4" />
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && full && (
        <p className="text-xs text-[var(--muted)]">
          {t.maxReached(maxItems)} {t.removeToChoose}
        </p>
      )}
      {!readOnly && !full && (
        <ComboBox
          key={round}
          aria-labelledby={labelId}
          aria-describedby={error ? errorId : undefined}
          items={available}
          inputValue={search}
          onInputChange={setSearch}
          selectedKey={null}
          onSelectionChange={(key) => key !== null && choose(String(key))}
          allowsEmptyCollection
          menuTrigger="input"
          fullWidth
        >
          <Label className="sr-only">
            {(field.multiple || ids.length === 0 ? t.add : t.replace)(target?.labelSingular ?? field.to)}
          </Label>
          <ComboBox.InputGroup>
            <Input
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- the focus stays where the person chose a document.
              autoFocus={focusInput}
              onFocus={() => setActive(true)}
              onBlur={() => setFocusInput(false)}
              placeholder={target ? t.searchIn(target.label) : t.searchAny}
              aria-invalid={Boolean(error) || undefined}
            />
            <ComboBox.Trigger />
          </ComboBox.InputGroup>
          <ComboBox.Popover>
            <ListBox
              renderEmptyState={() => (
                <p className="px-3 py-2 text-sm text-[var(--muted)]">{loading ? t.searching : t.noMatch}</p>
              )}
            >
              {(option: RelationOption) => (
                <ListBox.Item id={option.id} textValue={option.title}>
                  <span className="flex w-full items-center justify-between gap-3">
                    <span className="truncate">{option.title}</span>
                    <StatusChip status={option.status} />
                  </span>
                </ListBox.Item>
              )}
            </ListBox>
          </ComboBox.Popover>
        </ComboBox>
      )}
      <Description className="text-xs">{t.publishedOnly}</Description>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
