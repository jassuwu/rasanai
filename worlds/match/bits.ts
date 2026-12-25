// The small loose stuff a match gives off: sparks, smoke, and the dust it lights.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { random } from '@core/feel'
import { BOX_MIN, BOX_SIZE } from './age'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, instancedBufferAttribute, mx_noise_float, perspectiveDepthToViewZ, positionGeometry, screenUV, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } = TSL as any

const r = random('bits')

/** `depth` is the depth picture of the room, for what flies behind a hand. */
export function sparks(depth: any, max = 140) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const go = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const life = new Float32Array(max), span = new Float32Array(max), vel = new Float32Array(max * 3), pos = new Float32Array(max * 3)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const A: any = instancedBufferAttribute(at), B: any = instancedBufferAttribute(go)
  // a streak from where it was to where it is, always turned to the eye
  const a = cameraViewMatrix.mul(vec4(A.xyz, 1)).toVar(), b = cameraViewMatrix.mul(vec4(B.xyz, 1)).toVar()
  const along = b.xy.sub(a.xy)
  const dir = along.div(along.length().max(0.00001))
  const p = positionGeometry
  const side = vec2(dir.y, dir.x.negate())
  const mid = a.xyz.add(b.xyz.sub(a.xyz).mul(p.y.add(0.5)))
  const wide = B.w
  m.vertexNode = cameraProjectionMatrix.mul(vec4(mid.xy.add(side.mul(p.x).mul(wide)).add(dir.mul(p.y).mul(wide)), mid.z, 1))
  const hot = A.w
  const q = uv().sub(0.5).mul(2)
  m.colorNode = vec4(vec3(1, float(0.26).add(hot.mul(0.36)), hot.mul(hot).mul(0.3).add(0.03)).mul(hot).mul(exp(q.x.mul(q.x).mul(-5))).mul(q.y.mul(q.y).oneMinus()).mul(17).mul(perspectiveDepthToViewZ(depth.sample(screenUV).x, cameraNear, cameraFar).lessThan(varying(mid.z)).select(1, 0)), 1)
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  let next = 0
  let alive = 0
  return {
    mesh,
    get alive() { return alive },
    throw(from: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, spread = 0.7, long = 0.4) {
      for (let k = 0; k < n; k++) {
        const i = next
        next = (next + 1) % max
        pos[i * 3] = from.x; pos[i * 3 + 1] = from.y; pos[i * 3 + 2] = from.z
        const v = speed * r.range(0.3, 1.25)
        vel[i * 3] = (dir.x + r.normal() * spread) * v
        vel[i * 3 + 1] = (dir.y + r.normal() * spread + 0.15) * v
        vel[i * 3 + 2] = (dir.z + r.normal() * spread) * v
        life[i] = span[i] = long * r.range(0.35, 1.2)
      }
    },
    update(dt: number) {
      alive = 0
      for (let i = 0; i < max; i++) {
        const o = i * 3, q = i * 4
        if (life[i] <= 0) { at.array[q + 3] = 0; go.array[q + 3] = 0; continue }
        alive++
        life[i] -= dt
        const drag = Math.exp(-dt * 3.4)
        at.array[q] = pos[o]; at.array[q + 1] = pos[o + 1]; at.array[q + 2] = pos[o + 2]
        vel[o] *= drag; vel[o + 1] = vel[o + 1] * drag - 3.2 * dt; vel[o + 2] *= drag
        const back = 0.019
        go.array[q] = pos[o] - vel[o] * back; go.array[q + 1] = pos[o + 1] - vel[o + 1] * back; go.array[q + 2] = pos[o + 2] - vel[o + 2] * back
        pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt
        const k = Math.max(0, life[i] / span[i])
        at.array[q + 3] = k
        go.array[q + 3] = 0.00072 * (0.45 + 0.55 * k)
      }
      at.needsUpdate = go.needsUpdate = true
    },
  }
}

export function smoke(max = 150) {
  const at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const how = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), age = new Float32Array(max).fill(9), span = new Float32Array(max).fill(1), size = new Float32Array(max), thick = new Float32Array(max)
  const light = uniform(new THREE.Vector3())
  const colour = uniform(new THREE.Color(0, 0, 0))
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const A: any = instancedBufferAttribute(at), B: any = instancedBufferAttribute(how)
  const c = cameraViewMatrix.mul(vec4(A.xyz, 1))
  m.vertexNode = cameraProjectionMatrix.mul(vec4(c.xy.add(positionGeometry.xy.mul(A.w)), c.z, 1))
  const q = uv().sub(0.5).mul(2)
  const wisp = mx_noise_float(vec3(uv().mul(2.6).add(B.y.mul(17)), B.z)).mul(0.5).add(0.55)
  // smoke is only there where light finds it
  const d2 = A.xyz.sub(light).lengthSq().add(0.0016)
  m.colorNode = vec4((colour as any).mul(float(0.0016).div(d2)).mul(smoothstep(1, 0.05, q.length())).mul(wisp).mul(B.x), 1)
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, max)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  let next = 0
  return {
    mesh, light, colour,
    puff(p: THREE.Vector3, v: THREE.Vector3, s: number, k: number, long: number) {
      const i = next
      next = (next + 1) % max
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z
      vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z
      age[i] = 0; span[i] = long * r.range(0.75, 1.25); size[i] = s; thick[i] = k
      how.array[i * 4 + 1] = r()
    },
    update(dt: number, t: number) {
      for (let i = 0; i < max; i++) {
        const o = i * 3, q = i * 4
        if (age[i] >= span[i]) { how.array[q] = 0; at.array[q + 3] = 0; continue }
        age[i] += dt
        const k = age[i] / span[i]
        // a ribbon that rises straight, then loses its nerve and curls
        const y = pos[o + 1] * 21
        const loose = Math.min(1, age[i] * 1.1)
        vel[o] += (Math.sin(y + t * 2.3) * 0.085 + Math.sin(y * 2.3 - t * 3.1) * 0.045) * loose * dt
        vel[o + 2] += (Math.cos(y * 0.9 - t * 1.9) * 0.085) * loose * dt
        vel[o + 1] += (0.17 - vel[o + 1]) * 1.6 * dt
        const drag = Math.exp(-dt * 1.5)
        vel[o] *= drag; vel[o + 2] *= drag
        pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt
        at.array[q] = pos[o]; at.array[q + 1] = pos[o + 1]; at.array[q + 2] = pos[o + 2]
        at.array[q + 3] = size[i] * (1 + k * 5.5)
        how.array[q] = thick[i] * Math.min(1, age[i] * 9) * (1 - k) * (1 - k) / (1 + k * 4)
        how.array[q + 2] = age[i] * 1.3
      }
      at.needsUpdate = how.needsUpdate = true
    },
  }
}

/** Dust hanging in the air of a shut room. Bright only within reach of the flame. */
export function motes(count = 1400) {
  const spot = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) { spot[i * 4] = BOX_MIN.x + r() * BOX_SIZE.x; spot[i * 4 + 1] = r() * 2.6; spot[i * 4 + 2] = BOX_MIN.z + r() * BOX_SIZE.z; spot[i * 4 + 3] = r() }
  const light = uniform(new THREE.Vector3()), power = uniform(0), time = uniform(0)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const S: any = instancedBufferAttribute(new THREE.InstancedBufferAttribute(spot, 4))
  const k = S.w.mul(6.283)
  const at = S.xyz.add(vec3(time.mul(0.11).add(k.mul(3)).sin(), time.mul(0.07).add(k.mul(5)).sin().mul(0.7), time.mul(0.09).add(k.mul(7)).cos()).mul(0.13))
  const v = cameraViewMatrix.mul(vec4(at, 1)).toVar()
  const size = S.w.mul(S.w).mul(0.0011).add(0.0006)
  m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xy.add(positionGeometry.xy.mul(size)), v.z, 1))
  const d2 = at.sub(light).lengthSq().add(0.02)
  const eye = at.sub(cameraPosition).length()
  m.colorNode = vec4(vec3(1, 0.62, 0.3).mul(power.div(d2)).mul(smoothstep(1, 0.1, uv().sub(0.5).length().mul(2))).mul(smoothstep(0.18, 0.5, eye)).mul(S.w.mul(0.7).add(0.3)), 1)
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, count)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  return { mesh, light, power, time }
}
