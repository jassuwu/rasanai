// Your own house at three in the morning. Two flights round a window, a hall, and later a kitchen.
import * as THREE from 'three/webgpu'
import { atan, float, floor, fract, hash, instanceIndex, mix, mx_fractal_noise_float, mx_noise_float, positionLocal, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { drift, random, smooth, wander } from '@core/feel'
import { picture } from '@core/picture'
import type { Hold } from '../body.ts'
import { carpet, handrail } from '../flight.ts'
import { circle, coat, dress, lathe, quad, slab, sweep, yard } from '../kit.ts'
import { aim, glow, once, toss, v, type Place, type Rail } from '../place.ts'
import { kitchen } from './kitchen.ts'

const H = 0.184
const D = 0.262
const W = 0.92
const air = uniform(0)

/** Panelled below, frosted above, a fanlight over it. The street gets in through the glass. */
function frontDoor(y: ReturnType<typeof yard>, m: Awaited<ReturnType<typeof stuff>>, f: { x: number; w: number; h: number }, z: number, group: THREE.Group) {
  const at = (w: number, h: number, d: number, x: number, yy: number, zz = z + 0.02) => y.add(m.trim, slab(w, h, d, { at: [f.x + x, yy, zz], r: 0.005, grain: h > w ? 'y' : 'x' }))
  for (const s of [-1, 1]) { at(0.08, f.h + 0.46, 0.05, s * (f.w / 2 + 0.035), (f.h + 0.46) / 2, z - 0.01); at(0.115, f.h - 0.01, 0.045, s * (f.w / 2 - 0.06), f.h / 2) }
  at(f.w + 0.2, 0.09, 0.055, 0, f.h + 0.46, z - 0.012); at(f.w, 0.06, 0.06, 0, f.h + 0.03, z)
  at(f.w - 0.2, 0.22, 0.04, 0, 0.12); at(f.w - 0.2, 0.16, 0.04, 0, 0.98); at(f.w - 0.2, 0.13, 0.04, 0, f.h - 0.075)
  at(0.07, 0.75, 0.04, 0, 0.6); at(0.03, 0.95, 0.036, 0, 1.5); at(f.w - 0.2, 0.7, 0.018, 0, 0.6, z + 0.024)
  at(0.025, 0.34, 0.036, -0.15, f.h + 0.25, z); at(0.025, 0.34, 0.036, 0.15, f.h + 0.25, z)
  y.add(m.tread, lathe([[0, 0.05], [0.014, 0.05], [0.03, 0.04], [0.033, 0.028], [0.026, 0.012], [0.012, 0.004], [0.012, 0]].reverse() as [number, number][], { at: [f.x - f.w / 2 + 0.07, 1.02, z - 0.004], rot: [-Math.PI / 2, 0, 0], seg: 18, tone: 1.6 }))
  const frost = new THREE.MeshBasicNodeMaterial()
  const g: any = uv()
  const grainy = mx_noise_float(g.mul(vec2(90, 90))).mul(0.22).add(0.85)
  const lampNear = float(0.02).div(g.sub(vec2(0.28, 0.86)).mul(vec2(0.9, 1.3)).length().pow(2).add(0.035))
  frost.colorNode = vec3(1, 0.5, 0.17).mul(lampNear.mul(0.26).add(0.012)).mul(grainy)
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(f.w, 1.55), frost)
  pane.position.set(f.x, 1.72, z + 0.028)
  pane.rotation.y = Math.PI
  group.add(pane)
}

/** A coat on a hook: shoulders where the hook is, folds that open as they fall, sleeves that hang a little forward. */
export function coatOn(y: ReturnType<typeof yard>, mat: THREE.Material, at: [number, number, number], ry: number, o: { long?: number; wide?: number; seed?: number; sleeves?: boolean | -1 | 1; scarf?: THREE.Material; buttons?: THREE.Material } = {}) {
  const L = o.long ?? 1.05, W2 = (o.wide ?? 0.42) / 2, q = o.seed ?? 1
  const loft = (rings: number, seg: number, f: (k: number, a: number) => [number, number, number]) => {
    const pos: number[] = [], uvs: number[] = [], idx: number[] = []
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const p = f(j / rings, (i / seg) * Math.PI * 2)
      pos.push(...p); uvs.push((i / seg) * 1.1, (j / rings) * L)
      if (j && i) { const w = seg + 1, c = j * w + i; idx.push(c - w - 1, c - w, c - 1, c - 1, c - w, c) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    return dress(g, { at, rot: [0, ry, 0], tone: 1 })
  }
  const S = THREE.MathUtils.smoothstep
  const body = (k: number, a: number, out = 0): [number, number, number] => {
    const w = W2 * (0.16 + 0.84 * Math.pow(S(k, 0, 0.16), 0.7)) * (1 - 0.12 * S(k, 0.2, 0.5) + 0.1 * S(k, 0.6, 1))
    const d = 0.028 + 0.075 * S(k, 0.02, 0.3) + 0.03 * S(k, 0.5, 1)
    const fold = (Math.sin(a * 5 + q * 2 + k * 1.5) * 0.5 + Math.sin(a * 9 - q + k * 2.2) * 0.32 + Math.sin(a * 2 + q) * 0.4) * 0.024 * S(k, 0.12, 0.9)
    return [Math.cos(a) * (w + fold + out), -k * L - Math.abs(Math.cos(a)) * 0.075 * (1 - S(k, 0, 0.25)), Math.sin(a) * (d + fold + out) + d * 0.9]
  }
  y.add(mat, loft(44, 64, (k, a) => body(k, a)))
  // it closes left over right, with a row of buttons
  if (o.buttons) {
    y.add(mat, dress(sweep(circle(0.0035, 6), Array.from({ length: 24 }, (_, i) => v(...body(0.05 + (i / 23) * 0.95, 1.86, 0.001)))), { at, rot: [0, ry, 0], tone: 0.8 }))
    for (const k of [0.17, 0.3, 0.43, 0.56]) { const [x, h, z] = body(k, 1.62, 0.003); y.add(o.buttons, dress(new THREE.CylinderGeometry(0.0125, 0.0125, 0.005, 16).rotateX(Math.PI / 2).translate(x, h, z), { at, rot: [0, ry, 0], tone: 0.5 })) }
  }
  // a scarf somebody threw over it: two ends, never the same length, with a stripe near each
  if (o.scarf) for (const [mid, half, end] of [[1.98, 0.27, 0.6], [1.22, 0.25, 0.44]]) {
    const g = loft(46, 14, (k, a) => { const e = Math.abs(a / Math.PI - 1), q2 = mid + half * (a / Math.PI - 1) * (1 + 0.12 * Math.sin(k * 7 + mid)); return body(0.012 + k * end, q2, e > 0.99 ? -0.004 : 0.011 + 0.0035 * Math.sin(a * 2 + k * 9)) })
    const tone = g.attributes.tone as THREE.BufferAttribute
    for (let j = 0; j <= 46; j++) for (let i = 0; i <= 14; i++) { const k = (j / 46) * end; const band = [0.05, 0.075, 0.115].some((b) => Math.abs(end - k - b) < 0.0085); tone.setX(j * 15 + i, band ? 0.22 : 1) }
    y.add(o.scarf, g)
    for (let i = 0; i < 9; i++) { const a = mid + half * ((i - 4) / 4.4), [x, h, z] = body(0.012 + end, a, 0.008); y.add(o.scarf, dress(new THREE.CylinderGeometry(0.0022, 0.0014, 0.045, 5).translate(x, h - 0.02, z), { at, rot: [0, ry, (i % 3 - 1) * 0.02], tone: 0.8 })) }
  }
  if (o.sleeves !== false) for (const s of o.sleeves === -1 || o.sleeves === 1 ? [o.sleeves] : [-1, 1]) y.add(mat, loft(26, 20, (k, a) => {
    const r2 = ((0.056 - 0.012 * k) + Math.sin(a * 3 + k * 9 + q) * 0.004 + Math.sin(k * 34 + a) * 0.0035 * S(k, 0.35, 0.6)) * Math.sqrt(S(k, 0, 0.09))
    return [s * (W2 * 0.86 + 0.03 * Math.sin(k * 2.4)) + Math.cos(a) * r2, -0.1 - k * 0.6, 0.1 + 0.05 * Math.sin(k * 2.2) + Math.sin(a) * r2]
  }))
  y.add(mat, sweep(circle(0.02, 8, 1, 1.7), Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; const c = Math.cos(ry), n = Math.sin(ry); const x = Math.cos(a) * 0.075, z = 0.03 + Math.sin(a) * 0.05; return v(at[0] + x * c + z * n, at[1] - 0.012 - Math.sin(a) * 0.045, at[2] - x * n + z * c) })))
}

export const stuff = once(async () => {
  const [tread, paint, boards, trim, floral, ceiling, wool, tweed, mac, linen, red, scarf, runner, border, line, brass, ...art] = await Promise.all([
    coat('oak_veneer_01', { tint: '#6f6756', rough: 0.62, normal: 0.8, age: 0.55, turn: true, scale: 1.4 }),
    coat('painted_plaster_wall', { tint: '#cfc7b4', rough: 0.55, normal: 0.25, scale: 0.7, age: 0.35 }),
    coat('old_wooden_floor_02', { tint: '#c2a88c', rough: 0.8, age: 0.5 }),
    coat('painted_plaster_wall', { tint: '#d8d0bd', rough: 0.5, normal: 0.2, scale: 1.3, age: 0.3 }),
    coat('painted_plaster_wall', { tint: '#aaa892', rough: 0.8, normal: 0.5, scale: 0.8, age: 0.35 }),
    coat('white_plaster_02', { tint: '#b8b4aa', age: 0.4 }),
    coat('knitted_fleece', { tint: '#a3b0d0', gain: 1.5, age: 0.1, scale: 0.5 }), coat('wool_boucle', { tint: '#c9bda8', age: 0.1 }), coat('knitted_fleece', { tint: '#fff0dc', gain: 4.4, age: 0.15, scale: 0.9, normal: 1.3 }), coat('cotton_jersey', { tint: '#e9e4dc', age: 0.15 }),
    coat('knitted_fleece', { tint: '#ff9a86', gain: 2.6, age: 0.1, scale: 0.7 }), coat('knitted_fleece', { tint: '#fff6ec', gain: 7, age: 0.05, scale: 0.8, normal: 1.4 }),
    // the runner: red once, and nobody has replaced it since
    coat('knitted_fleece', { tint: '#ffb9ae', gain: 1.9, age: 0.5, scale: 1.6 }), coat('knitted_fleece', { tint: '#a9bde8', gain: 0.8, age: 0.3, scale: 1.6 }), coat('knitted_fleece', { tint: '#fff0dd', gain: 4.6, age: 0.4, scale: 1.6 }),
    coat('painted_plaster_wall', { tint: '#c9a76a', rough: 0.4, normal: 0.12, age: 0.7 }),
    ...['hound', 'ship', 'room'].map((n) => picture(`${import.meta.env.BASE_URL}worlds/stair/pictures/${n}.webp`)),
  ])
  brass.metalness = 0.95
  for (const t of art as THREE.Texture[]) { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8 }
  // striped paper, hung before you were born
  const p: any = uv()
  const lane = p.x.div(0.115)
  const wide = smoothstep(0.24, 0.27, fract(lane).sub(0.5).abs())
  const pin = smoothstep(0.012, 0.006, fract(lane).sub(0.5).abs().sub(0.21).abs())
  const spot = vec2(fract(lane.add(0.5)).sub(0.5).mul(0.115), fract(p.y.div(0.14).add(floor(lane.add(0.5)).mul(0.5))).sub(0.5).mul(0.14))
  const sprig = smoothstep(0.011, 0.008, spot.length().add(sin(atan(spot.y, spot.x).mul(5)).mul(0.0032)))
  // the lengths were never quite the same shade, and where they meet the edge has lifted
  const drop: any = p.x.div(0.53), seam = smoothstep(0.0035, 0.0008, fract(drop).sub(0.5).abs().sub(0.5).abs().mul(0.53))
  floral.colorNode = (floral.colorNode as any).mul(mix(vec3(0.72, 0.77, 0.74), vec3(1.06, 1.03, 0.94), wide)).mul(pin.mul(0.3).oneMinus()).mul(sprig.mul(0.42).oneMinus()).mul(hash(floor(drop)).mul(0.09).add(0.95)).mul(seam.mul(0.35).oneMinus())
  // the pale stripe was printed to look like silk
  floral.sheenNode = mix(vec3(0.05, 0.055, 0.06), vec3(0.24, 0.26, 0.27), wide).mul(sprig.mul(0.7).oneMinus())
  ;(floral as any).sheenRoughnessNode = float(0.38)
  // each speck turns as it drifts, and shows only when a flat side meets the moon
  const dust = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const id: any = hash(instanceIndex), id2: any = hash(instanceIndex.add(511)), t: any = air
  const wander = vec3(sin(t.mul(id.mul(0.21).add(0.07)).add(id2.mul(40))).mul(0.07), sin(t.mul(id2.mul(0.17).add(0.05)).add(id.mul(50))).mul(0.06), sin(t.mul(id.mul(0.13).add(0.09)).add(id.mul(70))).mul(0.07))
  dust.positionNode = (positionLocal as any).add(wander)
  const glint = sin(t.mul(id2.mul(1.3).add(0.4)).add(id.mul(90))).mul(0.5).add(0.5).pow(3)
  dust.colorNode = vec3(0.62, 0.74, 1).mul(smoothstep(0.5, 0.1, uv().sub(0.5).length())).mul(glint.mul(0.5).add(0.06)).mul(id2.mul(0.8).add(0.2))
  const pane = new THREE.MeshBasicNodeMaterial({ color: '#6f86ad', transparent: true, opacity: 0.05, depthWrite: false })
  return { tread, paint, boards, trim, floral, ceiling, wool, tweed, mac, linen, red, scarf, runner, border, line, brass, art: art as THREE.Texture[], dust, pane }
})

export async function home(seed: number, o: { last?: boolean } = {}): Promise<Place> {
  const r = random(seed)
  const m = await stuff()
  const group = new THREE.Group()
  const y = yard()
  const nA = r.int(8, 10)
  const nB = r.int(6, 8)
  const low = 0.172
  const YL = low + nB * H
  const YT = YL + nA * H
  const zL0 = -(nA - 1) * D
  const zL1 = zL0 - 1.02
  const zc = (zL0 + zL1) / 2
  const xe = W / 2 + (nB - 1) * D
  const xs = xe + 0.78
  const xr = xs + 2.35
  const zf = 1.35
  const top = YT + 2.42
  const holds: Hold[] = []
  const add = (x: number, yy: number, z: number, yaw: number, creak: number, half = 0.36, belief?: number) => holds.push({ x, y: yy, z, yaw, mat: 'wood', creak, half, belief })

  // --- the way down
  add(0, YT, 0.62, 0, 0.3)
  add(0, YT, 0.1, 0, 0.7)
  for (let i = 1; i < nA; i++) add(0, YT - i * H, -(i - 0.5) * D - 0.01, 0, r() < 0.3 ? r.range(0.6, 1) : r.range(0, 0.35))
  add(0.02, YL, zL0 - 0.24, -0.35, 0.4, 0.3)
  add(0.16, YL, zc, -1.25, 0.8, 0.24)
  for (let i = 1; i < nB; i++) add(W / 2 + (i - 0.5) * D + 0.01, YL - i * H, zc, -Math.PI / 2, r() < 0.3 ? r.range(0.6, 1) : r.range(0, 0.4))
  // the stairs are over here. They are not: the hall is one step lower, and it is the same floorboards.
  add(xe + 0.2, low, zc, -Math.PI / 2, 0.5)
  add(xe + 0.6, low, zc, -Math.PI / 2, 0.2)
  const at = holds.length
  add(xs + 0.19, 0, zc + 0.02, -Math.PI / 2, 0.9, 0.36, o.last ? undefined : low)
  add(xs + 0.68, 0, zc + 0.06, -Math.PI / 2, 0.4)
  const doorZ = zL1 + 1.46
  add(xs + 1.18, 0, zc + 0.3, -Math.PI / 2 - 0.45, 0.3)
  add(xs + 1.68, 0, doorZ - 0.24, -Math.PI / 2 - 0.4, 0.6)
  add(xs + 2.2, 0, doorZ - 0.02, -Math.PI / 2 - 0.1, 0.2)
  if (o.last) {
    add(xr + 0.36, 0, doorZ - 0.04, -Math.PI / 2 + 0.2, 0, 0.3)
    add(xr + 0.82, 0, doorZ - 0.18, -0.95, 0, 0.3)
    add(xr + 1.2, 0, zL1 + 1.16, -0.45, 0, 0.3)
    add(xr + 1.42, 0, zL1 + 0.94, -0.06, 0, 0.12)
    for (let i = holds.length - 4; i < holds.length; i++) holds[i].mat = 'tile'
  }

  // --- flights. Every board is its own piece, and none of them is quite level.
  const dent = (p: THREE.Vector3, half: THREE.Vector3) => {
    if (p.y < 0) return
    const k = Math.exp(-((p.x / 0.2) ** 2)) * (0.45 + 0.55 * (0.5 - p.z / (half.z * 2)))
    p.y -= k * 0.0035
  }
  const tilt = () => (r() - 0.5) * 0.007
  for (let i = 1; i < nA; i++) {
    const yy = YT - i * H
    y.add(m.tread, slab(W + 0.02, 0.03, D + 0.034, { r: 0.0115, at: [0, yy - 0.015, -(i - 0.5) * D - 0.014], rot: [tilt(), 0, tilt() * 0.6], cuts: [14, 1, 5], warp: dent, tone: r.range(0.82, 1.12) }))
    y.add(m.paint, slab(W, H - 0.028, 0.02, { r: 0.002, at: [0, yy + H / 2 - 0.016, -(i - 1) * D - 0.012 + 0.02], tone: r.range(0.9, 1) }))
  }
  y.add(m.paint, slab(W, H - 0.028, 0.02, { at: [0, YL + H / 2 - 0.016, zL0 + 0.008] }))
  for (let i = 1; i < nB; i++) {
    const yy = YL - i * H
    y.add(m.tread, slab(W + 0.02, 0.03, D + 0.034, { r: 0.0115, at: [W / 2 + (i - 0.5) * D + 0.014, yy - 0.015, zc], rot: [tilt(), -Math.PI / 2, tilt() * 0.6], cuts: [14, 1, 5], warp: dent, tone: r.range(0.82, 1.12) }))
    y.add(m.paint, slab(W, H - 0.028, 0.02, { at: [W / 2 + (i - 1) * D - 0.008, yy + H / 2 - 0.016, zc], rot: [0, -Math.PI / 2, 0] }))
  }
  y.add(m.paint, slab(W, H - 0.028, 0.02, { at: [xe - 0.008, low + H / 2 - 0.016, zc], rot: [0, -Math.PI / 2, 0] }))

  carpet(y, m, nA, YT, nA, 0.045, (s, side, h) => v(side, h, -s))
  carpet(y, m, nB, YL, nB + 40, 0, (s, side, h) => v(W / 2 + s, h, zc + side))

  // floors, laid board by board so their edges catch the light
  const lay = (x0: number, x1: number, z0: number, z1: number, yy: number, along: 'x' | 'z', wide = 0.115) => {
    const across = along === 'x' ? z1 - z0 : x1 - x0
    const n = Math.round(across / wide)
    const w = across / n
    for (let i = 0; i < n; i++) {
      const len = along === 'x' ? x1 - x0 : z1 - z0
      let from = 0
      while (from < len - 0.01) {
        const l = Math.min(len - from, r.range(1.1, 2.4))
        const c = from + l / 2
        const s = (i + 0.5) * w
        const g = { r: 0.0028, at: (along === 'x' ? [x0 + c, yy - 0.01 + tilt() * 0.12, z0 + s] : [x0 + s, yy - 0.01 + tilt() * 0.12, z0 + c]) as [number, number, number], grain: 'x' as const, tone: r.range(0.72, 1.08), rot: (along === 'x' ? [tilt() * 0.6, 0, 0] : [0, Math.PI / 2, tilt() * 0.6]) as [number, number, number] }
        y.add(m.tread, slab(l - 0.0012, 0.02, w - 0.0016, g))
        from += l
      }
    }
  }
  lay(-W / 2, W / 2, zL1, zL0 + 0.012, YL, 'x', 0.128)
  lay(-W / 2, xr, -0.02, zf, YT, 'x', 0.13)
  lay(xe - 0.016, xs + 0.014, zL1, zL0 + 0.02, low, 'z', 0.13)
  lay(xe - 0.3, xr + 0.12, zL0 + 0.02, zf, 0, 'z', 0.13)
  lay(xs - 0.02, xr + 0.12, zL1, zL0 + 0.02, 0, 'z', 0.13)
  y.add(m.paint, slab(0.02, low - 0.022, 1.02, { at: [xs - 0.004, low / 2 - 0.012, zc] }), slab(0.78, low - 0.02, 0.02, { at: [xe + 0.39, low / 2 - 0.012, zL0 + 0.006] }))
  y.add(m.paint, slab(xr + W / 2, 0.24, 0.03, { at: [(xr - W / 2) / 2, YT - 0.13, -0.03], r: 0.006 }), slab(W, 0.2, 0.03, { at: [0, YL - 0.12, zL0 + 0.03] }))

  // --- the shell
  const win = { x: 0.02, w: 0.74, y0: YL + 0.86, y1: YL + 2.24 }
  /** Papered: the pattern runs on round every opening. */
  const paper = (u0: number, u1: number, y0: number, y1: number, at: [number, number, number], ry: number, grime?: (u: number, h: number) => number) => {
    if (u1 - u0 < 0.001 || y1 - y0 < 0.001) return
    const g = quad(u1 - u0, y1 - y0, { cuts2: grime ? [Math.ceil((u1 - u0) / 0.05), Math.ceil((y1 - y0) / 0.05)] : [1, 1] })
    const a = g.attributes.uv as THREE.BufferAttribute, tone = g.attributes.tone as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) { a.setXY(i, a.getX(i) + u0, a.getY(i) + y0); if (grime) tone.setX(i, grime(a.getX(i), a.getY(i))) }
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(...at))
    y.add(m.floral, g)
  }
  /** Where shoulders and hands have gone past for fifty years, this far above the stairs. */
  const rubbed = (above: number, u: number) => 1 - (0.2 + 0.1 * wander(u * 2.3, 5)) * Math.exp(-(((above - 1.02 - 0.05 * wander(u * 1.1, 6)) / 0.13) ** 2)) * (0.75 + 0.5 * wander(u * 9 + above * 14, 7)) - 0.16 * Math.exp(-Math.max(0, above) / 0.16)
  const wallBack = (x0: number, x1: number, y0: number, y1: number) => paper(x0, x1, y0, y1, [(x0 + x1) / 2, (y0 + y1) / 2, zL1], 0, (x, h) => rubbed(h - (x < W / 2 ? YL : x < xe ? YL - (x - W / 2) * (H / D) : low), x))
  wallBack(-W / 2, win.x - win.w / 2, 0, top); wallBack(win.x + win.w / 2, xr + 0.1, 0, top)
  wallBack(win.x - win.w / 2, win.x + win.w / 2, 0, win.y0); wallBack(win.x - win.w / 2, win.x + win.w / 2, win.y1, top)
  const len = zf - zL1
  paper(-zf, -zL1, 0, top, [-W / 2, top / 2, (zf + zL1) / 2], Math.PI / 2, (u, h) => rubbed(h - (u < 0 ? YT : u < -zL0 ? YT - u * (H / D) : YL), u + 20))
  const front = { x: xs + 1.25, w: 0.9, h: 2.06 }
  const wf = (x0: number, x1: number, y0: number, y1: number) => paper(-x1, -x0, y0, y1, [(x0 + x1) / 2, (y0 + y1) / 2, zf], Math.PI)
  wf(-W / 2, front.x - front.w / 2, 0, top); wf(front.x + front.w / 2, xr + 0.1, 0, top); wf(front.x - front.w / 2, front.x + front.w / 2, front.h + 0.42, top)
  frontDoor(y, m, front, zf, group)
  y.add(m.ceiling, quad(xr + W + 0.2, len, { at: [xr / 2, top, (zf + zL1) / 2], rot: [Math.PI / 2, 0, 0] }), quad(xr + W, zf + 0.02, { at: [xr / 2, YT - 0.245, zf / 2 - 0.01], rot: [Math.PI / 2, 0, 0] }))
  // the wall with the kitchen door in it
  const door = { z: doorZ, w: 0.86, h: 2.04 }
  const wr = (z0: number, z1: number, y0: number, y1: number) => paper(z0, z1, y0, y1, [xr, (y0 + y1) / 2, (z0 + z1) / 2], -Math.PI / 2)
  // upstairs, at the end of the passage, a window with a tree in front of it. You never go there, but its light does.
  const far0 = { z: 0.66, w: 1.16, y0: YT + 1.06, y1: YT + 2.3 }, f0 = far0.z - far0.w / 2, f1 = far0.z + far0.w / 2
  wr(zL1, door.z - door.w / 2, 0, top); wr(door.z + door.w / 2, f0, 0, top); wr(f1, zf, 0, top); wr(f0, f1, 0, far0.y0); wr(f0, f1, far0.y1, top); wr(door.z - door.w / 2, door.z + door.w / 2, door.h, top)
  for (const k of [0, 0.5, 1]) y.add(m.trim, slab(0.05, far0.y1 - far0.y0, k === 0.5 ? 0.04 : 0.07, { at: [xr + 0.02, (far0.y0 + far0.y1) / 2, f0 + k * far0.w], r: 0.005, grain: 'y' }))
  for (const k of [0, 0.36, 0.68, 1]) y.add(m.trim, slab(0.05, k % 1 ? 0.024 : 0.07, far0.w, { at: [xr + 0.02, far0.y0 + k * (far0.y1 - far0.y0), far0.z], r: 0.005 }))

  // skirting, dado, stringers, door frames
  const skirt: [number, number][] = [[0, 0], [0.018, 0], [0.018, 0.1], [0.013, 0.118], [0.006, 0.13], [0, 0.132]].reverse() as [number, number][]
  const run = (...p: THREE.Vector3[]) => y.add(m.trim, sweep(skirt, p))
  // sweep's x points to the right of travel, so every run goes with the room on its right
  run(v(-W / 2, YT, zf), v(-W / 2, YT, 0.02))
  run(v(-W / 2, YL, zL0), v(-W / 2, YL, zL1)); run(v(-W / 2, YL, zL1), v(W / 2, YL, zL1))
  run(v(xe, low, zL1), v(xs, low, zL1)); run(v(xs, 0, zL1), v(xr, 0, zL1))
  run(v(xr, 0, zL1), v(xr, 0, door.z - door.w / 2 - 0.07)); run(v(xr, 0, door.z + door.w / 2 + 0.07), v(xr, 0, zf))
  const string = (a: THREE.Vector3, b: THREE.Vector3, side: number, high = 0.29) => {
    const g = slab(a.distanceTo(b) + 0.1, high, 0.024, { r: 0.004 })
    const mid = a.clone().lerp(b, 0.5)
    const dir = b.clone().sub(a)
    g.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(dir.y, Math.hypot(dir.x, dir.z))))
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dir.z, dir.x)))
    g.translate(mid.x, mid.y + side, mid.z)
    y.add(m.trim, g)
  }
  string(v(-W / 2 + 0.012, YT, 0), v(-W / 2 + 0.012, YL, zL0), -0.05)
  string(v(W / 2 + 0.018, YT, 0), v(W / 2 + 0.018, YL, zL0), -0.09)
  string(v(W / 2, YL, zL1 + 0.012), v(xe, low, zL1 + 0.012), -0.05)
  string(v(W / 2, YL, zL0 + 0.03), v(xe, low, zL0 + 0.03), -0.09)
  for (const s of [-1, 1]) y.add(m.trim, slab(0.03, door.h, 0.075, { at: [xr - 0.012, door.h / 2, door.z + s * (door.w / 2 + 0.036)], r: 0.006 }), slab(0.14, door.h, 0.022, { at: [xr + 0.06, door.h / 2, door.z + s * (door.w / 2 + 0.004)] }))
  y.add(m.trim, slab(0.032, 0.085, door.w + 0.16, { at: [xr - 0.013, door.h + 0.04, door.z], r: 0.006 }))

  // --- balustrade
  const spindle: [number, number][] = [[0.016, 0], [0.016, 0.1], [0.011, 0.115], [0.017, 0.135], [0.012, 0.16], [0.014, 0.3], [0.017, 0.42], [0.014, 0.52], [0.0105, 0.6], [0.016, 0.62], [0.0105, 0.64], [0.014, 0.67], [0.014, 0.84]]
  const rh = 0.9
  const rx = W / 2 + 0.018
  const rz = zL0 + 0.03
  const slope = H / D
  for (let i = 1; i < nA; i++) for (const k of [0.25, 0.75]) {
    const z = -(i - 1 + k) * D
    const foot = YT - i * H
    const high = YT + z * slope + rh - 0.03 - foot
    y.add(m.trim, lathe(spindle.map(([a, b]) => [a, (b / 0.84) * high]), { at: [rx, foot, z], rot: [0, 0, 0], seg: 10, tone: r.range(0.9, 1.05) }))
  }
  for (let i = 1; i < nB; i++) for (const k of [0.25, 0.75]) {
    const x = W / 2 + (i - 1 + k) * D
    const foot = YL - i * H
    const high = YL - (x - W / 2) * slope + rh - 0.03 - foot
    y.add(m.trim, lathe(spindle.map(([a, b]) => [a, (b / 0.84) * high]), { at: [x, foot, rz], seg: 10, tone: r.range(0.9, 1.05) }))
  }
  for (let x = rx + 0.14; x < xr; x += 0.125) y.add(m.trim, lathe(spindle.map(([a, b]) => [a, (b / 0.84) * 0.92]), { at: [x, YT, 0.03], seg: 8 }))
  const newel = (x: number, y0: number, h: number, z: number) => {
    y.add(m.tread, slab(0.088, h, 0.088, { r: 0.006, at: [x, y0 + h / 2, z], grain: 'y', tone: 1.15 }), slab(0.112, 0.022, 0.112, { r: 0.008, at: [x, y0 + h + 0.008, z], tone: 1.2 }),
      lathe([[0, 0.092], [0.02, 0.09], [0.036, 0.078], [0.043, 0.06], [0.043, 0.044], [0.034, 0.024], [0.024, 0.014], [0.03, 0.006], [0.036, 0]].reverse() as [number, number][], { at: [x, y0 + h + 0.018, z], seg: 24, tone: 1.35 }))
  }
  newel(rx, YT - 0.25, rh + 0.36, 0.03)
  newel(rx, YL - 0.35, rh + 0.62, rz)
  const railA = [v(rx, YT + rh - 0.02, 0), v(rx, YT + rh + zL0 * slope + 0.02, zL0 - 0.0)]
  // the rail levels out before the floor does, and stops after it
  const end = xs + 0.68
  const railB = [v(W / 2 + 0.03, YL + rh - 0.02, rz), v(xe - 0.02, low + rh + 0.05, rz), v(xe + 0.1, low + rh, rz), v(end - 0.04, low + rh, rz)]
  newel(end, 0, low + rh + 0.12, rz)
  for (let x = xe + 0.13; x < xs - 0.03; x += 0.125) y.add(m.trim, lathe(spindle.map(([a, b]) => [a, (b / 0.84) * (rh - 0.03)]), { at: [x, low, rz], seg: 10 }))
  for (const p of [railA, railB, [v(rx + 0.04, YT + 0.94, 0.03), v(xr, YT + 0.94, 0.03)]]) y.add(m.tread, handrail(p, r))
  // both rails end inside the post at the turn, and a hand does not. The very end of the second one has to stay in reach.
  const rails: Rail[] = [{ points: railA, mat: 'wood', radius: 0.03, stop: 0.24 }, { points: railB, mat: 'wood', radius: 0.03, start: 0.18 }]

  // --- the window
  const sash = (w: number, h: number, d: number, x: number, yy: number, z = zL1 + 0.0) => y.add(m.trim, slab(w, h, d, { at: [x, yy, z], r: 0.004 }))
  const wy = (win.y0 + win.y1) / 2
  const wh = win.y1 - win.y0
  for (const s of [-1, 1]) { sash(0.075, wh + 0.16, 0.03, win.x + s * (win.w / 2 + 0.03), wy, zL1 + 0.012); sash(0.045, wh, 0.05, win.x + s * (win.w / 2 - 0.02), wy, zL1 - 0.05); sash(0.02, wh, 0.13, win.x + s * (win.w / 2 + 0.006), wy, zL1 - 0.06) }
  sash(win.w + 0.2, 0.085, 0.034, win.x, win.y1 + 0.04, zL1 + 0.013)
  sash(win.w + 0.22, 0.03, 0.17, win.x, win.y0 - 0.012, zL1 + 0.03)
  sash(win.w + 0.1, 0.07, 0.02, win.x, win.y0 - 0.06, zL1 + 0.01)
  sash(win.w, 0.05, 0.05, win.x, win.y0 + 0.028, zL1 - 0.05); sash(win.w, 0.045, 0.05, win.x, win.y1 - 0.02, zL1 - 0.05); sash(win.w, 0.045, 0.055, win.x, wy, zL1 - 0.05)
  for (const s of [-1, 1]) sash(0.018, wh, 0.026, win.x + (s * win.w) / 6, wy, zL1 - 0.05)
  for (const s of [-1, 1]) sash(win.w, 0.018, 0.026, win.x, wy + (s * wh) / 4, zL1 - 0.05)

  // outside: a moon with thin cloud across it, a bare tree, the ridge of the house behind
  const sky = new THREE.MeshBasicNodeMaterial()
  const q: any = uv()
  const off: any = q.sub(vec2(0.44, 0.70)).mul(vec2(9, 7))
  const far = off.length()
  const cloud = mx_fractal_noise_float(vec3(q.x.mul(5), q.y.mul(15), 1.7), 5).mul(0.75).add(0.5).clamp(0, 1.4)
  const halo = float(0.11).div(far.mul(far).add(0.32)).mul(cloud.mul(1.1).add(0.25))
  const disc = smoothstep(0.205, 0.19, far).mul(mx_noise_float(q.mul(70)).mul(0.22).add(0.85)).mul(cloud.oneMinus().mul(0.4).add(0.75))
  const base = mix(vec3(0.045, 0.066, 0.1), vec3(0.018, 0.03, 0.06), smoothstep(0.1, 0.9, q.y))
  sky.colorNode = base.add(vec3(0.42, 0.56, 0.9).mul(halo)).add(vec3(0.95, 1, 1.1).mul(disc).mul(4))
  const out = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), sky)
  out.position.set(0.2, YL + 1.2, zL1 - 5)
  group.add(out)
  const ink = new THREE.MeshBasicNodeMaterial({ color: '#020305', side: THREE.DoubleSide })
  const twig: number[] = []
  const grow = (x: number, yy: number, a: number, len2: number, w: number, depth: number) => {
    const n = 5
    // every piece starts from the corners the last one ended on, or the sky shows through the joints
    let from: number[] | null = null
    for (let i = 0; i < n; i++) {
      a += r.range(-0.2, 0.2) + (a > 0 ? -0.02 : 0.02)
      const x2 = x + (Math.sin(a) * len2) / n, y2 = yy + (Math.cos(a) * len2) / n
      const c = (Math.cos(a) * w) / 2, d = (-Math.sin(a) * w) / 2, w2 = 0.86
      const [ax, ay, bx, by]: number[] = from ?? [x - c, yy - d, x + c, yy + d], [ex, ey, gx, gy] = from = [x2 - c * w2, y2 - d * w2, x2 + c * w2, y2 + d * w2]
      twig.push(ax, ay, 0, bx, by, 0, gx, gy, 0, ax, ay, 0, gx, gy, 0, ex, ey, 0)
      x = x2; yy = y2; w *= w2
      if (depth > 0 && r() < 0.62) grow(x, yy, a + r.range(0.4, 0.95) * (r() < 0.5 ? -1 : 1), len2 * r.range(0.5, 0.75), w * 0.62, depth - 1)
    }
    if (depth > 0) for (const s of [-1, 1]) grow(x, yy, a + s * r.range(0.15, 0.5), len2 * r.range(0.55, 0.8), w * 0.8, depth - 1)
  }
  grow(-1.7, -2.6, 0.12, 2.1, 0.2, 5)
  const tree = new THREE.BufferGeometry()
  tree.setAttribute('position', new THREE.Float32BufferAttribute(twig, 3))
  tree.computeVertexNormals()
  const branches = new THREE.Mesh(tree, ink)
  branches.position.set(0.55, YL + 1.0, zL1 - 3.4)
  // the same tree again, in front of the window upstairs. It is there for its shadow.
  const beam = v(-W / 2, YT - 0.05, -1.26).sub(v(xr, (far0.y0 + far0.y1) / 2, far0.z)).normalize()
  const boughs = [[1.1, 0.8, 1.15, 2.45, 0.1], [0.6, 0.5, -0.9, -0.75, 2.5]].map(([away, scale, z, h, lean], i) => {
    const pivot = new THREE.Group(), b = new THREE.Mesh(tree, ink)
    b.position.set(1.7 * scale, 2.6 * scale, 0)
    b.scale.setScalar(scale)
    b.castShadow = true
    pivot.add(b)
    pivot.rotation.set(0, i ? -Math.PI / 2 : Math.PI / 2, lean, 'YXZ')
    pivot.position.set(xr + away, (far0.y0 + far0.y1) / 2 - (beam.y / beam.x) * -away - h, far0.z - (beam.z / beam.x) * -away + z)
    pivot.userData.lean = lean
    group.add(pivot)
    return pivot
  })
  // the roof across the garden, and one window in it that is also awake
  const roof = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const at2: any = positionLocal
  const slates = fract(at2.y.mul(9)).mul(0.5).add(hash(floor(at2.x.mul(5).add(floor(at2.y.mul(9)).mul(0.5))).add(floor(at2.y.mul(9)).mul(31))).mul(0.5))
  roof.colorNode = vec3(0.014, 0.022, 0.038).mul(slates.mul(0.9).add(0.35)).mul(smoothstep(-2.6, 0.2, at2.y).mul(0.85).add(0.15))
  const pane = vec2(at2.x.add(0.42), at2.y.add(1.72))
  const inside = smoothstep(0.17, 0.165, pane.x.abs()).mul(smoothstep(0.23, 0.225, pane.y.abs())).mul(smoothstep(0.008, 0.012, pane.x.abs())).mul(smoothstep(0.008, 0.012, pane.y.sub(0.03).abs()))
  roof.colorNode = (roof.colorNode as any).mul(inside.oneMinus()).add(vec3(1, 0.56, 0.2).mul(inside).mul(smoothstep(0.42, 0.05, pane.sub(vec2(0.05, 0.1)).length()).mul(1.6).add(0.35)))
    .add(vec3(1, 0.5, 0.18).mul(float(0.0016).div(pane.length().pow(2).add(0.06))))
  const ridge = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-5, -4], [5, -4], [5, -0.9], [2.4, -0.9], [2.3, 0.0], [2.05, 0.0], [2.0, -0.62], [0.7, 0.12], [-1.2, -0.9], [-5, -0.9]].map(([x, yy]) => new THREE.Vector2(x, yy)))), roof)
  ridge.position.set(0.6, YL + 0.55, zL1 - 4.4)
  group.add(branches, ridge)

  // curtains nobody closed
  const drape = (x0: number, x1: number, s: number) => {
    const g = quad(1, win.y1 - win.y0 + 0.3, { cuts2: [48, 20] })
    const a = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) {
      const k = a.getX(i) + 0.5, h = a.getY(i) / (win.y1 - win.y0 + 0.3) + 0.5
      const loose = 1 - h * 0.35
      a.setXYZ(i, THREE.MathUtils.lerp(x0, x1, k) + Math.sin(h * 3 + s) * 0.008, wy + 0.05 + a.getY(i), zL1 + 0.075 + Math.sin(k * 27 + s + h * 1.2) * 0.018 * loose + Math.sin(k * 61 - h * 2 + s) * 0.006)
    }
    g.computeVertexNormals()
    y.add(m.linen, g)
  }
  drape(win.x - win.w / 2 - 0.15, win.x - win.w / 2 + 0.06, 0.4)
  drape(win.x + win.w / 2 - 0.05, win.x + win.w / 2 + 0.17, 2.1)
  y.add(m.tread, sweep(circle(0.009, 10), [v(win.x - win.w / 2 - 0.22, win.y1 + 0.2, zL1 + 0.075), v(win.x + win.w / 2 + 0.24, win.y1 + 0.2, zL1 + 0.075)], { tone: 0.6 }))

  // coats: a row of them on the wall
  y.add(m.trim, slab(1.3, 0.1, 0.022, { at: [xs + 1.12, 1.74, zL1 + 0.012], r: 0.006 }))
  const pegs = [0.62, 0.88, 1.13, 1.38, 1.6]
  for (const k of pegs) y.add(m.tread, sweep(circle(0.007, 8), [v(xs + k, 1.735, zL1 + 0.02), v(xs + k, 1.725, zL1 + 0.06), v(xs + k, 1.75, zL1 + 0.085)], { tone: 0.5 }))
  coatOn(y, m.wool, [xs + pegs[0], 1.75, zL1 + 0.02], 0.04, { long: 1.12, seed: 2, scarf: m.scarf, sleeves: -1 })
  coatOn(y, m.mac, [xs + pegs[1], 1.75, zL1 + 0.085], -0.05, { long: 0.86, wide: 0.46, seed: 5, buttons: m.tread })
  coatOn(y, m.tweed, [xs + pegs[2] + 0.05, 1.75, zL1 + 0.02], 0.02, { long: 1.2, wide: 0.44, seed: 9 })
  coatOn(y, m.red, [xs + pegs[4], 1.75, zL1 + 0.02], 0.06, { long: 0.62, wide: 0.3, seed: 13, buttons: m.tread })

  // things waiting to be carried up
  const pile = (n: number, x: number, yy: number, z: number, ry: number) => { let h = yy; for (let i = 0; i < n; i++) { const t = r.range(0.018, 0.036); y.add([m.red, m.tread, m.wool][i % 3], slab(r.range(0.12, 0.15), t, r.range(0.18, 0.215), { r: 0.003, tone: 0.7, at: [x, h + t / 2, z], rot: [0, ry + r.range(-0.2, 0.2), 0] })); h += t } }
  pile(4, -W / 2 + 0.13, YT - 3 * H, -2.5 * D - 0.02, 0.1)

  y.build(group)

  // --- people live here
  const put = async (id: string, x: number, yy: number, z: number, ry = 0, s = 1) => { const g = await model(id); g.position.set(x, yy, z); g.rotation.y = ry; g.scale.setScalar(s); g.traverse((c) => { c.userData.own = false }); group.add(g); return g }
  const pic = async (n: number, yy: number, z: number, s: number, crook: number) => {
    const g = await put('fancy_picture_frame_01', -W / 2 + 0.014, yy, z, Math.PI / 2, s)
    g.rotation.order = 'YXZ'; g.rotation.z = crook
    // the frames are one model, what hangs in them is not
    g.traverse((c: any) => { if (c.isMesh && /canvas/.test(c.material.name)) { c.material = c.material.clone(); c.material.map = m.art[n] } })
  }
  await Promise.all([
    pic(0, YT + 0.95, -0.62, 0.8, 0.03), pic(1, YT + 0.36, -1.4, 0.46, -0.025), pic(2, YL + 1.25, zL0 + 0.22, 0.62, -0.045),
    put('potted_plant_04', win.x + 0.22, win.y0 + 0.003, zL1 + 0.045, 0.6, 0.72),
    put('vintage_grandfather_clock_01', xs + 0.62, 0, zf - 0.26, Math.PI).then((g) => g.traverse((c: any) => { if (c.material?.transparent) c.material = m.pane })),
    put('rubber_boots', xs + 0.75, 0, zL1 + 0.2, 0.2),
    put('side_table_tall_01', xr - 0.3, 0, door.z + 0.8, 0.3),
  ])

  // the same moon, seen from the kitchen
  const outside = (x: number, yy: number, z: number) => {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 5.6), sky), b = new THREE.Mesh(tree, ink)
    s.position.set(x + 0.65, yy - 1.12, z)
    b.position.set(x + 1.5, yy - 0.5, z + 0.4)
    b.scale.setScalar(0.62)
    // frost on the grass, and a hedge at the end of it
    const garden = new THREE.MeshBasicNodeMaterial()
    const g2: any = uv(), blades = mx_noise_float(vec2(g2.x.mul(170), g2.y.mul(46))).mul(0.35).add(mx_noise_float(g2.mul(vec2(14, 9))).mul(0.5)).add(0.75)
    const top = float(0.8).add(mx_fractal_noise_float(vec2(g2.x.mul(22), 3), 3).mul(0.05)), lawn = smoothstep(0.5, 0.47, g2.y.add(mx_noise_float(g2.x.mul(30)).mul(0.01)))
    garden.colorNode = mix(vec3(0.004, 0.007, 0.011).add(vec3(0.05, 0.07, 0.1).mul(smoothstep(0.1, 0, top.sub(g2.y))).mul(blades)), vec3(0.055, 0.078, 0.108).mul(blades).mul(g2.y.mul(0.9).oneMinus()), lawn)
    garden.transparent = true
    garden.opacityNode = smoothstep(top, top.sub(0.012), g2.y)
    const hedge = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.4), garden)
    hedge.position.set(x, -0.12, z + 0.5)
    group.add(s, b, hedge)
  }
  const room = o.last ? await kitchen(group, { x: xr, z: zL1, doorZ, trim: m.trim, outside, more: (x, z, yaw) => holds.push({ x, y: 0, z, yaw, mat: 'tile', creak: 0, half: 0.12 }) }) : null
  if (!room) {
    // the kitchen door is nearly shut. The last time you come down, it is open.
    const leaf = yard(), panel = new THREE.Group()
    leaf.add(m.trim, slab(0.036, 2.0, 0.84, { at: [0, 1.01, 0.42], r: 0.004, grain: 'y', tone: 0.92 }))
    for (const [h, a] of [[0.78, 0.5], [0.86, 1.48]]) for (const z of [0.235, 0.605]) leaf.add(m.trim, slab(0.012, h, 0.265, { at: [-0.02, a, z], r: 0.005, grain: 'y', tone: 0.8 }), slab(0.014, h - 0.1, 0.165, { at: [-0.024, a, z], r: 0.006, grain: 'y', tone: 1 }))
    leaf.add(m.tread, lathe([[0, 0.05], [0.014, 0.05], [0.027, 0.04], [0.03, 0.028], [0.024, 0.012], [0.011, 0.004], [0.011, 0]].reverse() as [number, number][], { at: [-0.018, 1.0, 0.77], rot: [0, 0, Math.PI / 2], seg: 18, tone: 0.7 }))
    leaf.build(panel)
    panel.position.set(xr + 0.05, 0, doorZ - 0.425)
    panel.rotation.y = 0.3
    group.add(panel)
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3), new THREE.MeshBasicNodeMaterial({ color: '#000' }))
    dark.position.set(xr + 0.5, 1.4, doorZ)
    dark.rotation.y = -Math.PI / 2
    group.add(dark)
  }
  let moved = false
  const stand = holds.length - 1
  const first = v(0.1, YL + 0.98, zL0 - 0.2), moonlit = v(win.x, wy + 0.25, zL1)
  const moonFrom = v(-1.6, YL + 1.55 + 3.6, zL1 - 12)
  const winAt = v(win.x, wy, zL1)
  const landing = v(0.1, YL + 0.95, zL0 + 0.55), shoulders = v(xs + 0.4, 1.64, rz - 0.44)
  const papered = v(-W / 2 - 0.75, YT + 0.5, -1.3)
  // the kitchen has a moon of its own, and its door is not quite shut
  const slit = v(xr, 0, doorZ + 0.34), post = v(end, 0, rz - 0.04), beyond = slit.clone().sub(post).multiplyScalar(2.25).add(post).setY(2.25), boardsAt = slit.clone().lerp(post, 0.5)
  let below = false
  // dust, where the moon comes through it
  const specks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.0052, 0.0052), m.dust, 170)
  const ray = winAt.clone().sub(moonFrom).normalize(), one = new THREE.Matrix4()
  for (let i = 0; i < specks.count; i++) {
    const s = 0.15 + r() * 2.7
    specks.setMatrixAt(i, one.makeScale(1, 1, 1).setPosition(win.x + (r() - 0.5) * win.w * 0.94 + ray.x * s, wy + (r() - 0.5) * wh * 0.9 + ray.y * s, zL1 + ray.z * s))
  }
  specks.frustumCulled = false
  group.add(specks)
  const place: Place = {
    name: 'home', group, holds, rails, trick: o.last ? 'none' : 'extra', at,
    look: { exposure: 2.75, contrast: 1.1, saturation: 0.78, warmth: -0.15, shadows: '#7d8086', highlights: '#828284', vignette: 0.42, grain: 0.042, bloom: 0.35, bloomThreshold: 0.8 },
    env: 0.012,
    room: { seconds: 0.85, damp: 0.62, level: 0.55, early: 0.7 },
    sources: { window: winAt, clock: v(xs + 0.62, 1.5, zf - 0.3), fridge: room?.fridge ?? v(xr + 2.8, 0.7, zL1 + 1), hall: v(xs + 1, 1.2, 0) },
    light(rig) {
      aim(rig.key, moonFrom, winAt, { color: '#b6caf6', lux: 11, angle: 0.085, soft: 0.05, near: 9, far: 22, blur: 2.2 })
      aim(rig.second, v(front.x - 0.9, 3.5, zf + 3.6), o.last ? v(xs + 0.35, 0.3, zc + 0.3) : v(front.x - 0.15, 0.55, zc + 0.75), { color: '#ffc188', lux: o.last ? 2.9 : 2.8, angle: 0.3, soft: 0.5, near: 2, far: 9, blur: 4 })
      const pane = v(xr, (far0.y0 + far0.y1) / 2, far0.z)
      aim(rig.side, pane.clone().addScaledVector(beam, -9), pane, { color: '#b9ccf6', lux: 6.5, angle: 0.105, soft: 0.05, near: 6.5, far: 17, blur: 2 })
      rig.room.color.set('#7f9fe8'); rig.room.groundColor.set('#2c3040'); rig.room.intensity = 0.85
      glow(rig.fill[0], papered, '#bccaee', 2.6, 5.5)
      glow(rig.fill[1], v(win.x, wy, zL1 + 0.42), '#7f9cd8', 0.75, 8)
      glow(rig.fill[2], v(front.x - 0.2, 0.55, zc + 0.7), '#d8a478', 0.4, 5)
    },
    act: room?.act,
    live(rig, l) {
      air.value = l.t
      if (!moved) {
        // once the stairs have turned, nobody can see the wall upstairs any more
        if (!below && l.along > nA + 2.4) { below = true; aim(rig.side, beyond, boardsAt, { color: '#b4c8f6', lux: 2.3, angle: 0.24, soft: 0.7, near: 0.4, far: 9, blur: 2 }) }
        if (below) rig.side.intensity = rig.side.userData.base * smooth(l.along, nA + 2.4, nA + 4.6)
        // hardly any wind: a slow lean, and a shiver on top of it
        for (let i = 0; i < 2; i++) boughs[i].rotation.z = boughs[i].userData.lean + drift(l.t * 0.16 + i * 9, 40 + i) * (0.05 + i * 0.05) + Math.sin(l.t * (1.1 + i * 0.6)) * 0.004
        // what the lit paper gives back to a hand on the rail (from behind it, so the paper itself stays clean), then the landing, then the shoulders of the coats
        const j = smooth(l.along, nA - 3.5, nA - 0.5), k = smooth(l.along, nA + 0.8, nA + 3)
        rig.fill[0].position.lerpVectors(papered, landing, j).lerp(shoulders, k)
        rig.fill[0].intensity = THREE.MathUtils.lerp(THREE.MathUtils.lerp(2.6, 0.42, j), 0.6, k) * (1 - 0.6 * Math.sin(Math.PI * k))
      }
      // the lamps follow you into the kitchen while your back is to the stairs
      if (room && !moved && l.along > stand - 4.2) { moved = true; room.light(rig) }
    },
    gaze(along, out) {
      if (room && along > stand - 3.5) { if (room.act.gaze) out.copy(room.act.gaze); return }
      out.lerp(first, 1 - smooth(along, 1.2, 3.2))
      // nobody walks past a moon like that without looking
      out.lerp(moonlit, 0.62 * smooth(along, nA - 1.2, nA + 0.6) * (1 - smooth(along, nA + 1.1, nA + 2.3)))
    },
    dispose: () => toss(group),
  }
  return place
}
