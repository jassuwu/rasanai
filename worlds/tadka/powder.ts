// Turmeric and chilli powder: they fall like dust and bloom where they touch the oil.
import * as THREE from 'three/webgpu'
import { attribute, mix, varying, vec3 } from 'three/tsl'
import { random } from '@core/feel'
import { DAL_Y, DEPTH, pan, POT, POT_R, R, STOVE, COUNTER } from './dims'
import { send } from './geo'
import { dye, oil, sampleOil, warm, type OilSample } from './oil'
import type { Source } from './dabba'

const MAX = 220
const rnd = random('powder')

export function powder() {
  const p = new Float32Array(MAX * 3), v = new Float32Array(MAX * 3), alive = new Uint8Array(MAX), which = new Float32Array(MAX), size = new Float32Array(MAX)
  let head = 0
  const g = new THREE.IcosahedronGeometry(1, 1)
  const kind = new THREE.InstancedBufferAttribute(which, 1)
  g.setAttribute('kind', kind)
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0 })
  m.colorNode = mix(vec3(0.62, 0.26, 0.009), vec3(0.36, 0.028, 0.008), varying(attribute('kind', 'float')))
  const mesh = new THREE.InstancedMesh(g, m, MAX)
  mesh.frustumCulled = false
  mesh.castShadow = true
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), a = new THREE.Vector3(), s = new THREE.Vector3()
  for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, zero)
  const o: OilSample = { level: 0, depth: 0, u: 0, v: 0, t: 0 }
  return {
    mesh,
    /** Where it burns, a little smoke. */
    smoke: 0,
    shed(take: Source['take'], at: THREE.Vector3, n: number) {
      for (let i = 0; i < n; i++) {
        const k = head * 3
        p[k] = at.x + rnd.normal() * 0.003; p[k + 1] = at.y - rnd() * 0.008; p[k + 2] = at.z + rnd.normal() * 0.003
        v[k] = rnd.normal() * 0.035; v[k + 1] = -0.12 - rnd() * 0.25; v[k + 2] = rnd.normal() * 0.035
        alive[head] = 1; which[head] = take === 'haldi' ? 0 : 1; size[head] = 0.00022 + rnd() * rnd() * 0.0006
        head = (head + 1) % MAX
      }
      kind.needsUpdate = true
    },
    update(dt: number) {
      this.smoke *= Math.exp(-dt * 1.5)
      let far = -1
      for (let i = 0; i < MAX; i++) {
        if (!alive[i]) continue
        far = i
        const k = i * 3
        const drag = Math.exp(-dt * 5.5)
        v[k] *= drag; v[k + 2] *= drag
        v[k + 1] = Math.max(-0.75, v[k + 1] - 6.5 * dt)
        p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt
        a.set(p[k] - pan.pos.x, p[k + 1] - pan.pos.y, p[k + 2] - pan.pos.z).applyQuaternion(pan.inv)
        const r = Math.hypot(a.x, a.z)
        let gone = false
        if (r < R && a.y < DEPTH) {
          sampleOil(a.x, a.z, o)
          if (o.depth > 0 && a.y < o.level) {
            dye(which[i] ? 'mirch' : 'haldi', a.x, a.z, 0.12, 0.0052)
            if (oil.t > 120) warm(a.x, a.z, -1.2, 0.006)
            this.smoke = Math.min(1, this.smoke + Math.max(0, oil.t - 165) * 0.00016)
            gone = true
          } else if (o.depth <= 0 && a.y < o.level - o.depth + 0.0004) gone = true
        } else {
          const on = p[k] > STOVE.x0 && p[k] < STOVE.x1 && p[k + 2] > STOVE.z0 && p[k + 2] < STOVE.z1
          const floor = Math.hypot(p[k] - POT.x, p[k + 2] - POT.z) < POT_R ? DAL_Y : on ? 0.0003 : COUNTER + 0.0003
          if (p[k + 1] < floor) { p[k + 1] = floor; v[k] = v[k + 1] = v[k + 2] = 0; alive[i] = 0; mesh.setMatrixAt(i, m4.compose(a.set(p[k], floor, p[k + 2]), q, s.set(size[i], size[i] * 0.5, size[i]))); continue }
        }
        if (gone) { alive[i] = 0; mesh.setMatrixAt(i, zero) } else mesh.setMatrixAt(i, m4.compose(a.set(p[k], p[k + 1], p[k + 2]), q, s.setScalar(size[i])))
      }
      if (far >= 0) send(mesh.instanceMatrix, (far + 1) * 16)
    },
  }
}
