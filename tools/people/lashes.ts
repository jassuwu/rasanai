import { THREE } from './fbx.ts'
import type { Soup } from './mesh.ts'

/**
 * Upper lashes for the scans that have none (most of the men). Follows the edge of the upper lid, which is
 * wherever closing the eye moves the skin furthest, and inherits that skin's weights and blendshapes.
 * uv: x runs along the lid, y from root to tip; the shader draws the hairs.
 */
export function growLashes(s: Soup, tris: number[], eyes: { L: THREE.Vector3; R: THREE.Vector3 }, radius: number, length: number): Soup | null {
  const quads: { a: Edge; b: Edge; u0: number; u1: number; c: THREE.Vector3; side: number }[] = []
  for (const side of ['L', 'R'] as const) {
    const c = eyes[side], blink = s.morph[`blink${side}`]
    const seen = new Map<string, Edge>()
    let most = 0
    for (const t of tris) for (let k = 0; k < 3; k++) { const o = (t * 3 + k) * 3; most = Math.max(most, -blink[o + 1]) }
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const i = t * 3 + k, o = i * 3
      const p = new THREE.Vector3().fromArray(s.pos, o)
      if (-blink[o + 1] < most * 0.22 || p.distanceTo(c) > radius * 1.32) continue
      seen.set(p.toArray().map((x) => x.toFixed(5)).join(), { p, i })
    }
    // the lid's edge is its lowest point at each step across the eye
    const bins = 11, half = radius * 0.86
    const edge: Edge[] = []
    for (let b = 0; b < bins; b++) {
      const x0 = c.x - half + (2 * half * b) / bins, x1 = x0 + (2 * half) / bins
      const here = [...seen.values()].filter((e) => e.p.x >= x0 && e.p.x < x1).sort((a, b2) => a.p.y - b2.p.y)
      if (here.length) edge.push(here[0])
    }
    if (edge.length < 4) return null
    for (let i = 0; i + 1 < edge.length; i++) quads.push({ a: edge[i], b: edge[i + 1], u0: i / (edge.length - 1), u1: (i + 1) / (edge.length - 1), c, side: side === 'L' ? 1 : -1 })
  }
  const rows = 3
  const n = quads.length * rows * 6
  const out: Soup = { n, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), ji: new Uint16Array(n * 4), jw: new Float32Array(n * 4), morph: Object.fromEntries(Object.keys(s.morph).map((k) => [k, new Float32Array(n * 3)])) }
  let o = 0
  const put = (e: Edge, u: number, v: number, c: THREE.Vector3, side: number) => {
    // out from the ball, fanning to the outer corner, then curling up
    const outward = e.p.clone().sub(c).normalize()
    const outer = side > 0 ? u : 1 - u
    const dir = new THREE.Vector3(outward.x * 0.5 + side * (outer - 0.35) * 0.55, -0.18 + v * 0.85, 1).normalize()
    const l = length * v * (0.55 + 0.6 * Math.sin(Math.PI * Math.min(1, outer * 0.75 + 0.2)))
    e.p.clone().addScaledVector(outward, 0.0004).addScaledVector(dir, l).toArray(out.pos, o * 3)
    outward.toArray(out.nor, o * 3)
    out.uv[o * 2] = u; out.uv[o * 2 + 1] = v
    for (let k = 0; k < 4; k++) { out.ji[o * 4 + k] = s.ji[e.i * 4 + k]; out.jw[o * 4 + k] = s.jw[e.i * 4 + k] }
    for (const [name, d] of Object.entries(s.morph)) {
      for (let k = 0; k < 3; k++) out.morph[name][o * 3 + k] = d[e.i * 3 + k]
      // a closing lid takes the tips down further than the roots
      if (name.startsWith('blink')) out.morph[name][o * 3 + 1] += d[e.i * 3 + 1] * v * 0.55
    }
    o++
  }
  for (const q of quads) for (let r = 0; r < rows; r++) {
    const v0 = r / rows, v1 = (r + 1) / rows
    put(q.a, q.u0, v0, q.c, q.side); put(q.b, q.u1, v0, q.c, q.side); put(q.b, q.u1, v1, q.c, q.side)
    put(q.a, q.u0, v0, q.c, q.side); put(q.b, q.u1, v1, q.c, q.side); put(q.a, q.u0, v1, q.c, q.side)
  }
  return out
}
interface Edge { p: THREE.Vector3; i: number }
