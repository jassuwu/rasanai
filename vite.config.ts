import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { ship } from './tools/ship.ts'

const root = import.meta.dirname
const rooms = `127.0.0.1:${process.env.ROOMS_PORT ?? 5223}`
const worlds = readdirSync(resolve(root, 'worlds'), { withFileTypes: true })
  // Folders starting with _ are test rooms. They are served in development and never shipped.
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(resolve(root, 'worlds', d.name, 'main.ts')))
  .map((d) => d.name)

export default defineConfig({
  appType: 'mpa',
  plugins: [ship({ site: 'https://rasanai.jass.gg', files: process.env.FILES })],
  resolve: { alias: { '@core': resolve(root, 'src/core') } },
  server: {
    port: 5222,
    strictPort: true,
    host: '127.0.0.1',
    // Off on purpose: twenty people edit at once, and a reload in the middle of a shot ruins it. Refresh by hand.
    hmr: false,
    proxy: { '/ws': { target: `ws://${rooms}`, ws: true }, '/api': `http://${rooms}` },
    watch: { ignored: ['**/.shots/**', '**/.ref/**', '**/.data/**', '**/docs/**', '**/tools/**'] },
  },
  // three and its addons are plain ES modules already. Serving them raw means nobody's new import triggers a
  // dependency rebuild under everyone else, and there is only ever one copy of three.
  optimizeDeps: { noDiscovery: true, include: ['@mediapipe/tasks-vision'], exclude: ['three', 'three-mesh-bvh'] },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 4000,
    rolldownOptions: {
      input: Object.fromEntries([
        ['hub', resolve(root, 'index.html')],
        ['credits', resolve(root, 'credits/index.html')],
        ...worlds.map((w) => [w, resolve(root, 'worlds', w, 'index.html')]),
      ]),
    },
  },
})
