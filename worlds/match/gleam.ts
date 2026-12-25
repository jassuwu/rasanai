// What answers a match across a dark room: glass, crystal, glaze and old silver. Each keeps a small picture of the flame
// that slides over it, and winks, as the hand moves.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { random } from '@core/feel'
import { join, mesh, V } from './kit'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { cameraPosition, exp, float, Fn, fwidth, hash, instanceIndex, materialReference, normalWorld, normalWorldGeometry, positionWorld, reflect, sin, sqrt, uniform, varying, vec3, vec4 } = TSL as any

/** Where the flame is, how bright it looks from here, and what it does to the air around a thing. */
export const flameAt = uniform(new THREE.Vector3())
export const flameSeen = uniform(0)
/** Seconds, for what sways. */
export const swaying = uniform(0)

/** The flame as a surface facing `n` gives it back. `spread` is how far it is smeared, in radians: 0.02 for glass, 0.2 for dull brass. */
const image = (n: any, spread: any) => {
  const to = flameAt.sub(positionWorld)
  const far = to.length().max(0.05)
  const off = reflect(positionWorld.sub(cameraPosition).normalize(), n.normalize()).dot(to.div(far)).oneMinus().max(0)
  const own = float(0.009).div(far)
  // no smaller than the pixel it falls in, or it would crawl
  const bend = fwidth(n).length().mul(0.7)
  const wide = own.mul(own).add(float(spread).mul(spread)).add(bend.mul(bend))
  return exp(off.mul(-2).div(wide)).mul(own.div(sqrt(wide)))
}
const WARM = vec3(1, 0.62, 0.27)
const near = () => flameSeen.div(flameAt.sub(positionWorld).lengthSq().add(0.35))
/** Sugar and wax let a flame in from above and give it back at the sides, and a pale cloth throws some up from below. */
export const seeping = (albedo: any) => albedo.mul(vec3(1, 0.52, 0.24)).mul(flameSeen.div(flameAt.sub(positionWorld).lengthSq().add(0.03))).mul(normalWorldGeometry.y.clamp(0, 1).oneMinus()).mul(0.0045)
const graze = (n: any) => positionWorld.sub(cameraPosition).normalize().dot(n).abs().oneMinus()

const clear = (name: string) => {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  m.name = name
  return m
}

const glass = clear('glass')
glass.colorNode = Fn(() => {
  const n = normalWorldGeometry.normalize().toConst()
  const rim = graze(n).toConst()
  const back = rim.pow(4).mul(0.9).add(0.3)
  return vec4(WARM.mul(image(n, 0.05).mul(back).mul(flameSeen).mul(90)).add(vec3(1, 0.6, 0.3).mul(rim.pow(3).mul(0.2).add(0.004)).mul(near().min(2))), 1)
})()

const crystal = clear('crystal')
crystal.colorNode = Fn(() => {
  const one = varying(hash(instanceIndex).mul(6.283))
  const n0 = normalWorldGeometry.normalize()
  // hung on wire, never quite still
  const sway = vec3(sin(swaying.mul(0.9).add(one)), 0, sin(swaying.mul(1.13).add(one.mul(2)))).mul(0.045)
  const n = n0.add(sway).normalize().toConst()
  // light that went in through one facet comes out through two others, and the colours part on the way
  const a = n.zxy.mul(0.75).add(n).normalize().toConst(), b = n.yzx.mul(vec3(-0.7, 0.8, 0.7)).add(n.mul(0.7)).normalize().toConst()
  const part = vec3(0.022, -0.014, 0.018)
  const fire = vec3(image(a.add(part), 0.1), image(a, 0.1), image(a.sub(part), 0.1)).add(vec3(image(b.sub(part), 0.13), image(b, 0.13), image(b.add(part), 0.13)))
  const rim = graze(n)
  return vec4(fire.mul(vec3(1, 0.68, 0.42)).add(WARM.mul(image(n, 0.05)).mul(0.6)).mul(flameSeen).mul(130).min(16).add(WARM.mul(rim.mul(rim).mul(0.34).add(0.05)).mul(near())), 1)
})()

/** Gives an ordinary material its own small answer on top of what it does with light already. */
export function gleams(o: THREE.Object3D, spread: number, strength: number) {
  o.traverse((c) => {
    const list = (c as THREE.Mesh).material
    if (!list) return
    for (const m of (Array.isArray(list) ? list : [list]) as any[]) {
      if (m.userData.gleams || !m.isMeshStandardNodeMaterial) continue
      m.userData.gleams = true
      m.spread = spread
      m.answer = strength
      const mine = WARM.mul(image(normalWorld, materialReference('spread', 'float'))).mul(materialReference('answer', 'float')).mul(flameSeen)
      m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(mine) : mine
    }
  })
  return o
}

const flat = (g: THREE.BufferGeometry) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f }

/** What hung on the chandelier when somebody still polished it: a drop under every dish, and strings of beads between the arms. */
export function crystals(o: THREE.Object3D) {
  const drop = flat(new THREE.LatheGeometry([[0, 0], [0.002, -0.003], [0.003, -0.012], [0.0088, -0.03], [0.0074, -0.038], [0, -0.047]].map(([a, b]) => new THREE.Vector2(a, b)), 6))
  const bead = flat(new THREE.OctahedronGeometry(0.0068, 0))
  const drops: THREE.Vector3[] = [], beads: THREE.Vector3[] = []
  const string = (a: THREE.Vector3, b: THREE.Vector3, n: number, sag: number) => { for (let i = 1; i < n; i++) { const k = i / n; const p = a.clone().lerp(b, k); p.y -= sag * 4 * k * (1 - k); beads.push(p) } }
  const arm = (i: number, r: number, y: number) => { const t = -0.4825 + (i * Math.PI) / 3; return V(Math.cos(t) * r, y, Math.sin(t) * r) }
  for (let i = 0; i < 6; i++) {
    const dish = arm(i, 0.301, 0.158)
    for (let k = 0; k < 6; k++) drops.push(dish.clone().add(V(Math.cos(k * 1.047) * 0.0235, 0, Math.sin(k * 1.047) * 0.0235)))
    string(arm(i, 0.29, 0.162), arm(i + 1, 0.29, 0.162), 15, 0.062)
    string(V(0, 0.42, 0).add(arm(i, 0.02, 0)), arm(i, 0.28, 0.172), 14, 0.045)
  }
  const r = random('crystals'), q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), one = V(1, 1, 1)
  o.updateMatrixWorld(true)
  return [[drop, drops], [bead, beads]].map(([g, list]) => {
    const many = new THREE.InstancedMesh(g as THREE.BufferGeometry, crystal, (list as THREE.Vector3[]).length)
    ;(list as THREE.Vector3[]).forEach((p, i) => many.setMatrixAt(i, m4.compose(p, q.setFromEuler(e.set(r.range(-0.12, 0.12), r() * 6.283, r.range(-0.12, 0.12))), one).premultiply(o.matrixWorld)))
    many.castShadow = many.receiveShadow = false
    many.frustumCulled = false
    return many
  })
}

/** Drinking glasses with a belly: a straight wall seen from above has nowhere to put the picture of a flame. And the domes over the clock faces. */
export function tumbler(tall = 0.092, wide = 0.036) {
  const wall: THREE.Vector2[] = []
  for (let i = 0; i <= 18; i++) { const k = i / 18; wall.push(new THREE.Vector2(wide * (0.62 + 0.38 * Math.sin(Math.PI * (0.12 + k * 0.68)) ** 0.9), 0.003 + k * (tall - 0.003))) }
  const inside = wall.slice(2).reverse().map((p) => new THREE.Vector2(p.x - 0.0016, p.y))
  return new THREE.LatheGeometry([new THREE.Vector2(0.0005, 0), new THREE.Vector2(wide * 0.66, 0), ...wall, ...inside, new THREE.Vector2(0.0005, 0.011)], 40)
}
export function dome(radius: number, high: number) {
  const R = (radius * radius + high * high) / (2 * high)
  return new THREE.SphereGeometry(R, 28, 6, 0, Math.PI * 2, 0, Math.asin(radius / R)).translate(0, high - R, 0).rotateX(Math.PI / 2)
}
export function clearly(...list: THREE.BufferGeometry[]) {
  const o = mesh(join(...list), glass, false)
  o.receiveShadow = false
  o.renderOrder = 2
  return o
}

// ---------------------------------------------------------------- cutlery

interface Cut { w: number; t: number; h: number; cup?: number; x?: number }
/** A long thin thing pressed out of silver, lying along z. */
function pressed(from: number, to: number, steps: number, f: (u: number) => Cut) {
  const N = 14, pos: number[] = [], index: number[] = []
  for (let i = 0; i <= steps; i++) {
    const z = from + ((to - from) * i) / steps, c = f(i / steps)
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, x = Math.cos(a)
      pos.push((c.x ?? 0) + x * c.w, c.h + Math.sin(a) * c.t + (c.cup ?? 0) * x * x, z)
      if (i < steps) { const p = i * N + k, q = i * N + ((k + 1) % N); index.push(p, p + N, q, q, p + N, q + N) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
const silver = new THREE.MeshPhysicalNodeMaterial({ color: '#d6cfc2', metalness: 0.3, roughness: 0.28 })
silver.name = 'silver'
const ends = (u: number, k = 0.04) => Math.sqrt(Math.min(1, u / k)) * Math.sqrt(Math.min(1, (1 - u) / k))
const handle = (long: number) => pressed(0, long, 30, (u) => ({ w: (0.0085 - 0.0055 * u ** 0.6) * ends(u, 0.05), t: 0.0011 * ends(u, 0.05), h: 0.002 + 0.011 * u * u }))

export function spoon() {
  return mesh(join(handle(0.098), pressed(0.094, 0.146, 22, (u) => { const w = 0.0155 * Math.sin(Math.PI * Math.min(1, 0.04 + u * 0.96) ** 0.85) ** 0.62; return { w: Math.max(0.0004, w), t: 0.0007, h: 0.0125 - 0.0105 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1)), cup: 0.0075 * Math.sin(Math.PI * u) } })), silver)
}
export function fork() {
  const tines = [-1.5, -0.5, 0.5, 1.5].map((k) => pressed(0.124, 0.158, 12, (u) => ({ x: k * 0.0052, w: 0.0014 * (1 - u * 0.55) * ends(u, 0.08), t: 0.0008 * (1 - u * 0.4), h: 0.0045 + 0.010 * u * u })))
  return mesh(join(handle(0.098), pressed(0.094, 0.128, 16, (u) => ({ w: 0.0032 + 0.0062 * Math.min(1, u * 1.5) ** 1.6, t: 0.0009, h: 0.0125 - 0.008 * Math.sin(u * Math.PI * 0.5) })), ...tines), silver)
}
/** The one the cake was cut with. */
export function knife() {
  return mesh(join(pressed(0, 0.1, 26, (u) => ({ w: (0.0085 - 0.003 * Math.sin(u * Math.PI)) * ends(u, 0.08), t: 0.0042 * ends(u, 0.1), h: 0.0045 })), pressed(0.098, 0.255, 26, (u) => ({ x: 0.003 * u, w: Math.max(0.0005, 0.0115 * Math.sqrt(1 - u ** 5) * Math.min(1, 0.5 + u * 6)), t: 0.0009, h: 0.0045 }))), silver)
}
