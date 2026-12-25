// Pulls the left arm out of a CC0 Blender body sculpt, mirrors it to a right arm and lays it in the contract frame:
// wrist at the origin, fingers along -Z, palm facing -Y, metres.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Blend } from './blend.ts'
import { evaluate, type Quads } from './multires.ts'
import { type V3, add, cross, dot, mul, norm, sub } from './math.ts'

const BLEND = process.env.HAND_BLEND ?? '/private/tmp/hand-src/blend/raw.blend'
let blend: Blend | null = null


/** the evaluated sculpt is kept between runs, it takes longer to rebuild than everything after it */
const CACHE = process.env.HAND_CACHE ?? '/private/tmp/hand-cache'
export function cached<T extends Record<string, ArrayBufferView>>(key: string, make: () => T): T {
  const dir = `${CACHE}/${key}`
  if (existsSync(`${dir}/ok`)) { const meta = JSON.parse(readFileSync(`${dir}/ok`, 'utf8')); return Object.fromEntries(Object.entries(meta).map(([k, t]) => { const b = readFileSync(`${dir}/${k}`); return [k, new (globalThis as any)[t as string](b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))] })) as T }
  const r = make(); mkdirSync(dir, { recursive: true })
  for (const [k, v] of Object.entries(r)) writeFileSync(`${dir}/${k}`, new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
  writeFileSync(`${dir}/ok`, JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.constructor.name]))))
  return r
}

export const arm = (sex: 'male' | 'female', level: number) => cached(`arm-${sex}-${level}`, () => ({ ...pull(sex, level) }))
function pull(sex: 'male' | 'female', level: number): Quads {
  blend ??= new Blend(BLEND)
  const me = blend.all('OB').find((o) => o.sub('id').str('name') === `OBGEO-body_${sex}_realistic`)!.deref('data')!
  const r = evaluate(blend, me, level, (c) => c[0] > 0.215 && c[2] < 1.25 && c[2] > 0.6)
  const p = r.mesh.pos
  for (let i = 0; i < p.length; i += 3) p[i] = -p[i]
  // mirroring flips the winding
  const q = r.mesh.quads, u = r.mesh.uv
  for (let i = 0; i < q.length; i += 4) {
    const t = q[i + 1]; q[i + 1] = q[i + 3]; q[i + 3] = t
    for (let k = 0; k < 2; k++) { const s = u[(i + 1) * 2 + k]; u[(i + 1) * 2 + k] = u[(i + 3) * 2 + k]; u[(i + 3) * 2 + k] = s }
  }
  return r.mesh
}

export const at = (a: ArrayLike<number>, i: number): V3 => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]

/** least-variance axis of a point set */
export function planeNormal(pts: V3[]): V3 {
  let c: V3 = [0, 0, 0]; for (const p of pts) c = add(c, p); c = mul(c, 1 / pts.length)
  const m = [0, 0, 0, 0, 0, 0]
  for (const p of pts) { const d = sub(p, c); m[0] += d[0] * d[0]; m[1] += d[0] * d[1]; m[2] += d[0] * d[2]; m[3] += d[1] * d[1]; m[4] += d[1] * d[2]; m[5] += d[2] * d[2] }
  const tr = m[0] + m[3] + m[5]
  let v: V3 = [0.3, 0.5, 0.8]
  for (let i = 0; i < 300; i++) v = norm([tr * v[0] - (m[0] * v[0] + m[1] * v[1] + m[2] * v[2]), tr * v[1] - (m[1] * v[0] + m[3] * v[1] + m[4] * v[2]), tr * v[2] - (m[2] * v[0] + m[4] * v[1] + m[5] * v[2])])
  return v
}

export function toFrame(m: Quads, origin: V3, forward: V3, dorsal: V3, scale = 1): Quads {
  const z = mul(norm(forward), -1), x = norm(cross(dorsal, z)), y = cross(z, x)
  const pos = new Float64Array(m.pos.length)
  for (let i = 0; i < pos.length / 3; i++) { const d = mul(sub(at(m.pos, i), origin), scale); pos[i * 3] = dot(d, x); pos[i * 3 + 1] = dot(d, y); pos[i * 3 + 2] = dot(d, z) }
  return { ...m, pos }
}
