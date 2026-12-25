import * as THREE from 'three/webgpu'
import { clamp, drift, random } from '@core/feel'
import type { Stage } from '@core/stage'
import { pixel, type Air } from './air.ts'
import { BladeMaterial } from './grass.ts'
import { ground, LENGTH, SPEED, TRACK_Z } from './plan.ts'
import { attribute, cameraPosition, cross, float, Fn, instanceIndex, hash, max, mix, normalize, positionLocal, positionPrevious, uniform, vec3 } from './tsl.ts'

type N = any

/**
 * What the train shakes loose. Kaash seed lifts off the plumes in the rush, and then, when it is quiet again, it is
 * still in the air, coming down through the light for half a minute.
 */
export function fluff(st: Stage, air: Air, heads: Float32Array, count = 720) {
  const r = random('fluff')
  // A seed: a speck with a dozen silk hairs.
  const pos: number[] = [], dir: number[] = [], idx: number[] = []
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39996, y = 0.15 + (i / 13) * 0.95
    const k = Math.sqrt(Math.max(0, 1 - (y - 0.5) ** 2 * 1.4))
    const d = [Math.cos(a) * k, y, Math.sin(a) * k]
    const b = pos.length / 3
    pos.push(0, 0, 0, 0, 0, 0, d[0], d[1], d[2])
    for (const s of [-1, 1, 0]) dir.push(d[0], d[1], d[2], s)
    idx.push(b, b + 1, b + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('hair', new THREE.Float32BufferAttribute(dir, 4))
  g.setIndex(idx)
  const m = new BladeMaterial({ side: THREE.DoubleSide })
  const move = uniform(new THREE.Vector3())
  m.positionNode = Fn(() => {
    const p: N = positionLocal
    const h: N = (attribute as any)('hair', 'vec4')
    const eye = p.sub(cameraPosition)
    const q = p.add(normalize(cross(h.xyz, eye)).mul(h.w).mul(max(float(0.00022), eye.length().mul(pixel).mul(0.36))))
    ;(positionPrevious as N).assign(q.sub(move))
    return q
  })()
  m.colorNode = mix(vec3(0.62, 0.56, 0.46), vec3(0.85, 0.81, 0.73), hash(instanceIndex))
  m.through = float(1.5)
  m.sheen = float(0.4)
  const mesh = new THREE.InstancedMesh(g, m, count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  st.scene.add(mesh)

  const p = new Float32Array(count * 3), v = new Float32Array(count * 3)
  const age = new Float32Array(count).fill(-1), life = new Float32Array(count), size = new Float32Array(count), phase = new Float32Array(count)
  const o = new THREE.Object3D()
  const none = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, none)
  const n = heads.length / 3
  let owed = 0, next = 0
  return {
    step(dt: number, nose: number, gust: number) {
      const tail = nose - LENGTH
      // Loose ones go in the rush of the nose, and most of all in what follows the last carriage.
      const passing = nose > -2 && tail < 6
      const wake = tail > -4 ? Math.exp(-Math.max(0, tail) / SPEED / 1.3) * (nose < 1000 ? 1 : 0) : 0
      owed += dt * ((passing ? 17 : 0) + wake * 170 + gust * 0.5)
      while (owed > 1 && n) {
        owed--
        const i = next++ % count
        const h = Math.floor(r() * n)
        p[i * 3] = heads[h * 3] + r.normal() * 0.12; p[i * 3 + 1] = heads[h * 3 + 1] + r.normal() * 0.12; p[i * 3 + 2] = heads[h * 3 + 2] + r.normal() * 0.12
        v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0
        age[i] = 0; life[i] = r.range(16, 42); size[i] = r.range(0.009, 0.019); phase[i] = r() * 100
      }
      const push = passing ? 1 : wake
      for (let i = 0; i < count; i++) {
        if (age[i] < 0) continue
        age[i] += dt
        const a = i * 3, t = st.time, s = phase[i]
        const side = p[a + 2] - TRACK_Z
        const near = 1 / (1 + Math.max(0, Math.abs(side) - 1.7) ** 2 / 34)
        const curl = drift(p[a] * 0.35 - t * 1.7, 3 + (i % 5)), lift = drift(p[a] * 0.4 + t * 1.3 + s, 9), out = drift(p[a + 2] * 0.5 + t * 1.1 + s, 17)
        const wx = 0.24 + gust * 0.55 + push * near * (8 + curl * 5) + drift(t * 0.35 + s, 4) * 0.22
        const wy = -0.075 + drift(t * 0.5 + s, 6) * 0.13 + push * near * (1.5 + lift * 3.4)
        const wz = 0.05 + drift(t * 0.4 + s, 8) * 0.2 + push * near * (1.6 + out * 3.2)
        // Almost no weight: it goes where the air goes, a moment later.
        const k = 1 - Math.exp(-dt * 3.6)
        v[a] += (wx - v[a]) * k; v[a + 1] += (wy - v[a + 1]) * k; v[a + 2] += (wz - v[a + 2]) * k
        p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt
        const floor = ground(p[a], p[a + 2]) + 0.42
        if (p[a + 1] < floor) { p[a + 1] = floor; age[i] += dt * 6 }
        if (age[i] > life[i]) { age[i] = -1; mesh.setMatrixAt(i, none); continue }
        o.position.set(p[a], p[a + 1], p[a + 2])
        o.rotation.set(Math.sin(t * 0.7 + s) * 0.5 + v[a + 2] * 0.1, s + t * 0.4, Math.sin(t * 0.9 + s * 2) * 0.5 - v[a] * 0.12)
        o.scale.setScalar(size[i] * clamp((life[i] - age[i]) / 2))
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
  void air
}
