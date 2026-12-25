import * as THREE from 'three/webgpu'
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, exp, length, uniform, uv, vec3, vec4 } from 'three/tsl'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { through } from './light'

const N = 420

/** Motes. They only exist where the sun finds them, and there are more of them when somebody beats the sofa. */
export function dust(st: Stage) {
  const r = random('dust')
  const g = new THREE.InstancedBufferGeometry()
  g.instanceCount = N
  const q = new THREE.PlaneGeometry(1, 1)
  g.setIndex(q.index); g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv)
  const pos = new Float32Array(N * 4), vel = new Float32Array(N * 3), age = new Float32Array(N), seed = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    pos[i * 4] = r.range(-1.3, 0.6); pos[i * 4 + 1] = r.range(0.45, 1.35); pos[i * 4 + 2] = r.range(-0.35, 0.8); pos[i * 4 + 3] = r.range(0.0003, 0.00085)
    seed[i] = r() * 100; age[i] = 99
  }
  const a = new THREE.InstancedBufferAttribute(pos, 4); a.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('mote', a)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const mote = attribute('mote', 'vec4') as any
  const uGain = uniform(new THREE.Color(1, 0.7, 0.4))
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(mote.xyz, 1)).add(vec4((attribute('position', 'vec3') as any).xy.mul(mote.w.mul(2)), 0, 0)))
  m.fragmentNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2)
    return vec4(vec3(uGain as any).mul(exp(d.mul(d).mul(-3.5))).mul(through(mote.xyz, st)), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  st.scene.add(mesh)
  let next = 0
  return {
    /** Knock some loose at this point. */
    puff(p: THREE.Vector3, n: number, force: number) {
      for (let i = 0; i < n; i++) {
        const k = next; next = (next + 1) % N
        pos[k * 4] = p.x + r.normal() * 0.02; pos[k * 4 + 1] = p.y + 0.006 + r() * 0.012; pos[k * 4 + 2] = p.z + r.normal() * 0.02
        vel[k * 3] = r.normal() * force * 0.35; vel[k * 3 + 1] = Math.abs(r.normal()) * force * 0.55; vel[k * 3 + 2] = r.normal() * force * 0.35
        age[k] = 0
      }
    },
    step(dt: number, t: number, sun: THREE.Color) {
      ;(uGain as any).value.copy(sun).multiplyScalar(0.075)
      for (let i = 0; i < N; i++) {
        const k = i * 4, v = i * 3, s = seed[i]
        age[i] += dt
        const drag = Math.exp(-dt * 2.6)
        const wx = Math.sin(t * 0.13 + s + pos[k + 1] * 3) * 0.012 + Math.sin(t * 0.31 + s * 2.1) * 0.006, wy = Math.sin(t * 0.17 + s * 1.7) * 0.007 - 0.0015, wz = Math.cos(t * 0.11 + s * 0.7 + pos[k] * 2) * 0.01
        vel[v] = wx + (vel[v] - wx) * drag; vel[v + 1] = wy + (vel[v + 1] - wy) * drag; vel[v + 2] = wz + (vel[v + 2] - wz) * drag
        pos[k] += vel[v] * dt; pos[k + 1] += vel[v + 1] * dt; pos[k + 2] += vel[v + 2] * dt
        if (pos[k + 1] < 0.4) pos[k + 1] = 1.3; else if (pos[k + 1] > 1.4) pos[k + 1] = 0.5
        if (pos[k] < -1.4) pos[k] = 0.6; else if (pos[k] > 0.7) pos[k] = -1.3
        if (pos[k + 2] > 0.9) pos[k + 2] = -0.3; else if (pos[k + 2] < -0.4) pos[k + 2] = 0.8
      }
      a.needsUpdate = true
    },
  }
}
