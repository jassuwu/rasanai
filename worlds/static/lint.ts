import * as THREE from 'three/webgpu'
import { clamp, random, wander } from '@core/feel'
import type { Charge } from './charge'
import { glassNormal, glassPoint, HX, HY } from './place'
import type { Strands } from './strands'
import type { Feel } from './touch'

/** Threads off a jumper, a cat hair, whatever the glass has collected. They get up to meet a finger. */
export function lint(field: Charge, s: Strands, count: number) {
  const r = random('lint')
  const x = new Float32Array(count), y = new Float32Array(count), a = new Float32Array(count), len = new Float32Array(count), bend = new Float32Array(count)
  const lift = new Float32Array(count), speed = new Float32Array(count), gone = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    // more of it along the bottom and in the corners, where nobody wipes
    x[i] = r.range(-0.96, 0.96) * HX * 0.93
    y[i] = (r() ** 0.8 * -2 + 1) * HY * 0.9
    a[i] = r.range(0, 6.283)
    len[i] = 0.0013 + 0.0036 * r() ** 2.2 + (r.chance(0.05) ? 0.005 : 0)
    bend[i] = r.range(-1.6, 1.6)
    s.from[i * 4 + 3] = 0.000014 + 0.00001 * r()
    s.to[i * 4 + 3] = 0.8 + 0.9 * r()
    s.skin[i * 4 + 2] = 1
  }
  for (let i = count; i < s.root.length / 4; i++) s.root[i * 4 + 3] = 0
  const p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3()
  return {
    step(dt: number, t: number, feel: Feel, finger: THREE.Vector3) {
      const h = Math.min(dt, 1 / 30)
      for (let i = 0; i < count; i++) {
        if (gone[i] >= 1) { s.root[i * 4 + 3] = 0; continue }
        const dx = feel.x - x[i]
        const dy = feel.y - y[i]
        const near = Math.hypot(dx, dy)
        if (feel.touching && near < 0.0075) {
          // rolled along under the skin until it is off the edge of what you wiped, or stuck to you
          gone[i] += dt * (1.2 + feel.slide * 26)
          x[i] += dx * 0.2
          y[i] += dy * 0.2
          a[i] += dt * 9 * Math.sin(i)
        }
        glassPoint(x[i], y[i], p, 0.0002)
        glassNormal(x[i], y[i], n)
        d.copy(finger).sub(p)
        const far = d.length()
        d.multiplyScalar(1 / Math.max(far, 1e-4))
        const q = feel.over === 'glass' ? field.at(x[i], y[i]) * Math.exp(-far / 0.026) * 1.9 : 0
        const want = clamp(q * (0.7 + 0.6 * ((i * 0.618) % 1)) - 0.08)
        speed[i] += ((want - lift[i]) * 1100 - speed[i] * 30) * h
        lift[i] = clamp(lift[i] + speed[i] * h, 0, 1.2)
        const k = lift[i]
        const o = i * 4
        const flat = 1 - 0.9 * Math.min(1, k)
        const w = wander(t * 7 + i, i & 31) * 0.14 * k
        const c0 = Math.cos(a[i]), s0 = Math.sin(a[i])
        const c1 = Math.cos(a[i] + bend[i]), s1 = Math.sin(a[i] + bend[i])
        s.root[o] = p.x; s.root[o + 1] = p.y; s.root[o + 2] = p.z; s.root[o + 3] = len[i] * (1 - gone[i])
        s.from[o] = c0 * flat + n.x * k + d.x * k * 0.5; s.from[o + 1] = s0 * flat + n.y * k + d.y * k * 0.5; s.from[o + 2] = 0.06 + n.z * k * 0.8 + d.z * k * 0.5
        s.to[o] = c1 * flat + d.x * k * 1.3 + w; s.to[o + 1] = s1 * flat + d.y * k * 1.3 - w; s.to[o + 2] = 0.03 + d.z * k * 1.3
      }
      s.touch()
    },
  }
}
