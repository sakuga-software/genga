import { defineConfig } from 'tsdown';

// The image ships only the dependencies of package.json in node_modules (postgres and sharp,
// which has a native binary). The build bundles everything else into one file.
export default defineConfig({
  entry: { server: 'src/main.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node22',
  fixedExtension: true,
  dts: false,
  sourcemap: false,
  clean: true,
  deps: { alwaysBundle: [/^(?!(postgres|sharp)(\/|$))/], onlyBundle: false },
});
