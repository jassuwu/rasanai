import * as THREE from 'three/webgpu'
import { damp, drift, random } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Air } from './air.ts'
import { BladeMaterial } from './grass.ts'
import { ground } from './plan.ts'
import { attribute, cameraViewMatrix, cos, cross, float, Fn, mix, positionPrevious, sin, uniform, varying, vec3, vec4 } from './tsl.ts'

type N = any

/**
 * Egrets feed in the field behind the line. The horn puts them up; they cross the sun as the train arrives, wheel over it
 * while it passes, and are back on the ground some time after it has gone.
 */
const HOME = new THREE.Vector3(-33, 0, -31)
const WHEEL = new THREE.Vector3(-14, 19, -72)
const BEAT = 2.7

/** One bird drawn twice, standing and flying. Forward is +z. The third number says how far out along a wing a point is. */
function bird() {
  const stand: number[] = [], fly: number[] = [], nrm: number[] = [], wing: number[] = [], tone: number[] = [], idx: number[] = []
  const at = (s: number[], f: number[], n: number[], w = 0, c = 0) => { stand.push(...s); fly.push(...f); nrm.push(...n); wing.push(w); tone.push(c); return stand.length / 3 - 1 }
  // Rings along a line, each with its own middle and radius in both poses.
  const tube = (rows: { s: [number, number]; f: [number, number]; r: number }[], sides: number, c: number) => {
    const first = stand.length / 3
    rows.forEach((o) => { for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); at([x * o.r, o.s[1] + y * o.r * 0.8, o.s[0] + y * o.r * 0.5], [x * o.r, o.f[1] + y * o.r, o.f[0]], [x, y, 0], 0, c) } })
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) { const a = first + (j - 1) * sides + i, b = first + (j - 1) * sides + ((i + 1) % sides); idx.push(a, b, a + sides, b, b + sides, a + sides) }
  }
  tube([[-0.2, 0.32, -0.24, 0, 0.012], [-0.13, 0.35, -0.15, 0.005, 0.045], [-0.03, 0.39, -0.03, 0.01, 0.066], [0.06, 0.43, 0.08, 0.012, 0.052], [0.11, 0.48, 0.15, 0.025, 0.026]].map(([a, b, c, d, r]) => ({ s: [a, b], f: [c, d], r })), 7, 0)
  tube([[0.11, 0.48, 0.15, 0.03, 0.024], [0.08, 0.56, 0.135, 0.062, 0.016], [0.1, 0.64, 0.165, 0.075, 0.015], [0.13, 0.68, 0.2, 0.066, 0.02], [0.165, 0.68, 0.235, 0.056, 0.01]].map(([a, b, c, d, r]) => ({ s: [a, b], f: [c, d], r })), 6, 0)
  tube([[0.165, 0.68, 0.235, 0.056, 0.008], [0.235, 0.665, 0.305, 0.045, 0.002]].map(([a, b, c, d, r]) => ({ s: [a, b], f: [c, d], r })), 4, 1)
  for (const x of [-0.022, 0.022]) {
    const n = stand.length / 3
    tube([[0.0, 0.36, -0.2, -0.012, 0.007], [0.015, 0.18, -0.32, -0.018, 0.005], [0, 0.0, -0.44, -0.02, 0.005]].map(([a, b, c, d, r]) => ({ s: [a, b], f: [c, d], r })), 3, 2)
    for (let i = n; i < stand.length / 3; i++) { stand[i * 3] += x; fly[i * 3] += x * 0.5 }
  }
  // Wings: narrow at the wrist, fingers trailing. Folded they lie along the back.
  const span = [0, 0.18, 0.36, 0.5, 0.66, 0.82, 0.94, 1], lead = [0.075, 0.085, 0.1, 0.112, 0.09, 0.05, 0.0, -0.035], trail = [-0.1, -0.115, -0.115, -0.1, -0.085, -0.08, -0.08, -0.07]
  for (const side of [-1, 1]) {
    const first = stand.length / 3
    span.forEach((s, i) => { for (const z of [lead[i], (lead[i] + trail[i]) / 2, trail[i]]) at([side * (0.06 - s * 0.028), 0.42 - s * 0.075 + z * 0.3, 0.05 - s * 0.24 + z * 0.35], [0, 0.03, z], [0, 1, 0], side * s, 0) })
    for (let i = 1; i < span.length; i++) for (let k = 0; k < 2; k++) { const a = first + (i - 1) * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3) }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(stand, 3))
  g.setAttribute('flying', new THREE.Float32BufferAttribute(fly, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('wing', new THREE.Float32BufferAttribute(wing.flatMap((w, i) => [w, tone[i]]), 2))
  g.setIndex(idx)
  return g
}

export function egrets(st: Stage, air: Air, count = 19) {
  const g = bird()
  const place = new Float32Array(count * 4), turn = new Float32Array(count * 4), move = new Float32Array(count * 4), beat = new Float32Array(count * 2)
  const attrs = [['birdAt', place, 4], ['birdTurn', turn, 4], ['birdStep', move, 4], ['birdBeat', beat, 2]] as const
  const live = attrs.map(([name, data, size]) => { const a = new THREE.InstancedBufferAttribute(data, size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a })
  g.instanceCount = count
  const m = new BladeMaterial({ side: THREE.DoubleSide })
  const A = (n: string, t: string): N => (attribute as any)(n, t)
  const spin = (q: N, p: N): N => p.add(cross(q.xyz, cross(q.xyz, p).add(p.mul(q.w))).mul(2))
  /** Where a point of the bird is when the wing beat stands at `phase`. xyz only, before turning. */
  const shape = (phase: N): N => {
    const wing = A('wing', 'vec2').x, up = A('birdAt', 'vec4').w, hard = A('birdBeat', 'vec2').y
    const out = wing.abs(), inner = out.min(0.48).mul(0.52), outer = out.sub(0.48).max(0).mul(0.52)
    const a = sin(phase).mul(0.62).mul(hard).add(0.16)
    // The hand of the wing comes after the arm, and folds a little on the way up.
    const b = a.add(sin(phase.sub(1.15)).mul(0.6).mul(hard).sub(0.12))
    const spread = vec3(wing.sign().mul(cos(a).mul(inner).add(cos(b).mul(outer))), sin(a).mul(inner).add(sin(b).mul(outer)), 0)
    const lift = sin(phase).mul(-0.022).mul(hard)
    return mix(A('position', 'vec3'), A('flying', 'vec3').add(spread).add(vec3(0, lift, 0)), up)
  }
  const step = uniform(0)
  m.positionNode = Fn(() => {
    const phase = A('birdBeat', 'vec2').x, q = A('birdTurn', 'vec4')
    const p = spin(q, shape(phase).mul(A('birdStep', 'vec4').w)).add(A('birdAt', 'vec4').xyz).toVar()
    ;(positionPrevious as N).assign(spin(q, shape(phase.sub(step)).mul(A('birdStep', 'vec4').w)).add(A('birdAt', 'vec4').xyz).sub(A('birdStep', 'vec4').xyz))
    return p
  })()
  m.normalNode = cameraViewMatrix.mul(vec4(varying(spin(A('birdTurn', 'vec4'), A('normal', 'vec3'))), 0)).xyz.normalize()
  const tone = varying(A('wing', 'vec2').y)
  m.colorNode = mix(mix(vec3(0.74, 0.76, 0.98), vec3(0.75, 0.36, 0.06), tone.clamp(0, 1)), vec3(0.05, 0.045, 0.04), tone.sub(1).clamp(0, 1))
  // Feathers with the sun behind them are the brightest thing over the field.
  m.through = mix(float(1.15), float(0.2), tone.clamp(0, 1))
  m.sheen = float(0.2)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  st.scene.add(mesh)

  const r = random('egrets')
  const one = Array.from({ length: count }, (_, i) => {
    const home = new THREE.Vector3(HOME.x + r.normal() * 7, 0, HOME.z + r.normal() * 5)
    home.y = ground(home.x, home.z) + 0.1
    return { home, at: home.clone(), v: new THREE.Vector3(), up: 0, late: i * 0.055 + r() * 0.5, slow: r() * 7, size: r.range(1.35, 1.6), yaw: r() * 6.28, bank: 0, pitch: 0, hard: 0, phase: r() * 6, flying: false, seed: i * 7.3, side: r.range(-1, 1), high: r.range(-1, 1) }
  })
  const want = new THREE.Vector3(), was = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion()
  /** Seconds since they were put up, or -1, and since they were told it was over. */
  let up = -1, over = -1
  return {
    /** Something loud. */
    startle() { if (up < 0) { up = 0; over = -1 } },
    settle() { if (up > 6 && over < 0) over = 0 },
    get up() { return up },
    step(dt: number) {
      const t = st.time
      if (up >= 0) up += dt
      if (over >= 0) over += dt
      let down = true
      step.value = dt * BEAT * Math.PI * 2
      one.forEach((b, i) => {
        was.copy(b.at)
        if (!b.flying && up > b.late && over < 0) { b.flying = true; b.v.set(1.2 + b.side, 3.6, -0.6) }
        if (b.flying) {
          const homeward = over > b.slow
          const far = b.at.distanceTo(b.home)
          let quick = 8.8
          if (homeward) {
            // Down over the last of the way, slower and slower, feet first.
            want.copy(b.home); want.y += Math.min(13, Math.max(0, far - 2) * 0.34)
            quick = Math.min(9, 1.4 + far * 0.42)
            if (far < 0.35) { b.flying = false; b.at.copy(b.home); b.v.set(0, 0, 0) }
          } else if (up - b.late < 4.2) want.set(HOME.x + 54, 13 + b.high * 2.5, HOME.z - 16 + b.side * 6)
          else { const a = 1.9 - (up - b.late) * 0.27; want.set(WHEEL.x + Math.cos(a) * (30 + b.side * 6), WHEEL.y + b.high * 3 + Math.sin(a * 2) * 2, WHEEL.z + Math.sin(a) * (26 + b.side * 5)) }
          want.sub(b.at)
          const d = want.length() || 1
          want.multiplyScalar(quick / d)
          // Everybody a little out of step, never on a rail.
          want.x += drift(t * 0.5 + b.seed, 3) * 2.2; want.y += drift(t * 0.7 + b.seed, 5) * 1.3; want.z += drift(t * 0.45 + b.seed, 7) * 2.2
          const k = 1 - Math.exp(-dt * (homeward ? 1.9 : 1.25))
          if (b.flying) { b.v.lerp(want, k); b.at.addScaledVector(b.v, dt) }
          const flat = Math.hypot(b.v.x, b.v.z)
          if (flat > 0.3) {
            let d2 = Math.atan2(b.v.x, b.v.z) - b.yaw
            d2 -= Math.round(d2 / (Math.PI * 2)) * Math.PI * 2
            const turned = d2 * (1 - Math.exp(-dt * 5))
            b.yaw += turned
            b.bank = damp(b.bank, THREE.MathUtils.clamp((-turned / Math.max(dt, 1e-3)) * 0.55, -0.8, 0.8), 4, dt)
          }
          b.pitch = damp(b.pitch, -Math.atan2(b.v.y, flat + 1) * 0.6 - (homeward && far < 5 ? 0.6 : 0), 5, dt)
          // Hard at first, then easy, and now and then not at all.
          const rest = homeward && far > 6 ? 0.25 : drift(t * 0.33 + b.seed, 11) > 0.28 ? 0.2 : 1
          b.hard = damp(b.hard, up - b.late < 2.2 || (homeward && far < 6) ? 1.18 : rest * 0.85, 3, dt)
        } else {
          b.bank = damp(b.bank, 0, 4, dt); b.pitch = damp(b.pitch, 0, 5, dt); b.hard = damp(b.hard, 0.2, 4, dt)
          // Feeding: a look round, a step, a long wait.
          b.yaw += Math.max(0, drift(t * 0.21 + b.seed, 13) - 0.3) * dt * 1.6 * Math.sign(b.side)
        }
        if (b.flying || b.up > 0.02) down = false
        b.up = damp(b.up, b.flying ? 1 : 0, b.flying ? 7 : 3.2, dt)
        b.phase = (b.phase + dt * BEAT * Math.PI * 2 * (0.92 + b.high * 0.05)) % (Math.PI * 200)
        q.setFromEuler(e.set(b.pitch * b.up, b.yaw, b.bank * b.up))
        place.set([b.at.x, b.at.y, b.at.z, b.up], i * 4)
        turn.set([q.x, q.y, q.z, q.w], i * 4)
        move.set([b.at.x - was.x, b.at.y - was.y, b.at.z - was.z, b.size], i * 4)
        beat.set([b.phase, b.hard], i * 2)
      })
      if (down && over > 8) up = over = -1
      for (const a of live) a.needsUpdate = true
    },
  }
  void air
}
export type Egrets = ReturnType<typeof egrets>
