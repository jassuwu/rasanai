import type { Shot } from '../../tools/shot'
/** One cooking at the pace of a person, for the ears: bun tools/shot.ts tadka worlds/tadka/listen.ts --audio */
export default async (s: Shot) => {
  const ask = <T>(f: string) => s.eval<T>(`(() => { const T = window.__test; return ${f} })()` as any)
  const at = (x: number, y: number, z: number) => ask<[number, number]>(`T.at(${x}, ${y}, ${z})`)
  const over = async (x: number, y: number, z: number, sec: number) => { const [u, v] = await at(x, y, z); await s.move(Math.min(0.99, Math.max(0.01, u)), Math.min(0.99, Math.max(0.01, v)), sec); await s.wait(0.1) }
  const t0 = Date.now(), mark = (what: string) => s.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), what)
  const pinch = async (take: string, hold: number) => { const c = await ask<number[]>(`T.source('${take}')`); await over(c[0], c[1], c[2], 0.45); await s.down(); await s.wait(hold); await over(0.02, 0.09, 0, 0.5); await s.up() }
  mark('title'); await s.wait(1); await s.begin(); mark('stove'); await s.wait(3)
  mark('mustard goes in'); await pinch('rai', 0.8); await s.wait(2)
  await ask('void (T.oil.t = 180)'); mark('waiting'); await s.wait(9); s.log('popped so far', await ask('T.bodies.filter((b) => b.alive && b.popped).length'), 'in the pan', await ask('T.bodies.filter((b) => b.alive && b.inPan).length'))
  mark('leaves'); await pinch('patta', 0.3); await s.wait(1.6); mark('chilli'); await pinch('mirch', 0.2); await s.wait(1.2)
  mark('swirl'); await over(-0.1, 0.095, 0.11, 0.4); await s.down(); await s.wait(0.2)
  for (let i = 0; i < 8; i++) { const [u, v] = await at(-0.1 + Math.cos(i * 0.9) * 0.026, 0.09, 0.11 + Math.sin(i * 0.9) * 0.026); await s.move(u, v, 0.13) }
  const pot = await at(-0.285, 0.132, -0.075)
  mark('pour'); await s.move(Math.max(0.11, pot[0]), Math.max(0.11, pot[1]), 0.9); await s.wait(2.4); await s.up(); mark('the quiet after'); await s.wait(4)
  mark('lid'); await over(-0.128, 0.018, -0.281, 0.5); await s.down(); await s.wait(0.15); await over(-0.285, 0.19, -0.075, 0.8); await s.up(); await s.wait(3); mark('end'); s.log('lid on', await ask('T.hands.lidOn'))
}
