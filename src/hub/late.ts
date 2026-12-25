import { worlds, type World } from './worlds.ts'
import { file } from '@core/files'

// In development the server knows which files are there. A built page has to ask, but only for what the last bake missed.
const files = import.meta.env.DEV ? Object.keys(import.meta.glob(['/public/worlds/*/poster.jpg', '/public/worlds/*/loop.mp4'])) : null

async function there(url: string) {
  if (files) return files.includes('/public' + url)
  try {
    const r = await fetch(file(url), { method: 'HEAD' })
    // Bun leaves the type out of its answer to HEAD, so only a page pretending to be the file is turned away.
    return r.ok && !r.headers.get('content-type')?.includes('html')
  } catch { return false }
}

/** Pictures that arrived after `bake.ts` last ran, found one at a time once the page is already up. */
export async function late(poster: (w: World, url: string) => unknown) {
  for (const w of worlds) {
    if (!w.loop) w.loop = await there(`/worlds/${w.slug}/loop.mp4`)
    if (w.poster) continue
    const url = `/worlds/${w.slug}/poster.jpg`
    if (!(await there(url))) continue
    try { await poster(w, url); w.poster = true } catch (e) { console.warn(`${url} would not open`, e) }
  }
}
