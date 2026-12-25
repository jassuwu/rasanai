// Private dev server for hand work when the shared one on 5222 is down. Own cache so it never disturbs it.
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const root = resolve(import.meta.dirname, '../..')
export default defineConfig({
  root,
  appType: 'mpa',
  cacheDir: '/private/tmp/hand-vite',
  resolve: { alias: { '@core': resolve(root, 'src/core') } },
  server: { port: 5322, strictPort: true, host: '127.0.0.1', hmr: false, watch: { ignored: ['**/.shots/**', '**/.ref/**', '**/.data/**', '**/docs/**', '**/node_modules/**'] } },
  optimizeDeps: { include: ['three', 'three/webgpu', 'three/tsl'], entries: ['worlds/_hand/index.html'] },
})
