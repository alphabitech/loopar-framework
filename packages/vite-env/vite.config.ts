import { defineConfig } from 'vite'
import solid from '@solidjs/vite-plugin';
import { readdirSync, readFileSync } from 'fs';
import { clientAliases, real } from './aliases.ts';
import { createRequire } from 'module';
import { resolve } from 'pathe';
import { compression, defineAlgorithm } from 'vite-plugin-compression2';
import { constants } from 'zlib';
import tailwindcss from '@tailwindcss/vite';
import { looparApps } from './loopar-apps.ts';

const framework = process.cwd();

const loopar = real(resolve(framework, 'node_modules/loopar'));

const BUILD_COMPRESS = (process.env.BUILD_COMPRESS ?? 'brotli').toLowerCase();
const BROTLI_QUALITY = Number(process.env.BUILD_BROTLI_QUALITY ?? 9);
const GZIP_LEVEL = Number(process.env.BUILD_GZIP_LEVEL ?? 6);

const compressionAlgorithms = [
  (BUILD_COMPRESS === 'gzip' || BUILD_COMPRESS === 'both') &&
    defineAlgorithm('gzip', { level: GZIP_LEVEL }),
  (BUILD_COMPRESS === 'brotli' || BUILD_COMPRESS === 'both') &&
    defineAlgorithm('brotliCompress', { params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } }),
].filter(Boolean);

const resRoot = (...args) => resolve(framework, ...args);
const resLoopar = (...args) => resolve(loopar, ...args);


/**
 * Libraries the apps install themselves (apps/<app>/package.json, in
 * apps/<app>/node_modules). The server build leaves bare imports external and
 * dist/ resolves them from the framework's node_modules, where these aren't:
 * they are bundled instead.
 */
const appLibraries = (): string[] => {
  const names = new Set<string>();
  const appsRoot = resRoot('apps');
  let dirs = [];
  try { dirs = readdirSync(appsRoot, { withFileTypes: true }); } catch { return []; }
  for (const d of dirs) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    try {
      const pkg = JSON.parse(readFileSync(resolve(appsRoot, d.name, 'package.json'), 'utf8'));
      for (const n of Object.keys(pkg?.dependencies || {})) names.add(n);
    } catch { /* no package.json */ }
  }
  return [...names];
};

/*
 * Vite writes the entry <script> and its ~30 <link rel="modulepreload"> into
 * <head> before the bundle's stylesheet. The CSS is what the first paint
 * waits for (the HTML is server-rendered); placed after the scripts, it
 * shares the connection with them on a slow network. Move it first.
 */
function cssFirst() {
  return {
    name: 'loopar:css-first',
    apply: 'build' as const,
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) {
        const css = html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"[^>]*>/g) || [];
        if (!css.length) return html;
        let out = html;
        for (const tag of css) out = out.replace(tag, '');
        const at = out.search(/<script\b[^>]*type="module"[^>]*src=|<link\b[^>]*rel="modulepreload"/);
        if (at < 0) return html;
        return out.slice(0, at) + css.join('\n    ') + '\n    ' + out.slice(at);
      },
    },
  };
}

export default defineConfig(({ command }) => {
  const isDev = command === 'serve';
  const isServerBuild = process.env.BUILD_TARGET === 'server';
  const isWatch = process.env.WATCH === '1';
  const target = isServerBuild ? 'server' : 'client';

  return {
    resolve: {
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.d.ts'],
      dedupe: ['solid-js', '@solidjs/web', '@codemirror/state', '@codemirror/view', '@codemirror/language'],
      alias: clientAliases(framework),
    },

    plugins: [
      cssFirst(),
      looparApps(),
      tailwindcss(),
      // Solid's compiler (Rust, on OXC) for .jsx/.tsx; SSR output for the server build.
      solid({ ssr: true }),

      !isDev && !isWatch && compressionAlgorithms.length > 0 && compression({
        algorithms: compressionAlgorithms,
        threshold: 512,
        include: /\.(js|mjs|css|html|json|svg)$/,
        exclude: [/\.map$/, /stats\.html$/],
      })
    ].filter(Boolean),

    optimizeDeps: {
      include: [
        "solid-js",
        "@solidjs/web",
      ],
      // Solid component libraries ship JSX source (the `solid` condition): they
      // go through the Solid compiler like our own code, so their templates
      // hydrate. Pre-bundled, they would be plain DOM code (no hydration keys).
      exclude: ["@kobalte/core", "solid-sonner"],
    },
    
    ssr: {
      external: true,
      // Solid's packages resolve their `solid`/server export conditions only when bundled.
      // Every library that imports solid-js is bundled too: loaded by Bun from
      // node_modules it would get a second copy of the runtime, whose owners
      // don't take hydration ids — the client then numbers its nodes differently.
      noExternal: ['solid-js', '@solidjs/web', /^@kobalte\//, /^@solid-primitives\//, 'solid-sonner', ...appLibraries()],
    },

    build: {
      outDir: resRoot(isWatch ? 'build/staging' : 'dist', target),
      ssr: isServerBuild,
      manifest: true,
      target: 'esnext',

      // Only changes under apps/**/client/** trigger a rebuild. This narrows the
      // trigger to where you iterate (app views) — it does NOT change what gets
      // built: every rebuild still bundles the full graph. Framework edits
      // (packages/loopar) won't auto-rebuild; use a full Build for those.
      ...(isWatch && { watch: { include: ['**/apps/**/client/**'] } }),

      minify: !isDev,
      
      cssCodeSplit: true,
      // LOOPAR_SOURCEMAP=1 bun run build → .map files next to the chunks, not
      // referenced from them ('hidden'): for `bun run bundle-report`, never
      // served to visitors as a hint.
      sourcemap: process.env.LOOPAR_SOURCEMAP ? 'hidden' : false,
      
      rolldownOptions: {
        input: resRoot(isServerBuild ? 'app/entry-server.tsx' : 'main.html'),
        output: !isServerBuild ? {
          chunkFileNames: 'assets/[hash].js',
          assetFileNames: 'assets/[hash].[ext]',
          // Two groups (rolldown `codeSplitting`, which replaced manualChunks):
          //  - solid: one stable vendor chunk (the runtime every page needs).
          //  - lucide icons: grouped by the chunks that actually use them (a
          //    website gets its few, the desk its own); the merge threshold
          //    folds tiny groups into a neighbor instead of one file per icon.
          codeSplitting: {
            groups: [
              {
                name: 'solid-vendor',
                test: /[\\/]node_modules[\\/](solid-js|@solidjs[\\/](web|signals))[\\/]/,
                priority: 2,
              },
              {
                name: 'icons',
                test: /[\\/]node_modules[\\/]lucide[\\/]/,
                priority: 1,
                entriesAware: true,
                entriesAwareMergeThreshold: 8 * 1024,
              },
            ],
          },
        } : undefined,
      },
      chunkSizeWarningLimit: 1000,
    },

    server: {
      allowedHosts: true,
      hmr: true,
      watch: {
        usePolling: process.env.VITE_USE_POLLING === 'true',
        ignored: [
          '**/sites/**/config/**',
          // Test artifacts (core/testing/leftovers.ts): tests create and remove
          // them while they run; watching them reloads the open pages.
          '**/apps/loopar-test-*',
          '**/apps/loopar-test-*/**',
          '**/sites/__loopar_*__',
          '**/sites/__loopar_*__/**',
          '**/sites/loopar-test-*',
          '**/sites/loopar-test-*/**',
          // Build outputs — never watched/scanned by the dev server. The
          // background watcher writes large bundles into build/staging; if the
          // dev server tries to parse those, its WASM scanner runs out of memory.
          '**/dist/**',
          '**/build/**',
        ],
      },
      fs: {
        allow: ['..'],
      }
    }
  };
});