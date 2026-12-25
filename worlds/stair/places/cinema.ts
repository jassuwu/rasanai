// Late to a film. The only light is the picture, and it changes its mind.
import * as THREE from 'three/webgpu'
import { atan, attribute, cameraPosition, float, floor, fract, hash, mix, mx_fractal_noise_float, mx_noise_float, normalize, normalWorldGeometry, positionLocal, positionWorld, sin, smoothstep, step, uniform, uv, vec2, vec3 } from 'three/tsl'
import { damp, drift, random, smooth } from '@core/feel'
import type { Hold } from '../body.ts'
import { RAIL, circle, coat, quad, slab, sweep, yard } from '../kit.ts'
import { aim, glow, once, toss, v, type Place, type Rail } from '../place.ts'

const H = 0.152
const D = 0.5

const reel = uniform(0)
const scene = uniform(0)
const shine = uniform(1)
/** How bright each shot leaves the room. */
const LUMA = [0.72, 0.7, 0.9]

function picture() {
  const p: any = uv()
  const t: any = reel
  const weave = vec2(mx_noise_float(vec2(t.mul(3), 1)).mul(0.0016), mx_noise_float(vec2(t.mul(3), 9)).mul(0.002))
  const q: any = p.add(weave)
  const x = q.x.sub(0.5).mul(2.2), y = q.y.sub(0.5)
  // the sea at night
  const depth = float(0.07).div(float(0.02).add(q.y.sub(0.52).negate().max(0)))
  const swell = mx_fractal_noise_float(vec3(x.mul(depth).mul(5), depth.mul(9).sub(t.mul(0.5)), t.mul(0.22)), 3)
  const path = smoothstep(0.55, 0, x.sub(0.2).abs().sub(q.y.mul(0.1)))
  const sea = smoothstep(0.05, 0.5, swell.add(path.mul(0.42))).mul(path.mul(0.9).add(0.12))
  const sky = float(0.055).div(vec2(x.sub(0.2), y.sub(0.27)).length().pow(2).add(0.05)).mul(0.3).add(smoothstep(0.046, 0.04, vec2(x.sub(0.2), y.sub(0.27)).length()))
  const a = mix(sea, sky.add(mx_fractal_noise_float(vec3(x.mul(2).add(t.mul(0.02)), q.y.mul(9), 2), 4).mul(0.06)), smoothstep(0.518, 0.523, q.y))
  // a stairwell from the top, turning
  const r = vec2(x, y.mul(2).sub(0.05)).mul(0.5).length().add(0.0001)
  const ang = atan(y.mul(2).sub(0.05), x).add(t.mul(0.07))
  const turn = ang.div(Math.PI * 2).add(r.log().mul(0.62)).add(t.mul(0.012))
  const steps = fract(ang.div(Math.PI * 2).mul(18))
  const coil = fract(turn)
  const b = smoothstep(0, 0.08, coil).mul(smoothstep(0.62, 0.56, coil)).mul(steps.mul(0.65).add(0.25)).add(smoothstep(0.62, 0.65, coil).mul(smoothstep(0.72, 0.68, coil)).mul(0.9)).mul(smoothstep(0.02, 0.34, r)).add(smoothstep(0.09, 0, r).mul(1.2))
  // birches from a train, in winter
  const trunks = (s: number, speed: number, w: number) => { const u = x.mul(s).add(t.mul(speed)).add(40); const id = floor(u); const c = fract(u).sub(hash(id).mul(0.6).add(0.2)); return smoothstep(w, w * 0.55, (c as any).add(sin(q.y.mul(5).add(id.mul(2.4))).mul(0.018)).abs()).mul(step(0.25, hash(id.mul(3).add(7)))) }
  const birch = float(0.6).sub(smoothstep(0.3, 0.12, q.y.add(mx_noise_float(vec2(x.mul(3).add(t.mul(0.4)), 3)).mul(0.05))).mul(0.12)).sub(trunks(9, 1.6, 0.07).mul(0.14)).sub(trunks(4, 2.6, 0.07).mul(0.28)).sub((trunks(1.6, 4.2, 0.06) as any).mul(0.5)).max(0.02)
  const pick = (i: number) => float(1).sub(scene.sub(i).abs().min(1))
  let g: any = a.mul(pick(0)).mul(1.45).add(b.mul(pick(1)).mul(0.8)).add(birch.mul(pick(2)))
  const grain = hash(floor(q.x.mul(420)).add(floor(q.y.mul(200)).mul(431)).add(floor(t.mul(18)).mul(97))).sub(0.5).mul(0.075)
  const scratch = smoothstep(0.0012, 0, q.x.sub(hash(floor(t.mul(1.4)))).abs()).mul(step(0.72, hash(floor(t.mul(1.4)).add(3)))).mul(0.35)
  const gate = smoothstep(0, 0.008, p.x).mul(smoothstep(1, 0.992, p.x)).mul(smoothstep(0, 0.016, p.y)).mul(smoothstep(1, 0.984, p.y))
  g = g.add(grain.mul(g.mul(0.7).add(0.15))).add(scratch.mul(g)).mul(smoothstep(1.35, 0.4, vec2(x, y.mul(1.6)).length()).mul(0.5).add(0.5)).max(0.004).mul(gate)
  return vec3(1, 0.97, 0.9).mul(g.pow(1.15)).mul(shine)
}

export const stuff = once(async () => {
  const [carpet, side, velvet, drapes, wood, brass, plastic] = await Promise.all([
    coat('dirty_carpet', { tint: '#9a6a72', rough: 1, normal: 1, scale: 1.4, age: 0.4 }),
    coat('ribbed_corduroy', { tint: '#4c4650', scale: 0.12, normal: 1.5, age: 0.3 }),
    coat('velour_velvet', { tint: '#b04a4e', scale: 1, normal: 0.8, age: 0.3 }),
    coat('velour_velvet', { tint: '#5a2228', scale: 0.7, normal: 0.6, age: 0.3 }),
    coat('oak_veneer_01', { tint: '#4a3022', rough: 0.45, normal: 0.6, turn: true, age: 0.3 }),
    coat('blue_metal_plate', { tint: '#b99a62', rough: 0.45, normal: 0.3, age: 0.4 }),
    coat('leather_white', { tint: '#1d1c1e', rough: 0.6, age: 0.2 }),
  ])
  brass.metalness = 0.9
  for (const m of [velvet, drapes]) { m.sheenNode = vec3(0.35, 0.09, 0.1); (m as any).sheenRoughnessNode = float(0.4); m.side = THREE.DoubleSide }
  const screen = new THREE.MeshBasicNodeMaterial()
  screen.colorNode = picture().mul(1.25)
  const dots = new THREE.MeshBasicNodeMaterial()
  const u: any = uv()
  const led = smoothstep(0.3, 0.08, vec2(fract(u.x.mul(26)).sub(0.5), u.y.mul(1.4).sub(0.012)).length())
  dots.colorNode = vec3(1, 0.62, 0.3).mul(led.mul(1.25).add(0.05)).mul(attribute('tone', 'float'))
  const foyer = new THREE.MeshBasicNodeMaterial()
  foyer.colorNode = vec3(1, 0.52, 0.2).mul(float(0.05).div(vec2(u.x.sub(0.4), u.y.sub(0.78)).length().pow(2).add(0.12))).mul(1.5)
  const beam = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const l: any = positionLocal
  beam.colorNode = vec3(0.8, 0.86, 1).mul(shine).mul(uniform(1)).mul(mx_noise_float(vec3(l.x.mul(1.2), l.y.mul(1.2).add(reel.mul(0.05)), l.z.mul(0.4).add(reel.mul(0.12)))).mul(0.35).add(0.6)).mul(smoothstep(-16, 4, l.z)).mul(normalize(normalWorldGeometry as any).dot(normalize(positionWorld.sub(cameraPosition))).abs().pow(1.6)).mul(0.02)
  return { carpet, side, velvet, drapes, wood, brass, plastic, screen, dots, beam, foyer }
})

export async function cinema(seed: number, trick: Place['trick'] = 'early'): Promise<Place> {
  const r = random(seed * 13 + 11)
  const m = await stuff()
  const group = new THREE.Group()
  const y = yard()
  const n = r.int(11, 15)
  const YT = n * H
  const zF = -(n - 1) * D
  const zS = zF - 4.6
  const xw = 0.82
  const xl = -9.4
  const cx = -4.3
  const top = YT + 3.1
  const holds: Hold[] = []
  const add = (x: number, yy: number, z: number, yaw = 0, belief?: number) => holds.push({ x, y: yy, z, yaw, mat: 'carpet', creak: 0.12, half: 0.36, belief })
  add(0.14, YT, 0.66); add(0.14, YT, 0.12)
  for (let i = 1; i < n; i++) add(0.14, YT - i * H, -(i - 0.5) * D - 0.02)
  add(0.14, 0, zF - 0.24)
  const at = holds.length
  add(0.14, 0, zF - 0.7, 0, trick === 'early' ? -H : undefined)
  add(0.16, 0, zF - 1.2, -0.25); add(0.4, 0, zF - 1.62, -0.9); add(0.86, 0, zF - 1.86, -1.5); add(1.36, 0, zF - 1.9, -1.57); add(1.9, 0, zF - 1.9, -1.57); add(2.4, 0, zF - 1.9, -1.57)

  const ledLine = (x0: number, x1: number, yy: number, z: number, on: number) => { const g = quad(x1 - x0, 0.014, { at: [(x0 + x1) / 2, yy, z], rot: [-1.15, 0, 0], tone: on }); y.add(m.dots, g) }
  for (let i = 0; i < n; i++) {
    const yy = YT - i * H
    const z0 = i ? -(i - 1) * D : 1.6, z1 = -i * D
    y.add(m.carpet, slab(1.72, H + 0.12, z0 - z1 + 0.022, { r: 0.012, at: [-0.04, yy - (H + 0.12) / 2, (z0 + z1) / 2 - 0.011], cuts: [8, 1, 3], tone: r.range(0.88, 1.05), warp: (p) => { if (p.y > 0) p.y -= Math.exp(-(((p.x - 0.18) / 0.3) ** 2)) * 0.004 } }))
    // the strip in the lip of each step; a few have died
    y.add(m.brass, slab(1.7, 0.012, 0.026, { r: 0.003, at: [-0.04, yy + 0.0015, z1 - 0.012], tone: 0.6 }))
    ledLine(-0.86, xw - 0.03, yy + 0.0088, z1 - 0.012, r() < 0.14 ? 0.05 : r.range(0.6, 1))
  }
  y.add(m.carpet, slab(xw - xl + 2.4, 0.1, zF - zS + 0.6, { at: [(xw + xl) / 2 + 1.2, -0.05, (zF + zS) / 2 + 0.28] }))
  // the same strip once more, on the flat, to show people where the front walk begins
  ledLine(-0.86, xw - 0.03, 0.0088, zF - D - 0.012, 0.9)
  y.add(m.brass, slab(1.7, 0.01, 0.03, { r: 0.003, at: [-0.04, 0.001, zF - D - 0.012], tone: 0.6 }))

  // rows
  const spots: THREE.Matrix4[] = []
  const rowAt: [number, number][] = []
  for (let i = 1; i < n; i += 2) rowAt.push([YT - i * H, -(i - 1) * D])
  rowAt.push([YT, 1.4])
  for (const [yy, z] of rowAt) {
    y.add(m.carpet, slab(-0.9 - xl, H * 2 + 0.2, 1.05, { r: 0.01, at: [(xl - 0.9) / 2, yy - H - 0.1, z - 0.5], tone: 0.85 }))
    for (let x = -1.32; x > xl + 0.4; x -= 0.57) spots.push(new THREE.Matrix4().makeRotationY(r.range(-0.02, 0.02)).setPosition(x, yy, z - 0.28))
  }
  const chair = yard()
  const puff = (p: THREE.Vector3, h: THREE.Vector3) => { const k = (1 - (p.x / h.x) ** 2) * (1 - (p.y / h.y) ** 2); if (Math.abs(p.z) > h.z * 0.6) p.z *= 1 + Math.max(0, k) * 0.5 }
  chair.add(m.velvet, slab(0.47, 0.66, 0.085, { r: 0.03, cuts: [6, 7, 1], warp: puff, at: [0, 0.72, 0.1], rot: [0.2, 0, 0], tone: 1 }), slab(0.45, 0.42, 0.09, { r: 0.03, cuts: [6, 5, 1], warp: puff, at: [0, 0.58, -0.06], rot: [0.12, 0, 0], tone: 0.95 }))
  chair.add(m.plastic, slab(0.05, 0.06, 0.4, { r: 0.018, at: [0.283, 0.63, -0.08], tone: 1.5 }), slab(0.035, 0.6, 0.3, { r: 0.01, at: [0.283, 0.3, 0.02] }), slab(0.49, 0.7, 0.014, { r: 0.006, at: [0, 0.72, 0.155], rot: [0.2, 0, 0], tone: 1.2 }))
  const one = new THREE.Group()
  chair.build(one)
  for (const c of [...one.children] as THREE.Mesh[]) {
    const im = new THREE.InstancedMesh(c.geometry, c.material, spots.length)
    spots.forEach((s, i) => im.setMatrixAt(i, s))
    im.castShadow = im.receiveShadow = true
    im.frustumCulled = false
    group.add(im)
  }

  // walls: panels in cloth, a dark ceiling, curtains either side of the picture
  const way = { a: zF - 1.36, b: zF - 2.42, h: 2.25 }
  const cloth = (z0: number, z1: number, y0: number, y1: number) => { const k = Math.max(1, Math.round((z0 - z1) / 1.2)), w = (z0 - z1) / k; for (let i = 0; i < k; i++) y.add(m.side, slab(0.06, y1 - y0, w - 0.03, { r: 0.012, at: [xw + 0.03, (y0 + y1) / 2, z0 - (i + 0.5) * w], grain: 'y', tone: r.range(0.8, 1.05) })) }
  cloth(1.6, way.a, 0, top); cloth(way.a, way.b, way.h, top); cloth(way.b, zS, 0, top)
  for (const z of [way.a, way.b]) y.add(m.wood, slab(0.09, way.h, 0.05, { r: 0.006, at: [xw + 0.02, way.h / 2, z], grain: 'y', tone: 0.8 }))
  y.add(m.wood, slab(0.09, 0.05, way.a - way.b + 0.05, { r: 0.006, at: [xw + 0.02, way.h, (way.a + way.b) / 2], grain: 'z', tone: 0.8 }))
  y.add(m.plastic, slab(0.03, top + 2, 8 - way.a, { at: [xw + 0.08, top / 2, (8 + way.a) / 2], tone: 0.5 }))
  y.add(m.wood, slab(0.03, 0.22, 1.6 - zF + 1, { r: 0.006, at: [xw - 0.006, 0, 0], grain: 'z', tone: 0.8 }).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.atan2(YT, -zF)).setPosition(0, YT / 2 + 0.12, zF / 2)))
  y.add(m.side, slab(0.08, top, 12 - zF, { at: [xl, top / 2, zF / 2], grain: 'y' }), slab(xw - xl + 1, 0.1, 14 - zF, { at: [(xw + xl) / 2, top, zF / 2 - 1], tone: 0.5 }), slab(xw - xl + 1, top + 1, 0.1, { at: [(xw + xl) / 2, top / 2, 2.6], tone: 0.6 }))
  const fall = (x0: number, x1: number, z: number, h: number, ry: number, pleats: number) => {
    const w = Math.abs(x1 - x0)
    const g = quad(w, h, { cuts2: [Math.round(pleats * 9), 6] })
    const a = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) { const k = a.getX(i) / w + 0.5; const s = Math.sin(k * pleats * Math.PI * 2 + Math.sin(k * 13) * 0.8); a.setZ(i, Math.sign(s) * Math.abs(s) ** 0.7 * 0.055) }
    g.computeVertexNormals()
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition((x0 + x1) / 2, h / 2, z))
    y.add(m.drapes, g)
  }
  fall(cx + 4.35, xw + 0.2, zS + 0.35, top, 0, 7); fall(xl, cx - 4.35, zS + 0.35, top, 0, 6)
  // the way out: a curtain that does not quite meet, and the foyer behind it
  fall(xw - 0.11, xw + 0.27, way.a - 0.2, way.h - 0.03, -Math.PI / 2, 3); fall(xw - 0.11, xw + 0.27, way.b + 0.2, way.h - 0.03, -Math.PI / 2, 3)
  y.add(m.side, quad(3, 2.6, { at: [xw + 1.7, 1.3, way.a + 0.3], rot: [0, Math.PI, 0] }), quad(3, 2.6, { at: [xw + 1.7, 1.3, way.b - 1.5] }))
  const foyer = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.6), m.foyer)
  foyer.position.set(xw + 2.6, 1.3, (way.a + way.b) / 2)
  foyer.rotation.y = -Math.PI / 2
  group.add(foyer)
  y.add(m.plastic, slab(0.3, 0.55, 8.7, { at: [cx, 0.28, zS + 0.3], rot: [0, Math.PI / 2, 0], tone: 0.7 }))

  const lum = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 3.75), m.screen)
  lum.position.set(cx, 0.6 + 3.75 / 2, zS + 0.12)
  group.add(lum)
  y.add(m.plastic, slab(9.1, 4.2, 0.05, { at: [cx, 2.45, zS + 0.07], tone: 0.3 }))

  // the light on its way there
  const tip = v(cx, top - 0.35, 2.2)
  const bp: number[] = []
  for (const k of [1, 0.62]) for (let i = 0; i < 48; i++) {
    const rim = (n2: number) => { const a = (n2 / 48) * Math.PI * 2, sq = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** -0.7; return [cx + Math.cos(a) * sq * 4.2 * k, 2.47 + Math.sin(a) * sq * 1.85 * k, zS + 0.15] }
    bp.push(...tip.toArray(), ...rim(i), ...rim(i + 1))
  }
  const bg = new THREE.BufferGeometry()
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3))
  // round normals, so that the edges of the light are soft
  bg.setAttribute('normal', new THREE.Float32BufferAttribute(bp.map((_, i) => { const t = Math.floor(i / 9) * 9, v3 = Math.floor((i % 9) / 3), q = v3 === 0 ? [(bp[t + 3] + bp[t + 6]) / 2, (bp[t + 4] + bp[t + 7]) / 2] : [bp[t + v3 * 3], bp[t + v3 * 3 + 1]]; const nx = (q[0] - cx) / 4.2, ny = (q[1] - 2.47) / 1.85, l = Math.hypot(nx, ny); return [nx / l, ny / l, 0.12][i % 3] }), 3))
  const cone = new THREE.Mesh(bg, m.beam)
  cone.frustumCulled = false
  group.add(cone)

  // rail on the wall
  const rh = 0.88, xr = xw - 0.085
  const railPts = [v(xr, YT + rh, 0.5), v(xr, YT + rh, 0), v(xr, rh + 0.03, zF - 0.02), v(xr, rh, zF - 0.2), v(xr, rh, zF - 0.92)]
  y.add(m.wood, sweep(RAIL, railPts, { tone: 1.6 }))
  for (let i = 0; i < n; i += 3) { const z = -(i + 0.3) * D; const h = YT + rh + z * (YT / -zF); y.add(m.brass, sweep(circle(0.008, 8), [v(xr, h - 0.03, z), v(xr, h - 0.07, z), v(xw, h - 0.09, z)])) }
  const rails: Rail[] = [{ points: railPts, mat: 'wood', radius: 0.03 }]
  y.build(group)

  const from = v(cx, 2.4, zS + 0.3)
  const first = v(-1.3, YT * 0.45, zF * 0.8), film = v(cx, 2, zS), blade = v(-0.35, 0.1, zF - 1.5)
  let shot = 1, left = 5.5, level = LUMA[1], fell = false
  return {
    name: 'cinema', group, holds, rails, trick, at,
    look: { exposure: 2.2, contrast: 1.08, saturation: 0.95, warmth: 0.05, shadows: '#7f7d82', highlights: '#81817f', vignette: 0.42, grain: 0.045, bloom: 0.45, bloomThreshold: 0.85 },
    env: 0.008,
    room: { seconds: 0.55, damp: 0.85, level: 0.3, early: 0.25 },
    sources: { screen: v(cx, 2.2, zS) },
    light(rig) {
      aim(rig.key, from, v(cx + 2.4, YT * 0.35, zF / 2), { color: '#dfe6f2', lux: 1.5, angle: 1.2, soft: 0.6, near: 0.3, far: 24, blur: 7 })
      // the foyer, through the gap: one blade of it, laid across the carpet where you arrive
      const gap = v(xw, 1.0, (way.a + way.b) / 2)
      aim(rig.second, v(xw + 1.85, 1.95, gap.z - 1.05), gap, { color: '#ffb46e', lux: 8, angle: 0.5, soft: 0.4, near: 0.4, far: 7, blur: 2 })
      rig.room.color.set('#8d96b0'); rig.room.groundColor.set('#33272b'); rig.room.intensity = 0.14
      glow(rig.fill[0], v(cx + 1.5, 2.4, zS + 1.4), '#c9d4ea', 2.2, 15, 2.4)
      glow(rig.fill[1], v(0.1, YT * 0.5 + 0.12, zF / 2), '#ff9a55', 0.42, 3.4, 0.5)
      glow(rig.fill[2], v(xw - 0.1, 0.9, (way.a + way.b) / 2), '#ffc090', 0.8, 4.4, 0.5)
    },
    live(rig, l) {
      reel.value = l.t
      left -= l.dt
      // near the bottom the film happens to go out to sea. Films do.
      if (!fell && l.along > at - 3.2 && trick !== 'none') { fell = true; shot = 0; left = 9 } else if (left <= 0) { shot = (shot + 1) % 3; left = 5 + Math.abs(drift(l.t, 3)) * 5 }
      scene.value = shot
      level = damp(level, LUMA[shot] * (1 + drift(l.t * 0.8, 21) * 0.18), 26, l.dt)
      rig.key.intensity = rig.key.userData.base * level
      rig.fill[0].intensity = rig.fill[0].userData.base * level
      rig.room.intensity = 0.34 + 0.34 * level
      shine.value = 1
      ;(cone as any).scale.setScalar(1)
      m.beam.opacity = 1
      // walk with your own small pool of strip light
      const i = Math.min(holds.length - 1, Math.round(l.along + 1))
      rig.fill[1].position.set(0.1, holds[i].y + 0.1, holds[i].z)
    },
    gaze(along, out) {
      out.lerp(first, 1 - smooth(along, 1.2, 3.2))
      // the eye is always half on the film. That is the trouble.
      // and at the foot, the bar of light on the floor
      out.lerp(blade, 0.45 * smooth(along, at - 3, at - 1) * (1 - smooth(along, at + 0.4, at + 1.8)))
      out.lerp(film, 0.2 * smooth(along, 2, 4) * (1 - smooth(along, at + 0.3, at + 1.6)))
    },
    dispose: () => toss(group),
  }
}
