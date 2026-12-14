import type { PublicDocument } from 'genga/remote';
import { connectDocumentPreview, type PreviewHead } from 'genga/preview';
import { useEffect, useRef, useSyncExternalStore } from 'react';

const drafts = new Map<string, Record<string, unknown>>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setDraft(documentId: string, data: Record<string, unknown>) {
  drafts.set(documentId, data);
  for (const listener of listeners) listener();
}

export type PreviewDataOptions = {
  /** The origin of the Genga admin. Default: the origin of the page (embedded mode). */
  adminOrigin?: string;
  /** Called after each autosave of the editor, for data that renders on the server only. */
  onSaved?: (draftRev: number) => void;
  /**
   * Called with a fresh preview token, before the current one expires. `previewToken(doc.id)`
   * gives it too, for a page that loads the draft again on the server.
   */
  onToken?: (token: string) => void;
  /**
   * Gives the title and the meta tags of a draft, for example the values of the `meta` of the
   * route. The preview updates them at each change, because a framework sets them at load only.
   */
  head?: (data: Record<string, unknown>) => PreviewHead;
};

/**
 * Returns the document to render. In a preview, it connects the page to the Genga editor and
 * returns the draft that the editor sends at each change. Elsewhere it returns `doc`.
 */
export function usePreviewData<T>(
  doc: PublicDocument<T>,
  preview: boolean,
  options: PreviewDataOptions = {},
): PublicDocument<T> {
  const { adminOrigin } = options;
  const onSaved = useRef(options.onSaved);
  const onToken = useRef(options.onToken);
  const head = useRef(options.head);
  useEffect(() => {
    onSaved.current = options.onSaved;
    onToken.current = options.onToken;
    head.current = options.head;
  });
  useEffect(
    () =>
      preview
        ? connectDocumentPreview({
            documentId: doc.id,
            adminOrigin: adminOrigin ?? window.location.origin,
            onDraft: (data) => setDraft(doc.id, data),
            onSaved: (draftRev) => onSaved.current?.(draftRev),
            onToken: (token) => onToken.current?.(token),
            head: (data) => head.current?.(data) ?? {},
          })
        : undefined,
    [preview, doc.id, adminOrigin],
  );
  const live = useSyncExternalStore(
    subscribe,
    () => drafts.get(doc.id) ?? null,
    () => null,
  );
  return preview && live ? { ...doc, data: live as T } : doc;
}
