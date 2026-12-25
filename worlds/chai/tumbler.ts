import * as THREE from 'three/webgpu'
import { attribute, bumpMap, cameraPosition, float, length, mix, modelWorldMatrixInverse, mx_fractal_noise_float, mx_noise_float, normalGeometry, normalize, positionLocal, reflect, smoothstep, uv, vec3, vec4 } from 'three/tsl'
import { headOf, own, surfaceMaterial, type Head } from './foam.ts'
import { vessel, type Shape, type Vessel } from './vessel.ts'

/** Stainless steel, a hand's width tall, dented by years of being banged on the counter. */
export const STEEL: Shape = { bottom: 0.0325, top: 0.0435, height: 0.115 }

const RINGS = 9
const AROUND = 48

/** Tea lying level in a tipped cone. Rebuilt every frame from the cup's own attitude. */
export function pool(shape: Shape, head: Head) {
  const count = 1 + RINGS * AROUND
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const spot = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) normal.array[i * 3 + 1] = 1
  const index: number[] = []
  for (let a = 0; a < AROUND; a++) {
    const b = (a + 1) % AROUND
    index.push(0, 1 + b, 1 + a)
    for (let r = 0; r < RINGS - 1; r++) { const p = 1 + r * AROUND; index.push(p + a, p + b, p + AROUND + a, p + b, p + AROUND + b, p + AROUND + a) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', position)
  g.setAttribute('normal', normal)
  g.setAttribute('spot', spot)
  g.setIndex(index)
  const mesh = new THREE.Mesh(g, surfaceMaterial())
  mesh.userData.head = head
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  const up = new THREE.Vector3(), inv = new THREE.Quaternion(), p = new THREE.Vector3(), mid = new THREE.Vector3()
  const ring = new Float32Array(AROUND * 3)
  const k = (shape.top - shape.bottom) / shape.height
  return {
    mesh,
    /** `c`: height of the surface above the middle of the base, along world up. */
    set(at: THREE.Vector3, q: THREE.Quaternion, c: number, bulge = 0) {
      up.set(0, 1, 0).applyQuaternion(inv.copy(q).invert())
      mid.set(0, 0, 0)
      const inset = 0.0006
      for (let i = 0; i < AROUND; i++) {
        const a = (i / AROUND) * Math.PI * 2
        const ca = Math.cos(a), sa = Math.sin(a)
        const lean = up.x * ca + up.z * sa
        const den = k * lean + up.y
        let h = Math.abs(den) < 1e-4 ? 1e3 : (c - shape.bottom * lean) / den
        let r: number
        if (h < 0 || h > shape.height || den < 0) {
          h = h < 0 && den > 0 ? 0 : h > shape.height || den < 0 ? shape.height : h
          r = Math.min(shape.bottom + k * h, Math.max(-(shape.bottom + k * h), Math.abs(lean) < 1e-4 ? shape.bottom : (c - h * up.y) / lean))
        } else r = shape.bottom + k * h
        r -= inset
        p.set(r * ca, h, r * sa)
        ring[i * 3] = p.x; ring[i * 3 + 1] = p.y; ring[i * 3 + 2] = p.z
        mid.add(p)
      }
      mid.divideScalar(AROUND)
      const P = position.array as Float32Array, S = spot.array as Float32Array
      const put = (i: number, edge: number) => {
        const j = i * 3
        S[j] = p.x; S[j + 1] = p.z; S[j + 2] = edge
        p.applyQuaternion(q).add(at)
        P[j] = p.x; P[j + 1] = p.y + bulge * (1 - (1 - edge) ** 4) + 0.0011 * Math.max(0, 1 - edge * 7) ** 2; P[j + 2] = p.z
      }
      p.copy(mid); put(0, 1)
      for (let r = 0; r < RINGS; r++) {
        const f = Math.sin(((r + 1) / RINGS) * Math.PI * 0.5)
        for (let i = 0; i < AROUND; i++) {
          p.set(mid.x + (ring[i * 3] - mid.x) * f, mid.y + (ring[i * 3 + 1] - mid.y) * f, mid.z + (ring[i * 3 + 2] - mid.z) * f)
          put(1 + r * AROUND + i, 1 - f)
        }
      }
      position.needsUpdate = true
      spot.needsUpdate = true
    },
  }
}

let steelM: THREE.MeshStandardNodeMaterial | null = null
function steelMaterial() {
  if (steelM) return steelM
  const seed = own('seed') as any
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 1, color: '#cfcbc3' })
  const p = positionLocal
  const a = (uv() as any).x.mul(6.283)
  // spun on a lathe: hair-thin rings, then years of small scratches and thumb marks
  const spun = mx_noise_float(vec3(p.y.mul(2600), a.mul(0.6), seed)).mul(0.5).add(mx_noise_float(vec3(p.y.mul(900), a.mul(1.4), seed.add(3))).mul(0.5))
  const smear = smoothstep(-0.1, 0.55, mx_fractal_noise_float(vec3(p.x.mul(26), p.y.mul(18), p.z.mul(26)).add(seed), 4))
  const inside = attribute('inside', 'float') as any
  m.roughnessNode = float(0.1).add(spun.mul(0.035)).add(smear.mul(0.15)).add(inside.mul(0.16))
  // looking into a cup you mostly see the cup: only what bounces straight back out of the mouth has seen the street
  const eye = (modelWorldMatrixInverse as any).mul(vec4(cameraPosition, 1)).xyz
  const back = reflect(normalize(p.sub(eye)), normalize(normalGeometry)) as any
  const mouth = back.y.greaterThan(0.02).select(length(p.xz.add(back.xz.mul(float(STEEL.height).sub(p.y).div(back.y.max(0.02))))), float(9))
  const open = smoothstep(STEEL.top * 1.25, STEEL.top * 0.7, mouth)
  const depth = smoothstep(0, STEEL.height, p.y)
  const self = mix(vec3(0.2, 0.15, 0.11), vec3(0.5, 0.45, 0.4), depth)
  m.colorNode = mix(vec3(0.8, 0.79, 0.77), vec3(0.62, 0.6, 0.56), smear.mul(0.6)).mul(mix(vec3(1), mix(self, vec3(0.78), open), inside))
  const dent = mx_noise_float(p.mul(38).add(seed.mul(7))).mul(0.00035).add(spun.mul(0.000012)).add(mx_noise_float(vec3(p.x.mul(150), p.y.mul(420), p.z.mul(150))).mul(0.00003))
  m.normalNode = bumpMap(dent, float(1))
  // the foot of a cup and the depth of it see less of the world
  m.aoNode = mix(smoothstep(-0.02, 0.06, p.y).mul(0.5).add(0.5), smoothstep(0, 0.115, p.y).mul(0.75).add(0.25), inside)
  return (steelM = m)
}

let geometry: THREE.BufferGeometry | null = null
function shell(s: Shape) {
  if (geometry) return geometry
  const wall = 0.0009
  const pts: { x: number; y: number; in: number }[] = []
  const add = (x: number, y: number, i = 0) => pts.push({ x, y, in: i })
  const at = (h: number) => s.bottom + ((s.top - s.bottom) * h) / s.height
  add(0, -0.0012); add(s.bottom * 0.72, -0.0012); add(s.bottom * 0.78, -0.003); add(s.bottom * 0.93, -0.003)
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2); add(s.bottom - 0.003 + wall + Math.cos(a) * 0.003, Math.sin(a) * 0.003) }
  for (let i = 1; i <= 16; i++) {
    const h = (i / 17) * s.height
    // two pressed bands below the lip, the way they are always made
    const band = Math.exp(-(((h - s.height * 0.8) / 0.0016) ** 2)) + Math.exp(-(((h - s.height * 0.74) / 0.0016) ** 2))
    add(at(h) + wall + band * 0.0006, h)
  }
  for (let i = 0; i <= 10; i++) { const a = -0.6 + (i / 10) * (Math.PI + 0.9); add(at(s.height) + wall + 0.0006 + Math.cos(a) * 0.00165, s.height + Math.sin(a) * 0.00165, i > 6 ? 1 : 0) }
  for (let i = 15; i >= 0; i--) { const h = (i / 16) * s.height; add(at(h), h + 0.0006, 1) }
  add(s.bottom * 0.5, 0.0004, 1); add(0, 0.0004, 1)
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x, p.y)), 72)
  const inside = new Float32Array(g.attributes.position.count)
  for (let i = 0; i < inside.length; i++) inside[i] = pts[i % pts.length].in
  g.setAttribute('inside', new THREE.BufferAttribute(inside, 1))
  return (geometry = g)
}

export interface Tumbler {
  root: THREE.Group
  body: THREE.Mesh
  surface: THREE.Mesh
  math: Vessel
  head: Head
  /** m3 of tea */
  volume: number
  /** 0..1 pulled */
  air: number
  /** m3 of froth on top */
  froth: number
  /** Celsius */
  heat: number
  /** The pouring point: springs live outside. */
  lip: THREE.Vector3
  tilt: number
  /** Which way it tips: +1 toward -x (right hand), -1 toward +x. */
  side: number
  /** Leaning toward the person holding it, so they can look in. */
  lean: number
  /** World height of the surface. */
  level: number
  rim: THREE.Vector3
  settle(dt: number): void
}

const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), v = new THREE.Vector3()

export function tumbler(side: number): Tumbler {
  const head = headOf()
  head.radius.value = STEEL.top
  const root = new THREE.Group()
  const body = new THREE.Mesh(shell(STEEL), steelMaterial())
  body.userData.seed = { value: side * 3.7 }
  body.castShadow = body.receiveShadow = true
  root.add(body)
  const math = vessel(STEEL)
  const surface = pool(STEEL, head)
  const t: Tumbler = {
    root, body, surface: surface.mesh, math, head, volume: 0, air: 0, froth: 0, heat: 90, lip: new THREE.Vector3(), tilt: 0, side, lean: 0.2, level: 0, rim: new THREE.Vector3(),
    settle() {
      // the cup hangs from its lip: that is the point the eye follows and the point the tea leaves from
      root.quaternion.copy(qa.setFromAxisAngle(X, t.lean)).premultiply(qb.setFromAxisAngle(Z, t.side * t.tilt))
      v.set(-t.side * STEEL.top, STEEL.height + 0.0012, 0).applyQuaternion(root.quaternion)
      root.position.copy(t.lip).sub(v)
      t.rim.set(0, STEEL.height, 0).applyQuaternion(root.quaternion).add(root.position)
      const tip = Math.acos(Math.min(1, Math.max(-1, v.set(0, 1, 0).applyQuaternion(root.quaternion).y)))
      const full = t.volume + t.froth
      const c = math.level(tip, Math.max(full, 4e-7))
      t.level = root.position.y + c
      surface.mesh.visible = full > 6e-7
      if (surface.mesh.visible) surface.set(root.position, root.quaternion, c, Math.min(0.004, t.froth * 60))
      head.air.value = t.air
    },
  }
  return t
}
