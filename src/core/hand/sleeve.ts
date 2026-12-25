// Cloth round the forearm: a white cotton school cuff, a knitted sweater, a soft shirt. The tube is cut to the arm it
// is given, hangs by gravity and swings a little behind the arm.
import * as THREE from 'three/webgpu'
import { abs, attribute, cos, cross, dFdx, dFdy, dot, exp, float, floor, max, min, mix, mx_noise_float, normalLocal, normalViewGeometry, normalize, positionLocal, positionView, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl'
import type { Asset } from './asset'
import { Springs } from './spring'
import type { Sleeve } from './types'

type N = any
const AROUND = 96

interface Cut {
  color: string
  /** metres up the arm where it starts, slack between cloth and arm, thickness */
  edge: number; slack: number; thick: number
  /** length of the cuff, how far the sleeve steps out behind it, and how deep it folds */
  cuff: number; step: number; folds: number
  puff: number
}
const CUTS: Record<Exclude<Sleeve, 'none'>, Cut> = {
  school: { color: '#e4e0d4', edge: 0.026, slack: 0.0042, thick: 0.0013, cuff: 0.052, step: 0.0024, folds: 0.0016, puff: 0.006 },
  shirt: { color: '#7f93a3', edge: 0.022, slack: 0.0036, thick: 0.0009, cuff: 0.058, step: 0.002, folds: 0.0019, puff: 0.007 },
  sweater: { color: '#6a2f2b', edge: 0.014, slack: 0.0016, thick: 0.0028, cuff: 0.055, step: 0.002, folds: 0.0021, puff: 0.006 },
}

const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const noise = (x: number, y: number) => { // tileable round the arm: x in turns * 8
  const X = Math.floor(x), Y = Math.floor(y), u = smooth(0, 1, x - X), v = smooth(0, 1, y - Y), h = (i: number, j: number) => hash((((X + i) % 8) + 8) % 8 + (Y + j) * 57)
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v - 0.5
}

function tube(asset: Asset, c: Cut, length: number) {
  const arm = asset.capsules.find((x) => x.finger === 'arm')!, joint = arm.joint, J = asset.joints[joint]
  const q = new THREE.Quaternion().fromArray(J.q), o = new THREE.Vector3().fromArray(J.p), a = new THREE.Vector3().fromArray(arm.a).applyQuaternion(q).add(o), b = new THREE.Vector3().fromArray(arm.b).applyQuaternion(q).add(o)
  const U = b.sub(a).normalize(), X = new THREE.Vector3(1, 0, 0).addScaledVector(U, -U.x).normalize(), Y = new THREE.Vector3().crossVectors(U, X)
  a.addScaledVector(U, -a.z / U.z)
  // how wide the arm is in every direction, every half centimetre
  const D = Math.max(66, Math.ceil((c.edge + length) / 0.005) + 5), step = 0.005, R = new Float32Array(D * AROUND), P = asset.geometry.attributes.position.array, v = new THREE.Vector3()
  for (let i = 0; i < P.length; i += 3) {
    v.fromArray(P, i).sub(a); const d = v.dot(U); if (d < 0 || d > (D - 1) * step) continue
    const x = v.dot(X), y = v.dot(Y), r = Math.hypot(x, y), k = Math.round((Math.atan2(y, x) / (2 * Math.PI) + 1) * AROUND) % AROUND, e = Math.round(d / step)
    for (let j = -2; j <= 2; j++) for (const f of [e - 1, e, e + 1]) { if (f < 0 || f >= D) continue; const at = f * AROUND + ((k + j + AROUND) % AROUND); R[at] = Math.max(R[at], r) }
  }
  // past the end of the arm the cloth keeps the width it had
  for (let d = 1; d < D; d++) if (!R.subarray(d * AROUND, (d + 1) * AROUND).some((r) => r > 0)) R.copyWithin(d * AROUND, (d - 1) * AROUND, d * AROUND)
  const S = new Float32Array(R.length)
  for (let d = 0; d < D; d++) for (let k = 0; k < AROUND; k++) { let s = 0, w = 0; for (let e = -3; e <= 3; e++) for (let j = -9; j <= 9; j++) { const f = Math.min(D - 1, Math.max(0, d + e)), g = Math.exp(-(j * j) / 40 - (e * e) / 5); s += R[f * AROUND + ((k + j + AROUND) % AROUND)] * g; w += g } S[d * AROUND + k] = Math.max(s / w, R[d * AROUND + k] + 0.0002) }
  const wide = (d: number, k: number) => { const f = Math.min(D - 1.001, Math.max(0, d / step)), i = Math.floor(f), t = f - i; return S[i * AROUND + (k % AROUND)] * (1 - t) + S[(i + 1) * AROUND + (k % AROUND)] * t }

  // section of the cloth: up the inside, round the edge, back along the cuff, over the step, up the sleeve
  const path: { d: number; off: number; out: number }[] = [], T = c.thick
  for (const d of [0.03, 0.02, 0.012, 0.005, 0.0015]) path.push({ d, off: 0, out: 0 })
  for (const g of [0.5, 0.2, -0.1, -0.35, -0.5]) { const an = Math.PI * (0.5 - g); path.push({ d: 0.0004 - Math.sin(an) * T * 0.7 + T * 0.35, off: T * (0.5 - 0.5 * Math.cos(an)), out: 1 }) }
  for (let d = 0.0015; d < c.cuff; d += d < 0.008 ? 0.0013 : 0.0025) path.push({ d, off: T, out: 1 })
  for (const [d, off] of [[0, T], [0.0006, T * 0.7], [0.0009, T * 0.35], [0.0016, T * 0.4], [0.003, T * 0.4 + c.step * 0.6], [0.0055, T * 0.4 + c.step]]) path.push({ d: c.cuff + d, off, out: d > 0.0008 ? 2 : 1 })
  for (let d = c.cuff + 0.009; d < length; d += 0.0042) path.push({ d, off: T * 0.4 + c.step + c.puff * smooth(0, 0.05, d - c.cuff), out: 2 })

  const pos: number[] = [], nor: number[] = [], cloth: number[] = [], tri: number[] = [], rows = path.length
  for (const p of path) for (let k = 0; k <= AROUND; k++) {
    const th = (k / AROUND) * 2 * Math.PI, d = p.d, turn = k / AROUND, deep = Math.max(0, d - c.cuff)
    let r = wide(c.edge + d, k % AROUND) + c.slack + p.off
    // small puckers along the seams, long soft folds that run off the cuff and break further up
    r += noise(turn * 8, d * 90) * 0.0007 * (p.out ? 1 : 0.6)
    if (p.out === 2) {
      const lean = turn * 8 + deep * 14 * (hash(3) - 0.5), n1 = noise(lean * 2, deep * 16 + 3), n2 = noise(lean + 2.7, deep * 34 + 9)
      const crease = 1 - Math.abs(noise(turn * 8 + deep * 9, deep * 52 + 21)) * 4
      r += c.folds * (1.9 * n1 * smooth(0, 0.02, deep) + 1.5 * n2 * smooth(0.01, 0.06, deep) + 0.5 * Math.max(0, crease) * smooth(0.015, 0.07, deep)) + c.folds * 0.45 * Math.cos(turn * Math.PI * 2 * 17 + hash(k) * 0.7) * smooth(0.0015, 0.005, deep) * smooth(0.035, 0.006, deep)
    }
    v.copy(a).addScaledVector(U, c.edge + d).addScaledVector(X, Math.cos(th) * r).addScaledVector(Y, Math.sin(th) * r)
    pos.push(v.x, v.y, v.z); cloth.push(turn * 0.19, d + (p.out ? 0 : 0.5), p.out)
  }
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < AROUND; k++) { const e = i * (AROUND + 1) + k, f = e + AROUND + 1; tri.push(e, e + 1, f, e + 1, f + 1, f) }
  const g = new THREE.BufferGeometry(), n = pos.length / 3
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(tri); g.computeVertexNormals()
  // close the seam, and make sure the outside faces out
  const N_ = g.attributes.normal, at = new THREE.Vector3(), bt = new THREE.Vector3()
  for (let i = 0; i < rows; i++) { const e = i * (AROUND + 1), f = e + AROUND; at.fromBufferAttribute(N_, e).add(bt.fromBufferAttribute(N_, f)).normalize(); N_.setXYZ(e, at.x, at.y, at.z); N_.setXYZ(f, at.x, at.y, at.z) }
  const mid = (rows >> 1) * (AROUND + 1); at.fromBufferAttribute(N_, mid); bt.fromBufferAttribute(g.attributes.position, mid).sub(a); bt.addScaledVector(U, -bt.dot(U))
  if (at.dot(bt) < 0) { const I = g.index!.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t } for (let i = 0; i < n * 3; i++) (N_.array as Float32Array)[i] *= -1 }
  void nor
  g.setAttribute('cloth', new THREE.Float32BufferAttribute(cloth, 3))
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = joint; sw[i * 4] = 1 }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4))
  g.boundingSphere = asset.geometry.boundingSphere; g.boundingBox = asset.geometry.boundingBox
  return { g, joint, U }
}

/** bend the normal by a height given in metres over cloth coordinates in metres */
function weave(at: N, height: (p: N) => N, e: N) {
  const nor = normalViewGeometry as N, px = dFdx(positionView) as N, py = dFdy(positionView) as N, ux = dFdx(at) as N, uy = dFdy(at) as N
  const det = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)), k = det.abs().max(1e-14).reciprocal().mul(det.sign())
  const pu = px.mul(uy.y).sub(py.mul(ux.y)).mul(k), pv = py.mul(ux.x).sub(px.mul(uy.x)).mul(k), area = dot(nor, cross(pu, pv)), ia = area.abs().max(1e-9).reciprocal().mul(area.sign())
  const h = height(at).toVar(), du = height(at.add(vec2(e, 0))).sub(h).div(e), dv = height(at.add(vec2(0, e))).sub(h).div(e)
  return { normal: normalize(nor.sub(cross(pv, nor).mul(ia).mul(du)).sub(cross(nor, pu).mul(ia).mul(dv))), h }
}

function clothMaterial(kind: Exclude<Sleeve, 'none'>, c: Cut, hang: N, color?: THREE.ColorRepresentation) {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92, sheen: 1, sheenRoughness: 0.45, side: THREE.DoubleSide, specularIntensity: 0.35 })
  const cloth = attribute('cloth', 'vec3') as N, at = cloth.xy, d = cloth.y, base = uniform(new THREE.Color(color ?? c.color)) as N
  m.positionNode = (positionLocal as N).add(hang.mul(mix(0.75, 1, smoothstep(0.02, 0.1, d))))
  m.sheenColor.set(color ?? c.color).multiplyScalar(0.5)
  if (kind === 'sweater') {
    const rib = smoothstep(c.cuff + 0.001, c.cuff - 0.001, d)
    // Stitches a few pixels wide are only a hint of themselves, and finer ones would turn into dots.
    const span = max((dFdx(at) as N).length(), (dFdy(at) as N).length()).toVar(), fine = smoothstep(0.0021, 0.0006, span).toVar()
    const dome = (p: N) => {
      // two slanted legs per stitch, columns pushed together
      const w = 0.0036, hgt = 0.0027, x = p.x.div(w), y = p.y.div(hgt), side = x.fract().sub(0.5), lean = y.add(side.abs().mul(1.5)), leg = side.abs().sub(0.25).div(0.25), row = lean.fract().sub(0.5).div(0.62)
      return max(float(1).sub(leg.mul(leg).mul(0.95)).sub(row.mul(row).mul(0.75)), 0)
    }
    const height = (p: N) => {
      const ribs = cos(p.x.div(0.0074).mul(Math.PI * 2)).mul(0.5).add(0.5).pow(0.7).mul(0.0013)
      return dome(p).mul(0.0007).mul(fine).mul(mix(1, 0.75, rib)).add(ribs.mul(rib)).add((mx_noise_float(vec3(p.mul(2600), 1)) as N).mul(fine).mul(0.00005))
    }
    const w = weave(at, height, max(span.mul(0.6), 0.0002)); m.normalNode = w.normal
    const furrow = cos(at.x.div(0.0074).mul(Math.PI * 2)).mul(0.5).add(0.5), deep = mix(0.62, smoothstep(0.02, 0.6, dome(at)), fine).mul(mix(1, furrow.mul(0.6).add(0.4), rib)).toVar()
    m.colorNode = base.mul(mix(0.55, 1.12, deep)).mul((mx_noise_float(vec3(at.mul(900), 4)) as N).mul(0.12).mul(fine).add(1)).mul((mx_noise_float(vec3(floor(at.x.div(0.0036)), floor(at.y.div(0.0027)), 2)) as N).mul(0.1).mul(fine).add(1))
    m.aoNode = deep.mul(0.4).add(0.6)
  } else {
    const thread = kind === 'school' ? 0.00034 : 0.00028
    // threads finer than a pixel would only shimmer
    const fine = smoothstep(thread * 0.8, thread * 0.22, max((dFdx(at) as N).length(), (dFdy(at) as N).length()))
    const height = (p: N) => {
      const x = p.x.div(thread), y = p.y.div(thread), s = sin(x.mul(Math.PI)), t = sin(y.mul(Math.PI)), over = s.mul(t).mul(0.5).add(0.5)
      return max(abs(s).mul(over), abs(t).mul(over.oneMinus())).mul(fine).mul(0.00005).add((mx_noise_float(vec3(p.x.mul(500), p.y.mul(160), 2)) as N).mul(0.00006)).add((mx_noise_float(vec3(p.mul(110), 5)) as N).mul(0.00022))
        // two rows of stitching pull the cuff in
        .sub(exp(p.y.sub(0.0058).div(0.0006).pow(2).negate()).mul(0.00016)).sub(exp(p.y.sub(c.cuff - 0.0045).div(0.0006).pow(2).negate()).mul(0.00016))
    }
    const w = weave(at, height, thread * 0.25)
    m.normalNode = w.normal
    const line = (y: number) => smoothstep(0.00035, 0.00018, abs(d.sub(y))).mul(smoothstep(0.15, 0.3, abs(at.x.div(0.0021).fract().sub(0.5))))
    const stitch = min(line(0.0058).add(line(c.cuff - 0.0045)), 1)
    const x = at.x.div(thread).mul(Math.PI), y = at.y.div(thread).mul(Math.PI), gap = abs(sin(x)).mul(abs(sin(y))).oneMinus()
    m.colorNode = base.mul(mix(1, float(1.06).sub(gap.mul(0.22)), fine)).mul(stitch.mul(0.1).add(1)).mul((mx_noise_float(vec3(at.mul(60), 9)) as N).mul(0.035).add(1))
      // worn a shade darker where the edge has rubbed on desks
      .mul(mix(vec3(0.90, 0.87, 0.82), vec3(1), smoothstep(0, 0.004, d)))
    m.aoNode = smoothstep(0.52, 0.5, d).mul(0.5).add(0.5)
  }
  void normalLocal
  return m
}

export function sleeveMesh(asset: Asset, kind: Exclude<Sleeve, 'none'>, skeleton: THREE.Skeleton, color?: THREE.ColorRepresentation, length = 0.285) {
  const c = CUTS[kind], { g, U } = tube(asset, c, length), hang = uniform(new THREE.Vector3()), mat = clothMaterial(kind, c, hang, color)
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.name = 'sleeve'; mesh.castShadow = mesh.receiveShadow = true
  mesh.bind(skeleton, new THREE.Matrix4())
  const sway = new Springs(3), down = new THREE.Vector3(), q = new THREE.Quaternion(), arm = new THREE.Vector3()
  return {
    mesh, edge: c.edge,
    /** let it hang: gravity and the arm's own motion, both in world space */
    update(root: THREE.Object3D, forearm: THREE.Quaternion, velocity: THREE.Vector3, dt: number, snap: boolean) {
      arm.copy(U).applyQuaternion(forearm)
      down.set(0, -1, 0).addScaledVector(velocity, -0.9).applyQuaternion(root.getWorldQuaternion(q).invert())
      down.addScaledVector(arm, -down.dot(arm)); if (down.lengthSq() > 1) down.normalize()
      down.multiplyScalar(c.slack * 0.86)
      for (let i = 0; i < 3; i++) { const to = down.getComponent(i); if (snap) { sway.x[i] = to; sway.v[i] = 0 } else sway.step(i, to, 13, 0.45, dt) }
      hang.value.set(sway.x[0], sway.x[1], sway.x[2])
    },
    dispose() { g.dispose(); mat.dispose() },
  }
}
