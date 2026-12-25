import { Vector3 } from 'three/webgpu'
import { random, smooth, type Story } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Sparrow } from './bird.ts'
import { SIZE, TOOL, softness, type Slab } from './field.ts'
import type { Company } from './live.ts'
import type { Sounds } from './sound.ts'
import { Pen } from './strokes.ts'
import type { Stamps } from './stamps.ts'

const mm = (v: number) => (v + SIZE / 2000) * 1000
const HALF = SIZE / 2000

/** The sparrow comes down only where nobody moves. What it leaves in the slab is recorded like anybody's hand. */
export async function visit(o: { st: Stage; s: Story; slab: Slab; stamps: Stamps; live: Company; snd: Sounds; bird: Sparrow; minute(): number; calm(): boolean; seed: number }) {
  const { st, s, slab, live, snd, bird } = o
  const rnd = random(o.seed), soft = softness(o.minute()), b = bird.root
  const side = rnd() < 0.5 ? -1 : 1
  let x = side * 0.5, z = -0.42 + rnd() * 0.34, a = Math.atan2(0.1 + (rnd() - 0.3) * 0.5, -side)
  const face = () => { b.rotation.set(0, Math.atan2(-Math.cos(a), -Math.sin(a)), 0) }
  const ground = () => slab.level(mm(x), mm(z)) / 1000

  face()
  b.visible = true
  const high = new Vector3(side * 2.4, 2.2, -4.2), land = new Vector3(x, ground(), z)
  snd.wings(0.7, side * 0.6)
  await s.over(1.05, (k) => {
    b.position.lerpVectors(high, land, k)
    b.position.y = land.y + (high.y - land.y) * (1 - k) ** 1.8 + 0.05 * Math.sin(k * Math.PI)
    bird.fly(k > 0.985 ? 0 : 1, st.time)
  }, (k) => 1 - (1 - k) ** 1.7)
  bird.fly(0, st.time)

  const pen = new Pen(slab, o.stamps, TOOL.bird, o.minute(), mm(x), mm(z))
  live.begin(pen.mark)
  let sent = 0, px = Math.round(mm(x)), pz = Math.round(mm(z))
  /** Both feet at once: sparrows hop. */
  const prints = () => {
    for (const k of [-1, 1]) {
      const dx = Math.round((mm(x) - Math.sin(a) * 9.5 * k - px) / 2) * 2, dz = Math.round((mm(z) + Math.cos(a) * 9.5 * k - pz) / 2) * 2
      pen.step(dx, dz, (a / (Math.PI * 2)) * 256 + k * 4, 0.7 + 2.9 * soft)
      px += dx; pz += dz
    }
    live.more(pen.bytes, sent)
    sent = pen.bytes.length
    snd.hop(x, soft)
  }
  const pause = async (seconds: number, peck = false) => {
    const end = st.time + seconds
    const off = st.tick((dt) => { bird.idle(dt, peck ? Math.max(0, Math.sin((end - st.time) * 9)) ** 3 : 0); b.position.y = ground() })
    await s.until(() => st.time > end || !o.calm())
    off()
  }
  prints()
  await pause(1.4)
  for (let n = 1; o.calm() && n < 30; n++) {
    a += (rnd() - 0.5) * 0.42
    const step = 0.05 + rnd() * 0.035, x0 = x, z0 = z, y0 = b.position.y
    x += Math.cos(a) * step; z += Math.sin(a) * step
    if (Math.abs(x) > HALF - 0.03 || Math.abs(z) > HALF - 0.03) { x = x0; z = z0; break }
    face()
    const y1 = ground()
    await s.over(0.17, (k) => { const m = smooth(k, 0.12, 0.92); b.position.set(x0 + (x - x0) * m, y0 + (y1 - y0) * m + bird.hop(k), z0 + (z - z0) * m) }, (k) => k)
    prints()
    if (rnd() < 0.42) await pause(0.3 + rnd() * 1.5, rnd() < 0.35)
  }
  live.end(pen.end(), st.time)

  const here = b.position.clone(), away = new Vector3(x + Math.cos(a) * 2.6, 2.4, z - 3.6)
  snd.wings(1, x)
  snd.chirp(x, 0.05)
  await s.over(0.95, (k) => { b.position.lerpVectors(here, away, k); b.position.y = here.y + (away.y - here.y) * k ** 0.75; bird.fly(1, st.time) }, (k) => k ** 1.5)
  b.visible = false
}
