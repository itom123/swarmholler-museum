import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const KIT = '/src/components/liquid-glass/'
const slashed = (path = '') => path.replaceAll('\\', '/')
const here = (path: string) => slashed(fileURLToPath(new URL(path, import.meta.url)))
const service = process.env.MUSEUM_SERVICE ?? 'http://127.0.0.1:8760'

function glassStart(): Plugin {
  return {
    name: 'glass-start',
    enforce: 'pre',
    resolveId: (source, importer) =>
      source === './engine' && slashed(importer).includes(KIT) ? here('./src/ui/glass-start.ts') : null,
    transform: (code, id) => (slashed(id).split('?')[0].endsWith(`${KIT}engine.ts`) ? { code: `${code}\nexport { VERTEX, FRAGMENT, MIX }\n`, map: null } : null),
  }
}

export default defineConfig({
  base: './',
  plugins: [glassStart(), react(), tailwindcss(), viteSingleFile()],
  resolve: { alias: { '@': here('./src') } },
  server: { proxy: { '/api': { target: service, changeOrigin: true }, '/viewer': { target: service, changeOrigin: true } } },
  build: {
    outDir: 'dist-live',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
})
