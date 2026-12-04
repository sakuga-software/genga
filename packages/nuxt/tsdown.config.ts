import { defineConfig } from 'tsdown';

const shared = {
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  fixedExtension: true,
  sourcemap: false,
} as const;

export default defineConfig([
  { ...shared, entry: { module: 'src/module.ts', remote: 'src/remote.ts' }, dts: true, clean: true },
  {
    ...shared,
    // Nuxt and Nitro build these files in the app: they keep their imports of `#app`, `#imports` and `#genga-source`.
    entry: ['src/runtime/**/*.ts', '!src/runtime/**/*.d.ts'],
    outDir: 'dist/runtime',
    unbundle: true,
    dts: false,
    clean: false,
    external: [/^#/, 'vue', /^genga(\/|$)/],
  },
]);
