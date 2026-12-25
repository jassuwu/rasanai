/** You: a head on the floor, a body that has to be dragged after it, a hand, and eyelids. */
import * as THREE from 'three/webgpu'
import { clamp, damp, drift, lerp, smooth, spring, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { coarse, reducedMotion, type Stage } from '@core/stage'

export interface Body {
  /** Where the head is, on the boards. */
  head: THREE.Vector3
  /** Unit vectors on the floor: ahead and to the right, as you lie. */
  ahead: THREE.Vector3
  right: THREE.Vector3
  lying: boolean
  shut: number
  /** Seconds the eyes have been properly closed. */
  dark: number
  /** 0..1, how hard the body is being dragged right now. */
  effort: number
  heat: number
  /** -1 in .. 1 out. */
  breath: number
  looking: THREE.Vector2
  onCat: boolean
  /** While standing: turn toward something, 0 not at all .. 1 straight at it. */
  glance(at: THREE.Vector3, k: number): void
  lieDown(at: THREE.Vector3, toward: THREE.Vector3): Promise<void>
  go(x: number, z: number): void
  keepOut: { x: number; z: number; r: number }[]
  toward: THREE.Vector3
  on: { hitch?: (k: number) => void; land?: (what: 'knee' | 'hand' | 'head') => void; close?: () => void; open?: (seconds: number) => void; breath?: (out: boolean, depth: number) => void }
  /** A heavy blink nobody asked for. */
  droop(depth: number, seconds: number): void
  gasp(): void
}

const TAU = Math.PI * 2

export function body(st: Stage, p: Pointer): Body {
  const cam = st.camera
  const calm = reducedMotion ? 0.35 : 1
  const eye = new THREE.Vector3(1.35, 1.38, 4.55), target = new THREE.Vector3(-0.12, 0.72, 0.6), ahead = target.clone()
  const pos = new THREE.Vector3(), want = new THREE.Vector3()
  const neck = spring3(new THREE.Vector3(), 2.6, 0.12)
  const yaw = spring(0, 0.75), pitch = spring(0, 0.75), roll = spring(0, 0.9, 0.12), lift = spring(0, 3.2, 0.2), lid = spring(0, 1.5, 0)
  const fov = spring(40, 0.6)
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), m = new THREE.Matrix4(), v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  const last = new THREE.Vector2()
  let gait = 0, moving = 0, pressed = false, gesture: 'lids' | 'drag' | 'pet' | null = null, travelled = 0, depth = 0, droopFor = 0, droopTo = 0, going = false, phase = 0, period = 4.2, wasOut = false, deep = 1, closed = false, heavy = 0

  const b: Body = {
    head: new THREE.Vector3(), ahead: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), lying: false, shut: 0, dark: 0, effort: 0, heat: 0, breath: 0,
    looking: new THREE.Vector2(), onCat: false, keepOut: [], toward: target.clone(), on: {},
    go(x, z) { want.set(x, 0, z) },
    glance(at, k) { if (!b.lying && !going) target.lerpVectors(ahead, at, k) },
    droop(d, seconds) { if (!pressed) { droopTo = d; droopFor = seconds } },
    gasp() { deep = 2.1; if (Math.sin(phase) > 0) phase = Math.PI * 1.02 },
    async lieDown(at, toward) {
      going = true
      const from = eye.clone(), look = target.clone()
      const start = st.time
      pos.copy(at); want.copy(at); b.toward.copy(toward)
      // knees, a hand, an elbow, and then the floor takes the weight of the head
      const keys = [[0, 1.38, 0], [0.55, 1.30, 0.10], [1.25, 0.80, 0.52], [1.6, 0.76, 0.58], [2.35, 0.40, 0.84], [2.7, 0.37, 0.88], [3.5, 0.105, 0.985], [4.1, 0.082, 1]]
      const hits: [number, 'knee' | 'hand' | 'head'][] = [[1.22, 'knee'], [1.48, 'knee'], [2.28, 'hand'], [3.52, 'head']]
      const slow = reducedMotion ? 0.75 : 1
      await new Promise<void>((done) => {
        const off = st.tick(() => {
          const t = (st.time - start) * slow
          let i = 0
          while (i < keys.length - 2 && t > keys[i + 1][0]) i++
          const [t0, y0, k0] = keys[i], [t1, y1, k1] = keys[i + 1]
          const k = smooth(t, t0, t1)
          const f = lerp(k0, k1, k)
          eye.set(lerp(from.x, at.x, f), lerp(y0, y1, k), lerp(from.z, at.z, f))
          target.lerpVectors(look, toward, smooth(t, 0.9, 3.4))
          // eyes go to the hands on the way down
          const down = smooth(t, 0.4, 1.3) * (1 - smooth(t, 2.2, 3.5))
          target.y -= down * 0.5
          target.x = lerp(target.x, at.x - 0.15, down * 0.45); target.z = lerp(target.z, at.z - 0.5, down * 0.5)
          roll.target = smooth(t, 1.8, 3.4) * 0.15
          if (hits.length && t >= hits[0][0]) { const [, what] = hits.shift()!; lift.kick(what === 'head' ? -0.10 : -0.32); roll.kick(what === 'hand' ? 0.25 : 0.12); b.on.land?.(what) }
          if (t >= 4.1) { off(); b.lying = true; going = false; done() }
        }, 60)
      })
    },
  }

  p.on('down', () => {
    pressed = true
    travelled = 0
    last.copy(p.raw)
    gesture = b.onCat ? 'pet' : null
  })
  p.on('up', () => { pressed = false; gesture = null })
  p.on('tap', () => {
    if (!b.lying || b.onCat) return
    const r = p.ray(cam).ray
    if (r.direction.y > -0.015) return
    const d = Math.min(-r.origin.y / r.direction.y, 1.6)
    v.copy(r.direction).multiplyScalar(d).setY(0)
    const far = v.length()
    if (far > 0.28) want.copy(pos).addScaledVector(v.normalize(), Math.min(far - 0.18, 0.62))
  })
  window.addEventListener('keydown', (e) => { if (b.lying && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault() })

  st.tick((dt, t) => {
    const space = p.keys.has('Space')
    if (b.lying) {
      // --- hands and eyes share one button: hold still to close them, pull to move yourself
      const ax = p.raw.x * cam.aspect / 2, ay = p.raw.y / 2
      const lx = last.x * cam.aspect / 2, ly = last.y / 2
      const dx = ax - lx, dy = ay - ly
      last.copy(p.raw)
      if (pressed && gesture !== 'pet') {
        travelled += Math.hypot(dx, dy)
        if (gesture === null) {
          if (b.shut > 0.72) gesture = 'lids'
          else if (travelled > 0.035 && p.held < 0.45) gesture = 'drag'
        }
        const g = b.shut > 0.6 ? 0.95 : gesture === 'drag' ? (coarse ? 0.55 : 0.8) : 0
        want.addScaledVector(b.right, dx * g).addScaledVector(b.ahead, dy * g)
      }
      if (gesture === 'pet' && p.held > 1.1 && p.still > 0.9) gesture = 'lids'
      const kx = (p.keys.has('ArrowRight') || p.keys.has('KeyD') ? 1 : 0) - (p.keys.has('ArrowLeft') || p.keys.has('KeyA') ? 1 : 0)
      const kz = (p.keys.has('ArrowUp') || p.keys.has('KeyW') ? 1 : 0) - (p.keys.has('ArrowDown') || p.keys.has('KeyS') ? 1 : 0)
      if (kx || kz) want.addScaledVector(b.right, kx * dt * 0.3).addScaledVector(b.ahead, kz * dt * 0.3)
      want.x = clamp(want.x, -2.0, 1.95); want.z = clamp(want.z, 0.62, 4.3)
      for (const o of b.keepOut) {
        const ox = want.x - o.x, oz = want.z - o.z, d = Math.hypot(ox, oz)
        if (d < o.r && d > 1e-4) { want.x = o.x + (ox / d) * o.r; want.z = o.z + (oz / d) * o.r }
      }
      // Never let intention run away from the body.
      v.copy(want).sub(pos)
      if (v.length() > 0.75) want.copy(pos).addScaledVector(v.normalize(), 0.75)

      // --- the body comes in hitches, the neck answers at once
      v.copy(want).sub(pos)
      const far = v.length()
      const need = far > (moving > 0.2 ? 0.012 : 0.05) ? 1 : 0
      moving = damp(moving, need, need ? 6 : 3.5, dt)
      if (moving > 0.05) {
        const before = Math.floor(gait)
        gait += dt * (0.95 + Math.min(far, 0.5) * 0.9)
        const heave = Math.sin((gait % 1) * Math.PI) ** 2
        if (Math.floor(gait) !== before) { b.on.hitch?.(clamp(far * 3, 0.3, 1)); roll.kick((Math.random() - 0.4) * 0.35 * calm) }
        const s = Math.min(far * 3.2, 0.34) * (0.10 + 1.55 * heave) * moving
        if (far > 1e-4) pos.addScaledVector(v, Math.min(1, (s * dt) / far))
        lift.target = heave * 0.013 * moving * calm
        b.effort = damp(b.effort, clamp(s / 0.4), 16, dt)
      } else { lift.target = 0; b.effort = damp(b.effort, 0, 8, dt) }
      neck.target.copy(want).sub(pos)
      if (neck.target.length() > 0.062) neck.target.setLength(0.062)
      neck.step(dt)
      b.head.copy(pos).add(neck.value)

      v.copy(b.toward).sub(b.head).setY(0).normalize()
      b.ahead.lerp(v, 1 - Math.exp(-1.3 * dt)).normalize()
      b.right.set(-b.ahead.z, 0, b.ahead.x)
      eye.set(b.head.x, 0.082 + lift.value, b.head.z)
      target.copy(eye).add(b.ahead); target.y += 0.085
      // rolling the head is how you look about when you are lying on it
      roll.target = 0.135 + neck.value.dot(b.right) * 1.1 - yaw.value * 0.10 - Math.max(0, pitch.value) * 0.10

      // --- lids
      const wants = space || (pressed && (gesture === 'lids' || gesture === null) && (coarse ? p.held > 0.12 : true))
      droopFor -= dt
      const to = wants ? 1 : droopFor > 0 ? droopTo : 0
      lid.hz = wants ? lerp(0.62, 0.42, b.heat) : droopFor > 0 ? 0.7 : lerp(1.25, 0.75, clamp(b.dark / 12))
      lid.target = to
      depth = clamp(lid.step(dt))
      // They start down in the first frame and take their time over the rest.
      b.shut = to > 0 || depth > 0.02 ? clamp(depth * 1.06) : 0
      if (b.shut > 0.93) { b.dark += dt; if (!closed) { closed = true; b.on.close?.() } } else if (closed && b.shut < 0.72) { closed = false; b.on.open?.(b.dark); b.dark = 0 }
      heavy = damp(heavy, b.shut, 3, dt)
    } else if (going) {
      b.head.set(eye.x, 0, eye.z)
    }

    // --- looking
    const px = p.touched ? p.at.x * st.steer : 0, py = p.touched ? p.at.y * st.steer : 0
    const open = 1 - b.shut * 0.85
    if (b.lying) {
      const sx = Math.sign(px) * Math.pow(Math.abs(px), 1.5)
      yaw.target = -sx * 0.62 * open
      pitch.target = (py > 0 ? Math.pow(py, 1.45) * 0.72 : py * 0.07) * open
      if (b.onCat) { yaw.target *= 0.4; pitch.target *= 0.4 }
    } else { yaw.target = -px * 0.24; pitch.target = py * 0.13 }
    b.looking.set(px, py)
    yaw.step(dt); pitch.step(dt); roll.step(dt); lift.step(dt)

    // --- breathing: long, and longer when it is warm
    period = damp(period, b.lying ? lerp(4.6, 7.6, b.heat) : 3.9, 0.25, dt)
    phase += (dt / period) * TAU
    const s = Math.sin(phase)
    b.breath = -s
    const out = s < 0
    if (out !== wasOut) { wasOut = out; b.on.breath?.(out, deep * lerp(0.8, 1.15, b.heat)); if (!out) deep = 1 }

    // A tall screen would otherwise look at the room through a slot.
    fov.target = (b.lying ? 47 : going ? 44 : 40) * (cam.aspect < 1 ? 1.32 : 1)
    fov.step(dt)
    cam.position.copy(eye)
    m.lookAt(eye, target, UP)
    cam.quaternion.setFromRotationMatrix(m)
    const sway = (b.lying ? 0.32 : 1) * calm
    v.set(1, 0, 0).applyQuaternion(cam.quaternion)
    cam.position.addScaledVector(v, -yaw.value * (b.lying ? 0.035 : 0.12) + drift(t * 0.31, 1) * 0.004 * sway)
    cam.position.y += (b.lying ? b.breath * -0.0016 * deep + Math.max(0, pitch.value) * 0.03 : Math.sin(phase) * 0.0022 + drift(t * 0.27, 2) * 0.004 * sway) + (b.lying ? 0 : lift.value)
    euler.set(pitch.value + drift(t * 0.23, 3) * 0.0045 * sway - b.breath * 0.0016, yaw.value + drift(t * 0.19, 5) * 0.006 * sway, roll.value + b.breath * 0.0022)
    cam.quaternion.multiply(q.setFromEuler(euler))
    if (Math.abs(cam.fov - fov.value) > 0.001) { cam.fov = fov.value; cam.updateProjectionMatrix() }
    cam.updateMatrixWorld()
  }, 10)
  return b
}
