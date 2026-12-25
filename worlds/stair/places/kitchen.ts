// Where you were going all along. Moon on the counter, a glass somebody filled, a fridge that hums.
import * as THREE from 'three/webgpu'
import { cameraPosition, float, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { audio } from '@core/audio'
import { clamp, damp, smooth, spring } from '@core/feel'
import type { Grip } from '../grip.ts'
import { circle, coat, dress, lathe, quad, slab, sweep, tube, yard } from '../kit.ts'
import { aim, glow, once, v, type Act, type Rig } from '../place.ts'

export const stuff = once(async () => {
  const [tiles, unit, top, enamel, chrome, floor, seal, wall, jam, cocoa, shell] = await Promise.all([
    coat('long_white_tiles', { tint: '#c9cdc6', rough: 0.5, normal: 0.8, scale: 1.2, age: 0.35 }),
    coat('painted_plaster_wall', { tint: '#8e9c92', rough: 0.45, normal: 0.25, scale: 1.4, age: 0.35 }),
    coat('oak_veneer_01', { tint: '#a27c55', rough: 0.5, normal: 0.7, turn: true, age: 0.45 }),
    coat('painted_plaster_wall', { tint: '#e2dfd2', rough: 0.24, normal: 0.12, scale: 0.8, age: 0.2 }),
    coat('painted_plaster_wall', { tint: '#d6dade', gain: 1.5, rough: 0.34, normal: 0.12, age: 0.15 }),
    coat('floor_tiles_06', { tint: '#b9b4a8', rough: 0.55, normal: 0.8, scale: 1, age: 0.5 }),
    coat('leather_white', { tint: '#3a3b3a', age: 0.1 }),
    coat('painted_plaster_wall', { tint: '#b3b39f', normal: 0.9, scale: 0.8, age: 0.4 }),
    coat('painted_plaster_wall', { tint: '#c0281c', rough: 0.3, normal: 0.1, age: 0.1 }),
    coat('painted_plaster_wall', { tint: '#6b3a24', rough: 0.9, normal: 2.5, scale: 5, age: 0.1 }),
    coat('painted_plaster_wall', { tint: '#ffc79c', gain: 1.35, rough: 0.6, normal: 0.4, scale: 3, age: 0.05 }),
  ])
  chrome.metalness = 0.95
  // Glass and water without a second render of the room: rims that catch, middles that do not.
  const view: any = cameraPosition.sub(positionWorld).normalize()
  const face: any = view.dot(normalWorld).abs()
  const glass = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.03, metalness: 0, side: THREE.DoubleSide, depthWrite: false })
  glass.colorNode = vec3(0.5, 0.58, 0.64)
  glass.opacityNode = mix(float(0.5), float(0.03), smoothstep(0.02, 0.42, face))
  const water = new THREE.MeshPhysicalNodeMaterial({ transparent: true, roughness: 0.02, metalness: 0, depthWrite: false })
  water.colorNode = vec3(0.25, 0.36, 0.42)
  water.opacityNode = mix(float(0.55), float(0.2), smoothstep(0.05, 0.8, face))
  // The moon, broken up on the water. The surface shakes a little, because a hand is holding it.
  const moonAt = uniform(new THREE.Vector3()), shake = uniform(0), flat = uniform(0)
  const wp: any = positionWorld, ripple = vec3(mx_noise_float(vec3(wp.x.mul(260), wp.z.mul(260), shake)), 0, mx_noise_float(vec3(wp.x.mul(210), wp.z.mul(210), shake.add(9)))).mul(0.42)
  const back = view.negate().reflect(vec3(0, 1, 0).add(ripple).normalize()), toMoon: any = moonAt.sub(positionWorld).normalize()
  const near: any = back.dot(toMoon).clamp(0, 1)
  water.emissiveNode = vec3(0.62, 0.76, 1).mul(near.pow(150).mul(2.8).add(near.pow(9).mul(0.035))).mul(flat).mul(normalWorld.y.smoothstep(0.6, 0.95))
  const inside = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5, color: '#e6ebea' })
  const lampOn = uniform(0), lampAt = uniform(new THREE.Vector3())
  // a white box with a lamp in it lights itself many times over
  const away: any = positionWorld.sub(lampAt)
  inside.emissiveNode = vec3(1, 0.78, 0.5).mul(float(0.08).div(away.dot(away).add(0.22))).mul(lampOn)
  const bulb = new THREE.MeshBasicNodeMaterial()
  bulb.colorNode = mix(vec3(0.03), vec3(1, 0.84, 0.58).mul(2.6), lampOn)
  // what the glass does to the moon on the wood
  const spill = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const q: any = uv().sub(0.5)
  const curve = smoothstep(0.05, 0.0, q.x.mul(q.x).mul(2.2).add(q.y).add(0.16).abs()).add(smoothstep(0.03, 0, q.x.mul(q.x).mul(-3).add(q.y).sub(0.12).abs()).mul(0.6)).add(smoothstep(0.17, 0, q.length()).mul(0.35))
  const level = uniform(1)
  spill.colorNode = vec3(0.55, 0.68, 0.95).mul(curve).mul(mx_noise_float(q.mul(22)).mul(0.4).add(0.8)).mul(smoothstep(0.5, 0.25, q.length())).mul(level).mul(0.32)
  return { tiles, unit, top, enamel, chrome, floor, seal, wall, jam, cocoa, shell, glass, water, moonAt, shake, flat, inside, bulb, lampOn, lampAt, spill, level }
})

export interface KitchenAt { x: number; z: number; doorZ: number; trim: THREE.Material; outside: (x: number, y: number, z: number) => void
  /** One more place to stand, once there is a reason to go there. */
  more: (x: number, z: number, yaw: number) => void }

export async function kitchen(group: THREE.Group, o: KitchenAt) {
  const m = await stuff()
  const y = yard()
  const { x: X, z: Z } = o
  const x0 = X + 0.13, x1 = X + 3.35, z1 = Z + 3.1, top = 2.42
  const win = { x: X + 1.62, w: 1.04, y0: 1.12, y1: 2.12 }
  // shell
  const back = (a: number, b: number, c: number, d: number, mat = m.wall) => y.add(mat, quad(b - a, d - c, { at: [(a + b) / 2, (c + d) / 2, Z], }))
  const L = win.x - win.w / 2, R = win.x + win.w / 2
  back(x0 - 0.2, L, 1.5, top); back(R, x1, 1.5, top); back(L, R, win.y1, top)
  back(x0 - 0.2, L, 0, 1.5, m.tiles); back(R, x1, 0, 1.5, m.tiles); back(L, R, 0, win.y0, m.tiles)
  y.add(m.wall, quad(z1 - Z, top, { at: [x1, top / 2, (Z + z1) / 2], rot: [0, -Math.PI / 2, 0] }), quad(x1 - x0, top, { at: [(x0 + x1) / 2, top / 2, z1], rot: [0, Math.PI, 0] }), quad(x1 - x0 + 0.3, z1 - Z, { at: [(x0 + x1) / 2, top, (Z + z1) / 2], rot: [Math.PI / 2, 0, 0] }))
  const d0 = o.doorZ - 0.43, d1 = o.doorZ + 0.43
  y.add(m.wall, quad(d0 - Z, top, { at: [x0, top / 2, (Z + d0) / 2], rot: [0, Math.PI / 2, 0] }), quad(z1 - d1, top, { at: [x0, top / 2, (d1 + z1) / 2], rot: [0, Math.PI / 2, 0] }), quad(d1 - d0, top - 2.04, { at: [x0, (top + 2.04) / 2, o.doorZ], rot: [0, Math.PI / 2, 0] }))
  y.add(m.floor, quad(x1 - X + 0.02, z1 - Z, { at: [(X + x1) / 2 + 0.01, 0.001, (Z + z1) / 2], rot: [-Math.PI / 2, 0, 0], still: true }))
  y.add(o.trim, slab(0.05, 0.02, 0.86, { at: [X + 0.03, 0.006, o.doorZ], r: 0.005 }))

  // counter: doors with frames, a worktop with a softened edge, a sink under the window
  const run0 = X + 0.62, run1 = X + 2.62
  y.add(m.unit, slab(run1 - run0, 0.78, 0.54, { at: [(run0 + run1) / 2, 0.49, Z + 0.28], r: 0.003 }), slab(run1 - run0, 0.1, 0.48, { at: [(run0 + run1) / 2, 0.05, Z + 0.25], tone: 0.5 }))
  const n = 4
  for (let i = 0; i < n; i++) {
    const w = (run1 - run0) / n, cx = run0 + (i + 0.5) * w
    y.add(m.unit, slab(w - 0.008, 0.7, 0.018, { at: [cx, 0.5, Z + 0.559], r: 0.004 }))
    for (const s of [-1, 1]) y.add(m.unit, slab(0.055, 0.7, 0.012, { at: [cx + s * (w / 2 - 0.0315), 0.5, Z + 0.572], r: 0.003, grain: 'y' }), slab(w - 0.12, 0.055, 0.012, { at: [cx, 0.5 + s * 0.3225, Z + 0.572], r: 0.003 }))
    y.add(m.chrome, sweep(circle(0.0045, 8), [v(cx + 0.045, 0.79, Z + 0.578), v(cx + 0.045, 0.79, Z + 0.6), v(cx - 0.045, 0.79, Z + 0.6), v(cx - 0.045, 0.79, Z + 0.578)]))
  }
  const sink = { x0: win.x - 0.02, x1: win.x + 0.44, z0: Z + 0.13, z1: Z + 0.5 }
  const slabTop = (a: number, b: number, c: number, d: number) => y.add(m.top, slab(b - a, 0.036, d - c, { at: [(a + b) / 2, 0.9, (c + d) / 2], r: 0.006, tone: 1 }))
  slabTop(run0 - 0.02, sink.x0, Z, Z + 0.61); slabTop(sink.x1, run1 + 0.02, Z, Z + 0.61); slabTop(sink.x0 - 0.004, sink.x1 + 0.004, Z, sink.z0); slabTop(sink.x0 - 0.004, sink.x1 + 0.004, sink.z1, Z + 0.61)
  const sw = sink.x1 - sink.x0, sd = sink.z1 - sink.z0, sx = (sink.x0 + sink.x1) / 2, sz = (sink.z0 + sink.z1) / 2
  y.add(m.chrome, slab(sw, 0.006, sd, { at: [sx, 0.745, sz], tone: 0.4 }), slab(sw + 0.03, 0.005, 0.02, { at: [sx, 0.9195, sink.z0 - 0.004] }), slab(sw + 0.03, 0.005, 0.02, { at: [sx, 0.9195, sink.z1 + 0.004] }), slab(0.02, 0.005, sd + 0.03, { at: [sink.x0 - 0.004, 0.9195, sz] }), slab(0.02, 0.005, sd + 0.03, { at: [sink.x1 + 0.004, 0.9195, sz] }))
  for (const s of [-1, 1]) y.add(m.chrome, slab(sw, 0.17, 0.004, { at: [sx, 0.83, sz + (s * sd) / 2] }), slab(0.004, 0.17, sd, { at: [sx + (s * sw) / 2, 0.83, sz] }))
  const neck = Array.from({ length: 13 }, (_, i) => { const a = Math.min(1, i / 5), b = Math.max(0, (i - 5) / 7) * Math.PI; return v(sx, 0.92 + a * 0.2 + Math.sin(b) * 0.075, Z + 0.075 + (1 - Math.cos(b)) * 0.075) })
  y.add(m.chrome, sweep(circle(0.0105, 14), neck), tube(0.024, 0.04, { at: [sx, 0.935, Z + 0.075] }), sweep(circle(0.007, 10), [v(sx + 0.02, 0.965, Z + 0.075), v(sx + 0.085, 0.985, Z + 0.085)]))

  // window
  const bar = (w: number, h: number, d: number, x: number, yy: number, z = Z - 0.05) => y.add(o.trim, slab(w, h, d, { at: [x, yy, z], r: 0.004, grain: h > w ? 'y' : 'x' }))
  const wy = (win.y0 + win.y1) / 2, wh = win.y1 - win.y0
  for (const s of [-1, 1]) { bar(0.07, wh + 0.14, 0.028, win.x + s * (win.w / 2 + 0.028), wy, Z + 0.012); bar(0.045, wh, 0.05, win.x + s * (win.w / 2 - 0.02), wy); bar(0.02, wh, 0.13, win.x + s * (win.w / 2 + 0.006), wy, Z - 0.06) }
  bar(win.w + 0.16, 0.08, 0.03, win.x, win.y1 + 0.035, Z + 0.013); bar(win.w + 0.18, 0.028, 0.2, win.x, win.y0 - 0.012, Z + 0.035)
  bar(win.w, 0.045, 0.05, win.x, win.y0 + 0.024); bar(win.w, 0.045, 0.05, win.x, win.y1 - 0.02); bar(0.034, wh, 0.045, win.x, wy); bar(win.w, 0.02, 0.03, win.x, win.y0 + wh * 0.62)
  // a short curtain across the top
  { const g = quad(win.w + 0.3, 0.3, { cuts2: [70, 6] }); const a = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { const h = 0.5 - a.getY(i) / 0.3; a.setZ(i, Math.sin(a.getX(i) * 58) * 0.012 * (0.5 + h) + Math.sin(a.getX(i) * 23) * 0.008); a.setY(i, a.getY(i) - Math.sin(a.getX(i) * 58) * 0.003 * h) } g.computeVertexNormals(); g.translate(win.x, win.y1 - 0.06, Z + 0.075); y.add(m.enamel, g) }

  o.outside(X + 1.16, 2.62, Z - 3)

  // fridge: a heavy old one, its door on a real hinge
  const F = { x: X + 2.98, z: Z + 1.02, w: 0.64, h: 1.52, d: 0.6 }
  const fx = F.x - F.d / 2
  y.add(m.enamel, slab(F.d - 0.02, 0.05, F.w, { at: [F.x + 0.01, F.h - 0.025 + 0.08, F.z], r: 0.022 }), slab(F.d - 0.02, 0.06, F.w, { at: [F.x + 0.01, 0.11, F.z], r: 0.01 }), slab(0.05, F.h, F.w, { at: [F.x + F.d / 2 - 0.02, F.h / 2 + 0.08, F.z], r: 0.02 }))
  for (const s of [-1, 1]) y.add(m.enamel, slab(F.d - 0.02, F.h, 0.045, { at: [F.x + 0.01, F.h / 2 + 0.08, F.z + s * (F.w / 2 - 0.0225)], r: 0.02 }))
  y.add(m.seal, slab(F.d - 0.04, 0.08, F.w - 0.06, { at: [F.x, 0.04, F.z], tone: 0.5 }))
  const iw = F.w - 0.09
  y.add(m.inside, quad(iw, F.h - 0.1, { at: [F.x + F.d / 2 - 0.05, F.h / 2 + 0.08, F.z], rot: [0, -Math.PI / 2, 0] }), quad(0.5, F.h - 0.1, { at: [F.x, F.h / 2 + 0.08, F.z - iw / 2 + 0.003] }), quad(0.5, F.h - 0.1, { at: [F.x, F.h / 2 + 0.08, F.z + iw / 2 - 0.003], rot: [0, Math.PI, 0] }), quad(0.5, iw, { at: [F.x, 0.142, F.z], rot: [-Math.PI / 2, 0, 0] }), quad(0.5, iw, { at: [F.x, F.h + 0.028, F.z], rot: [Math.PI / 2, 0, 0] }))
  const shelf = [0.46, 0.76, 1.06, 1.33]
  for (const h of shelf) { y.add(m.chrome, sweep(circle(0.004, 6), [v(fx + 0.05, h, F.z - iw / 2), v(fx + 0.05, h, F.z + iw / 2)])); for (let k = 0; k <= 9; k++) y.add(m.chrome, slab(0.5, 0.003, 0.003, { at: [F.x, h, F.z - iw / 2 + 0.03 + (k * (iw - 0.06)) / 9], r: 0.001 })) }
  const lamp = v(F.x + 0.12, F.h - 0.02, F.z)
  m.lampAt.value.copy(lamp)
  m.moonAt.value.set(X + 1.38, 2.62, Z - 3)
  y.add(m.bulb, lathe([[0, 0], [0.018, 0.004], [0.022, 0.016], [0.014, 0.032], [0.012, 0.045]], { at: [lamp.x, lamp.y, lamp.z], seg: 16 }))
  // leftovers
  const milk: [number, number][] = [[0, 0], [0.038, 0], [0.041, 0.006], [0.041, 0.13], [0.034, 0.165], [0.02, 0.195], [0.018, 0.225], [0.021, 0.232], [0, 0.232]]
  y.add(m.enamel, lathe(milk, { at: [F.x - 0.1, shelf[2], F.z + 0.02], seg: 26, tone: 1.05 }), lathe(milk, { at: [F.x + 0.02, shelf[2], F.z - 0.01], seg: 26, tone: 1.05 }))
  for (const [x, z] of [[F.x - 0.1, F.z + 0.02], [F.x + 0.02, F.z - 0.01]]) y.add(m.unit, tube(0.0215, 0.014, { at: [x, shelf[2] + 0.231, z], seg: 20, tone: 0.8 }))
  y.add(m.enamel, lathe([[0, 0.055], [0.1, 0.055], [0.105, 0.05], [0.07, 0.006], [0.05, 0], [0, 0]].reverse() as [number, number][], { at: [F.x - 0.06, shelf[3], F.z - 0.14], seg: 30 }))
  // half a cake, and a fork. Somebody knew you would come down.
  {
    const c = v(F.x - 0.09, shelf[1] + 0.004, F.z + 0.075), wedge = (h0: number, h1: number, r: number, mat: THREE.Material, tone = 1) => {
      const s = new THREE.Shape(), n = 16, a0 = 0.5, a1 = 0.5 + 3.6
      s.moveTo(0, 0); for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; s.lineTo(Math.cos(a) * r, Math.sin(a) * r) } s.closePath()
      const g = new THREE.ExtrudeGeometry(s, { depth: h1 - h0, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0022, bevelSegments: 2, curveSegments: 3 }).rotateX(-Math.PI / 2)
      y.add(mat, dress(g, { at: [c.x, c.y + h0, c.z], tone }))
    }
    y.add(m.enamel, lathe([[0, 0], [0.05, 0], [0.056, 0.003], [0.108, 0.012], [0.11, 0.0145], [0.104, 0.0145], [0.054, 0.007], [0, 0.007]], { at: [c.x, c.y, c.z], seg: 40, tone: 1.05 }))
    wedge(0.009, 0.026, 0.08, m.cocoa); wedge(0.0285, 0.033, 0.0815, m.enamel, 1.1); wedge(0.0355, 0.053, 0.08, m.cocoa, 0.9); wedge(0.0555, 0.0605, 0.083, m.enamel, 1.15)
    for (let i = 0; i < 6; i++) { const a = 0.85 + i * 0.58; y.add(m.jam, dress(new THREE.SphereGeometry(0.0078, 14, 10), { at: [c.x + Math.cos(a) * 0.062, c.y + 0.0705, c.z - Math.sin(a) * 0.062], tone: 0.8 + (i % 3) * 0.15 })) }
    y.add(m.chrome, slab(0.005, 0.0022, 0.15, { at: [c.x - 0.075, c.y + 0.0165, c.z + 0.02], rot: [0.03, 0.5, 0], r: 0.001 }))
  }
  // jam, and something in a box
  for (const [x, z, k] of [[-0.12, 0.17, 1], [0.0, 0.2, 0.9]]) y.add(k === 1 ? m.jam : m.shell, lathe([[0, 0], [0.032, 0], [0.036, 0.006], [0.036, 0.07], [0.03, 0.082], [0.03, 0.086], [0, 0.086]].map(([a, b]) => [a, b * k] as [number, number]), { at: [F.x + x, shelf[2] + 0.004, F.z + z], seg: 24, tone: 0.75 })), y.add(m.unit, tube(0.033, 0.016, { at: [F.x + x, shelf[2] + 0.004 + 0.092 * k, F.z + z], seg: 24, tone: 0.9 }))
  y.add(m.unit, slab(0.17, 0.07, 0.12, { at: [F.x - 0.04, shelf[0] + 0.038, F.z - 0.13], r: 0.012, tone: 0.95 }), slab(0.176, 0.014, 0.126, { at: [F.x - 0.04, shelf[0] + 0.078, F.z - 0.13], r: 0.006, tone: 1.2 }))
  y.build(group)

  const door = new THREE.Group()
  door.position.set(fx + 0.008, 0, F.z - F.w / 2 + 0.012)
  const dy = yard()
  dy.add(m.enamel, slab(0.062, F.h - 0.02, F.w - 0.004, { r: 0.026, at: [-0.035, F.h / 2 + 0.085, F.w / 2 - 0.012], grain: 'y', cuts: [1, 8, 6], warp: (p, h) => { if (p.x < 0) p.x -= (1 - (p.y / h.y) ** 2) * (1 - (p.z / h.z) ** 2) * 0.016 }, tone: 1 }))
  dy.add(m.seal, slab(0.012, F.h - 0.07, F.w - 0.06, { r: 0.004, at: [0, F.h / 2 + 0.085, F.w / 2 - 0.012], tone: 0.7 }))
  dy.add(m.inside, slab(0.012, F.h - 0.14, F.w - 0.13, { r: 0.005, at: [0.004, F.h / 2 + 0.085, F.w / 2 - 0.012] }), slab(0.07, 0.04, F.w - 0.15, { r: 0.006, at: [0.045, 0.62, F.w / 2 - 0.012] }), slab(0.07, 0.04, F.w - 0.15, { r: 0.006, at: [0.045, 1.05, F.w / 2 - 0.012] }))
  dy.add(m.chrome, sweep(circle(0.011, 12, 1, 0.8), [[-0.055, 1], [-0.078, 1], [-0.09, 1.004], [-0.099, 1.012], [-0.104, 1.023], [-0.106, 1.037], [-0.107, 1.125], [-0.106, 1.213], [-0.104, 1.227], [-0.099, 1.238], [-0.09, 1.246], [-0.078, 1.25], [-0.055, 1.25]].map(([a, b]) => v(a, b, F.w - 0.075))))
  // eggs in the door, and the bottle that is open
  for (let i = 0; i < 6; i++) dy.add(m.shell, lathe(Array.from({ length: 13 }, (_, k) => { const a = (k / 12) * Math.PI; return [Math.sin(a) * (0.0215 - 0.0028 * Math.cos(a + Math.PI)), 0.0285 - Math.cos(a) * 0.0285] as [number, number] }), { at: [0.05, 1.071, 0.09 + i * 0.062], rot: [0, i, (i % 3 - 1) * 0.06], seg: 18, tone: 0.86 + ((i * 0.37) % 1) * 0.3 }))
  dy.add(m.enamel, lathe(milk, { at: [0.052, 0.64, 0.15], seg: 26, tone: 1.05 })); dy.add(m.jam, tube(0.0215, 0.014, { at: [0.052, 0.871, 0.15], seg: 20 }))
  dy.build(door)
  group.add(door)

  // the glass
  const cup = new THREE.Group()
  const GH = 0.118
  const wall2 = new THREE.Mesh(new THREE.LatheGeometry(([[0, 0.012], [0.026, 0.012], [0.0275, 0.016], [0.0335, GH], [0.0345, GH + 0.0012], [0.0358, GH], [0.0302, 0.004], [0.028, 0], [0, 0]] as [number, number][]).map(([a, b]) => new THREE.Vector2(a, b)), 48), m.glass)
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.0325, 0.0272, 1, 40, 1), m.water)
  const body = fill.geometry.attributes.position as THREE.BufferAttribute, shine = fill.geometry.attributes.normal as THREE.BufferAttribute
  const round = Array.from({ length: body.count }, (_, i) => ({ x: body.getX(i), z: body.getZ(i), top: body.getY(i) > 0, lid: shine.getY(i) > 0.9 }))
  /** However the glass is held, the water lies flat. */
  const pour = (lv: number, tilt: number) => {
    const slope = Math.tan(Math.min(tilt, 1.25)), c = Math.cos(tilt), s = Math.sin(tilt)
    for (let i = 0; i < round.length; i++) {
      const q = round[i], h = q.top ? clamp(lv + (q.z / 0.0325) * 0.031 * slope, 0.0008, GH - 0.016) : 0, k = Math.hypot(q.x, q.z) < 1e-6 ? 0 : (0.0272 + 0.0053 * (h / (GH - 0.012))) / (q.top ? 0.0325 : 0.0272)
      body.setXYZ(i, q.x * k, h, q.z * k)
      if (q.lid) shine.setXYZ(i, 0, c, -s)
    }
    body.needsUpdate = shine.needsUpdate = true
  }
  wall2.renderOrder = 3; fill.renderOrder = 2
  cup.add(wall2, fill)
  const home = v(win.x - 0.26, 0.9185, Z + 0.33)
  cup.position.copy(home)
  group.add(cup)
  const caustic = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.22), m.spill)
  caustic.rotation.x = -Math.PI / 2
  caustic.position.set(home.x + 0.02, 0.9196, home.z + 0.13)
  group.add(caustic)
  const put = async (id: string, x: number, yy: number, z: number, ry = 0, s = 1) => { const g = await model(id); g.position.set(x, yy, z); g.rotation.y = ry; g.scale.setScalar(s); g.traverse((c) => { c.userData.own = false }); group.add(g) }
  await Promise.all([
    put('vintage_electric_kettle', X + 0.92, 0.918, Z + 0.24, 0.7, 0.9), put('wooden_cutting_board', X + 2.42, 0.918, Z + 0.3, 0.2, 0.7), put('lemon', X + 2.36, 0.945, Z + 0.33, 1, 0.8), put('lemon', F.x - 0.08, shelf[0] + 0.004, F.z + 0.14, 2),
    put('potted_plant_04', win.x + 0.4, win.y0 + 0.004, Z + 0.06, 2.2, 0.6), put('wall_clock', x1 - 0.03, 1.95, Z + 2.2, -Math.PI / 2, 0.8).catch(() => {}), put('painted_wooden_chair_01', X + 1.9, 0, Z + 2.5, 2.5),
  ])

  // --- what a press does once you are standing there
  const state = { step: 0, holding: false, drunk: 0, lift: 0, level: 0.86, open: 0 }
  const swing = spring(0, 0.62, 0.12)
  const raise = spring(0, 0.85, 0.02)
  const tip = spring(0, 1.1, 0)
  const target = new THREE.Vector3(), turnQ = new THREE.Quaternion(), turnQ2 = new THREE.Quaternion(), e = new THREE.Euler(), off = new THREE.Vector3(), at = new THREE.Vector3(), handle = new THREE.Vector3(), nrm = new THREE.Vector3(-1, 0, 0), fwd = new THREE.Vector3(1, 0, 0.1).normalize()
  const UP = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), side = new THREE.Vector3(), along = new THREE.Vector3(), face = new THREE.Vector3(), across = new THREE.Vector3(), basis = new THREE.Matrix4()
  let gulpIn = 0, took = false, reached = 0, pulled = 0, rested = 0
  const act: Act = {
    press(noise) {
      if (state.step === 0) { state.step = 1; state.holding = true; return true }
      if (state.step === 1) { state.holding = true; return true }
      if (state.step === 2) { state.step = 3; pulled = 0; return true }
      if (state.step === 3 && swing.value > 0.7) { state.step = 4; void noise; return true }
      return state.step !== 5
    },
    release() { state.holding = false },
    get over() { return state.step === 5 },
    get gaze() { return state.step >= 2 && state.step < 5 && rested < 9 ? target.set(F.x - 0.1, 0.98, F.z) : state.step === 1 && raise.value > 0.45 ? target.set(X + 1.3, 1.86, Z - 3) : target.set(home.x + 0.12, 1.02, home.z - 0.05) },
    frame(dt, t, g: Grip, noise, eye, heading, rig) {
      // --- the glass
      // a tap is one mouthful, holding on is the rest of the glass
      const thirsty = state.holding || state.drunk === 0
      const want = state.step === 1 && thirsty ? 1 : 0
      // the fingers are round it before it leaves the wood
      if (state.step === 1) reached += dt
      raise.target = reached > 0.42 ? want : 0
      raise.step(dt)
      if (!took && reached > 0.36) { took = true; noise.one(noise.once.glass, { gain: 0.05, at: home, near: 0.6, room: 0.4, lowpass: 5000 }) }
      const near = smooth(raise.value, 0.72, 0.96)
      tip.target = near * (0.62 + (1 - state.level) * 0.5)
      tip.step(dt)
      if (near > 0.8 && thirsty && state.level > 0.04) {
        gulpIn -= dt
        state.level = Math.max(0.03, state.level - dt * 0.105)
        if (gulpIn <= 0) { gulpIn = 0.62 + Math.sin(t * 3) * 0.05; noise.one(noise.once[['gulp1', 'gulp2', 'gulp3'][Math.floor(t * 7) % 3]], { gain: 0.42, room: 0.03, spread: 0.06 }); state.drunk += 1 }
      } else gulpIn = Math.min(gulpIn, 0.25)
      if (state.step === 1 && state.drunk >= 1 && !state.holding && raise.value < 0.03) { state.step = 2; o.more(X + 1.97, Z + 1.24, -Math.PI / 2); audio.pick('glass-set', { gain: 0.2, at: home, near: 0.6, room: 0.5, lowpass: 5200 }) }
      const k = smooth(raise.value, 0, 1)
      off.set(eye.x, eye.y - 0.098, eye.z).addScaledVector(heading, 0.092 - tip.value * 0.012)
      at.copy(home).lerp(off, k)
      at.y += Math.sin(Math.PI * k) * 0.02
      e.set(tip.value, Math.atan2(-heading.x, -heading.z) * k, 0, 'YXZ')
      cup.position.copy(at)
      cup.rotation.copy(e)
      // the mouth is at the rim, so it turns about the rim
      if (k > 0.5) { off.set(0, GH, 0.034).applyEuler(e); cup.position.sub(off.sub(at.set(0, GH * 0.62, 0.02)).multiplyScalar(near)) }
      const lv = state.level * (GH - 0.02)
      fill.position.y = 0.0125
      if (state.step < 3) pour(Math.max(0.004, lv), tip.value)
      m.shake.value = t * 1.7
      m.flat.value = 0.25 + 0.75 * k
      m.level.value = (1 - smooth(raise.value, 0, 0.12)) * (0.35 + state.level * 0.75)

      // --- the hand, wherever it is wanted
      let busy = false
      if (state.step === 1 || (state.step === 2 && raise.value > 0.01)) {
        busy = true
        // palm to the side, thumb up, the glass between them
        // and as it comes up the wrist drops away under it, out of sight
        axis.set(0, 1, 0).applyEuler(cup.rotation)
        side.crossVectors(heading, UP).normalize()
        along.copy(heading).multiplyScalar(THREE.MathUtils.lerp(0.94, 0.5, k)).addScaledVector(side, THREE.MathUtils.lerp(-0.35, -0.5, k)).addScaledVector(UP, THREE.MathUtils.lerp(0.06, 0.62, k))
        along.addScaledVector(axis, -along.dot(axis)).normalize()
        face.crossVectors(along, axis).normalize()
        if (face.dot(side) > 0) face.negate()
        turnQ.setFromRotationMatrix(basis.makeBasis(across.crossVectors(face.negate(), along.negate()), face, along))
        off.set(0.012, -0.057, -0.077).applyQuaternion(turnQ)
        target.set(0, GH * 0.2, 0).applyEuler(cup.rotation).add(cup.position).sub(off)
        g.take(target, turnQ, 'glass', THREE.MathUtils.lerp(0.075, 0.012, smooth(reached, 0.2, 0.5)))
      } else if (state.step === 3 && pulled < 0.92) {
        busy = true
        pulled += dt
        door.updateMatrixWorld()
        handle.set(-0.117, 1.13, F.w - 0.042).applyMatrix4(door.matrixWorld)
        turnQ2.setFromAxisAngle(at.set(0, 1, 0), 0)
        if (pulled > 0.5 && state.open === 0) { state.open = 1; noise.one(noise.once.slap, { gain: 0.16, at: handle, near: 0.7, lowpass: 900, room: 0.4 }); noise.one(noise.once.glass, { gain: 0.12, at: handle, near: 0.7, room: 0.5, delay: 0.12 }); noise.fridge(true) }
        nrm.set(-1, 0, 0).applyAxisAngle(at.set(0, 1, 0), door.rotation.y)
        fwd.set(0.2, 0.15, -1).normalize()
        g.hold(handle, nrm, fwd, pulled > 0.45 ? 0.02 : 0.08)
      }
      if (!busy) g.take(null, null, 'rest', 0)

      // --- the fridge
      swing.target = state.step === 3 && state.open ? 1 : 0
      if (state.step === 4) { swing.hz = 0.85 }
      const was = swing.value
      swing.step(dt)
      if (swing.value < 0) { swing.value = 0; swing.velocity = Math.abs(swing.velocity) * 0.12 }
      door.rotation.y = -swing.value * 1.72
      if (state.step === 4 && was > 0.012 && swing.value <= 0.012) { noise.one(noise.once.slap, { gain: 0.3, at: handle, near: 0.8, lowpass: 520, rate: 0.7, room: 0.5 }); noise.one(noise.once.glass, { gain: 0.1, at: handle, near: 0.8, room: 0.5, delay: 0.02 }); noise.fridge(false); state.step = 5 }
      if (state.step === 3) rested += dt
      const on = smooth(swing.value, 0.015, 0.06)
      const spread = clamp(swing.value * 1.3)
      m.lampOn.value = on
      rig.second.intensity = rig.second.userData.base * on * (0.25 + 0.75 * spread)
      // a lit white box at close range is more than the screen-space bounce can work out without sparkling
      rig.gi.value = rig.still * (1 - 0.9 * on)
      rig.fill[2].intensity = damp(rig.fill[2].intensity, 0.6 * on * spread, 9, dt)
    },
  }
  return {
    act,
    window: v(win.x, wy, Z),
    fridge: v(F.x - 0.2, 0.7, F.z),
    /** The lamps move in here once the stairs are behind you. */
    light(rig: Rig) {
      const w = v(win.x, wy, Z)
      aim(rig.key, w.clone().add(v(-1.9, 6.6, -10.4)), w, { color: '#bccff6', lux: 11, angle: 0.085, soft: 0.05, near: 8, far: 20, blur: 2 })
      aim(rig.second, v(F.x + 0.08, 1.42, F.z), v(F.x - 1.3, 0.7, F.z + 0.05), { color: '#ffd69c', lux: 0.65, angle: 1.3, soft: 0.5, near: 0.1, far: 6, blur: 4 })
      glow(rig.fill[0], v(win.x, 1.15, Z + 0.55), '#8aa6df', 0.42, 4.5)
      glow(rig.fill[1], v(win.x, wy, Z + 0.45), '#7f9cd8', 0.32, 6)
      glow(rig.fill[2], v(F.x - 0.75, 0.9, F.z + 0.1), '#ffdba6', 0, 5, 0.5)
      rig.second.intensity = 0
      rig.side.intensity = 0
    },
  }
}
