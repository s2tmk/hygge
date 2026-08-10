import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    cloudflare(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/client',
      filename: 'sw.ts',
      registerType: 'prompt',
      includeAssets: ['koselig-mark.svg'],
      manifest: {
        name: 'Koselig',
        short_name: 'Koselig',
        description: '心地よいフォトウォークのためのPWA',
        theme_color: '#f2f2f4',
        background_color: '#f2f2f4',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/koselig-mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,webmanifest}'],
      },
    }),
  ],
})
