import * as THREE from 'three/webgpu'
import { abs, attribute, cross, exp, float, fract, max, mix, mx_noise_float, normalGeometry, normalView, positionGeometry, positionView, sin, smoothstep, transformNormalToView, vec2, vec3, positionViewDirection, dot as tdot } from 'three/tsl'
import { family, its, itsPicture } from './family.ts'
import { cloth } from './unpack.ts'
import { LIMBS, type Body, type Joint } from './pose.ts'
import { file } from '@core/files'

/**
 * Two dozen joints and the clothes hanging on them. Joints are moved as points; every limb is the shortest turn that
 * carries it from how it was cut to where it is now, so the baked folds stay honest for small movements.
 */
export class Figure {
  readonly rest = {} as Record<Joint, THREE.Vector3>
  readonly at = {} as Record<Joint, THREE.Vector3>
  readonly limbs: THREE.Bone[] = []
  readonly skeleton: THREE.Skeleton
  /** World turn of the chest away from its rest, for whoever hangs something on it. */
  readonly chest = new THREE.Quaternion()
  private readonly restDir: THREE.Vector3[] = []
  private readonly restAcross = new THREE.Vector3()

  constructor(readonly root: THREE.Object3D, body: Body) {
    for (const k of Object.keys(body) as Joint[]) { this.rest[k] = new THREE.Vector3(...body[k]); this.at[k] = this.rest[k].clone() }
    for (const [a, b] of LIMBS) {
      const o = new THREE.Bone()
      o.position.copy(this.rest[a])
      root.add(o)
      this.limbs.push(o)
      this.restDir.push(new THREE.Vector3().subVectors(this.rest[b], this.rest[a]).normalize())
    }
    this.restAcross.subVectors(this.rest.shoulderR, this.rest.shoulderL).normalize()
    root.updateMatrixWorld(true)
    this.skeleton = new THREE.Skeleton(this.limbs)
  }

  wear(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.SkinnedMesh(g, m)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.root.add(mesh)
    mesh.bind(this.skeleton, new THREE.Matrix4())
    return mesh
  }

  /** Two-bone reach for an arm: the elbow keeps to its side. */
  arm(side: 'L' | 'R', wrist: THREE.Vector3, bias: THREE.Vector3) {
    const S = this.at[`shoulder${side}`], E = this.at[`elbow${side}`], W = this.at[`wrist${side}`]
    const a = this.rest[`shoulder${side}`].distanceTo(this.rest[`elbow${side}`]), b = this.rest[`elbow${side}`].distanceTo(this.rest[`wrist${side}`])
    v1.subVectors(wrist, S)
    const d = Math.min(v1.length(), (a + b) * 0.998)
    v1.normalize()
    const c = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
    v2.copy(bias).addScaledVector(v1, -bias.dot(v1)).normalize()
    E.copy(S).addScaledVector(v1, a * c).addScaledVector(v2, a * Math.sqrt(1 - c * c))
    W.copy(S).addScaledVector(v1, d)
  }

  update() {
    const { at } = this
    // chest first: it has a left and a right, so it can twist
    for (let i = 0; i < LIMBS.length; i++) {
      const [a, b] = LIMBS[i], o = this.limbs[i]
      v1.subVectors(at[b], at[a]).normalize()
      o.position.copy(at[a])
      const parent = i < 3 ? twist(this, v1, this.restDir[i]) : i < 7 ? this.chest : null
      if (i < 3) o.quaternion.copy(parent!)
      else {
        // carry the parent's turn, then only as much more as the limb itself needs
        v2.copy(this.restDir[i])
        if (parent) v2.applyQuaternion(parent)
        o.quaternion.setFromUnitVectors(v2, v1)
        if (parent) o.quaternion.multiply(parent)
      }
      if (i === 1) this.chest.copy(o.quaternion)
    }
    this.root.updateMatrixWorld(true)
  }
  get across() { return this.restAcross }
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3()
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion()
function twist(f: Figure, dir: THREE.Vector3, rest: THREE.Vector3) {
  q1.setFromUnitVectors(v2.copy(rest), dir)
  v3.subVectors(f.at.shoulderR, f.at.shoulderL).normalize()
  v4.copy(f.across).applyQuaternion(q1)
  v3.addScaledVector(dir, -v3.dot(dir)).normalize()
  v4.addScaledVector(dir, -v4.dot(dir)).normalize()
  q2.setFromUnitVectors(v4, v3)
  return q1.premultiply(q2)
}

export async function garment(url: string): Promise<THREE.BufferGeometry> {
  const b = await (await fetch(file(url))).arrayBuffer()
  const u = new Uint32Array(b, 0, 2), f = new Float32Array(b, 8, 6)
  const n = u[0], nt = u[1]
  let o = 32
  const pos = new Uint16Array(b, o, n * 4); o += n * 8
  const nor = new Int8Array(b, o, n * 4); o += n * 4
  const idx = new Uint8Array(b, o, n * 4); o += n * 4
  const wgt = new Uint8Array(b, o, n * 4); o += n * 4
  const tri = n < 65536 ? new Uint16Array(b, o, nt) : new Uint32Array(b, o, nt)
  const p = new Float32Array(n * 3), m = new Float32Array(n * 3), w = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { p[i * 3 + q] = f[q] + (pos[i * 4 + q] / 65535) * f[3 + q]; m[i * 3 + q] = nor[i * 4 + q] / 127 }
  for (let i = 0; i < w.length; i++) w[i] = wgt[i] / 255
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(m, 3))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(idx), 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
  g.setIndex(new THREE.BufferAttribute(tri, 1))
  return g
}

/** Cuts cloth along a line drawn through its triangles, so the edge is as smooth as the line. Keeps where `f` is positive. */
export function clip(g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  // Lengths that may be cut anywhere, then the bones, which may not.
  const legs = g.hasAttribute('leg'), names = legs ? ['position', 'normal', 'leg', 'skinIndex', 'skinWeight'] : ['position', 'normal', 'skinIndex', 'skinWeight'], soft = legs ? 3 : 2
  const size = legs ? [3, 3, 3, 4, 4] : [3, 3, 4, 4], src = names.map((n) => g.getAttribute(n).array as ArrayLike<number>), out = src.map((a) => Array.from(a))
  const n = g.getAttribute('position').count, d = new Float32Array(n), ix = g.index!, tri: number[] = [], made = new Map<number, number>()
  for (let i = 0; i < n; i++) d[i] = f(src[0][i * 3], src[0][i * 3 + 1], src[0][i * 3 + 2])
  let count = n
  /** Where the edge from a kept corner to a dropped one crosses the line. */
  const cross = (a: number, b: number) => {
    const key = a * n + b, have = made.get(key)
    if (have !== undefined) return have
    const t = d[a] / (d[a] - d[b])
    for (let q = 0; q < soft; q++) for (let k = 0; k < size[q]; k++) out[q].push(src[q][a * size[q] + k] * (1 - t) + src[q][b * size[q] + k] * t)
    for (let q = soft; q < size.length; q++) for (let k = 0; k < size[q]; k++) out[q].push(src[q][a * size[q] + k])
    made.set(key, count)
    return count++
  }
  for (let i = 0; i < ix.count; i += 3) {
    const v = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)], keep = v.filter((k) => d[k] > 0).length
    if (keep === 3) tri.push(...v)
    else if (keep === 1) { const k = v.findIndex((q) => d[q] > 0), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3]; tri.push(a, cross(a, b), cross(a, c)) }
    else if (keep === 2) { const k = v.findIndex((q) => d[q] <= 0), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], e = cross(b, a), h = cross(c, a); tri.push(e, b, c, e, c, h) }
  }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', new THREE.Float32BufferAttribute(out[0], 3))
  o.setAttribute('normal', new THREE.Float32BufferAttribute(out[1], 3))
  if (legs) o.setAttribute('leg', new THREE.Float32BufferAttribute(out[2], 3))
  o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out[soft], 4))
  o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out[soft + 1], 4))
  o.setIndex(whole(tri, count))
  return o
}

/** Where a line crosses a fold it cuts off crumbs. Only the pieces somebody would sew with stay. */
function whole(tri: number[], n: number) {
  const up = Int32Array.from({ length: n }, (_, i) => i), top = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }
  for (let i = 0; i < tri.length; i += 3) { const a = top(tri[i]); up[top(tri[i + 1])] = a; up[top(tri[i + 2])] = a }
  const size = new Int32Array(n)
  for (let i = 0; i < tri.length; i += 3) size[top(tri[i])]++
  return tri.filter((_, i) => size[top(tri[i - (i % 3)])] > 200)
}

export interface Weave { id: string; metres: number; tint: [number, number, number]; normal?: number; sheen?: string; sheenAmount?: number; fuzz?: number; flat?: number; turn?: number; jeans?: boolean }

/** Cloth without seams: the weave is laid on from three sides, in the space the garment was cut in. */
export async function weave(o: Weave) {
  const [map, relief] = await Promise.all([cloth(o.id), cloth(o.id, true)])
  const m = new THREE.MeshPhysicalNodeMaterial({ name: o.id, side: THREE.DoubleSide, sheen: o.sheenAmount ?? 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(o.sheen ?? '#666666') })
  const own = { map, relief, metres: o.metres, co: Math.cos(o.turn ?? 0), si: Math.sin(o.turn ?? 0), flat: o.flat ?? 0, fuzz: o.fuzz ?? 0.35, tint: new THREE.Vector3(...o.tint), deep: o.normal ?? 1 }
  return family(o.jeans ? 'jeans' : 'cloth', m, own, () => {
    const P: any = positionGeometry.div(its('metres', o.metres)), N: any = normalGeometry.normalize()
    const co: any = its('co', own.co), si: any = its('si', own.si)
    const spin = (v: any) => vec2(v.x.mul(co).sub(v.y.mul(si)), v.x.mul(si).add(v.y.mul(co)))
    const ux = spin(P.zy), uy = spin(P.xz), uz = spin(P.xy)
    let w: any = abs(N).pow(6)
    w = w.div(w.x.add(w.y).add(w.z)).toVar()
    let c: any = itsPicture('map', map, ux).mul(w.x).add(itsPicture('map', map, uy).mul(w.y)).add(itsPicture('map', map, uz).mul(w.z)).rgb
    c = mix(c, vec3(tdot(c, vec3(0.33))), its('flat', own.flat))
    const lint = mx_noise_float(positionGeometry.mul(900)).mul(0.5).add(0.5)
    const worn = mx_noise_float(positionGeometry.mul(9)).mul(0.12).add(1)
    // Wool has a halo: short fibres that catch light at grazing angles.
    const rim = float(1).sub(abs(normalView.dot(positionViewDirection))).clamp().pow(2.5).mul(its('fuzz', own.fuzz))
    let colorNode: any = c.mul(its('tint', own.tint)).mul(worn).mul(lint.mul(0.3).add(0.85)).mul(rim.add(1))
    const k = its('deep', own.deep)
    const rx: any = itsPicture('relief', relief, ux).toVar(), ry: any = itsPicture('relief', relief, uy).toVar(), rz: any = itsPicture('relief', relief, uz).toVar()
    const n = (r: any) => r.xy.mul(2).sub(1), nx = n(rx), ny = n(ry), nz = n(rz)
    const delta = vec3(0, nx.y, nx.x).mul(w.x).add(vec3(ny.x, 0, ny.y).mul(w.y)).add(vec3(nz.x, nz.y, 0).mul(w.z)).mul(k)
    let normalNode: any = normalView.add(transformNormalToView(delta)).normalize()
    if (o.jeans) {
      // Two layers of cloth folded into each other, sewn twice, and years of washing on whatever stands up.
      const L: any = attribute('leg', 'vec3'), off = abs(L.x), on = L.y
      const flat = smoothstep(0.0066, 0.0052, off), edge = exp(off.sub(0.0062).div(0.0013).pow(2).negate()), rope = sin(on.div(0.0052).add(L.x.mul(420)).add(mx_noise_float(vec3(on.mul(90), 1, 1)).mul(2)))
      const thread = exp(off.sub(0.0033).div(0.00075).pow(2).negate()).mul(smoothstep(0.18, 0.3, fract(on.div(0.0042)))), wear = L.z.mul(mx_noise_float(positionGeometry.mul(28)).mul(0.35).add(0.75))
      colorNode = mix(colorNode.mul(mix(vec3(1), vec3(1.85, 1.72, 1.5), wear.mul(0.75))).mul(flat.mul(rope.mul(0.3).add(0.22)).add(1)).mul(edge.mul(0.5).oneMinus()), vec3(0.34, 0.17, 0.045), thread.mul(0.75))
      const high: any = flat.mul(rope.mul(0.12).add(0.9)).mul(0.0013), dx = positionView.dFdx(), dy = positionView.dFdy(), nn: any = normalNode
      const r1 = cross(dy, nn), r2 = cross(nn, dx), det = tdot(dx, r1), lift = r1.mul(high.dFdx()).add(r2.mul(high.dFdy())).mul(det.sign())
      normalNode = nn.mul(abs(det)).sub(lift).normalize()
    }
    return { colorNode, normalNode, roughnessNode: max(vec3(rx.z, ry.z, rz.z).dot(w), 0.35) }
  })
}
