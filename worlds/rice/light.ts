import * as THREE from 'three/webgpu'
import {
  Fn, attribute, clamp, dot, float, fract, instancedBufferAttribute, max, min, mix, mx_noise_float, positionGeometry,
  positionWorld, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { random } from '@core/feel'
import type { Buffers, Stage } from '@core/stage'

/** Toward the sun. It comes over the lintel from the street, high and a little from the left. */
export const SUN = new THREE.Vector3(-0.52, 1.02, -0.78).normalize()
const flat = new THREE.Vector2(SUN.x, SUN.z).normalize()

const uAlong = uniform(flat)
const uAcross = uniform(new THREE.Vector2(-flat.y, flat.x))
const uSun = uniform(SUN)

/** 1 inside the blade of sun, 0 in the shade of the shop. The door cuts it, so distance softens its edge. */
export const blade = Fn(([p]: any[]) => {
  const foot = p.xz.sub(uSun.xz.mul(p.y.div(uSun.y))).toVar()
  const u = dot(foot, uAcross).add(0.012).toVar()
  const s = dot(foot, uAlong).toVar()
  const soft = 0.011
  const wide = smoothstep(-0.135 - soft, -0.135 + soft, u).mul(smoothstep(0.125 + soft, 0.125 - soft, u))
  const sliver = smoothstep(0.31 - 0.008, 0.31 + 0.004, u).mul(smoothstep(0.336 + 0.008, 0.336 - 0.004, u)).mul(0.8)
  const ends = smoothstep(-0.52, -0.42, s).mul(smoothstep(1.7, 1.5, s))
  return wide.add(sliver).mul(ends)
})

/** How far a point stands from the middle of the blade, in metres across it. The same at any height. */
export const across = (x: number, z: number) => -flat.y * x + flat.x * z + 0.017

export interface Light { sun: THREE.DirectionalLight; bounce: THREE.PointLight; level: any }

export function light(st: Stage): Light {
  const sun = new THREE.DirectionalLight('#ffffff', 1)
  const level = uniform(8.2)
  ;(sun as any).colorNode = vec3(1, 0.835, 0.6).mul(level).mul(blade(positionWorld))
  sun.position.copy(SUN).multiplyScalar(1.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -0.33, right: 0.33, top: 0.33, bottom: -0.33, near: 0.5, far: 2.1 })
  // About half a grain. Light really does leak through one grain and not through two.
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0
  sun.shadow.radius = 1.4
  // The street: a tall pale rectangle behind everything.
  const street = new THREE.DirectionalLight('#c9d6e6', 0.5)
  street.position.set(0.5, 0.7, -2)
  const sky = new THREE.HemisphereLight('#9fb4d2', '#6b4c30', 0.16)
  // What the bright rice throws back up at the hand and the rims.
  const bounce = new THREE.PointLight('#ffdcae', 0.09, 1.6, 2)
  bounce.position.set(-0.02, 0.13, -0.02)
  st.scene.add(sun, sun.target, street, street.target, sky, bounce)
  return { sun, bounce, level }
}

/** Dust hanging in the blade: how much lit air the eye looks through. */
export function sunlitAir() {
  const amount = uniform(1)
  // A full-screen pass is drawn by a camera of its own, so the eye that sees the shop has to be handed over.
  const unproject = uniform(new THREE.Matrix4()), eyeWorld = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Vector3())
  const pass = (color: any, g: Buffers) => Fn(() => {
    const ndc = vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 1, 1)
    const view = unproject.mul(ndc).toVar()
    const dirView = view.xyz.div(view.w).toVar()
    const ray = eyeWorld.mul(vec4(dirView, 0)).xyz.normalize().toVar()
    const along = dirView.normalize().z.negate()
    const reach = min(g.viewZ.negate().div(max(along, 0.2)), 3.2).toVar()
    // The blade is a slab standing along the sun, so the eye's path through it has an exact length: no steps, no noise.
    const k = float(1).div(uSun.y)
    const o = eye.xz.sub(uSun.xz.mul(eye.y.mul(k))).toVar()
    const d = ray.xz.sub(uSun.xz.mul(ray.y.mul(k))).toVar()
    const span = (at: any, by: any, lo: number, hi: number) => {
      const inv = float(1).div(by.abs().lessThan(1e-4).select(float(1e-4), by))
      const a = float(lo).sub(at).mul(inv), b = float(hi).sub(at).mul(inv)
      return [min(a, b), max(a, b)]
    }
    const [u0, u1] = span(dot(o, uAcross).add(0.012), dot(d, uAcross), -0.135, 0.125)
    const [s0, s1] = span(dot(o, uAlong), dot(d, uAlong), -0.47, 1.6)
    const [y0, y1] = span(eye.y, ray.y, -0.02, 1.7)
    const from = max(max(u0, s0), max(y0, float(0.12))).toVar()
    const to = min(min(u1, s1), min(y1, reach)).toVar()
    const long = max(to.sub(from), 0).toVar()
    const puff = (t: number) => mx_noise_float(eye.add(ray.mul(from.add(long.mul(t)))).mul(vec3(6, 3.5, 6)).add(vec3(0, g.time.mul(-0.05), g.time.mul(0.03)))).mul(0.4)
    const sum = long.mul(puff(0.2).add(puff(0.55)).add(puff(0.85)).div(3).add(0.8))
    const forward = dot(ray, uSun).mul(0.5).add(0.5)
    const haze = sum.mul(mix(float(0.012), float(0.075), forward.pow(3))).mul(amount)
    return vec4(color.rgb.add(vec3(1, 0.8, 0.56).mul(haze)), 1)
  })()
  return {
    pass, amount,
    follow(c: THREE.PerspectiveCamera) { c.updateMatrixWorld(); unproject.value.copy(c.projectionMatrixInverse); eyeWorld.value.copy(c.matrixWorld); eye.value.setFromMatrixPosition(c.matrixWorld) },
  }
}

/** Single motes, turning in and out of the light. */
export function motes(st: Stage) {
  const n = 420
  const rnd = random('motes')
  const a = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) a.set([(rnd() - 0.5) * 1.5, rnd() * 0.85, (rnd() - 0.65) * 1.6, rnd()], i * 4)
  const g = new THREE.InstancedBufferGeometry()
  const q = new THREE.PlaneGeometry(1, 1)
  g.index = q.index
  g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
  g.instanceCount = n
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4') as any
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const t = st.uTime
  const w = seed.w.mul(6.283)
  const at = vec3(
    seed.x.add(sin(t.mul(0.11).add(w)).mul(0.07)).add(sin(t.mul(0.37).add(w.mul(3))).mul(0.012)),
    fract(seed.y.sub(t.mul(0.004).mul(seed.w.add(0.4)))).mul(0.85).add(sin(t.mul(0.23).add(w.mul(5))).mul(0.015)),
    seed.z.add(sin(t.mul(0.09).add(w.mul(2))).mul(0.08)),
  )
  m.positionNode = at
  m.scaleNode = vec2(mix(float(0.0004), float(0.0011), seed.w))
  const twinkle = sin(t.mul(mix(float(0.6), float(2.2), fract(seed.w.mul(17)))).add(w)).mul(0.5).add(0.5)
  const disc = smoothstep(0.5, 0.1, positionGeometry.xy.length())
  m.colorNode = vec3(1, 0.86, 0.66).mul(blade(at)).mul(twinkle.mul(2.6).add(0.5)).mul(disc)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  void clamp; void attribute
  return mesh
}
