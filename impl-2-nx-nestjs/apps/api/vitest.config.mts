import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Nest's DI needs emitDecoratorMetadata, which esbuild does not do; SWC does.
export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/api',
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        keepClassNames: true,
      },
    }),
  ],
  test: {
    name: 'api',
    watch: false,
    globals: true,
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
    include: ['src/**/*.{test,spec}.ts'],
    reporters: ['default'],
  },
}));
