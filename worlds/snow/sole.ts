// A winter boot sole, drawn once: how far it is to the edge, and how high the rubber sits above the lugs.
import * as THREE from 'three/webgpu'

export const SOLE_W = 0.16
export const SOLE_L = 0.36
const W = 128, H = 288

/** Half width of a left sole, inner and outer side, along its length t: 0 heel .. 1 toe. */
function outline(t: number): [number, number] {
  const cap = (d: number) => Math.sqrt(Math.max(0, 1 - d * d))
  const ends = t < 0.13 ? cap((0.13 - t) / 0.13) : t > 0.8 ? cap((t - 0.8) / 0.2) : 1
  const g = (c: number, s: number) => Math.exp(-(((t - c) / s) ** 2))
  const inner = 0.034 + 0.012 * g(0.7, 0.2) - 0.007 * g(0.42, 0.13)
  const outer = 0.036 + 0.019 * g(0.67, 0.24) - 0.002 * g(0.38, 0.12)
  return [inner * ends, outer * ends]
}

function build() {
  const dist = new Float32Array(W * H), px = SOLE_W / W, pz = SOLE_L / H, len = 0.305, from = (SOLE_L - len) / 2
  const inside = (x: number, z: number) => {
    const t = (z - from) / len
    if (t <= 0 || t >= 1) return -1
    const [a, b] = outline(t)
    return x < 0 ? x + a : b - x
  }
  // Edge points, then the nearest one for every texel. Slow and exact is fine for something done once.
  const edge: number[] = []
  for (let i = 0; i <= 420; i++) {
    const t = i / 420, [a, b] = outline(t), z = from + t * len
    edge.push(-a, z, b, z)
  }
  const out = new Uint16Array(W * H * 4), to = THREE.DataUtils.toHalfFloat
  const bar = (v: number, w: number) => Math.min(1, Math.max(0, (w - Math.abs(v)) / 0.0016 + 0.5))
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * px - SOLE_W / 2, z = (j + 0.5) * pz
    let d = 1
    for (let e = 0; e < edge.length; e += 2) d = Math.min(d, (edge[e] - x) ** 2 + (edge[e + 1] - z) ** 2)
    d = Math.sqrt(d) * (inside(x, z) > 0 ? -1 : 1)
    dist[j * W + i] = d
    const t = (z - from) / len, side = x - 0.004
    let lug = 0
    if (t < 0.29) {
      // heel block: two deep bars and a rim
      lug = Math.max(bar(z - from - 0.02, 0.0075), bar(z - from - 0.044, 0.0065), bar(z - from - 0.068, 0.0065)) * bar(Math.abs(side) - 0.018, 0.0155)
      lug = Math.max(lug, bar(d + 0.007, 0.0045))
    } else if (t < 0.46) {
      // the arch hardly touches: a maker's oval and nothing else
      const o = Math.hypot(side / 0.017, (z - from - 0.115) / 0.013)
      lug = 0.42 * bar((o - 1) * 0.013, 0.0018)
    } else {
      // chevrons, split down the middle, with a bitten rim
      const v = z - from + Math.abs(side) * 0.62, p = 0.0225
      const r = ((v % p) + p) % p - p / 2
      lug = bar(r, 0.0062) * bar(Math.abs(side) - 0.021, 0.0175)
      const bite = (((z - from) % 0.017) + 0.017) % 0.017 - 0.0085
      lug = Math.max(lug, bar(d + 0.0065, 0.0045) * bar(bite, 0.0058))
      const star = Math.hypot(side, z - from - 0.205)
      lug = Math.max(lug * (star < 0.016 ? 0 : 1), bar(star - 0.0095, 0.0028))
    }
    const o = (j * W + i) * 4
    out[o] = to(d); out[o + 1] = to(1 - lug); out[o + 2] = to(t); out[o + 3] = to(1)
  }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}
/** r: metres outside the edge (negative inside), g: 0 lug .. 1 groove, b: heel to toe. A left foot, inner side toward -x... mirrored for the right. */
export const soleTexture = build()
