import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

/**
 * Vite Stability Configuration for CareerForge
 *
 * Eliminates recurring oxc/transformer cache corruption over prolonged dev runtime:
 * 1. Isolates dependency pre-bundling into a deterministic `.vite-cache` directory.
 * 2. Explicitly pins `optimizeDeps.include` for core runtime libraries so dynamic
 *    route chunks never trigger mid-session re-optimization storms.
 * 3. Uses deterministic Rolldown chunking function and `es2022` target.
 * 4. Preserves `DISABLE_HMR` safety so automated edits never race file watchers.
 */
export default defineConfig(() => {
  const isHmrDisabled = process.env.DISABLE_HMR === 'true';
  const rootDir = import.meta.dirname;

  return {
    cacheDir: '.vite-cache',
    plugins: [
      react({
        jsxRuntime: 'automatic',
      }),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        '@tanstack/react-query',
        'lucide-react',
        'clsx',
        'tailwind-merge',
        'date-fns',
        'zod',
      ],
    },
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
        '@contracts': path.resolve(rootDir, 'src/contracts'),
      },
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id: string): string | undefined {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/@tanstack')) {
              return 'query-vendor';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: !isHmrDisabled,
      watch: isHmrDisabled ? null : {},
    },
  };
});
