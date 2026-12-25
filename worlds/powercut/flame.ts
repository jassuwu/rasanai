// One small fire. It has a spine that air can bend, a fuel it can lose, and it is the only warm light there is.
import * as THREE from 'three/webgpu'
import {
  Fn, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, cross, exp, mix, mx_noise_float, positionLocal, pow, smoothstep, sqrt, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp, damp, drift } from '@core/feel'

export interface Flame {
  mesh: THREE.Mesh
  /** 0 out, 1 burning well. */
  readonly level: number
  /** How hard the air is leaning on it, 0..1 and past 1 when it is losing. */
  readonly lean: number
  /** Middle of the bright part, in the world. */
  readonly heart: THREE.Vector3
  light(strength?: number): void
  out(): void
  /** `air` in metres a second. Returns true on the frame the wind takes it. */
  step(dt: number, time: number, root: THREE.Vector3, air: THREE.Vector3, tall?: number): boolean
  /** Brightness on screen after the eye has done its work. */
  show(v: number): void
}

export function flame(seed: number, uTime: any): Flame {
  const g = new THREE.PlaneGeometry(2, 1, 1, 18)
  g.translate(0, 0.5, 0)
  const uRoot = uniform(new THREE.Vector3()), uBend = uniform(new THREE.Vector3()), uTall = uniform(0.028), uShow = uniform(0)
  const m = new THREE.NodeMaterial() as any
  m.transparent = true
  m.depthWrite = false
  m.side = THREE.DoubleSide
  m.blending = THREE.AdditiveBlending
  const at = positionLocal
  const v = varying(at.y), x = varying(at.x)
  m.vertexNode = Fn(() => {
    const k: any = at.y
    const sway: any = mx_noise_float(vec3(k.mul(2.2).sub((uTime as any).mul(3.4)), (uTime as any).mul(0.7), seed)).mul(k.mul(k)).mul(0.1).mul(uTall)
    const spine: any = (uRoot as any).add(vec3(0, (uTall as any).mul(k.sub(0.13)), 0) as any).add((uBend as any).mul(k.mul(k).mul(0.75).add(k.mul(0.25)))).add(vec3(sway, 0, sway.mul(0.6)))
    const along: any = (vec3(0, uTall as any, 0) as any).add((uBend as any).mul((k as any).mul(1.5).add(0.25))).normalize()
    const side: any = cross(along, cameraPosition.sub(spine)).normalize()
    const p = spine.add(side.mul(at.x).mul(uTall.mul(0.28).add(0.0022)))
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1))
  })()
  m.fragmentNode = Fn(() => {
    const r: any = pow(v.add(0.02), 0.5).mul(pow(v.oneMinus().max(0), 0.8)).mul(1.72).mul(0.62)
    const q: any = x.div(r.max(0.02))
    const body = sqrt(q.mul(q).oneMinus().max(0))
    // the cone over the wick where the wax vapour has not caught yet
    const cone = smoothstep(1.0, 0.1, vec2(x.mul(3.4), v.sub(0.12).mul(4.2)).length())
    const hot = mix(color('#ff6d18').mul(0.85), color('#ffd284').mul(1.25), pow(body, 1.5)).mul(smoothstep(-0.02, 0.24, v)).mul(smoothstep(1.0, 0.55, v).mul(0.6).add(0.4))
    const blue = color('#3f63ff').mul(0.2).mul(smoothstep(0.24, 0.02, v)).mul(body.oneMinus().mul(0.8).add(0.2))
    const lit = body.mul(hot).mul(cone.mul(0.62).oneMinus()).add(blue.mul(smoothstep(0.0, 0.2, body)))
    const halo = exp(x.mul(x).mul(-3.2)).mul(smoothstep(0, 0.25, v)).mul(smoothstep(1, 0.5, v)).mul(0.03)
    return vec4(lit.add(color('#ff9a40').mul(halo)).mul(uShow), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 20
  const bend = new THREE.Vector3(), pull = new THREE.Vector3(), vel = new THREE.Vector3(), heart = new THREE.Vector3()
  let level = 0, want = 0, strain = 0, lean = 0, shown = 1
  return {
    mesh, heart,
    get level() { return level },
    get lean() { return lean },
    light(s = 1) { want = 1; level = Math.max(level, s); strain = 0 },
    out() { want = 0 },
    step(dt, time, root, air, tall = 0.03) {
      const speed = air.length()
      lean = damp(lean, clamp(speed / 1.35, 0, 1.6), 9, dt)
      level = damp(level, want * (1 - 0.35 * clamp(strain)), want ? 3.5 : 16, dt)
      if (level < 0.004) level = 0
      let lost = false
      if (want) {
        strain = Math.max(0, strain + (speed > 1.15 ? (speed - 1.0) * 0.8 : -0.8) * dt)
        if (strain > 1) { want = 0; strain = 0; lost = true }
      }
      const h = tall * Math.pow(level, 0.6) * (1 - 0.34 * Math.min(1, lean)) * (1 + 0.05 * drift(time * 2.3, seed) + 0.09 * lean * drift(time * 6.5, seed + 1))
      pull.copy(air).multiplyScalar(0.02)
      if (pull.length() > h * 1.15) pull.setLength(h * 1.15)
      // light, quick, a little springy
      vel.addScaledVector(pull.sub(bend), dt * 900).multiplyScalar(Math.exp(-dt * 24))
      bend.addScaledVector(vel, dt)
      uTall.value = Math.max(0.0005, h)
      uRoot.value.copy(root)
      uBend.value.copy(bend)
      heart.copy(root).addScaledVector(bend, 0.4)
      heart.y += h * 0.5
      uShow.value = level > 0 ? shown * Math.min(1, level * 1.5) : 0
      return lost
    },
    show(v) { shown = v },
  }
}
