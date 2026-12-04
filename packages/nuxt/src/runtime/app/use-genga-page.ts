import { connectBridge, PREVIEW_PARAM, PREVIEW_TOKEN_PARAM } from 'genga/preview';
import type { PublicDocument } from 'genga/remote';
import { computed, onBeforeUnmount, onMounted, shallowRef, type ComputedRef } from 'vue';
import {
  createError,
  navigateTo,
  useFetch,
  useNuxtApp,
  useRequestHeaders,
  useResponseHeader,
  useRoute,
  useRuntimeConfig,
} from '#app';
import type { GengaPagePayload } from '../server/page';

export type GengaPage<T> = {
  /**
   * The published document, or the draft in a preview. In a preview it follows each change of
   * the editor. Null after a redirect.
   */
  doc: ComputedRef<PublicDocument<T> | null>;
  preview: boolean;
};

/** Preview tokens by document id. They live in memory only, never in the address bar. */
const tokens = new Map<string, string>();

function queryValue(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * The page of a slug: the published document, or the draft when the editor opens the page.
 * A renamed slug navigates to the new path with 301, and a missing document throws a 404.
 * In a preview, the document follows each change of the editor at once (the live level).
 */
export async function useGengaPage<T = Record<string, unknown>>(
  collection: string,
  slug: string,
): Promise<GengaPage<T>> {
  // Nuxt loses its context after the first `await`: read it before.
  const nuxtApp = useNuxtApp();
  const route = useRoute();
  const config = useRuntimeConfig().public.genga as { pageRoute: string };
  const documentId = queryValue(route.query[PREVIEW_PARAM]);
  const token = documentId ? (queryValue(route.query[PREVIEW_TOKEN_PARAM]) ?? tokens.get(documentId) ?? null) : null;
  const draft = shallowRef<Record<string, unknown> | null>(null);
  let disconnect = () => {};
  let connect = () => {};
  // Vue registers lifecycle hooks only before the first `await` of a setup function.
  onMounted(() => connect());
  onBeforeUnmount(() => disconnect());

  const { data, error } = await useFetch<GengaPagePayload<T>>(config.pageRoute, {
    key: `genga:${collection}:${slug}${documentId ? `:preview:${documentId}` : ''}`,
    query: {
      collection,
      slug,
      ...(documentId ? { [PREVIEW_PARAM]: documentId } : {}),
      ...(token ? { [PREVIEW_TOKEN_PARAM]: token } : {}),
    },
    // Embedded mode: a preview needs the admin session of the request.
    headers: documentId ? useRequestHeaders(['cookie']) : {},
  });
  const payload = data.value;
  if (error.value || !payload) {
    throw createError({
      statusCode: error.value?.statusCode ?? 502,
      statusMessage: 'The content is not available.',
      fatal: true,
    });
  }
  if (import.meta.server) {
    nuxtApp.runWithContext(() => {
      for (const [name, value] of Object.entries(payload.headers)) useResponseHeader(name).value = value;
    });
  }
  if (payload.kind === 'redirect') {
    await nuxtApp.runWithContext(() => navigateTo(payload.location, { redirectCode: 301 }));
    return { doc: computed(() => null), preview: false };
  }
  if (payload.kind === 'not-found') throw createError({ statusCode: 404, statusMessage: 'Not Found', fatal: true });

  const published = payload.doc;
  const doc = computed(() => (draft.value ? { ...published, data: draft.value as T } : published));
  if (payload.preview && documentId) {
    const adminOrigin = payload.adminOrigin;
    connect = () => {
      if (token) {
        tokens.set(documentId, token);
        const url = new URL(window.location.href);
        url.searchParams.delete(PREVIEW_TOKEN_PARAM);
        window.history.replaceState(window.history.state, '', url.href);
      }
      disconnect = connectBridge({
        documentId,
        adminOrigin: adminOrigin ?? window.location.origin,
        onDraft: (data) => {
          draft.value = data;
        },
        onToken: (fresh) => tokens.set(documentId, fresh),
      });
    };
  }
  return { doc, preview: payload.preview };
}
