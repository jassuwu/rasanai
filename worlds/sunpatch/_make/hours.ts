// How far the light is from a face before and after the first hour, over the day. bun worlds/sunpatch/_make/hours.ts
import type { Place } from '../sky.ts'

Object.assign(globalThis, { location: { search: '' } })
const { read } = await import('../sky.ts'), { throughCpu } = await import('../sun.ts')

const here: Place = { zone: 'Asia/Kolkata', lat: 12.97, lon: 77.59 }
const day = Date.parse(process.argv[2] ?? '2026-12-25T00:00:00+05:30')
const MIN = 60e3, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
for (const h of [7.2, 7.8, 8.5, 9.2, 10, 11, 12, 13.5, 15, 16, 16.8, 17.4]) {
  let at = day + h * 3600e3
  const first = read(at, here, null)
  let { sky, facing } = first
  const lit = (x: number, z: number, s = sky) => throughCpu(x, 0.09, z, s.toLight, s.spread, 0.03)
  const z = clamp(1.18 * -sky.toLight.z / sky.toLight.y, 1.25, 2.6)
  let x = clamp(0.64 + z * (sky.toLight.x / sky.toLight.z) + 0.4, -1.6, 1.95)
  for (let i = 0; i < 60 && lit(x - 0.19, z) < 0.25; i++) x -= 0.02
  const left = (s: any, z0 = z) => { for (let d = -1; d < 1.8; d += 0.02) if (lit(x - d, z0, s) > 0.6) return -d; return NaN }
  const before = left(sky)
  // Into it, and with the way the light is going in mind.
  const later = read(at + 25 * MIN, here, facing).sky
  let best = 0.5, bx = 0, bz = 0
  for (let r = 0; r <= 0.5; r += 0.04) for (let a = 0; a < 12; a++) {
    const u = Math.cos(a * 0.5236) * r, v = Math.sin(a * 0.5236) * r, far = Math.hypot(u, v * 1.6)
    if (far < best && lit(x + u - 0.05, z + v) > 0.9 && lit(x + u + 0.05, z + v) > 0.9 && lit(x + u, z + v, later) > 0.9) { best = far; bx = u; bz = v }
  }
  const x0 = x, near = z
  x += bx
  let m = 20
  for (; m < 105; m += 5) if (lit(x, near + bz, read(at + m * MIN, here, facing).sky) < 0.12) break
  const row: string[] = []
  for (const more of [0, 7, 14, 24]) { const s = read(at + (m + more) * MIN, here, facing).sky; row.push([0, -0.2, -0.4].map((dz) => left(s, near + bz + dz).toFixed(2)).join('/')) }
  console.log(h.toFixed(1), 'alt', sky.sunAlt.toFixed(0), 'edge before', before.toFixed(2), 'roll', bx.toFixed(2), bz.toFixed(2), 'hour', m, '| left to the light, level/20/40 cm ahead, after 0 7 14 24 min:', row.join('  '), x0.toFixed(2))
}
