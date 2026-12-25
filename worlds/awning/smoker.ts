import * as THREE from 'three/webgpu'
import { clamp, damp, smooth, wander } from '@core/feel'
import type { Person } from '@core/people'
import type { Film } from './film'
import { U } from './mood'
import { behindStreet, clipOf, premultiplied } from './rain'
import { attribute, cameraPosition, cameraProjectionMatrix, cross, Fn, max, mix, mx_noise_float, normalize, positionGeometry, smoothstep, varying, vec3, vec4, viewportSize } from './tsl'

const PUFFS = 22, V = () => new THREE.Vector3()

/**
 * Waiting has to be done with something. The man in the doorway has a cigarette: from across the road that is a spark
 * that comes up, brightens and goes down again, and then a breath you can see.
 */
export function smoker(film: Film) {
  const at = new Float32Array((PUFFS + 1) * 4), how = new Float32Array((PUFFS + 1) * 2)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  g.instanceCount = PUFFS + 1
  const aAt = new THREE.InstancedBufferAttribute(at, 4), aHow = new THREE.InstancedBufferAttribute(how, 2)
  aAt.setUsage(THREE.DynamicDrawUsage); aHow.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('at', aAt); g.setAttribute('how', aHow)
  const m = premultiplied(new THREE.NodeMaterial())
  {
    // how: density of smoke, or for the last one the heat of the coal, and which it is
    const o = attribute('at', 'vec4'), w = attribute('how', 'vec2'), off = o.xyz.sub(cameraPosition), dist = off.length()
    const eye = off.div(dist), across = normalize(cross(vec3(0, 1, 0), eye)), up = cross(eye, across)
    const pixel = dist.mul(2).div(cameraProjectionMatrix.element(1).y).div(viewportSize.y)
    const size = max(o.w, w.y.mul(pixel).mul(1.3))
    m.vertexNode = clipOf(o.xyz.add(across.mul(positionGeometry.x).mul(size)).add(up.mul(positionGeometry.y).mul(size)))
    const far = varying(dist), vW = varying(w), seed = varying(o.xyz.mul(vec3(9, 7, 9)).add(o.w.mul(5)))
    m.fragmentNode = Fn(() => {
      const p = positionGeometry.xy, r = p.length()
      const body = smoothstep(1, 0.1, r).mul(mx_noise_float(vec3(p.mul(1.6), seed.x.add(seed.y))).mul(0.8).add(0.75).clamp(0, 1))
      const seen = behindStreet(film, far, 0.12), a = body.mul(vW.x).mul(vW.y.oneMinus()).mul(seen)
      const coal = vec3(1, 0.24, 0.05).mul(smoothstep(1, 0, r).pow(2)).mul(vW.x).mul(vW.y).mul(seen)
      return vec4(mix(vec3(U.horizon), vec3(0.55, 0.72, 0.78), 0.55).mul(a).mul(0.62).add(coal), a.mul(0.7))
    })()
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  film.far.add(mesh)

  const vel = new Float32Array(PUFFS * 3), age = new Float32Array(PUFFS).fill(9), much0 = new Float32Array(PUFFS)
  const mouth = V(), hand = V(), elbow = V(), lips = V(), front = V(), coal = V()
  let next = 0, clock = 4, lift = 0, heat = 0.25, owed = 0
  const puff = (x: number, y: number, z: number, vx: number, vy: number, vz: number, much: number) => {
    const i = next; next = (next + 1) % PUFFS
    at[i * 4] = x; at[i * 4 + 1] = y; at[i * 4 + 2] = z; age[i] = 0
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; how[i * 2 + 1] = 0; much0[i] = much
  }
  return {
    /** Seconds into the last draw, or more than 8 when he is only holding it. */
    get at() { return clock },
    draw() { if (clock > 7) clock = 0 },
    /** `holding` is false when he is running, or gone. */
    update(dt: number, time: number, b: Person, yaw: number, holding: boolean) {
      clock += holding ? dt : 0
      if (clock > 15 + 5 * wander(time * 0.05, 12)) clock = 0
      const up = holding ? smooth(clock, 0, 0.95) * smooth(clock, 3.1, 2.2) : 0
      lift = damp(lift, up, 9, dt)
      b.bone('head').getWorldPosition(mouth)
      front.set(Math.sin(yaw), 0, Math.cos(yaw))
      mouth.addScaledVector(front, 0.1); mouth.y += 0.035
      lips.copy(mouth).addScaledVector(front, 0.075); lips.y -= 0.105
      lips.x -= Math.cos(yaw) * 0.045; lips.z += Math.sin(yaw) * 0.045
      if (holding) b.reach('R', lift > 0.01 ? lips : null, smooth(lift, 0, 1))
      b.bone('handR').getWorldPosition(hand); b.bone('forearmR').getWorldPosition(elbow)
      const drawing = smooth(clock, 1.05, 1.3) * smooth(clock, 2.3, 2)
      heat = damp(heat, holding ? 0.22 + drawing * 1.5 : 0, 7, dt)
      coal.copy(hand).sub(elbow).normalize().multiplyScalar(0.12).add(hand).addScaledVector(front, 0.02)
      coal.lerp(elbow.copy(mouth).addScaledVector(front, 0.07), smooth(lift, 0.7, 1) * 0.8)
      const c = PUFFS * 4
      at[c] = coal.x; at[c + 1] = holding ? coal.y : -9; at[c + 2] = coal.z; at[c + 3] = 0.009
      how[PUFFS * 2] = heat * 9; how[PUFFS * 2 + 1] = 1
      // the breath out, and the thread off the end
      owed += dt * (clock > 3 && clock < 4.3 && holding ? 11 : holding && lift < 0.3 ? 0.9 : 0)
      while (owed > 1) {
        owed--
        if (clock < 4.3) puff(mouth.x, mouth.y - 0.01, mouth.z, front.x * (0.75 + Math.random() * 0.4) + 0.12, -0.03 + Math.random() * 0.1, front.z * (0.75 + Math.random() * 0.4), 0.2)
        else puff(coal.x, coal.y, coal.z, 0, 0.16, 0.03, 0.07)
      }
      for (let i = 0; i < PUFFS; i++) {
        age[i] += dt
        const o = i * 4, drag = Math.exp(-1.9 * dt), k = age[i] / 3.4
        vel[i * 3] = vel[i * 3] * drag + (U.gust.value as number) * dt * 0.5; vel[i * 3 + 1] = vel[i * 3 + 1] * drag + 0.13 * dt; vel[i * 3 + 2] *= drag
        at[o] += vel[i * 3] * dt; at[o + 1] += vel[i * 3 + 1] * dt; at[o + 2] += vel[i * 3 + 2] * dt
        at[o + 3] = k < 1 ? 0.02 + 0.2 * clamp(k) ** 0.7 * (0.6 + much0[i] * 2) : 0
        how[i * 2] = k < 1 ? much0[i] * smooth(k, 0, 0.06) * (1 - k) ** 1.6 : 0
      }
      aAt.needsUpdate = aHow.needsUpdate = true
    },
  }
}
