import * as THREE from 'three/webgpu'
import { attribute, instancedBufferAttribute } from 'three/tsl'
import { dropMaterial } from './tea.ts'
import { TOP, FRONT, BACK, LEFT, RIGHT } from './place.ts'

/** Loose drops: splashes, satellites between beads, the last few from the lip, what falls off the edge of the counter. */
const CAP = 420

export function drops(o: { wet(x: number, z: number, volume: number, speed: number): void; floor(x: number, z: number, r: number): void }) {
  const x = new Float32Array(CAP), y = new Float32Array(CAP), z = new Float32Array(CAP)
  const vx = new Float32Array(CAP), vy = new Float32Array(CAP), vz = new Float32Array(CAP), r = new Float32Array(CAP), age = new Float32Array(CAP)
  let n = 0
  const radii = new THREE.InstancedBufferAttribute(new Float32Array(CAP), 1).setUsage(THREE.DynamicDrawUsage)
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), dropMaterial(instancedBufferAttribute(radii as any)), CAP)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  void attribute
  const at = new THREE.Matrix4()
  const kill = (i: number) => {
    n--
    x[i] = x[n]; y[i] = y[n]; z[i] = z[n]; vx[i] = vx[n]; vy[i] = vy[n]; vz[i] = vz[n]; r[i] = r[n]; age[i] = age[n]
  }
  return {
    mesh,
    add(px: number, py: number, pz: number, ux: number, uy: number, uz: number, radius: number) {
      if (n >= CAP) return
      x[n] = px; y[n] = py; z[n] = pz; vx[n] = ux; vy[n] = uy; vz[n] = uz; r[n] = radius; age[n] = 0
      n++
    },
    step(dt: number) {
      for (let i = n - 1; i >= 0; i--) {
        const py = y[i]
        vy[i] -= 9.81 * dt
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt
        age[i] += dt
        const inside = x[i] > LEFT && x[i] < RIGHT && z[i] > BACK && z[i] < FRONT
        if (py > TOP && y[i] <= TOP + r[i] * 0.4 && inside) { o.wet(x[i], z[i], (4 / 3) * Math.PI * r[i] ** 3, -vy[i]); kill(i); continue }
        if (y[i] < 0.05 || age[i] > 3) { if (y[i] < 0.05) o.floor(x[i], z[i], r[i]); kill(i) }
      }
      for (let i = 0; i < n; i++) {
        // a camera smears a fast drop a little along its way
        const s = Math.min(1.5, 1 + Math.abs(vy[i]) * 0.12)
        at.makeScale(r[i] / Math.sqrt(s), r[i] * s, r[i] / Math.sqrt(s)).setPosition(x[i], y[i], z[i])
        mesh.setMatrixAt(i, at)
        radii.array[i] = r[i]
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      radii.needsUpdate = true
    },
    get flying() { return n },
  }
}
export type Drops = ReturnType<typeof drops>
