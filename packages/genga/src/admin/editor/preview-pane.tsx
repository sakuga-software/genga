import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Button, Tooltip } from '@heroui/react';
import { ExternalLink, Monitor, RotateCw, Smartphone } from 'lucide-react';
import { messages } from '../../i18n/admin';
import { isTrustedMessage, PREVIEW_TOKEN_PARAM } from '../../preview/bridge';
import type { PreviewMessage } from '../../types';
import { SegmentedControl } from '../ui/segmented-control';

type PreviewPaneProps = {
  documentId: string;
  src: string;
  /** The origin of the frame. Default: the origin of the admin. */
  targetOrigin?: string | null;
  /** Gets a fresh frame URL before a reload, for example with a new preview token. */
  refreshSrc?: () => Promise<unknown>;
  /** Gets a fresh preview token. The pane sends it to a frame on another origin before the token expires. */
  renewToken?: () => Promise<string | null>;
  /** The time of the last autosave. The pane then sends `genga:saved` with `draftRev`. */
  savedAt?: string | null;
  draftRev?: { readonly current: number };
  /** The populated draft. The pane posts it to the frame after each change. */
  data: Record<string, unknown> | null;
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string) => void;
};

const text = messages({
  en: {
    preview: 'Preview',
    previewWidth: 'Preview width',
    desktop: 'Desktop',
    mobile: 'Mobile',
    reloadPreview: 'Reload the preview',
    reload: 'Reload',
    openInNewTab: 'Open the preview in a new tab',
    frameTitle: 'Preview of the page on the site',
  },
  fr: {
    preview: 'Aperçu',
    previewWidth: 'Largeur de l’aperçu',
    desktop: 'Ordinateur',
    mobile: 'Mobile',
    reloadPreview: 'Recharger l’aperçu',
    reload: 'Recharger',
    openInNewTab: 'Ouvrir l’aperçu dans un nouvel onglet',
    frameTitle: 'Aperçu de la page sur le site',
  },
});

/** Preview tokens last 10 minutes. The pane sends a fresh one 2 minutes before. */
const TOKEN_RENEW_MS = 8 * 60_000;

function withToken(src: string, token: string): string {
  const url = new URL(src, window.location.href);
  if (!url.searchParams.has(PREVIEW_TOKEN_PARAM)) return src;
  url.searchParams.set(PREVIEW_TOKEN_PARAM, token);
  return url.href;
}

/** The real site route in a frame. It updates at each change without a reload. */
export function PreviewPane({
  documentId,
  src,
  targetOrigin,
  refreshSrc,
  renewToken,
  savedAt = null,
  draftRev,
  data,
  selectedBlockId,
  onSelectBlock,
}: PreviewPaneProps) {
  const t = text();
  const frame = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [ready, setReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [freshToken, setFreshToken] = useState<{ src: string; token: string } | null>(null);
  const latestData = useRef(data);
  const lastSavedAt = useRef(savedAt);
  const selectRef = useRef(onSelectBlock);

  useEffect(() => {
    latestData.current = data;
    selectRef.current = onSelectBlock;
  });

  const post = useCallback(
    (message: PreviewMessage) => {
      frame.current?.contentWindow?.postMessage(message, targetOrigin ?? window.location.origin);
    },
    [targetOrigin],
  );

  useEffect(() => {
    if (!ready || !targetOrigin || !renewToken) return;
    const timer = window.setInterval(() => {
      void renewToken()
        .catch(() => null)
        .then((token) => {
          if (!token) return;
          setFreshToken({ src, token });
          post({ type: 'genga:token', documentId, token });
        });
    }, TOKEN_RENEW_MS);
    return () => window.clearInterval(timer);
  }, [ready, targetOrigin, renewToken, documentId, post, src]);

  useEffect(() => {
    if (savedAt === lastSavedAt.current) return;
    lastSavedAt.current = savedAt;
    if (ready && savedAt && draftRev) post({ type: 'genga:saved', documentId, draftRev: draftRev.current });
  }, [savedAt, draftRev, ready, documentId, post]);

  const tabHref = freshToken?.src === src ? withToken(src, freshToken.token) : src;

  async function openInNewTab(event: MouseEvent<HTMLAnchorElement>) {
    const plainClick = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!plainClick || !targetOrigin || !renewToken) return;
    event.preventDefault();
    // Open the tab before the token request. A browser blocks a tab that a script opens after an await.
    const tab = window.open('', '_blank');
    if (!tab) return;
    tab.opener = null;
    const token = await renewToken().catch(() => null);
    if (token) setFreshToken({ src, token });
    tab.location.href = token ? withToken(src, token) : tabHref;
  }

  async function reload() {
    setReady(false);
    setFreshToken(null);
    await refreshSrc?.().catch(() => null);
    setReloadKey((key) => key + 1);
  }

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const expected = {
        origin: targetOrigin ?? window.location.origin,
        source: frame.current?.contentWindow ?? null,
        documentId,
      };
      if (!isTrustedMessage(event, expected)) return;
      if (event.data.type === 'genga:ready') {
        setReady(true);
        if (latestData.current) post({ type: 'genga:draft', documentId, data: latestData.current });
      }
      if (event.data.type === 'genga:select') selectRef.current(event.data.blockId);
    };
    window.addEventListener('message', onMessage);
    // The frame can finish its load before this listener exists and miss our answer to its `genga:ready`.
    // `genga:hello` asks a frame that is already connected to send `genga:ready` again.
    post({ type: 'genga:hello', documentId });
    return () => window.removeEventListener('message', onMessage);
  }, [documentId, targetOrigin, post]);

  useEffect(() => {
    if (!ready || !data) return;
    const handle = window.requestAnimationFrame(() => post({ type: 'genga:draft', documentId, data }));
    return () => window.cancelAnimationFrame(handle);
  }, [data, ready, documentId, post]);

  useEffect(() => {
    if (ready) post({ type: 'genga:focus', documentId, blockId: selectedBlockId });
  }, [selectedBlockId, ready, documentId, post]);

  return (
    <section aria-label={t.preview} className="flex h-full min-h-0 flex-col bg-[var(--surface-secondary)]">
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        <SegmentedControl
          label={t.previewWidth}
          value={device}
          onChange={setDevice}
          options={[
            { id: 'desktop', label: t.desktop, icon: <Monitor aria-hidden className="size-4" /> },
            { id: 'mobile', label: t.mobile, icon: <Smartphone aria-hidden className="size-4" /> },
          ]}
        />
        <span className="genga-mono ml-1 truncate text-xs text-[var(--muted)]">{src.split('?')[0]}</span>
        <div className="ml-auto flex gap-1">
          <Tooltip delay={300}>
            <Button isIconOnly size="sm" variant="ghost" aria-label={t.reloadPreview} onPress={() => void reload()}>
              <RotateCw aria-hidden className="size-4" />
            </Button>
            <Tooltip.Content>{t.reload}</Tooltip.Content>
          </Tooltip>
          <a
            href={tabHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => void openInNewTab(event)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-tertiary)] hover:text-[var(--foreground)]"
            aria-label={t.openInNewTab}
          >
            <ExternalLink aria-hidden className="size-4" />
          </a>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3">
        <iframe
          key={reloadKey}
          ref={frame}
          src={src}
          title={t.frameTitle}
          onLoad={() => post({ type: 'genga:hello', documentId })}
          className="h-full rounded-lg border border-[var(--border)] bg-[#050505] transition-[width] duration-300"
          style={{ width: device === 'mobile' ? 390 : '100%' }}
        />
      </div>
    </section>
  );
}
