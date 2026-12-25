import * as THREE from 'three/webgpu'
import type { Film } from './film'
import { throughDrop, U } from './mood'
import { behindStreet, clipOf, premultiplied, SHUTTER } from './rain'
import { attribute, cameraPosition, cameraProjectionMatrix, cross, float, Fn, max, min, normalize, positionGeometry, screenUV, smoothstep, sqrt, varying, vec2, vec3, vec4, viewportSize } from './tsl'

const MAX = 2600

/** Loose water: what leaves your fingers, the pavement and the canvas. Each drop is thrown once and then only falls. */
export function drops(film: Film, floorAt: (x: number, z: number) => number, landed: (x: number, z: number, size: number) => void) {
  const pos = new Float32Array(MAX * 4), vel = new Float32Array(MAX * 4)
  const age = new Float32Array(MAX), life = new Float32Array(MAX), bounce = new Uint8Array(MAX)
  let live = 0
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  const aPos = new THREE.InstancedBufferAttribute(pos, 4), aVel = new THREE.InstancedBufferAttribute(vel, 4)
  aPos.setUsage(THREE.DynamicDrawUsage); aVel.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('drop', aPos); g.setAttribute('going', aVel)

  const m = premultiplied(new THREE.NodeMaterial())
  const d = attribute('drop', 'vec4'), v = attribute('going', 'vec4')
  const speed = v.xyz.length()
  const way = v.xyz.div(max(speed, 0.001))
  const eye = normalize(d.xyz.sub(cameraPosition))
  const side = normalize(cross(way, eye))
  const up = normalize(cross(eye, side))
  const dist = d.xyz.sub(cameraPosition).length()
  const pixel = dist.mul(2).div(cameraProjectionMatrix.element(1).y).div(viewportSize.y)
  const half = max(d.w, pixel.mul(0.7))
  const long = speed.mul(SHUTTER * 0.5).mul(smoothstep(0.5, 3, dist).mul(0.75).add(0.16)).add(half)
  m.vertexNode = clipOf(d.xyz.add(side.mul(half).mul(positionGeometry.x)).add(up.mul(long).mul(positionGeometry.y)))
  // a drop smeared over its own path covers each point only part of the time
  const cover = varying(min(d.w.div(pixel.mul(0.7)), 1).mul(sqrt(half.div(long)).mul(0.75).add(0.25)).mul(v.w))
  const light = varying(throughDrop(d.xyz, eye, float(2.2)).mul(0.42).add(vec3(U.sky).mul(0.16)))
  const far = varying(dist)
  m.fragmentNode = Fn(() => {
    const p = positionGeometry.xy
    const r2 = vec2(p.x, p.y.abs().sub(0.35).max(0).div(0.65)).lengthSq()
    const body = smoothstep(1, 0.6, r2).mul(cover).mul(behindStreet(film, far))
    const through = film.see.small.sample(screenUV.add(p.mul(vec2(-0.2, 0.22))).clamp(0.01, 0.99)).level(1.5).rgb
    // bright where the far side of the drop faces a lamp, dark at the very rim
    const glint = smoothstep(0.95, 0.35, r2).mul(p.y.mul(0.4).add(0.9))
    return vec4(through.mul(1.15).add(light.mul(glint)).mul(body), body.mul(0.85))
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  film.near.add(mesh)

  const kill = (i: number) => {
    const l = --live
    if (i === l) return
    for (let k = 0; k < 4; k++) { pos[i * 4 + k] = pos[l * 4 + k]; vel[i * 4 + k] = vel[l * 4 + k] }
    age[i] = age[l]; life[i] = life[l]; bounce[i] = bounce[l]
  }

  return {
    get live() { return live },
    add(x: number, y: number, z: number, vx: number, vy: number, vz: number, radius: number, seconds = 1.2, hops = 0) {
      if (live >= MAX) return
      const i = live++
      pos[i * 4] = x; pos[i * 4 + 1] = y; pos[i * 4 + 2] = z; pos[i * 4 + 3] = radius
      vel[i * 4] = vx; vel[i * 4 + 1] = vy; vel[i * 4 + 2] = vz; vel[i * 4 + 3] = 1
      age[i] = 0; life[i] = seconds; bounce[i] = hops
    },
    update(dt: number) {
      for (let i = live - 1; i >= 0; i--) {
        const k = i * 4
        age[i] += dt
        vel[k + 1] -= 9.81 * dt
        const drag = 1 - 0.35 * dt
        vel[k] *= drag; vel[k + 2] *= drag
        pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt
        vel[k + 3] = Math.min(1, (life[i] - age[i]) * 12)
        const y = floorAt(pos[k], pos[k + 2])
        if (pos[k + 1] < y) {
          landed(pos[k], pos[k + 2], pos[k + 3])
          if (bounce[i] > 0 && pos[k + 3] > 0.0009) {
            bounce[i]--
            pos[k + 1] = y + 0.001; vel[k + 1] *= -0.22; vel[k] = vel[k] * 0.5 + (Math.random() - 0.5) * 0.7; vel[k + 2] = vel[k + 2] * 0.5 + (Math.random() - 0.5) * 0.7; pos[k + 3] *= 0.55
          } else kill(i)
        } else if (age[i] > life[i]) kill(i)
      }
      // never hidden, or its shader would be built at the first splash
      if (!live) pos[3] = 0
      g.instanceCount = Math.max(1, live)
      {
        aPos.clearUpdateRanges(); aPos.addUpdateRange(0, Math.max(1, live) * 4); aPos.needsUpdate = true
        aVel.clearUpdateRanges(); aVel.addUpdateRange(0, Math.max(1, live) * 4); aVel.needsUpdate = true
      }
    },
  }
}
export type Drops = ReturnType<typeof drops>
