// A person dressed for it: rubber boots, corduroy tucked in, a heavy coat, a knitted hat. The same clothes serve for
// your own legs when you look down, for your long shadow, and for somebody small and far away.
import * as THREE from 'three/webgpu'
import { part, surface } from '@core/assets'
import { clamp, drift, smooth } from '@core/feel'
import { Fn, attribute, cameraPosition, dot, float, fract, mix, normalWorld, positionLocal, positionPrevious, positionWorld, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4, normalize, looks } from './tsl.ts'
import type { Light } from './light.ts'
import type { Foot } from './gait.ts'

export const GLOVES = '#b03a28'
export const COATS = ['#7c2f22', '#8a6426', '#2f4a4a', '#31405e', '#5a3148', '#4d5a34']

/** A tube whose every ring is set by hand, every frame. */
export class Sleeve {
  geo = new THREE.BufferGeometry()
  pos: THREE.BufferAttribute; old: THREE.BufferAttribute; nor: THREE.BufferAttribute
  constructor(readonly nu: number, readonly nv: number, su: number, sv: number, tint = '#ffffff') {
    const n = (nu + 1) * (nv + 1)
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    this.old = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    for (const a of [this.pos, this.old, this.nor]) a.setUsage(THREE.DynamicDrawUsage)
    const t = new Float32Array(n * 2), ix: number[] = []
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const o = i * (nv + 1) + j; t[o * 2] = (j / nv) * su; t[o * 2 + 1] = (i / nu) * sv; if (i < nu && j < nv) ix.push(o, o + nv + 1, o + 1, o + 1, o + nv + 1, o + nv + 2) }
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('prev', this.old); this.geo.setAttribute('normal', this.nor)
    this.geo.setAttribute('uv', new THREE.BufferAttribute(t, 2))
    const col = new THREE.Color(tint), dye = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) dye.set([col.r, col.g, col.b], i * 3)
    this.geo.setAttribute('dye', new THREE.BufferAttribute(dye, 3))
    this.geo.setIndex(ix)
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5)
  }
  begin() { (this.old.array as Float32Array).set(this.pos.array as Float32Array) }
  set(i: number, j: number, x: number, y: number, z: number) { const o = (i * (this.nv + 1) + j) * 3, a = this.pos.array as Float32Array; a[o] = x; a[o + 1] = y; a[o + 2] = z }
  /** Smooth normals from neighbours; the seam closes on itself. */
  end() {
    const { nu, nv } = this, p = this.pos.array as Float32Array, n = this.nor.array as Float32Array, w = nv + 1
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a = (Math.max(0, i - 1) * w + j) * 3, b = (Math.min(nu, i + 1) * w + j) * 3
      const c = (i * w + ((j - 1 + nv) % nv)) * 3, d = (i * w + ((j + 1) % nv)) * 3
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2]
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      const l = Math.hypot(x, y, z) || 1
      const o = (i * w + j) * 3
      n[o] = x / l; n[o + 1] = y / l; n[o + 2] = z / l
    }
    this.pos.needsUpdate = this.old.needsUpdate = this.nor.needsUpdate = true
  }
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3(), f1 = new THREE.Vector3(), f2 = new THREE.Vector3()
const q = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ')

/** Middle joint of a two-bone limb. */
function joint(from: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  e.copy(to).sub(from)
  const dist = clamp(e.length(), 0.05, (l1 + l2) * 0.999)
  e.normalize()
  const x = (dist * dist + l1 * l1 - l2 * l2) / (2 * dist), y = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  f1.copy(pole).addScaledVector(e, -pole.dot(e)).normalize()
  return out.copy(from).addScaledVector(e, x).addScaledVector(f1, y)
}

/** Everybody's clothes are cut from the same few cloths, so that somebody new costs no shaders. */
const closet = new Map<string, THREE.Material>()
const worn = <T extends THREE.Material>(key: string, make: () => T) => { let m = closet.get(key) as T | undefined; if (!m) closet.set(key, (m = make())); return m }
const rubber = new Map<THREE.Material, THREE.Material>()

let shared: Promise<{ bootL: THREE.Group; bootR: THREE.Group; cord: any; wool: any; knit: any }> | null = null

export async function wardrobe() {
  return (shared ??= (async () => {
    const [bootL, bootR, cord, wool, knit] = await Promise.all([part('rubber_boots', 'rubber_boots_l'), part('rubber_boots', 'rubber_boots_r'), surface('ribbed_corduroy'), surface('wool_boucle'), surface('knitted_fleece')])
    return { bootL, bootR, cord, wool, knit }
  })())
}

export interface Pose {
  feet: readonly Foot[]
  x: number; z: number
  hips: number
  yaw: number
  /** Forward bend of the trunk, radians. */
  lean: number
  /** Where in the stride: drives the arms. */
  swing: number
  t: number
  /** Where the hands are, if they are doing something. */
  handL?: THREE.Vector3 | null; handR?: THREE.Vector3 | null
  /** Your own right shoulder, when your eyes are not where the walk would have them. */
  shoulderR?: THREE.Vector3 | null; shoulderL?: THREE.Vector3 | null
}

export type Figure = Awaited<ReturnType<typeof figure>>

export async function figure(li: Light, o: { coat: string; self?: boolean }) {
  const w = await wardrobe()
  const root = new THREE.Group(), shade = new THREE.Group()
  root.name = o.self ? 'me' : 'someone'
  const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))

  const noise = (p: any) => { const i = p.floor(), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }

  /** Cloth: a photographed weave, the world's own light, and snow that has stuck to it low down. */
  const cloth = (name: string, src: any, repeat: number, opts: { snow?: number; fuzz?: number; bump?: number } = {}) => worn(name, () => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    // Uniforms, not constants: that way all of them are one shader.
    const [many, bump, sticks, fuzz] = [repeat, opts.bump ?? 0.9, opts.snow ?? 0, opts.fuzz ?? 0.35].map((v) => uniform(v))
    m.positionNode = Fn(() => { positionPrevious.assign(attribute('prev', 'vec3')); return positionLocal })()
    const color = varying(attribute('dye', 'vec3')), at = uv().mul(many)
    m.colorNode = looks(() => {
      const p = positionWorld, V = normalize(cameraPosition.sub(p))
      const tex = texture(src.map, at).rgb, tn = texture(src.normalMap, at).xyz.mul(2).sub(1)
      const n0 = normalize(normalWorld)
      const T = normalize(vec3(n0.z, 0, n0.x.negate()).add(1e-4)), B = n0.cross(T)
      const n = normalize(n0.add(T.mul(tn.x).add(B.mul(tn.y)).mul(bump))).toVar()
      const lum = dot(tex, vec3(0.3, 0.6, 0.1))
      // Powder clings low down, in grains and small rags of them.
      const low = smoothstep(0.35, 0.95, uv().y.div(2.2))
      const stuck = smoothstep(0.6, 0.78, noise(at.mul(41)).mul(0.34).add(noise(at.mul(13)).mul(0.36)).add(noise(at.mul(110)).mul(0.24)).add(low.mul(0.16)).add(n0.y.mul(0.1))).mul(sticks).mul(low.mul(0.8).add(0.2))
      const albedo = mix(color.mul(lum.mul(1.9).add(0.12)), vec3(0.85, 0.9, 0.95), stuck)
      const edge = float(1).sub(dot(n, V).abs()).pow(3).mul(fuzz)
      const lit = li.sunlit(p)
      const c = albedo.mul(li.skyLight(n).mul(0.85).add(li.u.sunColor.mul(lit).mul(dot(n, li.u.sun).max(0)))).toVar()
      // light that snow throws back up
      c.addAssign(albedo.mul(li.skyLight(vec3(0, 1, 0)).mul(0.45)).mul(n.y.negate().mul(0.5).add(0.5)))
      c.addAssign(color.add(0.1).mul(edge).mul(li.skyLight(n).add(li.u.sunColor.mul(lit).mul(0.5))))
      const toLamp = li.u.lamp.sub(p)
      c.addAssign(albedo.mul(li.u.lampColor).mul(dot(n, normalize(toLamp)).max(0)).div(dot(toLamp, toLamp).add(0.4)))
      const air = li.airNode(p, cameraPosition)
      return vec4(mix(c, air.rgb, air.a), 1)
    })
    return m
  })
  const shadowMat = worn('shadow', () => new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }))
  const cord = cloth('cord', w.cord, 2.6, { snow: 0.62 }), coatMat = cloth('coat', w.wool, 2.2, { fuzz: 0.5 }), knitMat = cloth('knit', w.knit, 1.4, { fuzz: 0.6 }), gloveMat = cloth('glove', w.knit, 1.7, { fuzz: 0.7, bump: 1.6, snow: 0.3 })
  const CORD = '#3a4148', KNIT = '#c9b79a'
  const parts: THREE.Mesh[] = []
  const add = (s: Sleeve, m: THREE.Material, seen = true) => {
    const mesh = new THREE.Mesh(s.geo, m); mesh.frustumCulled = false; mesh.visible = seen; root.add(mesh); parts.push(mesh)
    const dark = new THREE.Mesh(s.geo, shadowMat); dark.frustumCulled = false; shade.add(dark)
    return s
  }
  const legs = [0, 1].map(() => add(new Sleeve(o.self ? 40 : 26, o.self ? 36 : 18, 1, 2.2, CORD), cord))
  const coat = add(new Sleeve(18, o.self ? 72 : 30, 3, 2.4, o.coat), coatMat)
  const arms = [0, 1].map(() => add(new Sleeve(o.self ? 44 : 24, o.self ? 36 : 28, 1.6, 2.6, o.coat), coatMat))
  const mitts = [0, 1].map(() => add(new Sleeve(14, 22, 0.6, 0.5, GLOVES), gloveMat))
  const coatMesh = parts.find((m) => m.geometry === coat.geo)!
  const armMesh = [arms[0], mitts[0], arms[1], mitts[1]].map((s) => parts.find((m) => m.geometry === s.geo)!)
  const headS = add(new Sleeve(26, 18, 2, 1.2, KNIT), knitMat, !o.self)
  const scarf = add(new Sleeve(14, 18, 3, 0.6, KNIT), knitMat, !o.self)
  const faceMat = worn('face', () => {
    const m = new THREE.MeshBasicNodeMaterial()
    m.colorNode = looks(() => {
      const n = normalize(normalWorld), p = positionWorld
      const c = vec3(0.42, 0.24, 0.17).mul(li.skyLight(n).add(li.u.sunColor.mul(li.sunlit(p)).mul(dot(n, li.u.sun).max(0))))
      const air = li.airNode(p, cameraPosition)
      return vec4(mix(c, air.rgb, air.a), 1)
    })
    return m
  })
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.093, 14, 12).scale(0.86, 1.15, 0.98), faceMat)
  face.visible = !o.self
  root.add(face)

  const boots = [w.bootL.clone(true), w.bootR.clone(true)], darkBoots = [w.bootL.clone(true), w.bootR.clone(true)]
  for (const [k, g] of [...boots, ...darkBoots].entries()) g.traverse((x) => {
    const m = x as THREE.Mesh
    if (!m.isMesh) return
    if (k > 1) { m.material = shadowMat; return }
    let n = rubber.get(m.material as THREE.Material)
    if (!n) {
      const src = m.material as THREE.MeshStandardNodeMaterial, r = src.clone() as THREE.MeshStandardNodeMaterial
      const frost = Fn(() => {
        const base = texture(src.map!, uv()).rgb
        const n = normalize(normalWorld), sp = noise(uv().mul(240)), sp2 = noise(uv().mul(70))
        const cling = smoothstep(0.55, 0.85, n.y.mul(0.55).add(sp.mul(0.35)).add(sp2.mul(0.3)))
        return vec4(mix(base.mul(vec3(0.62, 0.6, 0.5)), vec3(0.8, 0.86, 0.93), cling.mul(0.8)), 1)
      })()
      r.colorNode = frost
      ;(r as any).envMapIntensity = 1
      n = r
      rubber.set(m.material as THREE.Material, n)
    }
    m.material = n
    m.castShadow = m.receiveShadow = false
  })
  const BOOT = 1.13
  for (const g of [...boots, ...darkBoots]) g.scale.setScalar(BOOT)
  root.add(...boots); shade.add(...darkBoots)
  li.movers.add(shade)

  const hip = new THREE.Vector3(), ankle = new THREE.Vector3(), knee = new THREE.Vector3(), pole = new THREE.Vector3(), shaft = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const elbowR = new THREE.Vector3(), elbowL = new THREE.Vector3(), wristR = new THREE.Vector3(), wristL = new THREE.Vector3(), chest = new THREE.Vector3(), neck = new THREE.Vector3(), hand = new THREE.Vector3(), cuff = new THREE.Vector3(), sh = new THREE.Vector3(), el = new THREE.Vector3()

  function limb(s: Sleeve, pts: THREE.Vector3[], radius: (k: number, a: number) => number, side: THREE.Vector3) {
    s.begin()
    const n = pts.length - 1
    f2.copy(side)
    for (let i = 0; i <= s.nu; i++) {
      const k = i / s.nu, x = k * n, j = Math.min(n - 1, Math.floor(x)), t = x - j
      // Catmull-Rom through the joints, so knees and elbows are round
      const p0 = pts[Math.max(0, j - 1)], p1 = pts[j], p2 = pts[j + 1], p3 = pts[Math.min(n, j + 2)], t2 = t * t, t3 = t2 * t
      const cr = (A: number, B: number, C: number, D: number) => 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t2 + (3 * B - A - 3 * C + D) * t3)
      const cd = (A: number, B: number, C: number, D: number) => 0.5 * (C - A + 2 * (2 * A - 5 * B + 4 * C - D) * t + 3 * (3 * B - A - 3 * C + D) * t2)
      a.set(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y), cr(p0.z, p1.z, p2.z, p3.z))
      b.set(cd(p0.x, p1.x, p2.x, p3.x), cd(p0.y, p1.y, p2.y, p3.y), cd(p0.z, p1.z, p2.z, p3.z)).normalize()
      f2.addScaledVector(b, -f2.dot(b)).normalize()
      c.crossVectors(b, f2)
      for (let m = 0; m <= s.nv; m++) {
        const an = (m / s.nv) * Math.PI * 2, r = radius(k, an)
        const x1 = Math.cos(an) * r, y1 = Math.sin(an) * r
        s.set(i, m, a.x + f2.x * x1 + c.x * y1, a.y + f2.y * x1 + c.y * y1, a.z + f2.z * x1 + c.z * y1)
      }
    }
    s.end()
  }

  const legPts = [hip, new THREE.Vector3(), knee, new THREE.Vector3(), shaft], armPts = [sh, new THREE.Vector3(), el, new THREE.Vector3(), cuff], mittPts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const thigh = [0, 0]
  let hem = 0, hemV = 0, lastX = 0, lastZ = 0

  return {
    root, shade, boots,
    /** Which of your own arms are drawn: a hand that is busy brings its own. */
    sleeves(l: boolean, r: boolean, mittR: boolean, trunk: boolean, mittL = l) { coatMesh.visible = trunk; armMesh[0].visible = l; armMesh[1].visible = mittL; armMesh[2].visible = r; armMesh[3].visible = mittR },
    elbowR, elbowL, wristR, wristL,
    show(v: boolean) { root.visible = v; shade.visible = v },
    /** The parts a camera behind the eyes should not see. */
    update(p: Pose, dt: number) {
      const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw)
      fwd.set(-sy, 0, -cy); right.set(cy, 0, -sy)
      const vx = (p.x - lastX) / Math.max(dt, 1e-3), vz = (p.z - lastZ) / Math.max(dt, 1e-3)
      lastX = p.x; lastZ = p.z
      const along = clamp(vx * fwd.x + vz * fwd.z, -1.5, 1.5)
      hemV += ((-along * 0.03 - hem) * 90 - hemV * 8) * Math.min(dt, 0.03); hem += hemV * Math.min(dt, 0.03)

      for (const f of p.feet) {
        const i = f.side < 0 ? 0 : 1, g = boots[i], h = darkBoots[i]
        eu.set(f.pitch, f.yaw, 0)
        g.quaternion.setFromEuler(eu)
        g.position.copy(f.at)
        // It turns over the ball of the foot going out and over the heel coming in.
        const pivot = f.pitch < 0 ? 0.09 : -0.13
        d.set(0, 0, -pivot).applyQuaternion(q.setFromEuler(eu.set(0, f.yaw, 0)))
        g.position.add(d)
        d.set(0, 0, pivot).applyQuaternion(g.quaternion)
        g.position.add(d)
        g.quaternion.multiply(q.setFromAxisAngle(up, Math.PI))
        h.position.copy(g.position); h.quaternion.copy(g.quaternion)
        // leg
        hip.set(p.x, p.hips - 0.02, p.z).addScaledVector(right, f.side * 0.092).addScaledVector(fwd, -0.01 + Math.sin(p.lean) * -0.06)
        eu.set(f.pitch, f.yaw, 0); q.setFromEuler(eu)
        ankle.set(0, 0.1, 0.062).applyQuaternion(q).add(g.position)
        shaft.set(0, 0.33, 0.07).applyQuaternion(q).add(g.position)
        // Knees bend the way you face, and on your back that is up.
        const flat = Math.max(0, -p.lean)
        pole.copy(fwd).multiplyScalar(Math.cos(flat)).addScaledVector(right, f.side * 0.16 * Math.cos(flat)).addScaledVector(up, 0.1 + Math.sin(flat) - 0.5 * smooth(p.lean, 0.6, 0.9))
        joint(hip, ankle, 0.43, 0.425, pole, knee)
        thigh[i] = d.copy(knee).sub(hip).dot(fwd) / Math.max(0.2, hip.y - knee.y)
        // the boot shaft is stiff: the shin follows it near the top
        shaft.lerp(d.copy(ankle).lerp(knee, 0.56), 0.35)
        legPts[1].copy(hip).lerp(knee, 0.5).addScaledVector(fwd, 0.012)
        legPts[3].copy(knee).lerp(shaft, 0.5).addScaledVector(fwd, -0.012)
        const bend = clamp(1 - hip.distanceTo(ankle) / 0.86) * 5, sd = f.side * 3.1
        limb(legs[i], legPts, (k, an) => {
          const base = 0.098 - 0.034 * smooth(k, 0, 0.55) + 0.006 * smooth(k, 0.6, 0.85) - 0.012 * smooth(k, 0.93, 1)
          const nearKnee = Math.exp(-(((k - 0.52) / 0.12) ** 2)), nearBoot = Math.exp(-(((k - 0.88) / 0.09) ** 2))
          return base + 0.0045 * Math.sin(k * 74 + Math.sin(an * 2 + sd) * 1.7) * (nearKnee * (0.5 + bend) + nearBoot * 1.5) + 0.003 * Math.sin(an * 3 + k * 9 + sd) + nearBoot * 0.007
        }, right)
      }

      // trunk: hem to collar
      const lean = p.lean, breathe = Math.sin(p.t * 1.5) * 0.004
      // On your back the coat is what your chin sees: a slope that closes before it reaches your eyes, and breathes.
      const lie = o.self ? smooth(-lean, 0.95, 1.4) : 0, cl = Math.cos(lean), sl = Math.sin(lean)
      coat.begin()
      for (let i = 0; i <= coat.nu; i++) {
        const k = i / coat.nu, y = o.self ? -0.09 - 0.1 * lie + k * (0.6 - 0.04 * lie) : -0.27 + k * 0.83
        const Y = lie > 0 ? y : Math.max(0, y), bendF = sl * Y, bendY = (cl - 1) * Y, shut = 1 - lie * (1 - 0.008 - 0.992 * Math.cos(clamp((k - 0.15) / 0.85) * 1.5708))
        const open = smooth(k, 0.34, 0)
        const wx = 0.185 + 0.03 * open - 0.02 * Math.exp(-(((k - 0.42) / 0.12) ** 2)) + 0.012 * smooth(k, 0.55, 0.85) + (o.self ? 0 : 0.014 * smooth(k, 0.5, 0.3)) - 0.12 * smooth(k, o.self ? 0.86 : 0.89, 1.02)
        const wz = 0.128 + 0.034 * open + breathe * smooth(k, 0.4, 0.8) - 0.055 * smooth(k, 0.86, 1.02)
        for (let j = 0; j <= coat.nv; j++) {
          const an = (j / coat.nv) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an)
          const fold = open * (0.012 * Math.sin(an * 5 + 1.1) + 0.006 * Math.sin(an * 9 + p.yaw)) + 0.0025 * Math.sin(k * 40 + an * 2)
          // The skirt of the coat is pushed out by whichever thigh is under it.
          const push = !o.self && y < 0.05 ? clamp((0.05 - y) * (thigh[0] + (thigh[1] - thigh[0]) * smooth(ca, -0.45, 0.45)), -0.2, 0.26) : 0
          const deep = sa * ((wz + fold) * (1 - 0.52 * lie) + lie * breathe * 1.5) * shut
          const x = ca * (wx + fold) * shut, z = deep * (1 - lie + lie * cl) + bendF + open * hem * 1.2 + (sa > 0.96 ? 0.006 : 0) + push * Math.sqrt(clamp(sa * Math.sign(push) + 0.3))
          coat.set(i, j, p.x + right.x * x + fwd.x * z, p.hips + y + bendY - (deep * sl + 0.018) * lie, p.z + right.z * x + fwd.z * z)
        }
      }
      coat.end()

      chest.set(p.x, p.hips + 0.44 * Math.cos(lean), p.z).addScaledVector(fwd, 0.44 * Math.sin(lean))
      neck.copy(chest).addScaledVector(fwd, 0.03 + 0.1 * Math.sin(lean)); neck.y += 0.13 * Math.cos(lean)
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1, free = i ? p.handR : p.handL
        sh.copy(chest).addScaledVector(right, side * (o.self ? 0.19 : 0.15)); sh.y += o.self ? 0.05 : 0.04
        const sw = Math.sin(p.swing + (side > 0 ? Math.PI : 0)) * 0.17 * clamp(along)
        const own = i ? p.shoulderR : p.shoulderL
        if (own) sh.copy(own)
        if (free) hand.copy(free)
        else hand.copy(sh).addScaledVector(right, side * (0.085 + 0.01 * drift(p.t * 0.4, i))).addScaledVector(fwd, 0.06 + sw).setY(sh.y - 0.52 + Math.abs(sw) * 0.18)
        // An arm is as long as it is. When the hand is further off than that, the shoulder goes after it.
        const far = sh.distanceTo(hand), long = clamp(far / 0.59, 1, 1.08)
        if (far > 0.59 * 1.08) sh.lerp(hand, 1 - (0.59 * 1.08) / far)
        // Reaching down in front of you the elbow stands out to the side; with the hand up it hangs.
        const low = free ? smooth(sh.y - hand.y, 0.05, 0.3) : 0
        joint(sh, hand, 0.302 * long, 0.29 * long, free ? d.copy(right).multiplyScalar(side).addScaledVector(up, -0.7 + 0.95 * low).addScaledVector(fwd, -0.3 * low) : d.copy(fwd).multiplyScalar(-1).addScaledVector(right, side * 0.5), el)
        ;(i ? elbowR : elbowL).copy(el); (i ? wristR : wristL).copy(hand)
        // The sleeve stops short of the wrist and the glove comes out of it.
        cuff.copy(hand).addScaledVector(d.copy(hand).sub(el).normalize(), -0.034)
        armPts[1].copy(sh).lerp(el, 0.52).addScaledVector(right, side * 0.008); armPts[3].copy(el).lerp(cuff, 0.5).addScaledVector(up, -0.006)
        const bend = clamp(1.12 - far / 0.6, 0.12, 1), odd = 2.3 * i + 0.7
        limb(arms[i], armPts, (k, an) => {
          // Cloth bunches in the crook, hangs loose under the forearm and is held in at the end.
          const crook = Math.exp(-(((k - 0.5) / 0.1) ** 2)), loose = Math.exp(-(((k - 0.76) / 0.13) ** 2))
          const fold = Math.sin(k * 23 + 1.9 * Math.sin(an + odd) + 3.1 * Math.sin(k * 9 + odd)) * (0.0012 + 0.0045 * crook * bend + 0.0018 * loose)
          const around = 0.0022 * Math.sin(an * 3 + k * 7 + odd) + 0.0014 * Math.sin(an * 5 - k * 17)
          const lip = smooth(k, 0.965, 0.978) * 0.0016 - smooth(k, 0.984, 1) * 0.008
          // Seen from outside a shoulder is round.
          const cap = o.self ? 1 : 0.1 + 0.9 * Math.sqrt(1 - (1 - Math.min(1, k / 0.15)) ** 2)
          return cap * (0.069 - 0.016 * smooth(k, 0, 0.55) - 0.0125 * smooth(k, 0.6, 0.97) + 0.004 * loose + (fold + around) * (1 - smooth(k, 0.93, 0.97)) + lip)
        }, right)
        // a hand in a knitted glove, half closed
        d.copy(hand).sub(el).normalize()
        mittPts[0].copy(hand).addScaledVector(d, -0.05); mittPts[1].copy(hand).addScaledVector(d, 0.045).addScaledVector(right, side * 0.006); mittPts[2].copy(hand).addScaledVector(d, 0.125).addScaledVector(right, -side * 0.014).addScaledVector(fwd, 0.02)
        limb(mitts[i], mittPts, (k, an) => {
          const palm = 0.036 + 0.012 * smooth(k, 0.25, 0.5) - 0.006 * smooth(k, 0.6, 0.8), tip = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (k - 0.72) / 0.28), 2)))
          const thumb = 0.02 * Math.exp(-(((k - 0.55) / 0.16) ** 2)) * Math.max(0, Math.cos(an - Math.PI / 2)) ** 6
          return (palm * (0.8 + 0.2 * Math.abs(Math.sin(an))) + thumb + 0.0012 * Math.sin(an * 4 + k * 30)) * tip + 0.0005
        }, right)
      }
      // head: a hat pulled down, a scarf wound twice
      const hy = neck.y + 0.15, hx = neck.x + fwd.x * 0.03, hz = neck.z + fwd.z * 0.03
      face.position.set(hx + fwd.x * 0.012, hy, hz + fwd.z * 0.012); face.rotation.y = p.yaw
      headS.begin(); scarf.begin()
      for (let i = 0; i <= headS.nu; i++) {
        // a bobble, the crown, and an edge folded up once
        const k = i / headS.nu, th = (k - 0.27) / 0.45 * 1.5, fold = clamp((k - 0.74) / 0.26)
        const r = k < 0.27 ? 0.004 + 0.034 * Math.sin((k / 0.27) * 2.75) : k < 0.74 ? 0.014 + 0.084 * Math.sin(Math.max(0, th)) ** 0.85 : 0.1 + 0.013 * Math.sin(fold * Math.PI) ** 0.5
        const y = k < 0.27 ? 0.192 + 0.034 * Math.cos((k / 0.27) * 2.75) : k < 0.74 ? 0.042 + 0.12 * Math.cos(th) : 0.056 - 0.052 * fold
        const back = 0.02 * smooth(y, 0.05, 0.2)
        for (let j = 0; j <= headS.nv; j++) {
          const an = (j / headS.nv) * 6.28319, tuft = k < 0.27 ? 1 + 0.16 * Math.sin(an * 5 + i * 2.3) : 1 + 0.014 * Math.sin(an * 9)
          const tip = (Math.cos(an) * fwd.x + Math.sin(an) * fwd.z) * r * 0.24
          headS.set(headS.nu - i, j, hx + Math.cos(an) * r * tuft - fwd.x * back, hy + y + tip, hz + Math.sin(an) * r * tuft - fwd.z * back)
        }
      }
      for (let i = 0; i <= scarf.nu; i++) for (let j = 0; j <= scarf.nv; j++) {
        const k = i / scarf.nu, an = (j / scarf.nv) * 6.28319, r = 0.07 + 0.036 * Math.abs(Math.sin(k * 6.28319)) ** 0.6 * (1.08 - 0.25 * k) + 0.006 * Math.sin(k * 6.3 + an), y = -0.17 + k * 0.12
        scarf.set(i, j, hx - fwd.x * 0.02 + Math.cos(an) * r, hy + y + 0.006 * Math.sin(an * 2 + 1) - 0.034 * (Math.cos(an) * fwd.x + Math.sin(an) * fwd.z), hz - fwd.z * 0.02 + Math.sin(an) * r)
      }
      headS.end(); scarf.end()
    },
    dispose() { root.removeFromParent(); shade.removeFromParent(); for (const m of parts) m.geometry.dispose() },
  }
}
