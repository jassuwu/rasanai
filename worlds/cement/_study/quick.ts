import type { Shot } from '../../../tools/shot'
/** Does it load, and what is on the screen: title, then kneeling. */
export default async (s: Shot) => {
  await s.wait(0.5); await s.snap('title')
  console.log(JSON.stringify(await s.page.evaluate(() => { const r = (window as any).__stage.stage.renderer.info; return { programs: r.memory.programs, tex: Math.round(r.memory.texturesSize / 1e6), draws: r.render.drawCalls, tris: r.render.triangles } })))
  await s.begin(); await s.wait(3.2); await s.snap('in')
}
