import * as THREE from 'three/webgpu'
import { clamp, random, smooth, wander } from '@core/feel'
import type { Stage } from '@core/stage'
import { U } from './mood'
import { P } from './place'
import { attribute, float, mix, positionGeometry, smoothstep, vec3 } from './tsl'

const N = 44
const G = -(P.kerbZ - 0.13), FAR = -(P.farKerbZ + 0.16)

/** Plane leaves off a tree you cannot see. In the dry they scrape along when it blows; in the wet the gutter takes them. */
export function leaves(st: Stage) {
  const outline = new THREE.Shape()
  const tips: [number, number][] = [[0, -1], [0.2, -0.42], [0.78, -0.55], [0.55, -0.12], [1, 0.22], [0.45, 0.3], [0.42, 0.72], [0.12, 0.52], [0, 1], [-0.12, 0.52], [-0.42, 0.72], [-0.45, 0.3], [-1, 0.22], [-0.55, -0.12], [-0.78, -0.55], [-0.2, -0.42]]
  tips.forEach(([x, y], i) => (i ? outline.lineTo(x, y) : outline.moveTo(x, y)))
  const g = new THREE.ShapeGeometry(outline)
  g.rotateX(-Math.PI / 2)
  const at = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < at.count; i++) at.setY(i, 0.22 * (at.getX(i) ** 2 + at.getZ(i) ** 2) - 0.1)
  g.computeVertexNormals()
  const r = random('leaves')
  const tone = new Float32Array(N)
  for (let i = 0; i < N; i++) tone[i] = r()
  g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 1))
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0 })
  m.name = 'leaves'
  const k = attribute('tone', 'float'), p = positionGeometry
  const vein = smoothstep(0.05, 0.01, p.x.abs()).mul(0.3)
  m.colorNode = mix(mix(vec3(0.3, 0.13, 0.03), vec3(0.46, 0.27, 0.05), k), vec3(0.16, 0.06, 0.025), smoothstep(0.7, 1, k)).mul(vein.add(0.85)).mul(mix(float(1), float(0.6), U.wet))
  m.roughnessNode = mix(float(0.85), float(0.25), U.wet)
  const mesh = new THREE.InstancedMesh(g, m, N)
  mesh.castShadow = true; mesh.receiveShadow = true
  mesh.frustumCulled = false
  st.scene.add(mesh)

  const x = new Float32Array(N), z = new Float32Array(N), y = new Float32Array(N), vx = new Float32Array(N), vz = new Float32Array(N), a = new Float32Array(N), va = new Float32Array(N), tip = new Float32Array(N), size = new Float32Array(N), light = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    x[i] = r.range(-7, 3.4); z[i] = r.chance(0.3) ? r.range(-1.3, -0.2) : r.range(-6.3, -1.6)
    // most have already gathered where the wind leaves them
    if (r.chance(0.4)) { z[i] = -G - r.range(0, 0.18); x[i] = r.range(-3.5, 2.2) }
    a[i] = r.range(0, 6.3); size[i] = r.range(0.042, 0.078); light[i] = r.range(0.6, 1.3)
  }
  const o = new THREE.Object3D()
  const ground = (px: number, pz: number) => (pz > P.kerbZ || (pz < P.farKerbZ && (px < P.laneL || px > P.laneR)) ? P.walkY : 0)
  return {
    update(dt: number, time: number) {
      const blow = U.gust.value as number, wet = U.wet.value as number, pool = U.pool.value as number
      for (let i = 0; i < N; i++) {
        const floor = ground(x[i], z[i]), afloat = floor < 0.1 && pool > 0.35 ? smooth(pool, 0.35, 0.7) : 0
        // wind lifts it off by an edge and drops it again: it goes in hops, not in a line
        const catches = Math.max(0, blow * light[i] - 0.28 - wet * 0.45) * Math.max(0, 0.55 + wander(time * 2.3, 300 + i * 3))
        vx[i] += catches * 7.5 * dt * (0.6 + 0.4 * wander(time * 0.7, 300 + i * 3 + 1)); vz[i] += catches * 4.2 * dt * wander(time * 1.3, 300 + i * 3 + 2)
        va[i] += catches * 40 * dt * wander(time * 3, i)
        const near = z[i] > -4 ? -G : -FAR
        if (afloat > 0) {
          // the gutters run to the left, down to the drain
          const inGutter = Math.exp(-(((z[i] - near) / 0.32) ** 2))
          vx[i] += (-0.42 * inGutter - vx[i]) * dt * 2.2 * afloat
          vz[i] += ((near - z[i]) * 0.16 - vz[i]) * dt * 1.4 * afloat
          va[i] += (wander(time * 0.6, 60 + i) * 1.3 - va[i]) * dt * 2 * afloat
        } else {
          const drag = Math.exp(-(4.6 - Math.min(3.2, catches * 9)) * dt)
          vx[i] *= drag; vz[i] *= drag; va[i] *= drag
        }
        const nx = x[i] + vx[i] * dt, nz = z[i] + vz[i] * dt
        // kerbs stop what is lying down
        if (ground(nx, nz) > floor && y[i] < 0.1) { vz[i] *= -0.2 } else z[i] = nz
        x[i] = nx
        if (x[i] < -9 || x[i] > 7.5) x[i] = x[i] < 0 ? 7 : -8.6
        z[i] = clamp(z[i], -7.2, 0.5)
        a[i] += va[i] * dt
        const lift = clamp(Math.hypot(vx[i], vz[i]) * 0.5) * (1 - afloat)
        y[i] += (lift * 0.09 * Math.max(0, wander(time * 5, 500 + i)) - y[i]) * Math.min(1, dt * 14)
        tip[i] += (lift * 1.3 * wander(time * 7, 700 + i) - tip[i]) * Math.min(1, dt * 12)
        o.position.set(x[i], ground(x[i], z[i]) + 0.008 + y[i] + (afloat ? 0.006 + 0.003 * wander(time * 3, 900 + i) : 0), z[i])
        o.rotation.set(tip[i], a[i], tip[i] * 0.6)
        o.scale.setScalar(size[i])
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}
