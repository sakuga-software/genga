import type { NextConfig } from 'next';

/** The packages that Next.js must load from node_modules, not bundle: `genga` reads its own files. */
const EXTERNAL = ['genga', 'postgres'];

/**
 * Adds what embedded mode needs to the Next.js config: `genga` and `postgres` in
 * `serverExternalPackages` (`sharp` is external by default).
 */
export function withGenga<C extends NextConfig>(config: C = {} as C): C {
  const packages = new Set([...(config.serverExternalPackages ?? []), ...EXTERNAL]);
  return { ...config, serverExternalPackages: [...packages] };
}
