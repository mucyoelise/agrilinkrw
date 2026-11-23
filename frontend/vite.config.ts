/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000'

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      // Same-origin API in development so session cookies + CSRF work without CORS.
      proxy: {
        '/api': { target: apiTarget, changeOrigin: false },
        // Uploaded listing photos (served by Django in development only).
        '/media': { target: apiTarget, changeOrigin: false },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // Stylesheets aren't processed in tests, except the raw text import used by the colour
      // contrast test (src/test/accessibility.test.ts).
      css: { include: [/index\.css\?raw$/] },
      restoreMocks: true,
    },
  }
})
