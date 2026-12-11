import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// The live site: https://teddybegen.github.io/teds-gym/
const SITE_ORIGIN = 'https://teddybegen.github.io';
const SITE_PATH = '/teds-gym/';

export default defineConfig(({ command }) => ({
  // Serve the dev server under the same path as GitHub Pages so it behaves like the live
  // site. BASE_PATH is set by the GitHub Pages workflow for builds.
  base: command === 'serve' ? SITE_PATH : (process.env.BASE_PATH ?? '/'),
  server: {
    open: SITE_PATH,
    proxy: {
      // YouTube Data API calls in dev. The API key is restricted to the GitHub Pages
      // site, so send them with that site as the referrer.
      '/yt-api': {
        target: 'https://www.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/yt-api/, ''),
        headers: { Referer: SITE_ORIGIN + SITE_PATH, Origin: SITE_ORIGIN },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: "Ted's Gym",
        short_name: "Ted's Gym",
        description: 'Log exercises, sets, reps and weight. See what you lifted last time.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}));
