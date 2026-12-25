import * as THREE from 'three/webgpu'
import { attribute, Fn, instanceIndex, float, materialColor, mix, normalWorld, positionLocal, positionPrevious, positionWorld, smoothstep, vec3 } from 'three/tsl'
import { random } from '@core/feel'
import { part } from '@core/assets'
import type { Slots } from './facade.ts'
import type { Glow } from './light.ts'
import type { Layout } from './layout.ts'
import { mesher, place, Skin } from './mesher.ts'

/** Light from the windows for anything that is not the wall. */
export function litBy(light: Glow, albedo: any, n: any = normalWorld) {
  const P: any = positionWorld
  const sky = light.uSky.mul(n.y.mul(0.35).add(0.5)).mul(0.8)
  const bounce = vec3(0.09, 0.058, 0.034).mul(smoothstep(9, 0, P.y))
  return albedo.mul(light.irradiance(P, n).mul(1.8).add(sky.mul(1.6)).add(bounce))
}

/**
 * A position that sways. `by(t)` is the way from rest at time `t`. The picture is averaged over many frames, so it has to
 * know where each point was a moment ago; left alone it takes the resting place for that, and the edges fall apart into dots.
 */
export function swaying(uTime: any, by: (t: any, before: boolean) => any) {
  return (Fn as any)(() => {
    const rest: any = (positionLocal as any).toVar()
    ;(positionPrevious as any).assign(rest.add(by(uTime.sub(1 / 60), true)))
    return rest.add(by(uTime, false))
  })()
}

/** Pots and what grows in them. Leaves are cheap; there are a lot of them. */
export function plants(slots: Slots, L: Layout, light: Glow, uTime: any, reduced: boolean) {
  const rng = random('green things')
  const pos: number[] = [], nor: number[] = [], tint: number[] = [], sway: number[] = []
  const c = new THREE.Color()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3()
  function leaf(root: THREE.Vector3, dir: THREE.Vector3, len: number, wide: number, hex: string, free: number) {
    c.set(hex).multiplyScalar(rng.range(0.6, 1.25))
    side.crossVectors(dir, up.set(rng.range(-0.4, 0.4), 1, rng.range(-0.4, 0.4))).normalize().multiplyScalar(wide)
    n.crossVectors(side, dir).normalize()
    a.copy(root).addScaledVector(dir, len * 0.45)
    b.copy(root).addScaledVector(dir, len)
    b.y -= len * 0.18
    const v = [root, a.clone().add(side), b, root, b, a.clone().sub(side)]
    for (const q of v) { pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); tint.push(c.r, c.g, c.b); sway.push(free) }
  }
  const root = new THREE.Vector3(), dir = new THREE.Vector3()
  const pots = mesher()
  const pot = new THREE.CylinderGeometry(0.5, 0.36, 1, 14, 1)
  const rim = new THREE.CylinderGeometry(0.56, 0.54, 1, 14, 1)
  for (const s of slots.plants) {
    const r = Math.min(0.15, 0.09 + s.size * 0.06), h = r * 1.7
    const hex = rng.pick(['#8a4a32', '#8a4a32', '#6f6c66', '#3c5568', '#9a8d74'])
    pots.add(pot, place(s.x, s.y + h / 2, s.z, 0, 0, 0, r * 2, h, r * 2), hex, Skin.paint)
    pots.add(rim, place(s.x, s.y + h, s.z, 0, 0, 0, r * 2, 0.035, r * 2), hex, Skin.paint)
    const kind = rng.int(0, 3)
    const top = s.y + h
    if (kind === 0) for (let i = 0; i < 16; i++) { // mother-in-law's tongue
      root.set(s.x + rng.range(-0.05, 0.05), top - 0.02, s.z + rng.range(-0.05, 0.05))
      dir.set(rng.range(-0.28, 0.28), 1, rng.range(-0.28, 0.28)).normalize()
      leaf(root, dir, s.size * rng.range(0.6, 1), 0.026, rng.pick(['#5c7a3f', '#48683c', '#7f8f4c']), 0.2)
    } else if (kind === 1) for (let v = 0; v < 6; v++) { // money plant, spilling over
      let x = s.x + rng.range(-0.08, 0.08), y = top, z = s.z + 0.05
      const dx = rng.range(-0.035, 0.035)
      for (let i = 0; i < 9 + s.size * 11; i++) {
        x += dx + rng.range(-0.02, 0.02); y += i < 3 ? 0.028 : -0.05; z += i < 4 ? 0.026 : 0.002
        root.set(x, y, z); dir.set(rng.range(-1, 1), rng.range(-0.5, 0.5), rng.range(0.1, 0.8)).normalize()
        leaf(root, dir, rng.range(0.07, 0.11), 0.034, rng.pick(['#5f8a42', '#7ba04e', '#4a7338']), Math.min(1, i / 9))
      }
    } else for (let i = 0; i < 70 + s.size * 120; i++) { // something bushy
      const q = Math.pow(rng(), 0.6), t = rng.range(0, 6.283), y = rng.range(0.12, 1)
      const w = s.size * 0.42 * Math.sin(Math.min(1, y * 1.05) * 2.6 + 0.25)
      root.set(s.x + Math.cos(t) * q * w, top + y * s.size * 0.85, s.z + Math.sin(t) * q * w * 0.8)
      dir.set(Math.cos(t), rng.range(-0.3, 0.7), Math.sin(t)).normalize()
      leaf(root, dir, rng.range(0.06, 0.12), 0.026, kind === 2 ? '#466b38' : '#5b7a4a', y)
      if (kind === 3 && rng.chance(0.08)) leaf(root, dir, 0.05, 0.03, rng.pick(['#c8574a', '#d9a3a8', '#d8b14a']), y)
    }
  }
  const trunk = L.tall ? null : tree(leaf, pots, rng)
  void trunk
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1))
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.55 })
  const T: any = attribute('tint', 'vec3')
  const N: any = normalWorld
  m.colorNode = T
  // Leaves let about a third of the light through, which is what makes a plant in a lit window look alive.
  m.emissiveNode = litBy(light, T).add(T.mul(light.irradiance(positionWorld, N.negate())).mul(vec3(0.7, 0.85, 0.35)))
  if (!reduced) {
    const p: any = positionLocal
    const k = attribute('sway', 'float') as any
    m.positionNode = swaying(uTime, (t) => vec3(t.mul(1.3).add(p.x.mul(1.7)).add(p.y.mul(2)).sin(), t.mul(1.9).add(p.x.mul(9)).sin().mul(0.4), t.mul(1.1).add(p.y.mul(3)).sin().mul(0.5)).mul(k.mul(0.013)))
  }
  const leaves = new THREE.Mesh(g, m)
  leaves.receiveShadow = true
  leaves.castShadow = true
  leaves.frustumCulled = false
  return { leaves, pots }
}

/** One street tree at the edge of the picture, holding the lamp light. */
function tree(leaf: (r: THREE.Vector3, d: THREE.Vector3, l: number, w: number, hex: string, f: number) => void, m: ReturnType<typeof mesher>, rng: ReturnType<typeof random>) {
  const base = new THREE.Vector3(-15.9, 0, 3.5)
  const bark = '#3b2f27'
  const tips: THREE.Vector3[] = []
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const mid = from.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(rng.range(-0.1, 0.1), 0, rng.range(-0.1, 0.1)).multiplyScalar(len))
    const to = from.clone().addScaledVector(dir, len)
    m.tube([from, mid, to], r, bark, Skin.plaster, depth > 2 ? 9 : 5, 3)
    if (depth === 0) { tips.push(to, mid); return }
    if (depth < 3) tips.push(to)
    const n = depth > 2 ? 3 : rng.int(2, 3)
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new THREE.Vector3(rng.range(-0.85, 0.85), rng.range(-0.15, 0.5), rng.range(-0.7, 0.5))).normalize()
      grow(to, d, len * rng.range(0.62, 0.8), r * 0.62, depth - 1)
    }
  }
  grow(base, new THREE.Vector3(0.05, 1, 0).normalize(), 2.7, 0.15, 4)
  const r = new THREE.Vector3(), d = new THREE.Vector3()
  for (const t of tips) for (let i = 0; i < 15; i++) {
    r.set(t.x + rng.normal() * 0.34, t.y + rng.normal() * 0.26, t.z + rng.normal() * 0.34)
    d.set(rng.range(-1, 1), rng.range(-0.9, 0.3), rng.range(-1, 1)).normalize()
    leaf(r, d, rng.range(0.13, 0.21), 0.05, rng.pick(['#4d6b35', '#5d7a3c', '#3f5c30']), 1.6)
  }
}

/** Cloth on lines. Lit from the front by the street and from behind by whoever is at home. */
export function washing(slots: Slots, L: Layout, light: Glow, uTime: any, reduced: boolean) {
  const rng = random('washing')
  const pos: number[] = [], tint: number[] = [], info: number[] = [], index: number[] = []
  const c = new THREE.Color()
  const lines = mesher()
  const wide = (kind: string, v: number) => kind === 'shirt' ? (v < 0.3 ? 0.5 + 0.42 * smooth01(1 - v / 0.3) * 0.9 + (v < 0.28 ? 0.18 : 0) : 0.5) : kind === 'vest' ? (v < 0.25 ? 0.3 : 0.44) : kind === 'trousers' ? 0.42 : 1
  function hang(kind: string, x: number, y: number, z: number, w: number, h: number, hex: string) {
    const nx = kind === 'sheet' ? 22 : 9, ny = 9, from = pos.length / 3
    c.set(hex)
    const seed = rng.range(0, 9)
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny
      let q = (u - 0.5) * w * (kind === 'sheet' || kind === 'towel' ? 1 : wide(kind, v) * 1.35)
      if (kind === 'trousers' && v > 0.35) q += Math.sign(u - 0.5) * (v - 0.35) * 0.06
      const sag = kind === 'shirt' && v < 0.3 ? Math.abs(u - 0.5) ** 2 * h * 0.62 : 0
      pos.push(x + q, y - v * h - sag, z + Math.sin(u * w * 13 + seed) * 0.026 * (0.35 + v) + 0.012)
      const band = kind === 'towel' && (Math.abs(v - 0.86) < 0.06) ? 0.5 : 1
      tint.push(c.r * band, c.g * band, c.b * band)
      info.push(v, seed + x)
      if (i < nx && j < ny && !(kind === 'trousers' && v > 0.38 && i === 4)) { const a = from + j * (nx + 1) + i; index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
    }
  }
  for (const s of slots.washing) {
    lines.tube([new THREE.Vector3(s.x0, s.y + 0.02, s.z), new THREE.Vector3((s.x0 + s.x1) / 2, s.y - 0.03, s.z), new THREE.Vector3(s.x1, s.y + 0.02, s.z)], 0.006, '#77766c', Skin.rubber, 4, 6)
    for (const x of [s.x0, s.x1]) lines.rod(x, s.y + 0.02, s.z, x, s.y + 0.02, s.z - 0.85, 0.012, '#3a3936', Skin.metal)
    let x = s.x0 + 0.12
    while (x < s.x1 - 0.3) {
      const kind = rng.pick(['shirt', 'towel', 'shirt', 'trousers', 'vest', 'sheet', 'shirt'])
      const w = { shirt: 0.56, towel: 0.42, trousers: 0.5, vest: 0.46, sheet: 0.95 }[kind]!
      const h = { shirt: 0.66, towel: rng.range(0.55, 0.85), trousers: 0.9, vest: 0.58, sheet: rng.range(0.9, 1.15) }[kind]!
      if (x + w > s.x1) break
      hang(kind, x + w / 2, s.y - 0.01, s.z, w, h, rng.pick(['#cfc6b2', '#8d3f3a', '#3f5b7a', '#d3a44e', '#6d8a74', '#b9a9b5', '#c97a4a', '#46525c', '#d8d3c6']))
      x += w + rng.range(0.02, 0.16)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95 })
  const T: any = attribute('tint', 'vec3'), I: any = attribute('info', 'vec2'), N: any = normalWorld
  m.colorNode = T
  m.emissiveNode = litBy(light, T).add(T.mul(T.add(0.25)).mul(light.irradiance(positionWorld, N.negate())).mul(0.95))
  if (!reduced) {
    const p: any = positionLocal
    m.positionNode = swaying(uTime, (t) => {
      const gust = t.mul(0.83).add(I.y).sin().mul(t.mul(0.37).add(I.y.mul(0.3)).sin()).add(0.35)
      return vec3(t.mul(1.7).add(I.y.mul(2)).sin().mul(0.012), 0, gust.mul(0.14).add(t.mul(3.1).add(p.x.mul(7)).add(I.x.mul(4)).sin().mul(0.018))).mul(I.x.mul(I.x))
    })
  }
  const cloth = new THREE.Mesh(g, m)
  cloth.castShadow = cloth.receiveShadow = true
  cloth.frustumCulled = false
  void L
  return { cloth, lines }
}
const smooth01 = (k: number) => k * k * (3 - 2 * k)

/** Poles, wires, a bicycle: things made of rods. */
export function furniture(L: Layout, lamp: THREE.Vector3) {
  const m = mesher()
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const steel = '#4a4f4e'
  const px = lamp.x + (L.tall ? 0.7 : 1.15)
  m.add(new THREE.CylinderGeometry(0.052, 0.085, 5.5, 12, 1), place(px, 2.75, lamp.z - 0.35), steel, Skin.metal)
  m.add(new THREE.CylinderGeometry(0.13, 0.15, 0.5, 12, 1), place(px, 0.25, lamp.z - 0.35), steel, Skin.metal)
  m.tube([V(px, 5.4, lamp.z - 0.35), V(px + (lamp.x - px) * 0.15, 5.72, lamp.z - 0.32), V(px + (lamp.x - px) * 0.6, 5.72, lamp.z - 0.1), V(lamp.x, lamp.y + 0.24, lamp.z)], 0.03, steel, Skin.metal, 7, 6)
  const shade = new THREE.CylinderGeometry(0.06, 0.26, 0.17, 18, 1, true)
  m.add(shade, place(lamp.x, lamp.y + 0.2, lamp.z), '#59615e', Skin.metal)
  // Wires that cross the street and leave the picture.
  const wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, r = 0.011) => { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 12; i++) { const k = i / 12; const p = a.clone().lerp(b, k); p.y -= sag * 4 * k * (1 - k); pts.push(p) } m.tube(pts, r, '#141517', Skin.rubber, 4, 2) }
  if (!L.tall) {
    wire(V(px, 5.35, lamp.z - 0.35), V(19, 6.4, 3.6), 0.75)
    wire(V(px, 5.2, lamp.z - 0.35), V(19, 6.1, 3.6), 0.95, 0.008)
    wire(V(px, 5.35, lamp.z - 0.35), V(-24, 6.0, 3.8), 0.45)
    wire(V(px, 5.25, lamp.z - 0.35), V(3.4, 6.0, 0.6), 0.5, 0.008)
    wire(V(-2, L.roof + 1, 0), V(9, 12, 21), 1.5, 0.007)
    wire(V(14.6, L.roof + 1.2, 0), V(23, 10.6, 2), 0.8, 0.012)
    wire(V(-14.6, L.roof + 1.0, 0), V(-22, 8.6, 1), 0.6, 0.012)
  } else { wire(V(px, 5.3, lamp.z - 0.35), V(-7, 5.9, 3.6), 0.35); wire(V(px, 5.15, lamp.z - 0.35), V(-7, 5.6, 3.6), 0.5, 0.008) }
  bicycle(m, L.tall ? -0.55 : -7.4, 0.42)
  if (!L.tall) bicycle(m, 6.75, 0.35, true)
  return m
}

function bicycle(m: ReturnType<typeof mesher>, x: number, z: number, flip = false) {
  const s = flip ? -1 : 1
  const hex = flip ? '#5a2f2a' : '#23302f'
  const lean = 0.13
  const P = (a: number, b: number) => new THREE.Vector3(x + a * s, b, z + 0.12 - b * lean)
  const wheel = new THREE.TorusGeometry(0.335, 0.017, 6, 30)
  for (const a of [-0.53, 0.53]) {
    m.add(wheel, place(x + a * s, 0.355, z + 0.12 - 0.355 * lean, -lean, 0, 0), '#101112', Skin.rubber)
    for (let i = 0; i < 9; i++) { const t = (i / 9) * Math.PI; const c = Math.cos(t) * 0.33, q = Math.sin(t) * 0.33; const u = P(a + c * s, 0.355 + q), w = P(a - c * s, 0.355 - q); m.rod(u.x, u.y, u.z, w.x, w.y, w.z, 0.0032, '#8d9090', Skin.metal, 3) }
    const g = new THREE.TorusGeometry(0.37, 0.012, 5, 16, 2.3); g.rotateZ(a < 0 ? 0.7 : 0.9)
    m.add(g, place(x + a * s, 0.355, z + 0.12 - 0.355 * lean, -lean, 0, 0), hex, Skin.paint)
  }
  const t = (a: THREE.Vector3, b: THREE.Vector3, r = 0.015, h = hex) => m.rod(a.x, a.y, a.z, b.x, b.y, b.z, r, h, Skin.paint, 6)
  const crank = P(-0.06, 0.3), seat = P(-0.2, 0.82), headT = P(0.36, 0.84), headB = P(0.4, 0.66), back = P(-0.53, 0.355), front = P(0.53, 0.355)
  t(crank, seat); t(P(-0.19, 0.76), headT); t(crank, headB); t(back, crank, 0.01); t(back, P(-0.19, 0.74), 0.01); t(headB, front, 0.012); t(headB, P(0.34, 0.96), 0.013)
  const bar = P(0.34, 0.97)
  m.tube([new THREE.Vector3(bar.x - 0.12 * s, bar.y - 0.02, bar.z + 0.27), bar, new THREE.Vector3(bar.x - 0.12 * s, bar.y - 0.02, bar.z - 0.25)], 0.011, '#9a9c98', Skin.metal, 6, 4)
  m.box(Math.min(seat.x - 0.13, seat.x + 0.13), 0.83, seat.z - 0.06, Math.max(seat.x - 0.13, seat.x + 0.13), 0.88, seat.z + 0.06, '#2a1d17', Skin.paint)
  t(P(-0.2, 0.62), P(-0.72, 0.64), 0.008); t(P(-0.53, 0.4), P(-0.66, 0.63), 0.006)
}

export function plainMaterial(light: Glow) {
  const m = new THREE.MeshStandardNodeMaterial()
  const T: any = attribute('tint', 'vec3'), S: any = attribute('skin', 'float')
  m.colorNode = T
  m.roughnessNode = mix(float(0.85), float(0.45), smoothstep(1.5, 2.5, S))
  m.emissiveNode = litBy(light, T)
  return m
}

/** The few scanned things. They come in after the first picture, while the lights are still going on. */
export async function props(slots: Slots, L: Layout, light: Glow) {
  const group = new THREE.Group()
  const adopt = (m: THREE.Material) => {
    const n = m as THREE.MeshStandardNodeMaterial
    if ((n as any).userData.lit) return n
    n.userData.lit = true
    n.emissiveNode = litBy(light, (materialColor as any).rgb.mul(1.5).add(0.012))
    return n
  }
  const many = async (id: string, name: string, at: THREE.Matrix4[]) => {
    if (!at.length) return
    const g = await part(id, name)
    g.updateMatrixWorld(true)
    g.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const q = new THREE.InstancedMesh(mesh.geometry, adopt(mesh.material as THREE.Material), at.length)
      at.forEach((m, i) => q.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(m, mesh.matrixWorld)))
      q.castShadow = q.receiveShadow = true
      q.frustumCulled = false
      group.add(q)
    })
  }
  const air = (old: boolean) => slots.aircon.filter((a) => a.old === old).map((a) => place(a.x, a.y, a.z + 0.2, 0, 0, 0, 0.92))
  const jobs: Promise<unknown>[] = [
    many('exterior_aircon_unit', 'exterior_aircon_unit', air(false)),
    many('exterior_aircon_unit', 'exterior_aircon_unit_rusted', air(true)),
  ]
  if (!L.tall) jobs.push(
    many('covered_car', 'covered_car', [place(16.4, -0.15, 4.5, 0, Math.PI / 2 - 0.02, 0)]),
    many('plastic_monobloc_chair_01', 'plastic_monobloc_chair_01', [place(9.0, 0, 1.75, 0, 0.6, 0), place(12.6, 0, 1.55, 0, -0.9, 0)]),
    many('plastic_crate_02', 'plastic_crate_02', [place(-11.2, 0, 0.75, 0, 0.1, 0), place(-11.15, 0.255, 0.75, 0, -0.2, 0), place(-10.6, 0, 0.9, 0, 0.5, 0), place(9.4, 0, 0.7, 0, 0.2, 0)]),
    many('trashbag', 'trashbag', [place(-3.75, 0, 0.5, 0, 1, 0), place(-3.3, 0, 0.62, 0, 2.6, 0)]),
  )
  await Promise.all(jobs.map((j) => j.catch((e) => console.warn(String(e)))))
  return group
}
void instanceIndex
