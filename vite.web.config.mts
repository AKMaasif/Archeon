// Runs the renderer on its own in a browser (no Electron). Useful for quick UI work and
// automated screenshots; desktop-only features fall back to browser equivalents.
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/renderer',
  resolve: { alias: { '@shared': resolve('src/shared'), '@': resolve('src/renderer/src') } },
  plugins: [react()],
  server: { port: 5174 }
})
