import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        // The wedding site stays at /, the sight-reading app at /sightread.html
        main: resolve(import.meta.dirname, 'index.html'),
        sightread: resolve(import.meta.dirname, 'sightread.html'),
      },
    },
  },
})
