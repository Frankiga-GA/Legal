import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const documentBackendUrl = process.env.VITE_DOCUMENT_BACKEND_URL || 'http://127.0.0.1:8000'
const require = createRequire(import.meta.url)
const spanishOcrData = require.resolve('@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz')

const localOcrLanguage = () => ({
  name: 'local-ocr-language',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] !== '/ocr/spa.traineddata.gz') return next()
      res.setHeader('Content-Type', 'application/gzip')
      res.end(readFileSync(spanishOcrData))
    })
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'ocr/spa.traineddata.gz', source: readFileSync(spanishOcrData) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localOcrLanguage()],
  define: {
    'process.env': {},
    // Polyfill 'global' for packages that use Node.js globals (e.g. react-pdf)
    global: 'globalThis',
  },
  resolve: {
    alias: {
      // Make sure 'buffer' resolves to the browser-compatible version
      buffer: 'buffer',
    },
  },
  server: {
    proxy: {
      '/api': {
        target: documentBackendUrl,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@react-pdf/renderer')) {
            return 'react-pdf';
          }
        }
      }
    }
  }
})
