import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import path from 'path';
import { defineConfig, type Plugin, type PluginOption } from 'vite';

function createBuildId(): string {
  const sha = (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_REF ||
    process.env.GITHUB_SHA ||
    ''
  )
    .trim()
    .slice(0, 7);
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const nonce = crypto.randomBytes(3).toString('hex');
  return sha ? `${stamp}-${sha}-${nonce}` : `${stamp}-${nonce}`;
}

function krrBuildVersionPlugin(buildId: string): Plugin {
  const builtAt = new Date().toISOString();
  const commitSha = (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_REF ||
    process.env.GITHUB_SHA ||
    ''
  ).trim();

  return {
    name: 'krr-build-version-manifest',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `    <meta name="krr-build-id" content="${buildId}" />\n  </head>`
      );
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            buildId,
            builtAt,
            ...(commitSha ? { commitSha } : {}),
          },
          null,
          2
        ),
      });
    },
  };
}

export default defineConfig(async ({ command }) => {
  const buildId = createBuildId();
  const plugins: PluginOption[] = [
    react(),
    tailwindcss(),
    krrBuildVersionPlugin(buildId),
  ];

  // Load vite-plugin-pwa for production builds (avoids tsx/esbuild __dirname='.' crash during dev middleware startup)
  if (command === 'build') {
    const { VitePWA } = await import('vite-plugin-pwa');
    plugins.push(
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'KRR Global School Management',
          short_name: 'KRR Global',
          description:
            'Cloud School Management Information System for academic administration, bilingual report cards, bursary ledgers, and multi-portal school governance.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          prefer_related_applications: false,
          lang: 'en',
          categories: ['education', 'productivity', 'business'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'School Portal Login',
              short_name: 'Login',
              url: '/login',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Resource Center Guides',
              short_name: 'Resources',
              url: '/resources',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Verify Report Card',
              short_name: 'Verify QR',
              url: '/verify',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Subscription Pricing',
              short_name: 'Pricing',
              url: '/pricing',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // Precache app shell including index.html so installed PWAs launch reliably offline; NetworkFirst keeps online visits fresh.
          globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,webp,woff2}'],
          globIgnores: [
            '**/version.json',
            '**/ads.txt',
            '**/robots.txt',
            '**/sitemap.xml',
            '**/_headers',
            '**/_redirects',
          ],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/robots\.txt$/,
            /^\/sitemap\.xml$/,
            /^\/ads\.txt$/,
            /^\/version\.json$/,
            /^\/sw\.js$/,
            /^\/registerSW\.js$/,
            /^\/manifest\.webmanifest$/,
            /^\/workbox-/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/(?:api\/|robots\.txt$|sitemap\.xml$|ads\.txt$|version\.json$|sw\.js$|registerSW\.js$|manifest\.webmanifest$)/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'krr-html-pages',
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'krr-google-fonts-stylesheets',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'krr-google-fonts-webfonts',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/assets\/images\/.*\.(?:png|jpg|jpeg|webp|svg)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'krr-public-images',
                expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      })
    );
  }

  return {
    plugins,
    define: {
      __KRR_BUILD_ID__: JSON.stringify(buildId),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
