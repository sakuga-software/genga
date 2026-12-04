import { replaceState } from '$app/navigation';
import { connectBridge, PREVIEW_TOKEN_PARAM } from 'genga/preview';

/**
 * The document of a page, live in a preview. Call it in the script of a page component.
 * In a preview, it connects the page to the editor, and `current` follows each change of the
 * editor. It moves the preview token from the address bar to memory. Elsewhere `current` is
 * the document of `load`.
 *
 * @template T
 * @param {() => import('genga/remote').PublicDocument<T>} doc
 * @param {() => boolean} preview
 * @param {() => string | null} adminOrigin The origin of the Genga admin. Null: the origin of the page.
 * @returns {{ readonly current: import('genga/remote').PublicDocument<T> }}
 */
export function gengaPreview(doc, preview, adminOrigin) {
  /** @type {{ documentId: string; data: T } | null} */
  let draft = $state(null);

  $effect(() => {
    const { id } = doc();
    if (!preview()) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has(PREVIEW_TOKEN_PARAM)) {
      url.searchParams.delete(PREVIEW_TOKEN_PARAM);
      replaceState(url, {});
    }
    return connectBridge({
      documentId: id,
      adminOrigin: adminOrigin() ?? window.location.origin,
      onDraft: (data) => {
        draft = { documentId: id, data: /** @type {T} */ (data) };
      },
    });
  });

  return {
    get current() {
      const published = doc();
      return preview() && draft?.documentId === published.id ? { ...published, data: draft.data } : published;
    },
  };
}
