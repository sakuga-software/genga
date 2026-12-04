import { createRemoteSource as createCoreRemoteSource, type GengaSource, type RemoteSourceOptions } from 'genga/remote';

export type AstroRemoteSourceOptions = RemoteSourceOptions & {
  /**
   * The origin of the Genga admin in the browser, when the site reads the API at another
   * address (for example a private network address). Default: the origin of `url`.
   */
  adminOrigin?: string;
};

/** A remote source with the origins that the preview needs. */
export type GengaAstroSource = GengaSource & {
  /** The origin of the Genga server. */
  readonly url: string;
  /** The origin of the Genga admin. The preview bridge accepts messages only from it. */
  readonly adminOrigin: string;
};

/** The remote source of `genga/remote`, with the origin of the admin for `<GengaPreview>`. */
export function createRemoteSource(options: AstroRemoteSourceOptions): GengaAstroSource {
  const { adminOrigin, ...rest } = options;
  const source = createCoreRemoteSource(rest);
  const url = new URL(options.url).origin;
  return Object.assign(source, { url, adminOrigin: adminOrigin ? new URL(adminOrigin).origin : url });
}
