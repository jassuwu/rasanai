import '@fontsource-variable/karla/wght.css'
import './hub.css'
import { page } from './page.ts'

const ui = page()

async function capable() {
  if (new URLSearchParams(location.search).has('plain') || !navigator.gpu) return false
  try { return !!(await navigator.gpu.requestAdapter()) } catch { return false }
}

if (await capable()) {
  const { block } = await import('./block/block.ts')
  // With its files on another host, a page that fails gets a second chance with its own copies first, see tools/ship.ts.
  await block(ui).catch((e) => { if ((globalThis as any).__files) throw e; console.error(e); ui.plain() })
} else ui.plain()
