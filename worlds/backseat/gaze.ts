import * as THREE from 'three/webgpu'
import { clamp, drift, lerp, spring, spring3 } from '@core/feel'
import { reducedMotion, type Stage } from '@core/stage'

/** A frame for the head: where it is, which way a centred pointer looks, how far the neck lets it roll from there, and how far along the pillow that takes it. */
export interface Rest { at: THREE.Vector3; az: number; el: number; tilt: number; left: number; right: number; up: number; down: number; fov: number; slide?: number }

/**
 * A small heavy head on a pillow. It rolls rather than turns, late, and the car or the person carrying it moves it about.
 * Azimuth 0 is forward (-z), positive to the right. Angles in degrees, because somebody has to read them.
 */
export function gaze(st: Stage, p: { look: THREE.Vector2 }, rest: Rest) {
  const az = spring(rest.az, 0.62, 0.06), el = spring(rest.el, 0.62, 0.06), tilt = spring(rest.tilt, 0.5, 0.05), fov = spring(rest.fov, 0.5)
  const at = spring3(rest.at, 0.9)
  const jolt = spring3(new THREE.Vector3(), 2.6, 0.62)
  const nod = spring3(new THREE.Vector3(), 1.7, 0.5)
  const e = new THREE.Euler(0, 0, 0, 'YXZ')
  const q = new THREE.Quaternion()
  const R = Math.PI / 180
  const calm = reducedMotion ? 0.25 : 1
  let phoneX = 1
  st.resize((w, h) => { phoneX = clamp(w / h / 1.6, 0.35, 1) })
  const g = {
    rest, az, el, tilt, jolt, nod,
    /** 0 holds the head still, 1 lets the pointer roll it. */
    free: 1,
    /** Stop where you are: a hand is at the window. */
    still: false,
    /** 1 slides you to the middle of the seat, to where you can see between the two of them. A long bend does that. */
    lean: 0,
    /** 0 awake, 1 gone: the head stops answering and sinks. */
    drowse: 0,
    /** Placed on top of everything, by whoever is carrying you. */
    carry: { on: 0, at: new THREE.Vector3(), q: new THREE.Quaternion() },
    breath: 0,
    cut() { at.set(g.rest.at); az.set(g.rest.az); el.set(g.rest.el); tilt.set(g.rest.tilt); fov.set(g.rest.fov) },
    /** Which way the head faces, for sound and focus. */
    dir: new THREE.Vector3(),
  }
  st.tick((dt, t) => {
    const r = g.rest
    const px = clamp(p.look.x, -1, 1) * g.free, py = clamp(p.look.y, -1, 1) * g.free
    const widen = lerp(1.25, 1, phoneX)
    const x = px < 0 ? lerp(r.az, r.az - r.left * widen, Math.pow(-px, 1.15)) - 20 * g.lean : lerp(r.az, r.az + r.right * widen, Math.pow(px, 1.15)) - 20 * g.lean
    const y = py < 0 ? r.el - r.down * Math.pow(-py, 1.15) - 16 * g.lean : r.el + r.up * Math.pow(py, 1.15) - 16 * g.lean
    az.target = x
    el.target = y
    if (g.still) { az.target = az.value; el.target = el.value }
    // On a pillow, looking to the side lays the ear down.
    tilt.target = r.tilt + (az.target - r.az) * -0.09
    fov.target = r.fov * lerp(1.16, 1, phoneX)
    az.hz = el.hz = lerp(0.62, 0.3, g.drowse)
    az.step(dt); el.step(dt); tilt.step(dt); fov.step(dt)
    at.target.copy(r.at)
    at.target.x += (r.slide ?? 0) * clamp((az.target - r.az) / r.right, 0, 1)
    at.target.x += 0.32 * g.lean; at.target.y += 0.09 * g.lean; at.target.z -= 0.05 * g.lean
    at.step(dt)
    jolt.step(dt); nod.step(dt)
    g.breath += dt * lerp(1.7, 1.25, g.drowse)
    const b = Math.sin(g.breath) * 0.5 + 0.5
    const cam = st.camera
    cam.position.copy(at.value)
    cam.position.y += (b * 0.0022 + drift(t * 0.21, 2) * 0.0015) * calm
    cam.position.x += drift(t * 0.17, 1) * 0.0018 * calm - Math.sin(az.value * R) * 0.012 + Math.sin(r.az * R) * 0.012
    cam.position.z += (1 - Math.cos((az.value - r.az) * R)) * 0.02
    cam.position.addScaledVector(jolt.value, calm)
    e.set(
      (el.value + drift(t * 0.19, 3) * 0.35 + b * 0.22 + nod.value.x * calm) * R,
      -(az.value + drift(t * 0.15, 5) * 0.45 + nod.value.y * calm) * R,
      (tilt.value + drift(t * 0.13, 7) * 0.4 + nod.value.z * calm) * R,
    )
    cam.quaternion.setFromEuler(e)
    if (g.carry.on > 0) {
      cam.position.lerp(g.carry.at, g.carry.on)
      cam.quaternion.slerp(q.copy(g.carry.q), g.carry.on)
    }
    if (Math.abs(cam.fov - fov.value) > 0.001) { cam.fov = fov.value; cam.updateProjectionMatrix() }
    cam.getWorldDirection(g.dir)
  }, 90)
  g.cut()
  return g
}
export type Gaze = ReturnType<typeof gaze>
