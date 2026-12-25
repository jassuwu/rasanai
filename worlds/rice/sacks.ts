import * as THREE from 'three/webgpu'
import { attribute, color, float, fract, mix, mx_noise_float, vec2, positionLocal, sin, smoothstep, uv, vec3, instanceIndex, normalLocal, uniform } from 'three/tsl'
import { surface } from '@core/assets'
import { random } from '@core/feel'
import { MOUTH, RIM, mouth, rimHeight } from './sim/units'

/** Smooth noise that closes on itself around a circle. */
function ringNoise(seed: number) {
  const rnd = random('ring' + seed)
  const waves = Array.from({ length: 14 }, (_, i) => ({ k: i < 5 ? i + 2 : 6 + Math.floor(rnd() * 26), v: (rnd() - 0.5) * 9, p: rnd() * 6.28, a: 1 / (1 + i * 0.35) }))
  return (a: number, v: number, sharp = 1) => {
    let s = 0
    for (const w of waves) s += Math.sin(a * w.k + w.p + v * w.v * sharp) * w.a
    return s / 4
  }
}

/** A jute sack with its mouth rolled down. The mouth sits at the origin, the base `tall` below. */
export function sackGeometry(o: { tall: number; seed: number; scale?: number; exact?: boolean }) {
  const AROUND = 220
  const noise = ringNoise(o.seed), fine = ringNoise(o.seed + 50)
  const k = o.scale ?? 1
  const mouthR = (a: number) => (o.exact ? mouth(a) : MOUTH * k * (1 + 0.035 * noise(a, 0.3)))
  const top = (a: number) => (o.exact ? rimHeight(a) : 0.008 * noise(a, 1.7))
  // Cross-section from inside the rice, up over the roll, under it, and down the belly of the sack.
  const path: { r: number; y: number; roll: number; body: number }[] = []
  path.push({ r: 0, y: -0.07, roll: 0, body: 0 }, { r: 0, y: -0.03, roll: 0, body: 0 })
  for (let i = 0; i <= 15; i++) path.push({ r: 0, y: 0, roll: 1 + i / 15, body: 0 })
  const BODY = 26
  for (let i = 1; i <= BODY; i++) path.push({ r: 0, y: 0, roll: 0, body: i / BODY })
  const pos: number[] = [], uvs: number[] = [], shade: number[] = [], index: number[] = []
  let run = 0
  let last: [number, number] | null = null
  for (let j = 0; j < path.length; j++) {
    const c = path[j]
    let ref: [number, number] = [0, 0]
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2
      const m = mouthR(a), t = top(a)
      let r: number, y: number, dark = 1
      if (c.roll) {
        // from the inner side over the top to the outer underside
        const f = c.roll - 1
        const angle = Math.PI - f * Math.PI * 1.5
        const lump = 1 + 0.13 * noise(a, f * 1.4) + 0.05 * fine(a * 1, f * 3)
        const crease = 1 - 0.09 * Math.exp(-(((f - 0.62 - 0.05 * noise(a, 2)) / 0.05) ** 2))
        // Cloth rolled round a circle has to gather. The pleats run across the roll and fade on the inside.
        const pleat = Math.max(0, Math.sin(a * 23 + noise(a, 0.4) * 5 + f * 1.3)) ** 5 * smoothK(f, 0.12, 0.45) * (0.5 + 0.5 * noise(a, 4))
        const q = RIM * k * lump * crease * (1 - 0.17 * pleat) * (o.exact ? 0.97 : 1.05)
        dark = 1 - 0.5 * pleat - 0.25 * (1 - crease) / 0.09
        r = m + RIM * k * 0.85 + Math.cos(angle) * q
        y = t + Math.sin(angle) * q
      } else if (c.body) {
        const f = c.body
        const belly = Math.sin(Math.min(1, f * 1.06) * Math.PI * 0.82 + 0.28)
        const wide = m * (1.05 + 0.23 * belly) - (f > 0.94 ? (f - 0.94) * 0.7 : 0)
        const fold = 0.011 * noise(a, f * 1.6) + 0.005 * fine(a, f * 4) * (1 - f * 0.4)
        const pinch = 0.012 * Math.exp(-f * 9) * Math.sin(a * 19 + noise(a, 1) * 5)
        r = wide + fold + pinch
        y = -RIM * k * 0.75 - (o.tall - RIM * k * 0.75) * f
        dark = 0.45 + 0.55 * smoothK(f, 0, 0.12)
      } else { r = m - 0.001; y = c.y; dark = 0.5 }
      if (i === 0) ref = [r, y]
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r)
      uvs.push((i / AROUND) * 5.2 * k, 0)
      shade.push(dark)
    }
    if (last) run += Math.hypot(ref[0] - last[0], ref[1] - last[1])
    last = ref
    for (let i = 0; i <= AROUND; i++) uvs[(j * (AROUND + 1) + i) * 2 + 1] = run / 0.268
  }
  for (let j = 0; j < path.length - 1; j++) for (let i = 0; i < AROUND; i++) {
    const a = j * (AROUND + 1) + i, b = a + 1, c = a + AROUND + 1, d = c + 1
    index.push(a, b, c, b, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  // sew the seam of normals
  const n = g.attributes.normal
  for (let j = 0; j < path.length; j++) {
    const a = j * (AROUND + 1), b = a + AROUND
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l)
  }
  return g
}
const smoothK = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export async function jute(tint: string, stripe?: string) {
  const m = await surface('hessian_230', { repeat: 1, tint, normal: 1.6 })
  m.metalness = 0
  m.metalnessMap = null
  m.side = THREE.DoubleSide
  const { texture } = await import('three/tsl')
  const cloth = texture(m.map!, uv()).rgb
  // Hand-spun yarn is thick and thin along its length, which is what says cloth from across a room.
  const slub = mx_noise_float(uv().mul(vec2(11, 210))).add(mx_noise_float(uv().mul(vec2(190, 13)))).mul(0.24).add(1)
  // Numbers that differ from sack to sack are uniforms, so that all three share one shader.
  let c: any = cloth.mul(uniform(new THREE.Color(tint)) as any).mul(slub).mul(attribute('shade', 'float') as any)
  const u = fract(uv().x.div(5.2).mul(4))
  const band = smoothstep(0.1, 0.106, u).mul(smoothstep(0.15, 0.144, u)).add(smoothstep(0.17, 0.174, u).mul(smoothstep(0.188, 0.184, u)))
  c = mix(c, c.mul(uniform(new THREE.Color(stripe ?? '#ffffff')) as any).mul(2.6), band.mul(uniform(stripe ? 0.8 : 0)))
  // Dust of the shop in the folds, hands on the rim.
  const worn = fract(sin(positionLocal.x.mul(7).add(positionLocal.z.mul(11)).floor()).mul(437))
  m.colorNode = c.mul(worn.mul(0.08).add(0.96))
  m.roughnessNode = float(1)
  m.specularIntensity = 0.35
  return m
}

export interface Grocer { geometry: THREE.BufferGeometry; size: number; count: number; material: THREE.Material; heap: number; under: string; lie: number }

/** Heaps `count` things over the mouth of a sack. They never move: only the rice is for hands. */
export function pile(g: Grocer, scale: number, seed: string) {
  const rnd = random(seed)
  const group = new THREE.Group()
  const mesh = new THREE.InstancedMesh(g.geometry, g.material as any, g.count)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler()
  const R = MOUTH * scale * 0.985
  const height = (x: number, z: number) => { const r = Math.hypot(x, z) / R; return g.heap * Math.max(0, 1 - r * r) - 0.012 + 0.006 * Math.sin(x * 29 + 1) * Math.cos(z * 23) }
  for (let i = 0; i < g.count; i++) {
    const r = Math.sqrt(rnd()) * R, a = rnd() * 6.2832
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const h = height(x, z)
    n.set(height(x - 0.01, z) - height(x + 0.01, z), 0.02, height(x, z - 0.01) - height(x, z + 0.01)).normalize()
    q.setFromUnitVectors(up, n)
    q.multiply(qa.setFromEuler(e.set((rnd() - 0.5) * g.lie, rnd() * 6.28, (rnd() - 0.5) * g.lie)))
    p.set(x, h + (rnd() - 0.6) * g.size * 0.8, z)
    s.setScalar(0.84 + rnd() * 0.32)
    mesh.setMatrixAt(i, m.compose(p, q, s))
  }
  mesh.receiveShadow = true
  mesh.castShadow = false
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2, 30, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: g.under, roughness: 1 }))
  const pp = bed.geometry.attributes.position
  for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i), l = Math.hypot(x, z), k = l > R ? R / l : 1; pp.setXYZ(i, x * k, height(x * k, z * k) - g.size * 0.5, z * k) }
  bed.geometry.computeVertexNormals()
  group.add(mesh, bed)
  return group
}

const vary = (a: string, b: string, rare?: string) => {
  const r = fract(sin(float(instanceIndex).mul(12.9898)).mul(43758.5453)), r2 = fract(sin(float(instanceIndex).mul(78.233)).mul(24634.63))
  let c: any = mix(color(a), color(b), r)
  if (rare) c = mix(c, color(rare), smoothstep(0.93, 0.96, r2))
  return c
}

export function toor(): Grocer {
  const g = new THREE.SphereGeometry(0.0034, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)
  g.scale(1, 0.62, 0.9)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.42, side: THREE.DoubleSide })
  m.colorNode = vary('#c98a1f', '#e0a83a', '#8b5a18')
  return { geometry: g, size: 0.004, count: 7600, material: m, heap: 0.05, under: '#5b3b0e', lie: 5 }
}
export function masoor(): Grocer {
  const g = new THREE.SphereGeometry(0.003, 9, 6)
  g.scale(1, 0.42, 1)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5 })
  m.colorNode = vary('#b8441c', '#d6652c', '#7c3016')
  return { geometry: g, size: 0.003, count: 8200, material: m, heap: 0.042, under: '#4c1a0a', lie: 1.6 }
}
export function moong(): Grocer {
  const g = new THREE.SphereGeometry(0.0026, 8, 6)
  g.scale(1.25, 0.95, 0.95)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3 })
  m.colorNode = vary('#38491c', '#5a6a2b', '#8a8440')
  return { geometry: g, size: 0.004, count: 8200, material: m, heap: 0.045, under: '#161c0a', lie: 6 }
}
export function rajma(): Grocer {
  const g = new THREE.SphereGeometry(0.0075, 14, 9)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = x / 0.0075; p.setXYZ(i, x * 1.1, y * 0.62, z * 0.62 + t * t * 0.0026 - 0.001) }
  g.computeVertexNormals()
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.22, clearcoat: 0.4, clearcoatRoughness: 0.2 })
  m.colorNode = vary('#4a100c', '#6e1b13', '#35100e')
  return { geometry: g, size: 0.009, count: 1500, material: m, heap: 0.045, under: '#160504', lie: 6 }
}
export function chillies(): Grocer {
  const L = 0.066, SEG = 14, SIDES = 8
  const p: number[] = [], idx: number[] = [], part: number[] = []
  const rnd = random('chilli')
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG
    const stalk = t < 0.16
    const r = stalk ? 0.0011 + (t > 0.1 ? 0.0024 * ((t - 0.1) / 0.06) : 0) : 0.0062 * Math.sin(Math.min(1, (t - 0.12) * 4.5) * Math.PI / 2) * (1 - ((t - 0.16) / 0.84) ** 1.6 * 0.96)
    const cx = (t - 0.5) * L, bend = Math.sin(t * 2.6) * 0.017, cz = Math.sin(t * 5) * 0.004
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2
      const crumple = stalk ? 1 : 1 + (rnd() - 0.5) * 0.4 - 0.32 * Math.abs(Math.cos(a))
      p.push(cx, bend + Math.sin(a) * r * crumple * 0.7, cz + Math.cos(a) * r * crumple)
      part.push(stalk ? 0 : 1)
    }
  }
  for (let i = 0; i < SEG; i++) for (let s = 0; s < SIDES; s++) {
    const a = i * SIDES + s, b = i * SIDES + ((s + 1) % SIDES)
    idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); g.computeVertexNormals()
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, side: THREE.DoubleSide, clearcoat: 0.5, clearcoatRoughness: 0.3 })
  m.colorNode = mix(color('#6d5a2c'), vary('#5e0c07', '#97180d', '#3a0a06'), attribute('part', 'float') as any)
  void vec3; void normalLocal
  return { geometry: g, size: 0.02, count: 420, material: m, heap: 0.06, under: '#1c0403', lie: 1.5 }
}
