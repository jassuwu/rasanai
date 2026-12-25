import * as THREE from 'three/webgpu'
import { Fn, attribute, color, fract, mix, positionLocal, positionPrevious, smoothstep, uv, texture } from 'three/tsl'
import { maps } from '@core/assets'
import { random } from '@core/feel'

/** A school shirt pushed up past the elbow: two fat rolls, then cotton all the way to the shoulder. */
export async function sleeve() {
  const AROUND = 40, ALONG = 46
  const g = new THREE.BufferGeometry()
  const count = (AROUND + 1) * (ALONG + 1)
  const pos = new Float32Array(count * 3), uvs = new Float32Array(count * 2), index: number[] = []
  const rnd = random('sleeve')
  const bump = new Float32Array(count)
  const w = Array.from({ length: 12 }, () => ({ a: Math.floor(rnd() * 5) + 1, v: (rnd() - 0.5) * 60, p: rnd() * 6.28, k: rnd() }))
  for (let j = 0; j <= ALONG; j++) for (let i = 0; i <= AROUND; i++) {
    const k = j * (AROUND + 1) + i, a = (i / AROUND) * Math.PI * 2, t = j / ALONG
    let s = 0
    for (const o of w) s += Math.sin(a * o.a + t * o.v + o.p) * o.k
    bump[k] = s / 5
    uvs[k * 2] = i / AROUND; uvs[k * 2 + 1] = t
  }
  for (let j = 0; j < ALONG; j++) for (let i = 0; i < AROUND; i++) { const a = j * (AROUND + 1) + i, b = a + 1, c = a + AROUND + 1; index.push(a, c, b, b, c, c + 1) }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage))
  g.setIndex(index)
  const linen = await maps('cotton_jersey', { repeat: [3, 6] })
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92, side: THREE.DoubleSide, normalMap: linen.normalMap })
  m.normalScale.set(0.5, 0.5)
  const u = fract(uv().x.mul(26)), v = fract(uv().y.mul(34))
  const line = smoothstep(0.42, 0.46, u).mul(smoothstep(0.58, 0.54, u)).add(smoothstep(0.42, 0.46, v).mul(smoothstep(0.58, 0.54, v)))
  m.colorNode = mix(color('#91a3b5'), color('#3a5980'), line.mul(0.55)).mul(texture(linen.map, uv().mul(6)).r.mul(0.3).add(0.8))
  // The cloth is moved here, not by a matrix, so its past has to be told to the temporal passes.
  const was = new Float32Array(count * 3)
  g.setAttribute('was', new THREE.BufferAttribute(was, 3).setUsage(THREE.DynamicDrawUsage))
  m.positionNode = Fn(() => { positionPrevious.assign(attribute('was', 'vec3')); return positionLocal })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  const c = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3()
  return {
    mesh,
    still() { was.set(pos); g.attributes.was.needsUpdate = true },
    /** From the cuff on the forearm, round the elbow, up to the shoulder. */
    follow(cuff: THREE.Vector3, elbow: THREE.Vector3, shoulder: THREE.Vector3) {
      was.set(pos)
      side.set(0, 1, 0)
      for (let j = 0; j <= ALONG; j++) {
        const t = j / ALONG
        // the rolls fold back over themselves for the first few rings
        const roll = j < 14 ? j / 14 : 1
        const s = j < 14 ? 0.012 + 0.05 * (0.5 - 0.5 * Math.cos(roll * Math.PI)) + 0.012 * Math.sin(roll * Math.PI * 4) : 0.062 + ((j - 14) / (ALONG - 14)) * 0.94
        const k = Math.min(1, s), n = 1 - k
        c.set(0, 0, 0).addScaledVector(cuff, n * n).addScaledVector(elbow, 2 * n * k).addScaledVector(shoulder, k * k)
        d.copy(elbow).sub(cuff).multiplyScalar(n).addScaledVector(a1.copy(shoulder).sub(elbow), k).normalize()
        a1.crossVectors(side, d).normalize(); up.crossVectors(d, a1)
        const cuffR = j < 14 ? 0.0495 + 0.006 * Math.abs(Math.sin(roll * Math.PI * 2)) + 0.004 * roll : 0.055 + 0.007 * Math.min(1, (k - 0.06) * 3)
        for (let i = 0; i <= AROUND; i++) {
          const q = j * (AROUND + 1) + i, a = (i / AROUND) * Math.PI * 2
          const r = cuffR + bump[q === j * (AROUND + 1) + AROUND ? j * (AROUND + 1) : q] * (j < 14 ? 0.0016 : 0.0016 + 0.004 * Math.min(1, (j - 14) / 7))
          a2.copy(c).addScaledVector(a1, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
          pos[q * 3] = a2.x; pos[q * 3 + 1] = a2.y; pos[q * 3 + 2] = a2.z
        }
      }
      g.attributes.position.needsUpdate = true
      g.attributes.was.needsUpdate = true
      g.computeVertexNormals()
    },
  }
}
