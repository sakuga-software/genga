import { connectBridge, PREVIEW_TOKEN_PARAM } from 'genga/preview';

export type StartPreviewOptions = {
  /** The id of the document in preview. */
  documentId: string;
  /** The origin of the Genga admin. The bridge accepts messages only from it. */
  adminOrigin: string;
  /** The element that a refresh replaces. Default: `[data-genga-root]`. */
  root?: string;
};

/**
 * Connects a preview page to the Genga editor, in the browser. It moves the preview token from
 * the address bar to memory. After each autosave, and after each fresh token of the editor, it
 * renders the page again on the server and replaces the root element. Without a root element,
 * it loads the page again. Returns the function that disconnects it.
 */
export function startPreview({ documentId, adminOrigin, root = '[data-genga-root]' }: StartPreviewOptions): () => void {
  const address = new URL(window.location.href);
  let token = address.searchParams.get(PREVIEW_TOKEN_PARAM);
  if (token) {
    address.searchParams.delete(PREVIEW_TOKEN_PARAM);
    window.history.replaceState(window.history.state, '', address.href);
  }
  let running: AbortController | null = null;

  function pageUrl(): URL {
    const url = new URL(window.location.href);
    if (token) url.searchParams.set(PREVIEW_TOKEN_PARAM, token);
    return url;
  }

  async function refresh() {
    running?.abort();
    const controller = new AbortController();
    running = controller;
    const url = pageUrl();
    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const next = page.querySelector(root);
      const current = document.querySelector(root);
      if (!next || !current) {
        window.location.replace(url.href);
        return;
      }
      current.replaceWith(document.importNode(next, true));
      if (page.title) document.title = page.title;
    } catch (error) {
      if (!controller.signal.aborted) console.error('[genga] The preview did not refresh.', error);
    }
  }

  return connectBridge({
    documentId,
    adminOrigin,
    onDraft: () => {},
    onSaved: () => void refresh(),
    onToken: (fresh) => {
      token = fresh;
      void refresh();
    },
  });
}
