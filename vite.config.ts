import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import postcss from 'postcss';

const isProd = process.env.NODE_ENV === 'production';
const fallbackCssFrom = path.resolve(
  import.meta.dirname,
  'client',
  'src',
  'index.css'
);

const originalPostcssParse = postcss.parse;
postcss.parse = (css, opts = {}) =>
  (() => {
    const root = originalPostcssParse(css, {
      from: opts?.from ?? fallbackCssFrom,
      ...opts,
    });

    const inferredFrom = root.source?.input?.from ?? fallbackCssFrom;

    if (root.source?.input && !root.source.input.file) {
      root.source.input.file = inferredFrom;
    }

    root.walk((node) => {
      if (node.source?.input && !node.source.input.file) {
        node.source.input.file = inferredFrom;
      }
    });

    return root;
  })();

const ensureFromPlugin = () => ({
  postcssPlugin: 'trackwise-postcss-from-fallback',
  OnceExit(root, { result }) {
    const from = result.opts.from || fallbackCssFrom;

    let missingCount = 0;
    if (process.env.DEBUG_POSTCSS_FROM === 'true') {
      // eslint-disable-next-line no-console
      console.warn('[postcss-from-fallback] plugin executing');
    }
    if (root.source?.input && !root.source.input.file) {
      root.source.input.file = from;
      missingCount++;
    }

    root.walkDecls((decl) => {
      if (decl.source?.input && !decl.source.input.file) {
        decl.source.input.file = from;
        missingCount++;
      }
    });

    if (missingCount > 0 && process.env.DEBUG_POSTCSS_FROM === 'true') {
      // eslint-disable-next-line no-console
      console.warn(
        `[postcss-from-fallback] filled missing file for ${missingCount} nodes`
      );
    }
  },
});

export default defineConfig({
  plugins: [
    {
      name: 'suppress-postcss-from-warning',
      apply: 'build',
      configResolved(config) {
        const originalWarnOnce = config.logger.warnOnce;
        config.logger.warnOnce = (msg, opts) => {
          if (
            typeof msg === 'string' &&
            msg.includes(
              'A PostCSS plugin did not pass the `from` option to `postcss.parse`'
            )
          ) {
            return;
          }
          return originalWarnOnce(msg, opts);
        };
      },
    },
    react(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'client', 'src'),
      '@shared': path.resolve(import.meta.dirname, 'shared'),
      '@assets': path.resolve(import.meta.dirname, 'attached_assets'),
    },
  },
  root: path.resolve(import.meta.dirname, 'client'),
  publicDir: path.resolve(import.meta.dirname, 'client', 'public'),
  css: {
    url: false, // Skip Vite's URL rewrite since we don't use CSS url() assets
    postcss: {
      plugins: [tailwindcss(), autoprefixer(), ensureFromPlugin()],
      options: {
        // Provide an explicit "from" to silence PostCSS warnings about missing source
        from: path.resolve(import.meta.dirname, 'client', 'src', 'index.css'),
      },
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false, // Disable sourcemaps in production for security
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true, // Remove all console statements in production
        drop_debugger: true, // Remove debugger statements
        pure_funcs: ['console.log', 'console.info', 'console.debug'], // Specifically remove these console methods
      },
    },
    rollupOptions: {
      output: {
        manualChunks: {
          // Core React libraries (changes rarely, cache aggressively)
          'vendor-react': ['react', 'react-dom', 'react/jsx-runtime'],

          // Chart library (large, lazy-loadable)
          'vendor-charts': ['recharts'],

          // Radix UI components (large set of primitives)
          'vendor-radix': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-select',
            '@radix-ui/react-popover',
            '@radix-ui/react-tooltip',
            '@radix-ui/react-tabs',
            '@radix-ui/react-accordion',
            '@radix-ui/react-alert-dialog',
            '@radix-ui/react-checkbox',
            '@radix-ui/react-label',
            '@radix-ui/react-radio-group',
            '@radix-ui/react-scroll-area',
            '@radix-ui/react-separator',
            '@radix-ui/react-slider',
            '@radix-ui/react-switch',
            '@radix-ui/react-toast',
          ],

          // Date utilities (used in multiple pages)
          'vendor-dates': ['date-fns'],

          // React Query (state management)
          'vendor-query': ['@tanstack/react-query'],

          // Router
          'vendor-router': ['wouter'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    host: true,
    fs: {
      strict: true,
      deny: ['**/.*'],
    },
    hmr: {
      port: 5173,
      protocol: 'ws',
      host: 'localhost',
    },
    proxy: {
      // Proxy API requests to backend in development
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
