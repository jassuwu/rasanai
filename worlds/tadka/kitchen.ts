// The set: counter, stove, tiled wall, the window with its grille and the evening behind it.
import * as THREE from 'three/webgpu'
import {
  abs, cameraPosition, color, float, floor, Fn, fract, length, max, min, mix, normalize, normalWorld, positionLocal, positionWorld, 
  step, texture, uniform, uv, varying, attribute, vec2, vec3, vec4,
} from 'three/tsl'
import { model, surface } from '@core/assets'
import { random } from '@core/feel'
import { COUNTER, STOVE, SUN, WALL_Z } from './dims'
import { fuse, join, rod, slab, turned } from './geo'
import { BARS, burnerLight, fbm2, fresnel, gloss, hash21, noise2, RAILS, roomAlong, skyColor, u, WIN, smoothstep, bump, perlin, worley } from './optics'

const V = THREE.Vector3
const rnd = random('kitchen')
type Mat = THREE.MeshPhysicalNodeMaterial
const phys = (o: any = {}) => new THREE.MeshPhysicalNodeMaterial(o)
const shadowed = <T extends THREE.Object3D>(o: T, cast = true) => { o.traverse((c) => { c.castShadow = cast; c.receiveShadow = true }); return o }

/** Brushed, wiped a thousand times, never quite clean. Its numbers are uniforms, so that every tin in the kitchen shares one shader. */
export function steel(o: { brush?: 'x' | 'round' | 'none'; rough?: number; tint?: [number, number, number]; flat?: boolean; dirt?: number } = {}): Mat {
  const m = phys({ metalness: 1 })
  const p = positionLocal
  const line = o.brush === 'x' ? perlin(vec3(p.x.mul(18), p.y.mul(2600), p.z.mul(2600))) : o.brush === 'round' ? perlin(vec3(length(p.xz).mul(3800), p.y.mul(2600), 0)) : float(0)
  const haze = fbm2(p.xz.add(p.yy).mul(34)), scratch = smoothstep(0.86, 0.9, noise2(vec2(p.x.mul(90).add(p.z.mul(140)), p.z.mul(900).sub(p.x.mul(620)))))
  const dirt = smoothstep(0.45, 0.85, haze).mul(uniform(o.dirt ?? 0.5))
  m.colorNode = mix(uniform(new V(...(o.tint ?? [0.62, 0.6, 0.57]))), vec3(0.2, 0.15, 0.1), dirt.mul(0.55))
  const rough = uniform(o.rough ?? 0.26).add(line.mul(0.05)).add(dirt.mul(0.3)).add(scratch.mul(0.12)).clamp(0.08, 1)
  m.roughnessNode = rough
  m.metalnessNode = float(1).sub(dirt.mul(0.35))
  if (o.flat) { m.emissiveNode = gloss(normalize(normalWorld), cameraPosition, rough, vec3(0.55, 0.53, 0.5)).mul(float(1).sub(dirt.mul(0.7))) }
  return m
}

/** Polished black granite, the kitchen counter of a whole country. */
function granite(): Mat {
  const m = phys({ metalness: 0 })
  const p = positionWorld.xz
  const cell = worley(vec3(p.x.mul(330), p.y.mul(330), 1)), big = worley(vec3(p.x.mul(120), p.y.mul(120), 4))
  const fleck = smoothstep(0.28, 0.06, cell).mul(step(0.55, hash21(p.mul(300).floor())))
  const base = mix(vec3(0.0095, 0.0105, 0.0105), vec3(0.03, 0.032, 0.03), smoothstep(0.5, 0.1, big).mul(noise2(p.mul(90))))
  const dust = smoothstep(0.5, 0.95, fbm2(p.mul(16).add(3)))
  m.colorNode = mix(mix(base, vec3(0.16, 0.15, 0.125), fleck), vec3(0.09, 0.075, 0.05), dust.mul(0.16))
  const rough = float(0.13).add(dust.mul(0.3)).add(noise2(p.mul(240)).mul(0.05))
  m.roughnessNode = rough
  m.emissiveNode = gloss(vec3(0, 1, 0), cameraPosition, rough, float(0.045))
  return m
}

/** Hand-set cream tiles. Each one leans its own way, which is the only reason a tiled wall looks like one. */
function tiles(w: number, h: number, size: number, hole?: { x0: number; x1: number; y0: number; y1: number }): THREE.Group {
  const g = new THREE.Group()
  const gap = 0.0026
  const one = slab(size - gap, 0.006, size - gap, 0.0013, 2)
  const cols = Math.ceil(w / size), rows = Math.ceil(h / size)
  const list: THREE.Matrix4[] = []
  const e = new THREE.Euler(), q = new THREE.Quaternion(), s = new V(1, 1, 1)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = -w / 2 + (i + 0.5) * size, y = (j + 0.5) * size
    if (hole && x + size / 2 > hole.x0 && x - size / 2 < hole.x1 && y + size / 2 > hole.y0 && y - size / 2 < hole.y1) {
      // Cut tiles around the opening.
      const l = Math.max(0, hole.x0 - (x - size / 2)), r = Math.max(0, x + size / 2 - hole.x1), b = Math.max(0, hole.y0 - (y - size / 2)), t = Math.max(0, y + size / 2 - hole.y1)
      const cut = Math.max(l, r, b, t)
      if (cut < 0.006) continue
      const k = cut / size
      if (cut === b) list.push(new THREE.Matrix4().compose(new V(x, y - size / 2 + cut / 2, 0), q.setFromEuler(e.set(Math.PI / 2, 0, 0)), s.clone().set(1, 1, k)))
      else if (cut === t) list.push(new THREE.Matrix4().compose(new V(x, y + size / 2 - cut / 2, 0), q.setFromEuler(e.set(Math.PI / 2, 0, 0)), s.clone().set(1, 1, k)))
      else if (cut === l) list.push(new THREE.Matrix4().compose(new V(x - size / 2 + cut / 2, y, 0), q.setFromEuler(e.set(Math.PI / 2, 0, 0)), s.clone().set(k, 1, 1)))
      else list.push(new THREE.Matrix4().compose(new V(x + size / 2 - cut / 2, y, 0), q.setFromEuler(e.set(Math.PI / 2, 0, 0)), s.clone().set(k, 1, 1)))
      continue
    }
    list.push(new THREE.Matrix4().compose(new V(x + rnd.normal() * 0.0004, y + rnd.normal() * 0.0004, rnd() * 0.0007), q.setFromEuler(e.set(Math.PI / 2 + rnd.normal() * 0.006, rnd.normal() * 0.006, rnd.normal() * 0.003)), s))
  }
  const m = phys({ metalness: 0 })
  const id = attribute('tile', 'float')
  const v = varying(id)
  one.setAttribute('tile', new THREE.InstancedBufferAttribute(new Float32Array(list.map(() => rnd())), 1))
  const p = positionWorld
  const low = smoothstep(0.34, 0.0, p.y)
  const grime = smoothstep(0.42, 0.85, fbm2(vec2(p.x, p.y).mul(11))).mul(low.mul(0.5).add(0.06))
  const spots = smoothstep(0.8, 0.86, noise2(vec2(p.x, p.y).mul(240))).mul(low).mul(smoothstep(0.35, 0.1, abs(p.x.add(0.06))))
  m.colorNode = mix(mix(vec3(0.62, 0.54, 0.41), vec3(0.72, 0.65, 0.52), v), vec3(0.3, 0.17, 0.055), max(grime.mul(0.6), spots.mul(0.7)))
  m.roughnessNode = float(0.17).add(grime.mul(0.4)).add(spots.mul(0.15))
  m.normalNode = bump(noise2(p.xy.mul(70)).mul(0.00022).add(spots.mul(0.0002)))
  m.clearcoat = 0.25
  const mesh = new THREE.InstancedMesh(one, m, list.length)
  list.forEach((t, i) => mesh.setMatrixAt(i, t))
  mesh.castShadow = mesh.receiveShadow = true
  const grout = phys({ metalness: 0, roughness: 0.95 })
  grout.colorNode = mix(vec3(0.3, 0.24, 0.165), vec3(0.085, 0.055, 0.03), low.mul(0.8).mul(fbm2(p.xy.mul(20))))
  g.add(mesh)
  const plane = (x0: number, x1: number, y0: number, y1: number) => { if (x1 <= x0 || y1 <= y0) return; const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.02), grout); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.007); b.castShadow = b.receiveShadow = true; g.add(b) }
  if (hole) { plane(-w / 2, hole.x0, 0, h); plane(hole.x1, w / 2, 0, h); plane(hole.x0, hole.x1, 0, hole.y0); plane(hole.x0, hole.x1, hole.y1, h) } else plane(-w / 2, w / 2, 0, h)
  return g
}

function paintedWood(tint: any, worn = 0.4): Mat {
  const m = phys({ metalness: 0 })
  const p = positionWorld
  const grain = perlin(vec3(p.x.mul(90), p.y.mul(7), p.z.mul(90)))
  const chip = smoothstep(0.62, 0.68, fbm2(vec2(p.x.add(p.z).mul(44), p.y.mul(30)))).mul(worn)
  m.colorNode = mix(tint.mul(float(0.88).add(grain.mul(0.2))), vec3(0.17, 0.095, 0.045), chip)
  m.roughnessNode = float(0.48).add(chip.mul(0.3))
  m.normalNode = bump(grain.mul(0.0002).sub(chip.mul(0.0004)))
  return m
}

function window_(): THREE.Group {
  const g = new THREE.Group()
  const { x0, x1, y0, y1, frame: f } = WIN
  const w = x1 - x0, h = y1 - y0, mid = (x0 + x1) / 2
  const wood = paintedWood(vec3(0.33, 0.36, 0.28), 1)
  const bar = (bw: number, bh: number, x: number, y: number, d = 0.05, z = -0.028) => { const b = new THREE.Mesh(slab(bw, d, bh, 0.003, 2).rotateX(Math.PI / 2), wood); b.position.set(x, y, WALL_Z + z - d / 2 + 0.03); g.add(b) }
  bar(w, f, mid, y0 + f / 2); bar(w, f, mid, y1 - f / 2)
  bar(f, h - f * 2, x0 + f / 2, (y0 + y1) / 2); bar(f, h - f * 2, x1 - f / 2, (y0 + y1) / 2)
  bar(0.04, h - f * 2, mid, (y0 + y1) / 2)
  // Granite sill.
  const sill = new THREE.Mesh(slab(w + 0.05, 0.018, 0.085, 0.003), granite())
  sill.position.set(mid, y0 - 0.013, WALL_Z + 0.022)
  g.add(sill)
  // The grille: round bars, two flat rails top and bottom with rings between them.
  const metal = phys({ metalness: 0.15 })
  {
    const p = positionWorld
    const rust = smoothstep(0.52, 0.68, fbm2(vec2(p.x.mul(60).add(p.z.mul(50)), p.y.mul(48))))
    metal.colorNode = mix(vec3(0.028, 0.03, 0.028), vec3(0.16, 0.055, 0.02), rust.mul(0.75))
    metal.roughnessNode = mix(float(0.42), float(0.85), rust)
    metal.normalNode = bump(rust.mul(0.0003))
  }
  const z = WALL_Z - 0.012
  const parts: THREE.BufferGeometry[] = []
  for (let x = BARS.x - BARS.step * 4; x < x1; x += BARS.step) if (x > x0 + f * 0.6 && x < x1 - f * 0.6) parts.push(new THREE.CylinderGeometry(BARS.r, BARS.r, h - f, 12, 1).translate(x, (y0 + y1) / 2, z))
  for (const y of RAILS) parts.push(slab(w - f, 0.006, 0.009, 0.0012, 1).rotateX(Math.PI / 2).translate(mid, y, z - 0.003))
  for (const [a, b] of [[RAILS[0], RAILS[1]], [RAILS[2], RAILS[3]]]) {
    const r = (b - a) / 2 - 0.0045
    if (r > 0.053) for (let x = BARS.x - BARS.step * 3.5; x < x1; x += BARS.step) if (x > x0 + f + r * 0.8 && x < x1 - f - r * 0.8) parts.push(new THREE.TorusGeometry(Math.min(r, 0.049), 0.0032, 8, 40).translate(x, (a + b) / 2, z + 0.002))
  }
  g.add(new THREE.Mesh(join(...parts), metal))
  shadowed(g)
  return g
}

/** The evening outside, across a narrow lane: a neighbour's shaded wall, washing, a water tank, a neem tree with the sun in it. */
function outside(): THREE.Mesh {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
  m.colorNode = Fn(() => {
    const p = positionWorld
    const far = 0.011
    const box = (x0: number, x1: number, y0: number, y1: number, q: any = p) =>
      smoothstep(x0 - far, x0 + far, q.x).mul(smoothstep(x1 + far, x1 - far, q.x)).mul(smoothstep(y0 - far, y0 + far, q.y)).mul(smoothstep(y1 + far, y1 - far, q.y))
    const line = (y: any, w: number) => smoothstep(w + 0.009, w * 0.4, abs(p.y.sub(y))).mul(0.75)
    const sky = mix(vec3(1.5, 0.78, 0.36), vec3(0.95, 0.74, 0.58), smoothstep(-0.1, 0.75, p.y)).add(vec3(1.1, 0.55, 0.2).mul(smoothstep(1.5, 0, length(p.xy.sub(vec2(-1.25, 0.72)))))).toVar()
    // Haze first, then the houses further off.
    const step1 = hash21(vec2(floor(p.x.mul(3.4)), 7)).mul(0.24).add(0.12)
    sky.assign(mix(sky, vec3(0.78, 0.42, 0.24), smoothstep(step1.add(far), step1.sub(far), p.y).mul(0.8)))
    // Next door. We see its shaded side; the light is all behind it.
    const roof = 0.36
    const house = box(-3, -0.06, -3, roof).toVar()
    const stain = fbm2(vec2(p.x.mul(9), p.y.mul(2.2)))
    const wall = mix(vec3(0.33, 0.165, 0.085), vec3(0.2, 0.105, 0.062), stain).mul(smoothstep(-1.2, 0.5, p.y).mul(0.45).add(0.6)).toVar()
    const cellX = p.x.add(0.16).div(0.47), id = floor(cellX), q = vec2(fract(cellX).sub(0.5).mul(0.47), p.y)
    for (const y of [-0.02, -0.72]) {
      const w = box(-0.105, 0.105, y - 0.17, y + 0.15, q)
      const lamp = step(0.72, hash21(vec2(id, y * 10)))
      const pane = mix(vec3(0.035, 0.03, 0.03), vec3(1.25, 0.62, 0.2), lamp.mul(smoothstep(y - 0.3, y + 0.15, p.y)))
      const cross_ = max(smoothstep(0.013, 0.004, abs(q.x)), smoothstep(0.013, 0.004, abs(q.y.sub(y + 0.05))))
      wall.assign(mix(wall, mix(pane, vec3(0.06, 0.085, 0.08), cross_), w))
      wall.assign(mix(wall, vec3(0.5, 0.3, 0.17), box(-0.15, 0.15, y + 0.165, y + 0.19, q)))
      wall.mulAssign(float(1).sub(box(-0.15, 0.15, y + 0.12, y + 0.165, q).mul(0.35)))
    }
    wall.assign(mix(wall, vec3(1.05, 0.56, 0.26), smoothstep(roof - 0.028, roof - 0.004, p.y)))
    sky.assign(mix(sky, wall, house))
    sky.assign(mix(sky, vec3(0.035, 0.032, 0.034), box(-1.02, -0.76, roof + 0.03, roof + 0.25).max(box(-0.99, -0.79, roof - 0.01, roof + 0.05).mul(0.8))))
    // Neem: small leaves, so the crown is mostly holes.
    const crown = length(p.xy.sub(vec2(0.82, 0.3)).mul(vec2(0.95, 1.25))).add(fbm2(p.xy.mul(5)).sub(0.5).mul(0.7))
    const holes = fbm2(p.xy.mul(21))
    const leaf = smoothstep(0.66, 0.5, crown).mul(smoothstep(0.3, 0.42, holes.add(smoothstep(0.55, 0.1, crown).mul(0.25))))
    const through = smoothstep(0.35, 0.75, fbm2(p.xy.mul(15).add(9))).mul(smoothstep(0.1, 0.55, crown).mul(0.7).add(0.3))
    sky.assign(mix(sky, mix(vec3(0.03, 0.045, 0.012), vec3(0.72, 0.58, 0.08), through), leaf))
    // Washing that somebody has forgotten to take in.
    const sag = p.x.sub(0.12).mul(p.x.sub(0.12)).mul(0.16).add(0.04)
    sky.assign(mix(sky, vec3(0.05, 0.035, 0.03), line(sag, 0.003)))
    const cloths: [number, number, number, [number, number, number]][] = [[-0.5, 0.15, 0.26, [0.75, 0.24, 0.1]], [-0.27, 0.19, 0.2, [0.92, 0.74, 0.5]], [0.0, 0.11, 0.3, [0.16, 0.22, 0.34]], [0.2, 0.2, 0.23, [0.9, 0.5, 0.12]], [0.5, 0.13, 0.28, [0.55, 0.12, 0.16]]]
    for (const [x, w, h, c] of cloths) {
      const hang = sag.sub(p.y).div(h), sway = p.x.sub(x).add(hang.mul(0.02))
      const on = smoothstep(w / 2 + far, w / 2 - far, abs(sway)).mul(smoothstep(-0.03, 0.03, hang)).mul(smoothstep(1.03, 0.97, hang))
      sky.assign(mix(sky, vec3(...c).mul(float(0.72).add(noise2(vec2(sway.mul(48), hang.mul(1.5))).mul(0.5))), on))
    }
    sky.assign(mix(sky, vec3(0.07, 0.05, 0.045), line(p.x.mul(-0.09).add(0.6), 0.0035).max(line(p.x.mul(-0.06).add(0.53), 0.0028))))
    return sky.mul(u.sky).mul(0.72)
  })()
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), m)
  mesh.position.set(-0.1, 0.6, WALL_Z - 1.7)
  return mesh
}

function stove() {
  const g = new THREE.Group()
  const { x0, x1, z0, z1 } = STOVE
  const w = x1 - x0, d = z1 - z0
  // Black glass, wiped with the same cloth every night, and never quite free of the last thing that boiled over.
  const p = positionWorld
  const top = phys({ metalness: 0 })
  {
    const wipe = noise2(vec2(p.x.mul(26).add(noise2(p.xz.mul(9)).mul(5)), p.z.mul(210)))
    const film = fbm2(p.xz.mul(13)).mul(0.6).add(wipe.mul(0.4))
    const near = (x: number, z: number) => length(p.xz.sub(vec2(x, z)))
    const around = max(smoothstep(0.21, 0.09, near(0, 0)), smoothstep(0.21, 0.09, near(-0.285, -0.075)))
    const cell = p.xz.mul(150), id = cell.floor(), jig = vec2(hash21(id), hash21(id.add(31)))
    const fleck = smoothstep(0.34, 0.24, length(cell.fract().sub(0.5).add(jig.sub(0.5).mul(0.4))).div(hash21(id.add(7)).mul(0.9).add(0.3))).mul(step(float(0.984).sub(around.mul(0.07)), hash21(id.add(3))))
    const dirt = smoothstep(0.42, 0.8, film).mul(around.mul(0.6).add(0.4))
    top.colorNode = mix(mix(vec3(0.0055, 0.0058, 0.0064), vec3(0.06, 0.048, 0.034), dirt.mul(0.5)), vec3(0.15, 0.068, 0.02), fleck.mul(0.8))
    const rough = float(0.07).add(dirt.mul(0.3)).add(fleck.mul(0.25))
    top.roughnessNode = rough
    top.specularIntensity = 0.28
    top.emissiveNode = gloss(vec3(0, 1, 0), cameraPosition, rough, float(0.045)).mul(float(1).sub(fleck)).add(burnerLight(vec3(0, 1, 0)).mul(0.05))
  }
  const trim = steel({ brush: 'none', rough: 0.42, dirt: 0.8, tint: [0.42, 0.4, 0.37] })
  const tray = steel({ brush: 'round', rough: 0.34, dirt: 0.4 })
  {
    const base = tray.colorNode as any, rough = tray.roughnessNode as any
    const q = positionLocal
    const r = length(q.xz).add(fbm2(positionWorld.xz.mul(58)).sub(0.5).mul(0.05))
    const burnt = smoothstep(0.098, 0.042, r)
    tray.colorNode = mix(base.mul(0.42), mix(vec3(0.12, 0.05, 0.016), vec3(0.018, 0.0125, 0.01), smoothstep(0.35, 0.85, burnt)), smoothstep(0.1, 0.6, burnt))
    tray.metalnessNode = float(1).sub(smoothstep(0.1, 0.6, burnt).mul(0.9))
    tray.roughnessNode = mix(rough, float(0.6), burnt)
    tray.emissiveNode = burnerLight(normalWorld).mul(mix(vec3(0.75), vec3(0.18), burnt))
  }
  const body = new THREE.Mesh(slab(w, 0.055, d, 0.006, 4), top)
  body.position.set((x0 + x1) / 2, -0.055, (z0 + z1) / 2)
  // A raised lip, so that milk stays on the stove.
  const lip = new THREE.Mesh(rod([new V(x0 + 0.009, 0.0004, z0 + 0.009), new V(x1 - 0.009, 0.0004, z0 + 0.009), new V(x1 - 0.009, 0.0004, z1 - 0.009), new V(x0 + 0.009, 0.0004, z1 - 0.009)].flatMap((a, i, l) => { const b = l[(i + 1) % 4]; return [0.03, 0.2, 0.4, 0.6, 0.8, 0.97].map((t) => a.clone().lerp(b, t)) }), 0.0024, 220, 8, true), trim)
  g.add(body, lip)
  const rubber = phys({ color: '#0c0b0a', roughness: 0.8 })
  for (const x of [x0 + 0.04, x1 - 0.04]) for (const z of [z0 + 0.04, z1 - 0.04]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.032, 20), rubber); f.position.set(x, COUNTER + 0.015, z); g.add(f) }
  const brass = phys({ metalness: 1 })
  brass.colorNode = mix(vec3(0.52, 0.33, 0.12), vec3(0.055, 0.032, 0.02), smoothstep(0.35, 0.8, fbm2(positionLocal.xz.add(positionLocal.y).mul(110))))
  brass.emissiveNode = burnerLight(normalWorld).mul(vec3(0.16, 0.2, 0.25))
  brass.roughnessNode = float(0.42).add(fbm2(positionLocal.xz.mul(200)).mul(0.3))
  const cast = phys({ metalness: 0.2 })
  cast.colorNode = mix(vec3(0.013, 0.0125, 0.012), vec3(0.05, 0.036, 0.026), smoothstep(0.5, 0.8, fbm2(positionWorld.xz.add(positionWorld.y).mul(150))))
  cast.roughnessNode = float(0.62)
  cast.emissiveNode = burnerLight(normalWorld).mul(0.3)
  cast.normalNode = bump(perlin(positionLocal.mul(620)).mul(0.00014))
  const burner = (x: number, z: number) => {
    const b = new THREE.Group()
    b.add(new THREE.Mesh(turned([[0.105, 0.0006], [0.1035, 0.0062], [0.1, 0.0062], [0.094, 0.0032], [0.082, 0.0012], [0, 0.0008]], 96), tray))
    b.add(new THREE.Mesh(turned([[0.021, 0.002], [0.021, 0.012], [0.031, 0.015], [0.0325, 0.0205], [0.0305, 0.0245], [0.02, 0.0268], [0, 0.0272]], 72), brass))
    // The slots the gas comes out of.
    const slot = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0055, 0.0034, 0.0017), phys({ color: '#050403', roughness: 1 }), 24)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion()
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * Math.PI * 2; m.compose(new V(Math.cos(a) * 0.0305, 0.0205, Math.sin(a) * 0.0305), q.setFromEuler(new THREE.Euler(0, -a, 0.3)), new V(1, 1, 1)); slot.setMatrixAt(i, m) }
    b.add(slot)
    // Trivet: a ring on four feet with arms that reach in.
    const ringY = 0.0125, parts: THREE.BufferGeometry[] = []
    parts.push(new THREE.TorusGeometry(0.083, 0.0034, 10, 96).rotateX(Math.PI / 2).translate(0, ringY, 0))
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.42, c = Math.cos(a), s = Math.sin(a)
      const at = (r: number, y: number) => new V(c * r, y, s * r)
      parts.push(rod([at(0.088, 0.0035), at(0.0855, 0.02), at(0.078, 0.036), at(0.068, 0.0405), at(0.055, 0.0398), at(0.0405, 0.0385)], 0.0034, 40, 10))
      parts.push(new THREE.SphereGeometry(0.0034, 10, 8).translate(c * 0.0405, 0.0385, s * 0.0405))
    }
    b.add(new THREE.Mesh(join(...parts), cast))
    b.position.set(x, 0, z)
    return b
  }
  g.add(burner(0, 0), burner(-0.285, -0.075))
  return { group: shadowed(g), knobMetal: cast, tray }
}

/** What metal sees when it looks around: a dark warm room with one bright grilled window. */
export function surroundings(renderer: THREE.WebGPURenderer): () => THREE.Texture {
  const s = new THREE.Scene()
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide })
  m.colorNode = Fn(() => {
    const d = normalize(positionLocal)
    const seen = roomAlong(vec3(-0.02, 0.05, 0.0), d, float(0.02)).toVar()
    const below = smoothstep(-0.02, -0.2, d.y)
    seen.assign(mix(seen, vec3(0.05, 0.04, 0.03).mul(float(1).add(smoothstep(0.2, -0.8, d.z))), below))
    // The room behind you: a lit doorway and a pale fridge.
    const door = smoothstep(0.06, 0.03, abs(d.x.sub(0.45))).mul(step(0.3, d.z)).mul(smoothstep(0.55, 0.5, d.y)).mul(step(-0.3, d.y))
    const pale = smoothstep(0.17, 0.14, abs(d.x.add(0.5))).mul(step(0.3, d.z)).mul(smoothstep(0.42, 0.38, d.y))
    return seen.add(vec3(0.9, 0.5, 0.2).mul(door).mul(0.55)).add(vec3(0.1, 0.09, 0.08).mul(pale))
  })()
  const ball = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), m)
  s.add(ball)
  const pm = new THREE.PMREMGenerator(renderer)
  return () => pm.fromScene(s, 0.012, 0.1, 20).texture
}

export async function kitchen() {
  const g = new THREE.Group()
  const wall = tiles(2.8, 1.9, 0.102, { x0: WIN.x0, x1: WIN.x1, y0: WIN.y0 - COUNTER, y1: WIN.y1 - COUNTER })
  wall.position.set(0, COUNTER, WALL_Z - 0.006)
  const left = tiles(1.6, 1.9, 0.102)
  left.rotation.y = Math.PI / 2; left.position.set(-1.15, COUNTER, 0.3)
  const right = tiles(1.6, 1.9, 0.102)
  right.rotation.y = -Math.PI / 2; right.position.set(1.2, COUNTER, 0.3)
  // Solid behind the tiles, so that sun only comes in where the window is.
  const brick = phys({ color: '#6b5a48', roughness: 1 })
  const block = (x0: number, x1: number, y0: number, y1: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.09), brick); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, WALL_Z - 0.07); b.castShadow = true; g.add(b) }
  block(-1.6, WIN.x0 + 0.004, -0.4, 2.2); block(WIN.x1 - 0.004, 1.6, -0.4, 2.2); block(WIN.x0, WIN.x1, -0.4, WIN.y0 + 0.004); block(WIN.x0, WIN.x1, WIN.y1 - 0.004, 2.2)
  const counter = new THREE.Mesh(slab(2.5, 0.035, 0.8, 0.008, 4), granite())
  counter.position.set(0, COUNTER - 0.035, 0.04)
  counter.receiveShadow = counter.castShadow = true
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), await surface('floor_tiles_06', { repeat: 3 }).catch(() => phys({ color: '#3a3028', roughness: 0.8 })))
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, COUNTER - 0.88, 1.4); floor.receiveShadow = true
  const cook = stove()
  g.add(wall, left, right, counter, floor, window_(), outside(), cook.group)
  return { group: fuse(g, cook.tray), stove: cook }
}

export function sunlight() {
  const l = new THREE.DirectionalLight('#ffb871', 6.6)
  l.position.copy(SUN).multiplyScalar(2.2)
  l.castShadow = true
  l.shadow.mapSize.set(2048, 2048)
  Object.assign(l.shadow.camera, { left: -0.62, right: 0.62, top: 0.62, bottom: -0.62, near: 0.6, far: 3.4 })
  l.shadow.bias = -0.0003
  l.shadow.normalBias = 0.0007
  l.shadow.radius = 2.2
  return l
}
export { fresnel, color, texture, uv, vec4, min, model }
