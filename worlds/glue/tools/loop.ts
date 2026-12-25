// The last of the peel, the film coming free and going up to the sun: one picture per thirtieth of a second, however slow the machine is.
//   bun tools/shot.ts glue worlds/glue/tools/loop.ts --size 960x600        EVERY=15 keeps only some, for a first look
import { mkdirSync, rmSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { enter, facts, quick, rim } from './a'

export default async (s: Shot) => {
  const out = '.shots/glue-loop', n = Number(process.env.N ?? 192), every = Number(process.env.EVERY ?? 1), from = Number(process.env.FROM ?? 0)
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
  // Closer than the game looks at it: on the shelf it is a small picture.
  await s.eval(`(() => { const v = window.__test.views.palm; v.fov = 13.2 })()`)
  await enter(s, 0.3)
  const q = quick(s)
  await q.run(3)
  const at = await rim(s, 0.3, 0.8)
  await q.to(at[0], at[1], 0.4); await q.down(); await q.to(at[0] + 0.18, at[1] - 0.42, 5); s.log(await facts(s)); await s.wait(1)
  await s.eval(`window.__test.freeze(true)`)
  for (let i = 0; i < n; i++) {
    const k = Math.min(1, i / 84), keep = i >= from && (i - from) % every === 0
    if (k < 1) await q.to(at[0] + 0.18 + 0.13 * k, at[1] - 0.42 - 0.38 * k, 1 / 30); else await q.run(1 / 30)
    // It would take a second pull to get it off the fingers. Here the strips run off by themselves, like the last corner does in the game.
    if (i > 50) await s.eval(`(() => { const f = __test.film; if (__test.world.mode === 'peel') [...f.front].filter((v) => f.bonded[v]).sort((a, b) => f.geo[a] - f.geo[b]).slice(0, ${Math.round((i - 50) * 0.8)}).forEach((v) => f.letGo(v)) })()`)
    if (keep || (i + 1 - from) % every === 0) await s.page.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => ok())))))
    if (keep) { await s.page.screenshot({ path: `${out}/${String((i - from) / every).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 96 }); if (every > 1) s.log(i, await facts(s)) }
  }
}
