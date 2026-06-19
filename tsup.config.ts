import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2019',
  external: ['react', 'react-dom'],
  // Preserve the React Server Components directive in the published output so the
  // component works as a client component in the Next.js App Router.
  banner: { js: '"use client";' },
});
