import * as THREE from 'three/webgpu'
import type { Hit } from './curtain'
import type { Film } from './film'
import { U } from './mood'
import { lampsThrough } from './optics'
import { ahead, behindStreet, clipOf } from './rain'
import { attribute, cameraPosition, cos, cross, Discard, dot, float, Fn, mrt, mx_noise_float, normalize, positionGeometry, sin, smoothstep, varying, vec2, vec3, vec4 } from './tsl'

const MAX = 48, AROUND = 40, RINGS = 7
/** Seconds a sheet lasts before it has torn itself into drops. */
const LIFE = 0.13

/** Water breaking on a hand: each fall opens into a thin bell that slides off the skin, tears from the rim and is gone. */
export function crowns(film: Film) {
  const at = new Float32Array(MAX * 4), face = new Float32Array(MAX * 4), age = new Float32Array(MAX).fill(9), size = new Float32Array(MAX), drift = new Float32Array(MAX * 3)
  let next = 0
  const base: number[] = [], idx: number[] = []
  for (let r = 0; r <= RINGS; r++) for (let a = 0; a <= AROUND; a++) {
    base.push(r / RINGS, a / AROUND, 0)
    if (r < RINGS && a < AROUND) { const o = r * (AROUND + 1) + a, u = o + AROUND + 1; idx.push(o, u, o + 1, o + 1, u, u + 1) }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(base), 3))
  g.setIndex(idx)
  g.instanceCount = MAX
  const aAt = new THREE.InstancedBufferAttribute(at, 4), aFace = new THREE.InstancedBufferAttribute(face, 4)
  aAt.setUsage(THREE.DynamicDrawUsage); aFace.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('at', aAt); g.setAttribute('face', aFace)
  const m = new THREE.NodeMaterial()
  m.side = THREE.DoubleSide
  {
    // at: where, and how wide it will get. face: which way the skin looks, and seed + age
    const o = attribute('at', 'vec4'), f = attribute('face', 'vec4')
    const k = f.w.fract(), seed = f.w.floor()
    const ring = positionGeometry.x, turn = positionGeometry.y.mul(6.28318)
    const n = f.xyz
    const side = normalize(cross(n, vec3(0.31, 0.12, 0.94))), other = cross(n, side)
    const out = side.mul(cos(turn)).add(other.mul(sin(turn)))
    const lobes = vec2(cos(turn), sin(turn))
    const ragged = mx_noise_float(vec3(lobes.mul(1.5), seed.mul(3.7))).mul(0.45).add(mx_noise_float(vec3(lobes.mul(3.4), seed.mul(5.1).add(9))).mul(0.2)).add(1)
    const wide = o.w.mul(k.sqrt().mul(0.85).add(0.15)).mul(ragged)
    const reach = ring.mul(wide)
    // up off the skin first, then over and down
    const rise = ring.mul(0.75).sub(ring.mul(ring).mul(k.mul(0.9).add(0.25))).mul(o.w).mul(k.mul(0.5).add(0.6))
    const fall = ring.mul(k).mul(ring.mul(k)).mul(-0.075)
    const p = o.xyz.add(out.mul(reach)).add(n.mul(rise)).add(vec3(0, 1, 0).mul(fall))
    m.vertexNode = clipOf(p)
    const vP = varying(p), vOut = varying(normalize(n.mul(float(1).sub(ring.mul(0.6))).add(out.mul(ring)))), vRing = varying(ring), vK = varying(k), vL = varying(lobes), vSeed = varying(seed)
    const tear = mx_noise_float(vec3(vL.mul(vRing.mul(1.7).add(0.5)), vSeed.mul(1.7))).add(mx_noise_float(vec3(vL.mul(vRing.mul(4.2)), vSeed.mul(2.3).add(4))).mul(0.4))
    const skin = float(1.05).sub(vK.mul(1.25)).sub(vRing.mul(vK).mul(0.55)).add(tear.mul(0.75))
    // water has no cut edge: it thickens toward the rim and then rounds away to nothing
    const thick = skin.min(float(1.02).sub(vRing).mul(2.6))
    const soft = smoothstep(0.02, 0.2, thick), rim = smoothstep(0.62, 0.2, thick).mul(soft)
    const eye = normalize(vP.sub(cameraPosition))
    const graze = float(1).sub(dot(vOut, eye).abs()).pow(2)
    const shade = Fn(() => {
      Discard(thick.lessThan(0.03))
      const bent = normalize(eye.add(vOut.mul(tear.mul(0.5).add(0.2))))
      const light = lampsThrough(vP, bent, vec3(1, 0, 0), float(9), float(2)).mul(rim.mul(1.15).add(graze.mul(0.6)).add(0.08)).add(vec3(U.sky).mul(rim.mul(0.6).add(graze.mul(0.5)).add(0.05)))
      return vec4(light, behindStreet(film, ahead(vP), 0.006).mul(rim.mul(0.45).add(graze.mul(0.4)).add(0.4)).mul(soft).mul(smoothstep(1, 0.6, vK)))
    })
    m.fragmentNode = mrt({ output: shade(), bend: vec4(vec2(tear, vOut.y.mul(-0.5)).mul(0.03).mul(rim.add(0.4)), 1, 0.95) })
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  film.sheet.add(mesh)
  return {
    /** A new bell where the water struck, wide as there is water. */
    open(h: Hit, wide: number, vx: number, vy: number, vz: number) {
      const i = next; next = (next + 1) % MAX
      at[i * 4] = h.x; at[i * 4 + 1] = h.y; at[i * 4 + 2] = h.z
      size[i] = wide; age[i] = 0
      // a rope lands from above whatever the skin does, so the bell leans back toward it
      const nx = h.nx, ny = h.ny + 0.7, nz = h.nz, l = Math.hypot(nx, ny, nz)
      face[i * 4] = nx / l; face[i * 4 + 1] = ny / l; face[i * 4 + 2] = nz / l
      drift[i * 3] = vx; drift[i * 3 + 1] = vy; drift[i * 3 + 2] = vz
    },
    update(dt: number) {
      for (let i = 0; i < MAX; i++) {
        age[i] += dt
        const k = age[i] / LIFE, on = k < 1
        if (on) { at[i * 4] += drift[i * 3] * dt; at[i * 4 + 1] += drift[i * 3 + 1] * dt; at[i * 4 + 2] += drift[i * 3 + 2] * dt }
        at[i * 4 + 3] = on ? size[i] : 0
        face[i * 4 + 3] = (i * 7) % 31 + 1 + Math.min(0.999, k)
      }
      aAt.needsUpdate = true; aFace.needsUpdate = true
    },
  }
}
