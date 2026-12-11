import { useEffect, useState } from 'react';
import { Button, Label, ListBox, SearchField, Select, Table } from '@heroui/react';
import { FileText, Plus } from 'lucide-react';
import { Link, useLoaderData, useNavigate, useSearchParams } from 'react-router';
import { ApiError, apiRequest } from '../../client/api';
import type { CollectionPageData, DocumentSummary } from '../../types';
import { LiveRegion } from '../components/live-region';
import { formatDateTime } from '../components/format';
import { PageHeader } from '../components/page-header';
import { StatusChip } from '../components/status-chip';
import { labels } from '../labels';
import { EmptyState } from '../ui/empty-state';
import { adminPath } from '../../client/admin-path';
import { messages } from '../../i18n/admin';
import en from '../../i18n/locales/en/collection.json';
import fr from '../../i18n/locales/fr/collection.json';

const text = messages(en, fr);

export function CollectionPage() {
  const data = useLoaderData() as CollectionPageData;
  const { collection, search, status, total } = data;
  const [loaded, setLoaded] = useState({ from: data, documents: data.documents, nextCursor: data.nextCursor });
  const [loadingMore, setLoadingMore] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState(search);
  const [loadedSearch, setLoadedSearch] = useState(search);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = text();
  const { status: statusLabel } = labels();

  if (loaded.from !== data) setLoaded({ from: data, documents: data.documents, nextCursor: data.nextCursor });
  const documents = loaded.documents;

  if (search !== loadedSearch) {
    setLoadedSearch(search);
    setQuery(search);
  }

  useEffect(() => {
    if (query === search) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(params);
      if (query) next.set('q', query);
      else next.delete('q');
      setParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, search, params, setParams]);

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const created = await apiRequest<{ id: string }>('documents', {
        method: 'POST',
        json: { collection: collection.name },
      });
      navigate(`${adminPath()}/collections/${collection.name}/${created.id}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('createFailed'));
      setCreating(false);
    }
  }

  async function loadMore() {
    if (!loaded.nextCursor) return;
    const from = loaded.from;
    const pageQuery = new URLSearchParams(params);
    pageQuery.set('cursor', loaded.nextCursor);
    setLoadingMore(true);
    setError(null);
    try {
      const name = encodeURIComponent(collection.name);
      const next = await apiRequest<CollectionPageData>(`views/collection/${name}?${pageQuery}`);
      const shown = documents.length + next.documents.length;
      setLoaded((current) =>
        current.from === from
          ? { from, documents: [...current.documents, ...next.documents], nextCursor: next.nextCursor }
          : current,
      );
      setAnnouncement(t('loadedMore', { n: next.documents.length, shown, total }));
      focusFirst(next.documents);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('loadMoreFailed'));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="p-6 md:p-10">
      <LiveRegion message={announcement} minIntervalMs={0} />
      <PageHeader
        title={collection.label}
        description={t('documentCount', { n: total })}
        actions={
          collection.canCreate && (
            <Button variant="primary" onPress={create} isPending={creating}>
              <Plus aria-hidden className="size-4" />{' '}
              {t('newDocument', { label: collection.labelSingular.toLowerCase() })}
            </Button>
          )
        }
      />
      {error && (
        <p role="alert" className="mb-4 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <div role="search" className="mb-6 flex flex-wrap items-end gap-3">
        <SearchField value={query} onChange={setQuery} className="w-full max-w-sm">
          <Label>{t('search')}</Label>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder={t('searchPlaceholder')} />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <Select
          className="w-48"
          value={status}
          onChange={(key) => {
            const next = new URLSearchParams(params);
            if (key && key !== 'all') next.set('status', String(key));
            else next.delete('status');
            setParams(next, { replace: true });
          }}
        >
          <Label>{t('status')}</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {(['all', 'draft', 'published', 'changed'] as const).map((key) => (
                <ListBox.Item key={key} id={key} textValue={key === 'all' ? t('all') : statusLabel(key)}>
                  {key === 'all' ? t('all') : statusLabel(key)}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-5" />}
          title={search || status !== 'all' ? t('noResults') : t('noDocuments')}
          description={search || status !== 'all' ? t('changeSearch') : t('createFirst')}
        />
      ) : (
        <Table>
          <Table.ScrollContainer>
            <Table.Content aria-label={collection.label} className="min-w-[640px]">
              <Table.Header>
                <Table.Column isRowHeader>{t('title')}</Table.Column>
                <Table.Column>{t('status')}</Table.Column>
                <Table.Column>{t('author')}</Table.Column>
                <Table.Column>{t('updated')}</Table.Column>
              </Table.Header>
              <Table.Body>
                {documents.map((doc) => (
                  <Table.Row key={doc.id} id={doc.id}>
                    <Table.Cell>
                      <Link
                        to={`${adminPath()}/collections/${collection.name}/${doc.id}`}
                        className="font-medium hover:text-[var(--accent)]"
                      >
                        {doc.title}
                      </Link>
                      <span className="genga-mono block text-xs text-[var(--muted)]">/{doc.slug}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <StatusChip status={doc.status} />
                    </Table.Cell>
                    <Table.Cell>{doc.authorName || '—'}</Table.Cell>
                    <Table.Cell>{formatDateTime(doc.updatedAt)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      )}
      {documents.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-[var(--muted)]">{t('shownOf', { shown: documents.length, total })}</p>
          {loaded.nextCursor && (
            <Button variant="secondary" onPress={loadMore} isPending={loadingMore}>
              {t('loadMore')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Moves the focus to the first loaded row, so that a keyboard user goes on from there. */
function focusFirst(documents: DocumentSummary[]) {
  const first = documents[0];
  if (!first) return;
  // The table moves the focus by rows: the row is the place where the arrow keys go on from.
  window.requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[role="row"][data-key="${CSS.escape(first.id)}"]`)?.focus(),
  );
}
