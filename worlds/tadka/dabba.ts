// The masala dabba and the plate beside it. Heaps are real height maps: fingers leave dents that stay.
import * as THREE from 'three/webgpu'
import { float, length, mix, positionLocal, uniform, vec2, vec3 } from 'three/tsl'
import { clamp, random } from '@core/feel'
import { COUNTER } from './dims'
import { fuse, join, rod, sheet, turned } from './geo'
import { steel } from './kitchen'
import { fbm2, noise2, smoothstep, bump, perlin } from './optics'
import { shapes, skin } from './foodview'

const V = THREE.Vector3
const rnd = random('dabba')

export type Take = 'rai' | 'jeera' | 'urad' | 'patta' | 'mirch' | 'lasun' | 'haldi' | 'lalmirch'
export interface Source {
  take: Take | null
  /** Where the fingers go, world space, and how wide it is. */
  at: THREE.Vector3
  radius: number
  /** Surface height under a point, world space. */
  height(x: number, z: number): number
  /** Fingers went in here. */
  dent(x: number, z: number, amount: number): void
}

const BOWL = 0.0285
const M = 22

function heap(level: number, mound: number, rough: number) {
  const f = new Float32Array(M * M)
  const span = BOWL * 2.1
  const sx = rnd() * 9, sz = rnd() * 9
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = (i / (M - 1) - 0.5) * span, z = (j / (M - 1) - 0.5) * span, r = Math.hypot(x, z) / BOWL
    f[j * M + i] = level + mound * (1 - r * r) + rough * (Math.sin(x * 210 + sx) * Math.cos(z * 260 + sz) + 0.6 * Math.sin(x * 90 + z * 130 + sz))
  }
  const read = (x: number, z: number) => {
    const u = clamp((x / span + 0.5) * (M - 1), 0, M - 1.001), v = clamp((z / span + 0.5) * (M - 1), 0, M - 1.001)
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * M + i
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + M] * (1 - a) + f[k + M + 1] * a) * b
  }
  const dent = (x: number, z: number, amount: number) => {
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const dx = (i / (M - 1) - 0.5) * span - x, dz = (j / (M - 1) - 0.5) * span - z, d = Math.hypot(dx, dz * 1.25)
      // A hole with the small wall that fingers push up.
      f[j * M + i] = Math.max(0.004, f[j * M + i] - amount * Math.exp(-((d / 0.0085) ** 2)) + amount * 0.3 * Math.exp(-(((d - 0.0135) / 0.0045) ** 2)))
    }
  }
  return { read, dent }
}

const POWDER: Record<string, [number, number, number]> = { haldi: [0.62, 0.26, 0.009], lalmirch: [0.36, 0.028, 0.008], dhania: [0.3, 0.19, 0.085] }

export function dabba(at: THREE.Vector3) {
  const group = new THREE.Group()
  group.position.copy(at)
  const sources: Source[] = []
  const tin = steel({ brush: 'round', rough: 0.2, dirt: 0.25 })
  const cup = steel({ brush: 'none', rough: 0.17, dirt: 0.2 })
  const box = new THREE.Mesh(turned([[0, 0.0002], [0.0955, 0.0002], [0.098, 0.0028], [0.098, 0.05], [0.0994, 0.0516], [0.0986, 0.0528], [0.0972, 0.0516], [0.0966, 0.003], [0.093, 0.0012], [0, 0.0012]], 128, 0.0012), tin)
  group.add(box)
  const katori = turned([[0, 0.0014], [0.024, 0.0014], [0.0282, 0.006], [0.0294, 0.031], [0.0306, 0.0318], [0.0302, 0.0326], [0.0288, 0.0318], [0.0275, 0.0066], [0.0235, 0.0024], [0, 0.0024]], 72, 0.001)
  const order: (Take | 'dhania' | 'methi')[] = ['rai', 'haldi', 'jeera', 'dhania', 'urad', 'methi', 'lalmirch']
  order.forEach((what, n) => {
    const a = n === 0 ? 0 : ((n - 1) / 6) * Math.PI * 2 + 0.55
    const c = new V(n === 0 ? 0 : Math.cos(a) * 0.0628, 0.0012, n === 0 ? 0 : Math.sin(a) * 0.0628)
    const bowl = new THREE.Mesh(katori, cup)
    bowl.position.copy(c)
    group.add(bowl)
    const powder = what === 'haldi' || what === 'lalmirch' || what === 'dhania'
    const h = heap(powder ? 0.0185 + rnd() * 0.005 : 0.0205 + rnd() * 0.004, powder ? 0.0052 : 0.0036, powder ? 0.0007 : 0.0004)
    // Nobody fills a dabba and leaves it: there are marks from yesterday.
    for (let k = 0; k < 2; k++) h.dent(rnd.range(-0.01, 0.01), rnd.range(-0.008, 0.012), rnd.range(0.0015, 0.004))
    const g = sheet(48, 16, (u, v, o) => { const r = v * 0.0279, w = u * Math.PI * 2; o.set(Math.cos(w) * r, h.read(Math.cos(w) * r, Math.sin(w) * r), Math.sin(w) * r) })
    const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.98 })
    const tint = POWDER[what]
    if (tint) {
      const p = positionLocal
      const lump = perlin(p.mul(560)).mul(0.6).add(perlin(p.mul(1500)).mul(0.4))
      m.colorNode = uniform(new V(...tint)).mul(float(0.9).add(lump.mul(0.34)))
      m.normalNode = bump(lump.mul(0.0005))
      m.sheen = 0.25; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(tint[0], tint[1], tint[2])
    } else what === 'rai' ? m.color.setRGB(0.012, 0.007, 0.005) : what === 'jeera' ? m.color.setRGB(0.06, 0.036, 0.015) : what === 'urad' ? m.color.setRGB(0.4, 0.32, 0.19) : m.color.setRGB(0.2, 0.11, 0.025)
    const top = new THREE.Mesh(g, m)
    top.position.copy(c)
    if (!tint) top.position.y -= 0.0012
    group.add(top)

    let seeds: THREE.InstancedMesh | null = null
    const spots: { x: number; z: number; lift: number; q: THREE.Quaternion; s: number }[] = []
    if (!tint) {
      const kind = what === 'methi' ? 'methi' : (what as 'rai' | 'jeera' | 'urad')
      const count = { rai: 640, jeera: 460, urad: 330, methi: 430 }[kind]
      const geo = kind === 'rai' ? new THREE.IcosahedronGeometry(0.00135, 1) : kind === 'methi' ? methi() : shapes[kind](true)
      const list = new Float32Array(count)
      const mat4 = kind === 'methi' ? methiSkin() : skin(kind, false)
      seeds = new THREE.InstancedMesh(geo, mat4, count)
      for (let i = 0; i < count; i++) {
        list[i] = rnd()
        const r = Math.sqrt((i + 0.5) / count) * 0.0272, w = i * 2.39996 + rnd() * 0.5
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd.normal() * 0.35, rnd() * 6.283, rnd.normal() * 0.35))
        if (kind === 'urad' && rnd() < 0.4) q.multiply(new THREE.Quaternion(1, 0, 0, 0))
        spots.push({ x: Math.cos(w) * r, z: Math.sin(w) * r, lift: rnd.range(-0.0004, 0.0011), q, s: clamp(1 + rnd.normal() * 0.1, 0.75, 1.3) })
      }
      geo.setAttribute('seed', new THREE.InstancedBufferAttribute(list, 1))
      seeds.position.copy(c)
      seeds.receiveShadow = true
      group.add(seeds)
    }
    const m4 = new THREE.Matrix4(), p1 = new V(), s1 = new V()
    const settle = () => {
      if (seeds) {
        spots.forEach((s, i) => seeds!.setMatrixAt(i, m4.compose(p1.set(s.x, h.read(s.x, s.z) + s.lift, s.z), s.q, s1.setScalar(s.s))))
        seeds.instanceMatrix.needsUpdate = true
      }
      const pos = g.attributes.position
      for (let i = 0; i < pos.count; i++) pos.setY(i, h.read(pos.getX(i), pos.getZ(i)))
      pos.needsUpdate = true
      g.computeVertexNormals()
      g.attributes.normal.needsUpdate = true
    }
    settle()
    const wx = at.x + c.x, wy = at.y + c.y, wz = at.z + c.z
    sources.push({
      take: what === 'dhania' || what === 'methi' ? null : what, at: new V(wx, wy + 0.023, wz), radius: 0.029,
      height: (x, z) => wy + h.read(x - wx, z - wz),
      dent(x, z, amount) {
        h.dent(clamp(x - wx, -0.017, 0.017), clamp(z - wz, -0.017, 0.017), amount)
        for (const s of spots) if (Math.hypot(s.x - (x - wx), s.z - (z - wz)) < 0.012) { s.q.setFromEuler(new THREE.Euler(rnd.normal() * 0.5, rnd() * 6.283, rnd.normal() * 0.5)); s.lift = rnd.range(-0.0004, 0.0012) }
        settle()
      },
    })
  })
  // The little spoon that never leaves.
  const spoon = join(
    sheet(24, 10, (u, v, o) => { const r = v, w = u * Math.PI * 2; o.set(Math.cos(w) * r * 0.0082 + 0.0, 0.0034 * r * r, Math.sin(w) * r * 0.0062) }),
    rod([new V(0.007, 0.0032, 0), new V(0.018, 0.0058, 0), new V(0.036, 0.0085, 0), new V(0.056, 0.0094, 0)], 0.0013, 20, 8),
  )
  const s = new THREE.Mesh(spoon, steel({ brush: 'none', rough: 0.2, dirt: 0.2 }))
  ;(s.material as THREE.Material).side = THREE.DoubleSide
  s.position.set(0.028, 0.0305, -0.05); s.rotation.set(0.1, 0.5, 0.18)
  group.add(s)
  group.traverse((o) => { if (!(o as any).isInstancedMesh) { o.castShadow = o.receiveShadow = true } })
  return { group: fuse(group), sources }
}

function methi() {
  return sheet(9, 5, (u, v, o) => {
    const t = v * Math.PI, w = u * Math.PI * 2, x = -Math.cos(t), r = Math.sin(t)
    const box = 1 / Math.pow(Math.abs(Math.cos(w)) ** 4 + Math.abs(Math.sin(w)) ** 4, 0.25)
    o.set(x * 0.0021, Math.cos(w) * r * 0.001 * box, Math.sin(w) * r * 0.0014 * box - 0.0003 * x)
  })
}
function methiSkin() {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.62, metalness: 0 })
  m.colorNode = mix(vec3(0.42, 0.235, 0.05), vec3(0.58, 0.37, 0.1), noise2(positionLocal.xz.mul(900)))
  return m
}

/** A steel plate with what came from the tap a minute ago: curry leaves on the stem, chillies, garlic. */
export function plate(at: THREE.Vector3) {
  const group = new THREE.Group()
  group.position.copy(at)
  const metal = steel({ brush: 'round', rough: 0.19, dirt: 0.12 })
  const dish = new THREE.Mesh(turned([[0, 0.0006], [0.076, 0.0006], [0.084, 0.0125], [0.0885, 0.0135], [0.0888, 0.0146], [0.0838, 0.0138], [0.0752, 0.0018], [0, 0.0018]], 128, 0.0014), metal)
  group.add(dish)
  const sources: Source[] = []

  const leafGeo = shapes.patta(), leafMat = skin('patta', false)
  // All three sprigs are one mesh. The top one is written last, so taking leaves is only drawing fewer.
  const LEAVES = 13, SPRIGS = 3
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, LEAVES * SPRIGS)
  leafGeo.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: LEAVES * SPRIGS }, () => rnd()), 1))
  const stemMat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.55 })
  stemMat.colorNode = mix(vec3(0.13, 0.17, 0.035), vec3(0.17, 0.085, 0.035), noise2(positionLocal.xz.mul(160)))
  for (let n = 0; n < SPRIGS; n++) {
    const g = new THREE.Group()
    const curve = new THREE.CatmullRomCurve3([new V(-0.058, 0.0015, 0.006), new V(-0.03, 0.005, 0.001), new V(0, 0.0065, -0.002), new V(0.03, 0.006, 0.001), new V(0.052, 0.0035, 0.007)])
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.00085, 7), stemMat))
    g.position.set([-0.012, 0.004, -0.004][n], 0.001 + n * 0.0042, [-0.03, -0.012, -0.046][n])
    g.rotation.y = [0.22, -0.18, 0.55][n]
    g.updateMatrix()
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new V(), s = new V()
    for (let i = 0; i < LEAVES; i++) {
      const last = i === LEAVES - 1
      const t = last ? 1 : 0.14 + (Math.floor(i / 2) / (LEAVES / 2)) * 0.88
      const side = i % 2 ? 1 : -1
      curve.getPoint(Math.min(1, t), p)
      const size = (last ? 0.9 : 0.72 + 0.4 * Math.sin(Math.min(1, t) * Math.PI)) * rnd.range(0.88, 1.08)
      const yaw = last ? -0.15 : side * -(0.82 + rnd.normal() * 0.12)
      e.set(rnd.normal() * 0.22 + side * 0.12, yaw, rnd.range(-0.06, 0.13), 'YXZ')
      q.setFromEuler(e)
      p.add(new V(0.0205 * size, 0, 0).applyQuaternion(q))
      p.y = Math.max(0.0032, p.y + rnd() * 0.004)
      leaves.setMatrixAt(n * LEAVES + i, m4.compose(p, q, s.setScalar(size)).premultiply(g.matrix))
    }
    group.add(g)
  }
  group.add(leaves)
  const flatY = at.y + 0.008
  sources.push({
    take: 'patta', at: new V(at.x - 0.002, flatY + 0.004, at.z - 0.028), radius: 0.043, height: () => flatY + 0.006,
    dent() {
      // Pulled off the stem, and they do not grow back until there are none.
      leaves.count = leaves.count > 0 ? Math.max(0, leaves.count - 5) : LEAVES * SPRIGS - 5
    },
  })

  const chilli = shapes.mirch(), chilliMat = skin('mirch', false)
  const spots: [number, number, number, number][] = [[0.03, 0.026, 0.55, 0], [0.006, 0.034, 0.18, 0], [0.022, 0.043, -0.25, 0], [0.018, 0.03, 1.05, 1], [-0.006, 0.043, 0.7, 1]]
  const pods = spots.map(([x, z, a, up]) => {
    const g = chilli.clone()
    const s = rnd()
    g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(s), 1))
    const m = new THREE.Mesh(g, chilliMat)
    m.position.set(x, 0.0062 + up * 0.0072, z); m.rotation.set(rnd() * 0.8, a, (up ? 0.12 : 0) * (rnd() - 0.5)); m.scale.setScalar(rnd.range(0.88, 1.06))
    return m
  })
  const shown = (list: THREE.Mesh[]) => {
    const heap = new THREE.Group().add(...list), each = list[0].geometry.index?.count ?? list[0].geometry.attributes.position.count
    const one = fuse(heap).children[0] as THREE.Mesh
    group.add(one)
    return (n: number) => { one.geometry.setDrawRange(0, n * each); one.visible = n > 0 }
  }
  const showPods = shown(pods)
  let pod = pods.length
  sources.push({
    take: 'mirch', at: new V(at.x + 0.014, flatY + 0.006, at.z + 0.035), radius: 0.031, height: () => flatY + 0.007,
    dent() { if (pod === 0) pod = pods.length; showPods(--pod) },
  })

  const clove = shapes.lasun(), cloveMat = skin('lasun', false)
  const cloves: THREE.Mesh[] = []
  for (let i = 0; i < 9; i++) {
    const g = clove.clone()
    g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(rnd()), 1))
    const m = new THREE.Mesh(g, cloveMat)
    const a = i * 2.4, r = 0.0048 * Math.sqrt(i)
    m.position.set(-0.047 + Math.cos(a) * r, 0.0038 + (i < 5 ? 0 : 0.0004) + (i % 3 === 2 ? 0.0034 : 0), 0.03 + Math.sin(a) * r)
    m.rotation.set(rnd.normal() * 0.35, rnd() * 6, rnd.normal() * 0.3); m.scale.setScalar(rnd.range(0.9, 1.25))
    cloves.push(m)
  }
  const showCloves = shown(cloves)
  let left = cloves.length
  sources.push({
    take: 'lasun', at: new V(at.x - 0.047, flatY + 0.001, at.z + 0.03), radius: 0.02, height: () => flatY + 0.001,
    dent() { if (left < 3) left = cloves.length; showCloves(left -= 3) },
  })
  // Rinse water, still standing on the steel.
  const water = new THREE.MeshPhysicalNodeMaterial({ color: '#b9b4ab', roughness: 0.04, metalness: 0.85 })
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), water, 70)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion()
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.07, s = 0.0007 * Math.exp(rnd.normal() * 0.5); beads.setMatrixAt(i, m4.compose(new V(Math.cos(a) * r, 0.0018, Math.sin(a) * r), q, new V(s * 1.3, s * 0.6, s * 1.15))) }
  beads.receiveShadow = true
  group.add(beads)
  group.traverse((o) => { if (o !== beads) o.castShadow = o.receiveShadow = true })
  return { group: fuse(group), sources }
}
void [COUNTER, length, fbm2, smoothstep, vec2]
