// The aliases of Nuxt and Nitro, for the type check of the package only. The app build resolves them.
declare module '#imports' {
  export * from 'h3';
  export { useNitroApp, useRuntimeConfig } from 'nitropack/runtime';
}

declare module '#app' {
  export * from 'nuxt/app';
}

declare module '#genga-source' {
  import type { GengaSource } from 'genga/remote';
  const source: GengaSource | Promise<GengaSource>;
  export default source;
}
