/**
 * Dust: thousands of specks with a little weight. Air moves, dust follows late. Warm air climbs in the light, a hand
 * leaves rolling air behind it, and so does a breath.
 */
import * as THREE from 'three/webgpu'
import {
  Fn, If, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, dot, float, fract, hash, instanceIndex, instancedArray, mix, positionGeometry, sin, smoothstep,
  uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl'
import type { Stage } from '@core/stage'
import { light, through } from './sun.ts'
import { scatter } from './beam.ts'

const NEAR = 1000
const COUNT = 6200
const PUFFS = 12
export interface Dust {
  /** Shove the air: where, how fast (m/s) and how wide. */
  push(at: THREE.Vector3, v: THREE.Vector3, r: number): void
  /** Centre of the cloud that hangs in front of the eyes. */
  centre: THREE.Vector3
  focus: any
  amount: any
}

export function dust(st: Stage): Dust {
  const at = instancedArray(COUNT, 'vec4') as any
  const vel = instancedArray(COUNT, 'vec4') as any
  const centre = uniform(new THREE.Vector3(0.5, 0.35, 1.8))
  const dt = uniform(1 / 60)
  const where = Array.from({ length: PUFFS }, () => new THREE.Vector4(0, -9, 0, 0.1))
  const how = Array.from({ length: PUFFS }, () => new THREE.Vector4())
  const pw = uniformArray(where), ph = uniformArray(how)
  const LOW = vec3(-1.6, 0.004, 0.02), BOX = vec3(3.6, 2.3, 4.2), CLOUD = vec3(1.15, 0.62, 1.15)

  const start = Fn(() => {
    const i = instanceIndex
    const r = vec3(hash(i), hash(i.add(9101)), hash(i.add(23011)))
    at.element(i).assign(vec4(r.mul(8), hash(i.add(501))))
    vel.element(i).assign(vec4(0, 0, 0, hash(i.add(777))))
  })().compute(COUNT)

  const step = Fn(() => {
    const i = instanceIndex
    const p = at.element(i).toVar()
    const v = vel.element(i).toVar()
    const near = i.lessThan(NEAR)
    const lo = (near as any).select(centre.sub(CLOUD.mul(0.5)).max(vec3(-9, 0.003, 0.02)), LOW)
    const size = (near as any).select(CLOUD, BOX)
    const q = lo.add(fract(p.xyz.sub(lo).div(size)).mul(size))
    const t = st.uTime
    // Slow rolling air. Three crossed waves have no sources or sinks, so dust never bunches up.
    const a = q.mul(2.3).add(vec3(0, t.mul(0.06), 0)), b = q.mul(5.9).add(vec3(t.mul(0.05), 0, 4))
    let u: any = vec3(sin(a.y).add(cos(a.z.mul(1.1))), sin(a.z.mul(0.9)).add(cos(a.x)), sin(a.x.mul(1.2)).add(cos(a.y))).mul(0.0075)
      .add(vec3(sin(b.y).add(cos(b.z)), sin(b.z).add(cos(b.x)), sin(b.x).add(cos(b.y))).mul(0.0035))
    const warm = through(q, { leaves: false, glass: false, curtain: false })
    u = u.add(vec3(0, warm.mul(0.026).sub(mix(0.002, 0.011, p.w.mul(p.w))), 0))
    for (let k = 0; k < PUFFS; k++) {
      const c = pw.element(k) as any, h = ph.element(k) as any
      const x = q.sub(c.xyz)
      const s = dot(x, x).div(c.w.mul(c.w))
      // The curl of a soft blob: a smoke ring, with air dragged through the middle and returning round the outside.
      u = u.add(h.xyz.mul(s.oneMinus()).add(x.mul(dot(x, h.xyz)).div(c.w.mul(c.w))).mul(s.negate().exp()))
    }
    const late = mix(7, 1.6, p.w)
    const w = v.xyz.add(u.sub(v.xyz).mul(float(1).sub(late.mul(dt).negate().exp())))
    vel.element(i).assign(vec4(w, v.w))
    at.element(i).assign(vec4(q.add(w.mul(dt)), p.w))
  })().compute(COUNT)

  const focus = uniform(0.6), amount = uniform(1)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = COUNT
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const p = at.toAttribute(), v = vel.toAttribute()
  const rnd = v.w
  const view = cameraViewMatrix.mul(vec4(p.xyz, 1)).xyz
  const deep = view.z.negate().max(0.02)
  // Thread and skin: one speck in twenty is a fibre, long enough to see turning.
  const fibre = smoothstep(0.985, 0.986, rnd)
  const real = mix(float(0.00022), float(0.00072), rnd.mul(rnd).mul(rnd)).mul(mix(1, 4.2, fibre))
  const pixel = deep.mul(0.00062)
  const blur = deep.sub(focus).abs().div(focus).mul(0.0052).min(0.011)
  const radius = real.mul(real).add(blur.mul(blur)).add(pixel.mul(pixel)).sqrt()
  const spin = st.uTime.mul(rnd.mul(1.7).add(0.25)).add(p.w.mul(60))
  const c = cos(spin), s = sin(spin)
  const corner = positionGeometry.xy
  const turned = vec2(corner.x.mul(c).sub(corner.y.mul(s)), corner.x.mul(s).add(corner.y.mul(c))).mul(radius)
  m.vertexNode = cameraProjectionMatrix.mul(vec4(view.add(vec3(turned, 0)), 1))
  const lit = through(p.xyz, { glass: false })
  const ray = p.xyz.sub(cameraPosition).normalize()
  const glint = sin(spin.mul(1.9)).mul(0.5).add(0.5).pow(6).mul(3).add(0.45)
  const fill = real.mul(real).div(radius.mul(radius))
  const shown = varying(light.beam.mul(lit.mul(scatter(dot(ray, light.L)).mul(7)).mul(glint).add(0.0016)).mul(fill.min(1)).mul(smoothstep(0.02, 0.3, real.div(radius)).mul(0.55).add(0.45)).mul(smoothstep(0.2, 0.45, deep)).mul(smoothstep(0.0, 0.02, p.y)))
  const sharp = varying(real.div(radius))
  const isFibre = varying(fibre.mul(smoothstep(0.8, 0.98, sharp)))
  m.colorNode = Fn(() => {
    const d = corner.length()
    const disc = smoothstep(1, mix(0.35, 0.1, sharp), d)
    const line = corner.y.sub(sin(corner.x.mul(2.6)).mul(0.36)).abs()
    const thread = smoothstep(0.16, 0.03, line).mul(smoothstep(1, 0.8, corner.x.abs())).mul(1.6)
    return shown.mul(mix(disc, thread, isFibre)).mul(amount)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  st.scene.add(mesh)
  void If; void attribute

  let next = 0, first = true
  st.tick((d) => {
    if (first) { st.renderer.compute(start); first = false }
    dt.value = d
    for (let k = 0; k < PUFFS; k++) {
      // Rolling air slows, spreads, and drifts on for a while after the hand has gone.
      const w = where[k], h = how[k]
      const f = Math.exp(-0.75 * d)
      w.x += h.x * d * 0.55; w.y = Math.max(0.01, w.y + h.y * d * 0.55); w.z += h.z * d * 0.55
      w.w = Math.min(0.42, w.w + d * 0.035)
      h.multiplyScalar(f)
    }
    st.renderer.compute(step)
  }, 40)
  return {
    focus, amount, centre: centre.value,
    push(p0, v0, r) {
      where[next].set(p0.x, p0.y, p0.z, r)
      how[next].set(v0.x, v0.y, v0.z, 0)
      next = (next + 1) % PUFFS
    },
  }
}
