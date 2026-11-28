import { useState } from 'react';
import { AlertDialog, Button, Chip, Drawer, Input, Label, TextField } from '@heroui/react';
import type { VersionSummary } from '../../types';
import { messages } from '../../i18n/admin';
import { formatDateTime } from '../components/format';

const text = messages<{
  kinds: Record<VersionSummary['kind'], string>;
  versions: string;
  close: string;
  noteLabel: string;
  notePlaceholder: string;
  saveVersion: string;
  history: string;
  live: string;
  unknownAuthor: string;
  restore: string;
  restoreVersionOf: (date: string) => string;
  empty: string;
  confirmTitle: string;
  confirmBody: (date: string) => string;
  cancel: string;
}>({
  en: {
    kinds: { published: 'Published', draft: 'Saved', restored: 'Restored' },
    versions: 'Versions',
    close: 'Close',
    noteLabel: 'Version note (optional)',
    notePlaceholder: 'Before the intro redesign',
    saveVersion: 'Save a version',
    history: 'History',
    live: 'Live',
    unknownAuthor: 'Unknown',
    restore: 'Restore',
    restoreVersionOf: (date) => `Restore the version from ${date}`,
    empty: 'No versions. Publishing and the button above create one.',
    confirmTitle: 'Restore this version?',
    confirmBody: (date) =>
      `The draft goes back to the content from ${date}. The site does not change before the next publish.`,
    cancel: 'Cancel',
  },
  fr: {
    kinds: { published: 'Publiée', draft: 'Enregistrée', restored: 'Restaurée' },
    versions: 'Versions',
    close: 'Fermer',
    noteLabel: 'Note de version (facultatif)',
    notePlaceholder: 'Avant refonte de l’intro',
    saveVersion: 'Enregistrer une version',
    history: 'Historique',
    live: 'En ligne',
    unknownAuthor: 'Inconnu',
    restore: 'Restaurer',
    restoreVersionOf: (date) => `Restaurer la version du ${date}`,
    empty: 'Aucune version. La publication et le bouton ci-dessus en créent une.',
    confirmTitle: 'Restaurer cette version ?',
    confirmBody: (date) =>
      `Le brouillon reprend le contenu du ${date}. Le site ne change pas avant la prochaine publication.`,
    cancel: 'Annuler',
  },
});

type VersionsDrawerProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  versions: VersionSummary[];
  onRestore: (versionId: string) => Promise<void>;
  onSaveVersion: (note: string) => Promise<void>;
};

export function VersionsDrawer({ isOpen, onOpenChange, versions, onRestore, onSaveVersion }: VersionsDrawerProps) {
  const t = text();
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<VersionSummary | null>(null);
  const [restoring, setRestoring] = useState(false);

  return (
    <>
      <Drawer.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
        <Drawer.Content placement="right">
          <Drawer.Dialog aria-label={t.versions}>
            <Drawer.CloseTrigger aria-label={t.close} />
            <Drawer.Header>
              <Drawer.Heading className="genga-display">{t.versions}</Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body className="flex flex-col gap-6">
              <form
                className="flex flex-col items-start gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  setSaving(true);
                  try {
                    await onSaveVersion(note);
                    setNote('');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <TextField value={note} onChange={setNote} className="w-full" maxLength={200}>
                  <Label>{t.noteLabel}</Label>
                  <Input placeholder={t.notePlaceholder} />
                </TextField>
                <Button type="submit" variant="secondary" isPending={saving}>
                  {t.saveVersion}
                </Button>
              </form>
              <ol className="flex flex-col gap-2" aria-label={t.history}>
                {versions.map((version) => (
                  <li key={version.id} className="flex items-start gap-3 rounded-lg border border-[var(--border)] p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{formatDateTime(version.createdAt)}</span>
                        <Chip size="sm" variant="soft" color={version.kind === 'published' ? 'success' : 'default'}>
                          {t.kinds[version.kind]}
                        </Chip>
                        {version.isPublished && (
                          <Chip size="sm" variant="primary" color="success">
                            {t.live}
                          </Chip>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {version.authorName || t.unknownAuthor}
                        {version.note ? ` · ${version.note}` : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => setConfirm(version)}
                      aria-label={t.restoreVersionOf(formatDateTime(version.createdAt))}
                    >
                      {t.restore}
                    </Button>
                  </li>
                ))}
                {versions.length === 0 && <li className="text-sm text-[var(--muted)]">{t.empty}</li>}
              </ol>
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>

      <AlertDialog.Backdrop isOpen={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>{t.confirmTitle}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>{t.confirmBody(confirm ? formatDateTime(confirm.createdAt) : '')}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {t.cancel}
              </Button>
              <Button
                variant="primary"
                isPending={restoring}
                onPress={async () => {
                  if (!confirm) return;
                  setRestoring(true);
                  try {
                    await onRestore(confirm.id);
                    setConfirm(null);
                    onOpenChange(false);
                  } finally {
                    setRestoring(false);
                  }
                }}
              >
                {t.restore}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
