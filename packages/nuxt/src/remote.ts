import { createRemoteSource as createCoreRemoteSource, type GengaSource, type RemoteSourceOptions } from 'genga/remote';

export type NuxtRemoteSourceOptions = RemoteSourceOptions & {
  /**
   * The origin of the Genga admin in the browser, when the site reads the API at another
   * address (for example a private network address). Default: the origin of `url`.
   */
  adminOrigin?: string;
};

/** A remote source with the origin of the admin, which the preview bridge needs. */
export type GengaNuxtSource = GengaSource & { readonly url: string; readonly adminOrigin: string };

/** The remote source of `genga/remote`, for the `source` module of `@genga-cms/nuxt`. */
export function createRemoteSource(options: NuxtRemoteSourceOptions): GengaNuxtSource {
  const { adminOrigin, ...rest } = options;
  const source = createCoreRemoteSource(rest);
  const url = new URL(options.url).origin;
  return Object.assign(source, { url, adminOrigin: adminOrigin ? new URL(adminOrigin).origin : url });
}
