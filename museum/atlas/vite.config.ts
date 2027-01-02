import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const service = process.env.MUSEUM_SERVICE ?? 'http://127.0.0.1:8760'

export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  server: { proxy: { '/api': { target: service, changeOrigin: true }, '/favicon.svg': { target: service, changeOrigin: true } } },
  build: { outDir: 'dist-live', emptyOutDir: true, target: 'es2022', modulePreload: false },
})
