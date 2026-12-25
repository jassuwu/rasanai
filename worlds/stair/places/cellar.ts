// Down for a jar of something. The kitchen light is behind you, so the darkest thing on the stairs is you.
import * as THREE from 'three/webgpu'
import { floor as down, hash, mix, mx_fractal_noise_float, mx_noise_float, normalView, positionLocal, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { drift, random, smooth } from '@core/feel'
import type { Hold } from '../body.ts'
import { circle, coat, lathe, quad, slab, sweep, tube, yard } from '../kit.ts'
import { aim, glow, once, toss, v, type Place, type Rail } from '../place.ts'

const H = 0.202
const D = 0.236
const W = 0.86
const fire = uniform(1)

export const stuff = once(async () => {
  const [plank, beam, brick, lime, floor, iron, pole, copper] = await Promise.all([
    coat('oak_veneer_01', { tint: '#6d5d4c', rough: 1, normal: 1.6, scale: 1.1, age: 0.9, turn: true }),
    coat('oak_veneer_01', { tint: '#4b3d31', rough: 1, normal: 1.8, scale: 0.7, age: 0.9, turn: true }),
    coat('red_brick_03', { tint: '#b9a79a', normal: 1.5, age: 0.8 }),
    coat('white_rough_plaster', { tint: '#b7ab98', normal: 1.4, scale: 0.7, age: 0.8 }),
    coat('concrete_floor_02', { tint: '#8d8272', rough: 0.9, normal: 1.4, age: 0.9 }),
    coat('rust_coarse_01', { tint: '#6b5f58', rough: 0.9, scale: 2, age: 0.5 }),
    coat('oak_veneer_01', { tint: '#86684c', rough: 0.55, normal: 0.8, turn: true, age: 0.4 }),
    coat('blue_metal_plate', { tint: '#b8734a', rough: 0.7, normal: 0.3, age: 0.7 }),
  ])
  copper.metalness = 0.85
  const jar = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, metalness: 0 })
  // plum, apricot, gooseberry: each jar its own, with the light standing in it
  const which: any = hash(down((positionLocal as any).x.mul(6.3)).add(down((positionLocal as any).y.mul(2.17)).mul(17)))
  const fruit = mix(mix(vec3(0.42, 0.045, 0.03), vec3(0.72, 0.3, 0.03), smoothstep(0.3, 0.34, which)), vec3(0.3, 0.34, 0.05), smoothstep(0.72, 0.76, which)).mul(mx_noise_float((positionLocal as any).mul(38)).mul(0.3).add(0.8))
  jar.colorNode = fruit
  // thin glass in front of a bulb: bright through the middle, dark where the wall of it curves away
  const facing: any = normalView.z.clamp(0, 1)
  jar.emissiveNode = fruit.mul(facing.pow(2.2)).mul(0.2)
  const lit = new THREE.MeshBasicNodeMaterial()
  lit.colorNode = vec3(1, 0.72, 0.36).mul(7)
  const lid = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.35, metalness: 0.8, color: '#8f8a80' })
  const grate = new THREE.MeshBasicNodeMaterial()
  const u: any = uv()
  grate.colorNode = mix(vec3(0.7, 0.12, 0.015), vec3(1, 0.55, 0.12), mx_fractal_noise_float(vec3(u.mul(vec2(5, 4)), fire.mul(3)), 3).mul(0.7).add(0.5)).mul(fire).mul(1.7)
  return { plank, beam, brick, lime, floor, iron, pole, copper, jar, lid, grate, lit }
})

export async function cellar(seed: number, trick: Place['trick'] = 'extra'): Promise<Place> {
  const r = random(seed * 7 + 5)
  const m = await stuff()
  const group = new THREE.Group()
  const y = yard()
  const n = r.int(11, 14)
  const YT = n * H
  const zF = -(n - 1) * D
  const gone = trick === 'extra' ? n - r.int(3, 4) : -1
  const x0 = -W / 2 - 0.06, xR = 4.3, zB = zF - 2.9, low = 2.36
  const holds: Hold[] = []
  const add = (yy: number, z: number, o: Partial<Hold> = {}) => holds.push({ x: 0, y: yy, z, yaw: 0, mat: 'plank', creak: r.range(0.35, 1), half: 0.32, ...o })
  add(YT, 0.6, { mat: 'wood', creak: 0.2 }); add(YT, 0.1, { mat: 'wood', creak: 0.3 })
  let at = -1
  for (let i = 1; i < n; i++) {
    const yy = YT - i * H, z = -(i - 0.5) * D - 0.015
    if (i === gone) continue
    // one board has been missing for years. In your own shadow it looks like all the others.
    if (i === gone + 1) { at = holds.length; add(yy, z + 0.045, { belief: yy + H }) } else add(yy, z)
  }
  add(0, zF - 0.2, { mat: 'concrete', creak: 0 })
  if (trick === 'early') { at = holds.length; add(0, zF - 0.5, { mat: 'concrete', creak: 0, belief: -H }) }
  for (let i = 1; i < 6; i++) add(0, zF - 0.3 - i * 0.5, { mat: 'concrete', creak: 0, x: i * 0.05, yaw: -0.05 * i })

  for (let i = 1; i < n; i++) {
    if (i === gone) continue
    const q = r() * 60
    y.add(m.plank, slab(W + 0.05, 0.036, D + 0.03, { r: 0.006, at: [0, YT - i * H - 0.018, -(i - 0.5) * D - 0.012], rot: [(r() - 0.5) * 0.02, (r() - 0.5) * 0.012, (r() - 0.5) * 0.016], cuts: [18, 1, 5], tone: r.range(0.68, 1.2), warp: (p, h) => {
      if (p.y > 0) p.y -= Math.exp(-((p.x / 0.2) ** 2)) * 0.007 * (0.6 - (p.z / h.z) * 0.4)
      if (p.z < -h.z + 0.012) p.z += Math.max(0, Math.sin(p.x * 31 + q) * Math.sin(p.x * 11 - q) - 0.35) * 0.02
    } }))
  }
  // two bare holes and a line of dust where it was
  const stringAt = (x: number) => { const g = slab(Math.hypot(YT, zF) + 0.2, 0.26, 0.045, { r: 0.005, tone: 0.9 }); g.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(-YT, -zF))); g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)); g.translate(x, YT / 2 - 0.05, zF / 2 + 0.02); y.add(m.beam, g) }
  stringAt(-W / 2 - 0.03); stringAt(W / 2 + 0.03)

  // --- the hole you come through
  y.add(m.plank, slab(2.4, 0.04, 1.8, { at: [0, YT - 0.02, 0.9], r: 0.004, grain: 'z' }))
  const wall = (w: number, h: number, at3: [number, number, number], ry: number, mat = m.brick) => y.add(mat, quad(w, h, { at: at3, rot: [0, ry, 0] }))
  const back = zB
  wall(3 - back, YT + 3, [x0, (YT + 3) / 2 - 0.05, (3 + back) / 2], Math.PI / 2, m.brick)
  wall(1.15, YT + 0.8 - low + 1.6, [W / 2 + 0.11, low + (YT + 2.4 - low) / 2, 0.58 - 1.1], -Math.PI / 2, m.lime)
  y.add(m.lime, slab(0.16, YT + 2.4 - low, 1.7, { r: 0.012, at: [W / 2 + 0.2, low + (YT + 2.4 - low) / 2, -0.7] }))
  wall(xR - x0, low + 0.4, [(xR + x0) / 2, low / 2, back], 0); wall(4 - back, low + 0.4, [xR, low / 2, (back + 1) / 2], -Math.PI / 2)
  wall(xR - W / 2 - 0.1, low + 0.4, [(xR + W / 2 + 0.1) / 2, low / 2, 0.15], Math.PI, m.lime)
  y.add(m.floor, slab(xR - x0 + 0.4, 0.1, 0.6 - back, { at: [(xR + x0) / 2, -0.05, (back + 0.5) / 2], cuts: [40, 1, 40], warp: (p) => { if (p.y > 0) p.y += Math.sin(p.x * 3.1) * Math.sin(p.z * 2.7) * 0.006 } }))
  y.add(m.lime, slab(1.2, 0.05, YT + 1, { at: [0, 0, 0], r: 0.002 }).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.atan2(YT, -zF) * 0.92).setPosition(0, YT + 1.02, zF / 2 - 0.1)))
  // joists and the boards above them
  y.add(m.plank, slab(xR - 0.5, 0.03, 0.4 - back, { at: [(xR + W / 2 + 0.3) / 2, low + 0.17, (back + 0.2) / 2], grain: 'z' }), slab(W + 0.6, 0.03, zF + 0.2 - back, { at: [0, low + 0.17, (zF + 0.2 + back) / 2], grain: 'z' }))
  for (let z = -0.25; z > back; z -= 0.42) { const inside = z > zF + 0.12; const a = inside ? W / 2 + 0.28 : x0; y.add(m.beam, slab(xR - a, 0.16, 0.065, { r: 0.007, at: [(xR + a) / 2, low + 0.08, z], tone: r.range(0.75, 1.1), rot: [0, (r() - 0.5) * 0.01, 0] })) }
  y.add(m.beam, slab(0.12, low, 0.12, { r: 0.01, at: [1.75, low / 2, zF * 0.62], grain: 'y' }), slab(0.13, 0.13, 3.4, { r: 0.01, at: [1.75, low - 0.03, zF * 0.62], grain: 'z' }))

  // rail: a pole somebody planed once, on two posts
  const rh = 0.9, xr = W / 2 + 0.04
  const railPts = [v(xr, YT + rh - 0.0, 0.0), v(xr, rh + H * 0.6, zF + 0.0), v(xr, rh + H * 0.6 - 0.06, zF - 0.07)]
  y.add(m.pole, sweep(circle(0.023, 14, 1, 0.94), Array.from({ length: 17 }, (_, i) => railPts[0].clone().lerp(railPts[1], i / 16).add(v(Math.sin(i * 1.3) * 0.004, Math.sin(i * 0.9 + 1) * 0.005, 0)))))
  for (const k of [0.34, 0.97]) { const p = railPts[0].clone().lerp(railPts[1], k); y.add(m.beam, slab(0.055, rh + 0.02, 0.055, { r: 0.005, at: [xr, p.y - rh / 2 - 0.02, p.z], grain: 'y' })) }
  const rails: Rail[] = [{ points: railPts, mat: 'wood', radius: 0.023 }]

  // shelves of jars
  const sh = { x: 1.12, z: back + 0.24 }
  for (let k = 0; k < 4; k++) {
    const h = 0.32 + k * 0.46
    y.add(m.plank, slab(2.3, 0.028, 0.34, { r: 0.004, at: [sh.x, h, sh.z], rot: [0, 0, (r() - 0.5) * 0.012], tone: 0.8 }))
    for (let x = sh.x - 1.05; x < sh.x + 1.05; x += r.range(0.115, 0.2)) {
      if (r() < 0.12) { x += 0.1; continue }
      const s = r.range(0.85, 1.2), z = sh.z + r.range(-0.05, 0.08)
      y.add(m.jar, lathe([[0, 0], [0.042, 0], [0.047, 0.008], [0.048, 0.1], [0.044, 0.118], [0.035, 0.128], [0.035, 0.137], [0, 0.137]].map(([a, b]) => [a * s, b * s * 1.1] as [number, number]), { at: [x, h + 0.014, z], seg: 18 }))
      y.add(m.lid, tube(0.0385 * s, 0.018, { at: [x, h + 0.014 + 0.158 * s, z], seg: 18 }))
    }
  }
  for (const x of [-1.13, 0, 1.13]) y.add(m.beam, slab(0.045, 1.95, 0.045, { r: 0.004, at: [sh.x + x, 0.97, sh.z + 0.16], grain: 'y' }))
  // the boiler, awake
  const bx = xR - 0.62, bz = zF * 0.45
  y.add(m.iron, tube(0.36, 1.25, { at: [bx, 0.78, bz], seg: 36 }), lathe([[0, 0.16], [0.14, 0.15], [0.28, 0.09], [0.365, 0]].reverse() as [number, number][], { at: [bx, 1.4, bz], seg: 36 }), tube(0.4, 0.15, { at: [bx, 0.1, bz], seg: 36 }), tube(0.372, 0.05, { at: [bx, 1.1, bz], seg: 36, tone: 0.7 }), tube(0.372, 0.05, { at: [bx, 0.42, bz], seg: 36, tone: 0.7 }))
  y.add(m.copper, sweep(circle(0.022, 12), [v(bx, 1.5, bz), v(bx, low - 0.1, bz), v(bx - 0.06, low - 0.03, bz), v(bx - 1.2, low - 0.03, bz), v(bx - 1.26, low - 0.03, bz - 0.06), v(bx - 1.26, low - 0.03, back + 0.05)]), sweep(circle(0.016, 12), [v(bx + 0.2, 1.4, bz - 0.2), v(bx + 0.2, low, bz - 0.2)]))
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.085), m.grate)
  hole.position.set(bx - 0.374, 0.3, bz + 0.02)
  hole.rotation.y = -Math.PI / 2
  group.add(hole)
  for (let k = 0; k < 6; k++) y.add(m.iron, slab(0.012, 0.1, 0.009, { r: 0.002, at: [bx - 0.382, 0.3, bz - 0.075 + k * 0.038], grain: 'y', tone: 0.4 }))
  // somebody left the bulb over the shelf on
  const lampAt = v(0.72, 1.86, back + 0.98)
  y.add(m.iron, sweep(circle(0.004, 6), [v(lampAt.x, low + 0.15, lampAt.z), v(lampAt.x, lampAt.y + 0.07, lampAt.z)], { tone: 0.3 }), tube(0.017, 0.05, { at: [lampAt.x, lampAt.y + 0.055, lampAt.z], seg: 14, tone: 0.3 }))
  y.add(m.lit, lathe([[0, 0], [0.018, 0.005], [0.029, 0.02], [0.03, 0.034], [0.02, 0.056], [0.013, 0.07]], { at: [lampAt.x, lampAt.y - 0.035, lampAt.z], seg: 18 }))
  y.build(group)
  const put = async (id: string, x: number, yy: number, z: number, ry = 0, s = 1) => { const g = await model(id); g.position.set(x, yy, z); g.rotation.y = ry; g.scale.setScalar(s); g.traverse((c) => { c.userData.own = false }); group.add(g) }
  await Promise.all([
    put('wooden_crate_01', 2.95, 0, back + 0.42, 0.2), put('wine_bottles_01', 1.2, 0, zF + 0.3, 0.4), put('plastic_crate_02', 1.32, 0, zF - 0.9, -0.3), put('wooden_ladder', xR - 0.35, 0, back + 0.9, -1.2),
    put('wicker_basket_01', 2.95, 0.42, back + 0.42, 0.8),
  ])

  const jars = v(sh.x - 0.3, 1.0, sh.z)
  const first = v(0.35, YT * 0.38, zF * 0.92)
  const bulb = v(0.02, YT + 2.62, 1.75)
  return {
    name: 'cellar', group, holds, rails, trick, at,
    look: { exposure: 2.1, contrast: 1.12, saturation: 0.72, warmth: 0.02, shadows: '#7c7d82', highlights: '#838079', vignette: 0.44, grain: 0.045, bloom: 0.35, bloomThreshold: 0.85 },
    env: 0.01,
    room: { seconds: 0.8, damp: 0.6, level: 0.6, early: 0.7 },
    sources: { boiler: v(bx, 0.8, bz), drip: v(2.4, 0.1, back + 0.9) },
    light(rig) {
      aim(rig.key, bulb, v(0, YT * 0.42, zF * 0.8), { color: '#ffd9a8', lux: 2.7, angle: 0.52, soft: 0.35, near: 0.25, far: 9, blur: 3 })
      aim(rig.second, v(bx - 0.5, 0.3, bz + 0.02), v(0.8, 0.3, bz + 0.3), { color: '#ff8a40', lux: 0.13, angle: 1.1, soft: 0.7, near: 0.05, far: 6, blur: 6 })
      rig.room.color.set('#8f8a9c'); rig.room.groundColor.set('#4a3524'); rig.room.intensity = 0.8
      glow(rig.fill[0], v(0, YT * 0.5 + 0.7, zF * 0.45), '#ffd0a0', 0.16, 4, 0.6)
      glow(rig.fill[1], v(bx - 0.9, 0.3, bz), '#ff8a48', 0.05, 4, 0.5)
      glow(rig.fill[2], lampAt, '#ffbe78', 2.3, 4.6, 0.3)
    },
    live(rig, l) {
      fire.value = 0.8 + drift(l.t * 1.6, 12) * 0.25
      rig.second.intensity = rig.second.userData.base * fire.value
      rig.fill[1].intensity = rig.fill[1].userData.base * fire.value
    },
    gaze(along, out) {
      out.lerp(first, 1 - smooth(along, 1.2, 3.2))
      out.lerp(jars, 0.5 * smooth(along, at - 2.5, at - 0.8) + 0.25 * smooth(along, at + 1, at + 2.5))
    },
    dispose: () => toss(group),
  }
}
