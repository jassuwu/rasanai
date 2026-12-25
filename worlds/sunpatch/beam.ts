// The light has a body. A few steps through the air between the glass and the floor, asking the same question at each one.
import * as THREE from 'three/webgpu'
import {
  Fn, Loop, cameraFar, cameraNear, cameraPosition, cameraWorldMatrix, dot, float, interleavedGradientNoise, max, min, mx_noise_float, perspectiveDepthToViewZ,
  positionWorld, screenCoordinate, uniform, vec3, vec4, viewportDepthTexture,
} from 'three/tsl'
import type { Stage } from '@core/stage'
import type { Sun } from './sun.ts'
import { W, light, through } from './sun.ts'

export interface Beam { density: any; shape(): void; hand: any; reach: any }

export const scatter = (cos: any) => {
  const g = 0.62
  return float(1 - g * g).div(float(1 + g * g).sub(cos.mul(2 * g)).pow(1.5)).mul(0.085).add(0.028)
}

export function beam(st: Stage, sun: Sun): Beam {
  const g = new THREE.BufferGeometry()
  const pos = new Float32Array(24)
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex([0, 1, 3, 0, 3, 2, 4, 7, 5, 4, 6, 7, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3])
  const density = uniform(0.05)
  const hand = uniform(new THREE.Vector4(0, -9, 0, 0.05))
  const reach = uniform(new THREE.Vector4(0, -9, 0, 0.04))
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, fog: false })
  const STEPS = 7
  m.colorNode = Fn(() => {
    const eye = cameraPosition
    const dir = positionWorld.sub(eye).normalize().toVar()
    const look = (cameraWorldMatrix as any).mul(vec4(0, 0, -1, 0)).xyz
    const d = (viewportDepthTexture as any)().r
    const far = perspectiveDepthToViewZ(d, cameraNear, cameraFar).negate().div(dot(dir, look).max(0.05))
    // Window coordinates are straight lines along a ray, so the beam's walls are found exactly.
    const back = light.L.z.negate()
    const slope = light.L.xy.div(back)
    const a = eye.xy.add(slope.mul(eye.z)), b = dir.xy.add(slope.mul(dir.z))
    const safe = b.add(b.abs().lessThan(1e-5).select(1e-4, 0) as any)
    const lo = vec3(W.x0, W.y0, 0).xy.sub(a).div(safe), hi = vec3(W.x1, W.y1, 0).xy.sub(a).div(safe)
    const tz = eye.z.negate().div(dir.z.add(1e-5))
    const t0 = max(min(lo.x, hi.x), min(lo.y, hi.y)).max(0.03).max((dir.z.greaterThan(0) as any).select(tz, 0))
    const t1 = min(max(lo.x, hi.x), max(lo.y, hi.y)).min(far).min((dir.z.lessThan(0) as any).select(tz, 50))
    const span = t1.sub(t0).max(0).toVar()
    const jitter = interleavedGradientNoise(screenCoordinate.xy.add(light.frame.mul(5.588)))
    const sum = float(0).toVar()
    // A loop in the shader, not ten copies of the question: it builds in a fraction of the time.
    ;(Loop as any)(STEPS, ({ i }: any) => {
      const p = eye.add(dir.mul(t0.add(span.mul(jitter.add(float(i)).div(STEPS))))).toVar()
      let k: any = through(p, { glass: false, curtain: 'plain' })
      for (const h of [hand, reach]) {
        const to = h.xyz.sub(p)
        k = k.mul(to.cross(light.L).length().smoothstep(h.w.mul(0.6), h.w.mul(1.25)).max((dot(to, light.L).lessThan(0) as any).select(1, 0)))
      }
      sum.addAssign(k)
    })
    const mid = eye.add(dir.mul(t0.add(span.mul(0.5))))
    const haze = mx_noise_float(mid.mul(vec3(2.1, 1.5, 2.1)).add(vec3(st.uTime.mul(0.05), st.uTime.mul(-0.035), 0))).mul(0.45).add(0.85)
    return light.beam.mul(sum.div(STEPS).mul(span).mul(density).mul(haze).mul(scatter(dot(dir, light.L))))
  })()
  // Wound to face inwards: exactly one wall per pixel answers, from outside the light or in it.
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  st.scene.add(mesh)
  const v = new THREE.Vector3()
  const api: Beam = {
    density, hand, reach,
    shape() {
      const l = sun.sky.toLight
      let i = 0
      for (const far of [0, 1]) for (const y of [W.y0, W.y1]) for (const x of [W.x0, W.x1]) {
        // All the way to the back wall, floor or no floor: what is in front of the air is found per pixel.
        const t = far ? 5.3 / -l.z : 0
        v.set(x, y, 0).addScaledVector(l, -t)
        // indices are laid out 0..3 near, 4..7 far
        pos.set([v.x, v.y, v.z], i); i += 3
      }
      g.attributes.position.needsUpdate = true
    },
  }
  api.shape()
  return api
}
