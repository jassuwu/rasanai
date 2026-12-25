// A coat for an animal made of tubes: the skin, and a few shells above it cut into hairs that lie the way the wind would comb them.
import * as THREE from 'three/webgpu'
import type { Light } from './light.ts'
import { Sleeve } from './body.ts'
import { Fn, If, attribute, cameraPosition, dot, float, floor, fract, instanceIndex, max, mix, modelWorldMatrix, normalize, positionLocal, positionPrevious, positionWorld, sin, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4 } from './tsl.ts'

/** What one spot of the hide wears. griz: how many hairs are banded grey and black. snow: below zero a few flakes, above zero what the nose brought up. */
export interface Hair { c: THREE.Color; len: number; lay: number; griz: number; snow: number }

export function coat(li: Light) {
  const rime = uniform(0), stride = uniform(1)
  const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))
  const soft = (p: any) => { const i = floor(p), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 })
  const hair = attribute('hair', 'vec4'), nor = attribute('normal', 'vec3'), way = attribute('way', 'vec3')
  const up = float(instanceIndex).mul(stride).mul(hair.w)
  // It rises off the skin and then lies down along it.
  const off = nor.mul(up.mul(float(1).sub(hair.y.mul(up).mul(0.62)))).add(way.mul(hair.y.mul(up).mul(up.mul(0.6).add(0.35)))).mul(hair.x)
  m.positionNode = Fn(() => { positionPrevious.assign(attribute('prev', 'vec3').add(off)); return positionLocal.add(off) })()
  const dye = varying(attribute('dye', 'vec4')), wear = varying(vec3(hair.x, hair.z, up)), out = varying(modelWorldMatrix.mul(vec4(nor, 0)).xyz), comb = varying(modelWorldMatrix.mul(vec4(way, 0)).xyz)
  // One light for all of it: the field's shadow map is far too coarse to draw across an animal.
  const along = li.u.foxAlong.mul(0.3), F = li.u.fox.xyz
  const lit = varying(li.sunlitFast(F).add(li.sunlitFast(F.add(along))).add(li.sunlitFast(F.sub(along))).div(3))
  const haze = varying(li.airNode(F, cameraPosition))
  m.colorNode = Fn((b: any) => {
    const rows = uv(), bent = rows.y.add(soft(rows.mul(vec2(0.31, 0.12))).mul(4)), g = vec2(rows.x.add(hash(vec2(floor(bent), 5.1)).mul(3)), bent).toVar(), cell = floor(g), r1 = hash(cell).toVar(), r2 = hash(cell.add(17.3)).toVar(), h = wear.z
    const f = fract(g).sub(0.5).add(vec2(r1, r2).sub(0.5).mul(0.7))
    const lock = soft(g.mul(vec2(0.19, 0.075)).add(soft(g.mul(0.09)).mul(2))).toVar(), tall = r2.mul(0.4).add(0.6).mul(lock.mul(0.7).add(0.55)), t = h.div(tall).toVar()
    const there = max(step(h, 0.001), step(t, 1).mul(step(f.length(), mix(float(0.68), float(0.22), t))))

    if (b.renderer.getMRT()) return vec4(0, 0, 0, there)
    // Most of what is drawn here is the gap between two hairs, and a gap needs no light.
    const seen = vec4(0).toVar()
    If(there.greaterThan(0.5), () => {
      const p = positionWorld, V = normalize(cameraPosition.sub(p)), n = normalize(normalize(out).add(normalize(comb).mul(h.mul(0.35)))).toVar(), S = li.u.sun
      const thick = smoothstep(0.006, 0.04, wear.x)
      // Grey fox under red: some hairs end black, some end pale.
      const band = mix(vec3(0.035, 0.026, 0.022), vec3(0.36, 0.29, 0.23), step(0.42, r1))
      const a = mix(dye.rgb, band, wear.y.mul(smoothstep(0.1, 0.55, h.add(0.1)))).mul(r2.mul(0.42).add(0.78)).mul(mix(float(1), lock.mul(0.75).add(0.55), thick)).toVar()
      const deep = mix(mix(float(0.82), float(0.2), thick), float(1), smoothstep(0, 0.85, h)).toVar()
      const settled = max(step(0.988, hash(floor(g.mul(0.36)).add(3.1))).mul(dye.w.negate().max(0)), smoothstep(0.5, 0.66, soft(g.mul(0.33).add(9)).mul(0.75).add(r1.mul(0.25))).mul(dye.w.max(0)).mul(rime)).mul(smoothstep(0.1, 0.5, n.y)).mul(step(0.3, h.add(float(1).sub(thick))))
      a.assign(mix(a, vec3(0.88, 0.9, 0.94), settled))

      const sun = li.u.sunColor.mul(lit), sky = li.skyLight(n), nS = dot(n, S)
      const c = a.mul(deep).mul(sky.add(li.skyLight(vec3(0, 1, 0)).mul(n.y.negate().mul(0.3).add(0.34))).add(sun.mul(nS.mul(0.72).add(0.28).max(0)))).toVar()
      // The sun behind it comes through the ends of the hair.
      const edge = float(1).sub(dot(normalize(out), V).abs()), into = dot(V, S).negate().max(0)
      c.addAssign(a.sqrt().mul(vec3(1, 0.84, 0.66)).mul(sun).mul(edge.pow(1.6)).mul(h.mul(0.9).add(0.1)).mul(into.pow(3).mul(6).add(into.mul(0.8)).add(0.12)).mul(smoothstep(-0.75, 0.2, nS)))
      c.addAssign(a.sqrt().mul(sky).mul(edge.pow(3)).mul(h).mul(0.5))
      seen.assign(vec4(mix(c, haze.rgb, haze.a), 1))
    })
    return seen
  })()
  return { material: m, rime: rime as any as { value: number }, stride: stride as any as { value: number } }
}

/** One tube of hide. Its shells share the vertices, so bending it costs the same with ten layers as with one. */
export class Pelt extends Sleeve {
  way: THREE.BufferAttribute
  mesh: THREE.Mesh
  private across: Float32Array
  private down: Float32Array
  /** cells: hairs around and along. flow: 1 if the hair runs the way the tube does, -1 against it. */
  constructor(nu: number, nv: number, cells: [number, number], readonly layers: number, readonly flow: 1 | -1, skin: THREE.Material, paint: (k: number, an: number, o: Hair) => void) {
    super(nu, nv, cells[0], cells[1])
    this.across = Float32Array.from({ length: nv + 1 }, (_, j) => Math.cos((j / nv) * Math.PI * 2)); this.down = Float32Array.from({ length: nv + 1 }, (_, j) => Math.sin((j / nv) * Math.PI * 2))
    const n = (nu + 1) * (nv + 1), dye = new Float32Array(n * 4), hair = new Float32Array(n * 4), o: Hair = { c: new THREE.Color(), len: 0, lay: 0, griz: 0, snow: 0 }
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const at = (i * (nv + 1) + j) * 4
      o.len = o.lay = o.griz = o.snow = 0
      paint(i / nu, ((j % nv) / nv) * Math.PI * 2, o)
      dye.set([o.c.r, o.c.g, o.c.b, o.snow], at); hair.set([o.len, o.lay, o.griz, 1 / (layers - 1)], at)
    }
    this.way = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute
    const g = new THREE.InstancedBufferGeometry()
    g.instanceCount = layers
    g.setIndex(this.geo.index)
    g.setAttribute('position', this.pos); g.setAttribute('prev', this.old); g.setAttribute('normal', this.nor); g.setAttribute('uv', this.geo.attributes.uv)
    g.setAttribute('way', this.way); g.setAttribute('dye', new THREE.BufferAttribute(dye, 4)); g.setAttribute('hair', new THREE.BufferAttribute(hair, 4))
    g.boundingSphere = this.geo.boundingSphere
    this.mesh = new THREE.Mesh(g, skin)
    this.mesh.frustumCulled = false
  }
  /** Outward normals, and which way the hair goes. */
  override end() {
    const { nu, nv, flow } = this, p = this.pos.array as Float32Array, n = this.nor.array as Float32Array, y = this.way.array as Float32Array, w = nv + 1
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = (Math.max(0, i - 1) * w + j) * 3, b = (Math.min(nu, i + 1) * w + j) * 3, c = (i * w + ((j - 1 + nv) % nv)) * 3, d = (i * w + ((j + 1) % nv)) * 3, o = (i * w + j) * 3
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2]
      const X = uz * vy - uy * vz, Y = ux * vz - uz * vx, Z = uy * vx - ux * vy, l = Math.hypot(X, Y, Z) || 1, q = flow / (Math.hypot(ux, uy, uz) || 1)
      n[o] = X / l; n[o + 1] = Y / l; n[o + 2] = Z / l
      y[o] = ux * q; y[o + 1] = uy * q; y[o + 2] = uz * q
    }
    this.pos.needsUpdate = this.old.needsUpdate = this.nor.needsUpdate = this.way.needsUpdate = true
  }
  shells(every: number) { (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(this.layers / every) }
  /** One ring around `o`: x to its right hand, y down its belly. */
  ring(i: number, o: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, wide: number, high: number) {
    const p = this.pos.array as Float32Array
    for (let j = 0, q = i * (this.nv + 1) * 3; j <= this.nv; j++, q += 3) { const u = this.across[j] * wide, v = this.down[j] * high; p[q] = o.x + x.x * u + y.x * v; p[q + 1] = o.y + x.y * u + y.y * v; p[q + 2] = o.z + x.z * u + y.z * v }
  }
  /** For a part that never bends. */
  still() { this.end(); this.begin() }
}

const cr = (A: number, B: number, C: number, D: number, t: number) => 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t)
const cd = (A: number, B: number, C: number, D: number, t: number) => 0.5 * (C - A + 2 * (2 * A - 5 * B + 4 * C - D) * t + 3 * (3 * B - A - 3 * C + D) * t * t)
/** A smooth line through a list of numbers, x counted in steps of the list. */
export function curve(list: number[], x: number) {
  const n = list.length - 1, j = Math.min(n - 1, Math.floor(x))
  return cr(list[Math.max(0, j - 1)], list[j], list[j + 1], list[Math.min(n, j + 2)], x - j)
}
/** How thick a tube is at each of its rings: once, not every frame. */
export const rings = (s: Pelt, list: number[], k = 1) => Float32Array.from({ length: s.nu + 1 }, (_, i) => Math.max(0.002, curve(list, (i / s.nu) * (list.length - 1))) * k)

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), side = new THREE.Vector3()
/** Draws the tube along p. `from` is its right hand at the start, `to` at the end, turning over the steps between `t0` and `t1`. */
export function loft(s: Pelt, p: THREE.Vector3[], wide: Float32Array, high: Float32Array, from: THREE.Vector3, to = from, t0 = 0, t1 = 1) {
  s.begin()
  const n = p.length - 1
  for (let i = 0; i <= s.nu; i++) {
    const x = (i / s.nu) * n, j = Math.min(n - 1, Math.floor(x)), t = x - j, p0 = p[Math.max(0, j - 1)], p1 = p[j], p2 = p[j + 1], p3 = p[Math.min(n, j + 2)]
    a.set(cr(p0.x, p1.x, p2.x, p3.x, t), cr(p0.y, p1.y, p2.y, p3.y, t), cr(p0.z, p1.z, p2.z, p3.z, t))
    b.set(cd(p0.x, p1.x, p2.x, p3.x, t), cd(p0.y, p1.y, p2.y, p3.y, t), cd(p0.z, p1.z, p2.z, p3.z, t)).normalize()
    side.copy(from)
    if (to !== from) { const q = Math.min(1, Math.max(0, (x - t0) / (t1 - t0))); side.lerp(to, q * q * (3 - 2 * q)) }
    side.addScaledVector(b, -side.dot(b)).normalize()
    c.crossVectors(b, side)
    s.ring(i, a, side, c, wide[i], high[i])
  }
  s.end()
}
