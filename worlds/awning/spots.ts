import * as THREE from 'three/webgpu'
import type { Stage } from '@core/stage'
import type { Drops } from './drops'
import { U } from './mood'
import { P } from './place'
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, mx_noise_float, positionGeometry, smoothstep, vec2, vec3, vec4 } from './tsl'

const MAX = 340

/** The first drops on a dry road: dark coins, far apart, each one an event. Then there are too many to count and the road is simply wet. */
export function spots(st: Stage, spray: Drops, floorAt: (x: number, z: number) => number, landed: (x: number, y: number, z: number, big: number) => void) {
  const at = new Float32Array(MAX * 4), g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3))
  g.setIndex([0, 2, 1, 1, 2, 3])
  g.instanceCount = MAX
  const aAt = new THREE.InstancedBufferAttribute(at, 4)
  aAt.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('coin', aAt)
  const m = new THREE.NodeMaterial()
  m.transparent = true; m.depthWrite = false
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2
  const c = attribute('coin', 'vec4'), p = positionGeometry
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(c.xyz.add(vec3(p.x, 0, p.z).mul(c.w)), 1)))
  // a coin with a torn rim: a big drop throws little ones out
  const out = vec2(p.x, p.z), d = out.length()
  const torn = mx_noise_float(vec3(out.div(d.max(0.01)).mul(2.6), c.x.mul(17))).mul(0.24)
  const crumbs = smoothstep(0.42, 0.55, mx_noise_float(vec3(out.mul(6), c.z.mul(13)))).mul(smoothstep(1, 0.7, d))
  m.fragmentNode = vec4(vec3(0.012, 0.012, 0.016), smoothstep(0.02, -0.06, d.sub(0.62).sub(torn)).max(crumbs).mul(0.62).mul(float(1).sub(smoothstep(0.25, 0.75, U.wet))))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.layers.set(3)
  st.scene.add(mesh)

  const due: { x: number; z: number; at: number; r: number }[] = []
  let next = 0, going = -1, owed = 0
  return {
    /** Let them come. */
    start() { going = 0; owed = 0.9 },
    stop() { going = -1 },
    clear() { at.fill(0); aAt.needsUpdate = true; due.length = 0; next = 0 },
    update(dt: number, time: number) {
      if (going >= 0) {
        going += dt
        // one, another, three, and then all of them
        owed += dt * (0.9 + 3.2 * going + 9 * going * going)
        while (owed >= 1 && due.length < 80) {
          owed--
          const far = Math.pow(Math.random(), 1.5), z = P.edgeZ - 0.35 - far * 6.4, x = P.eye.x - 0.5 + (Math.random() - 0.5) * (2.6 + far * 8)
          due.push({ x, z, at: time + 0.42, r: 0.011 + Math.random() ** 2 * 0.013 })
          spray.add(x, floorAt(x, z) + 4.4, z, 0, -8.4, 0, 0.0026, 0.9, 1)
        }
        if (going > 7) going = -1
      }
      for (let i = due.length - 1; i >= 0; i--) {
        const o = due[i]
        if (time < o.at) continue
        const y = floorAt(o.x, o.z) + 0.004, k = next * 4
        next = (next + 1) % MAX
        at[k] = o.x; at[k + 1] = y; at[k + 2] = o.z; at[k + 3] = o.r * 1.7
        aAt.needsUpdate = true
        landed(o.x, y, o.z, o.r / 0.024)
        due[i] = due[due.length - 1]; due.pop()
      }
    },
  }
}
