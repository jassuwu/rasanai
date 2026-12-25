import * as THREE from 'three/webgpu'
import { hand } from '@core/hand'
import { clamp, damp, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import { shape, type HandShape } from './arm.ts'
import { dot, lights, normalView, positionViewDirection, smoothstep } from './tsl.ts'
import { OWN, type Air } from './air.ts'
import { wide } from './gaze.ts'
import type { Waving } from './waving.ts'

/** The visitor's own hand, seen from behind against the light. */
export async function mine(st: Stage, air: Air, w: Waving) {
  const h = await hand({ side: 'right', skin: 'brown', sleeve: 'shirt' })
  st.scene.add(h.root)
  h.root.visible = false
  // The sun as this one hand sees it. The big shadow of the field has a texel as wide as a finger; this one has forty to a
  // finger, so the edges are soft and the skin knows how much of itself the light has to cross.
  const sun = new THREE.DirectionalLight(0xffffff, 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -0.19, right: 0.19, top: 0.19, bottom: -0.19, near: 0.1, far: 0.9 })
  sun.shadow.bias = -0.0008
  // Only the hand is in this map: no light 38 cm wide needs to hear of the trees.
  sun.shadow.camera.layers.set(OWN)
  st.camera.layers.enable(OWN)
  h.root.traverse((o) => o.layers.set(OWN))
  sun.shadow.normalBias = 0.0012
  sun.shadow.radius = 2.5
  // Right at the outline the glint is far brighter than white and one pixel wide, which draws a dotted wire round the hand.
  ;(sun as any).colorNode = (air.light as any).colorNode.mul(smoothstep(0.02, 0.5, dot(normalView, positionViewDirection)).mul(0.88).add(0.12))
  const ours = (lights as any)([sun, air.fill])
  h.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const x of m ? (Array.isArray(m) ? m : [m]) : []) (x as any).lightsNode = ours })
  const middle = new THREE.Vector3(), from = new THREE.Vector3()
  const elbow = new THREE.Vector3()
  h.elbow = elbow
  const at = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4()
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3()
  const read: HandShape = { along: new THREE.Vector3(0, 1, 0), palm: new THREE.Vector3(0, 0, 1), curl: [0, 0, 0, 0, 0] }
  const along = new THREE.Vector3(0, 1, 0), palm = new THREE.Vector3(0, 0, -1)
  const tilt = spring(0, 3.1, 0.35), turn = spring(0, 2.4, 0.3), rise = spring(0, 2, 0.18)
  let shown = false
  const fingers = ['thumb', 'index', 'middle', 'ring', 'little'] as const
  st.tick((dt) => {
    rise.target = w.raised
    rise.step(dt)
    const up = rise.value
    const on = w.raised > 0.02 || up > 0.02
    if (!on) { if (shown) { h.root.visible = false; shown = false } return }
    const cam = st.camera
    // However big the wave and however narrow the screen, the hand stays where its owner can see it.
    const all = (wide(cam.aspect) * Math.PI) / 360, half = 0.66 * Math.tan(all) * cam.aspect
    const rest = Math.min(0.24, half - 0.1), room = Math.min(0.11, half * 0.32)
    const swing = 0.11 * Math.tanh((w.x * 1.05) / 0.11), x = (swing * room) / 0.11, y = 0.1 * Math.tanh((w.y * 0.9) / 0.1)
    // When the eye narrows on somebody, one's own hand does not come any closer.
    const away = Math.max(1, Math.tan(all) / Math.tan((cam.fov * Math.PI) / 360))
    // The hand hangs back from the wrist when it is thrown sideways and swings through when it stops.
    tilt.target = clamp(-swing * 1.9, -0.75, 0.75)
    turn.target = clamp(swing * 1.2, -0.5, 0.5)
    tilt.step(dt); turn.step(dt)
    at.set(rest + x, -0.2 - clamp(1 - cam.aspect, 0, 0.6) * 0.12 + y - (1 - up) * 0.55 - Math.abs(x) * 0.12, (-0.66 + (1 - up) * 0.12) * away)
    if (w.hand) {
      shape(w.hand, 0, 'R', read)
      // From the person's front to the person's back.
      along.lerp(X.set(-read.along.x, read.along.y, -read.along.z), 1 - Math.exp(-dt * 18)).normalize()
      palm.lerp(Y.set(-read.palm.x, read.palm.y, -read.palm.z), 1 - Math.exp(-dt * 18)).normalize()
      fingers.forEach((f, i) => (h.curl as any)(f, read.curl[i]))
    } else {
      along.set(Math.sin(-tilt.value), Math.cos(tilt.value), 0.1 - (1 - up) * 0.5).normalize()
      palm.set(turn.value * 0.5, 0.06, -1).normalize()
    }
    Z.copy(along).negate()
    Y.copy(palm).negate().addScaledVector(Z, -Z.dot(palm) * -1).normalize()
    X.crossVectors(Y, Z).normalize()
    Y.crossVectors(Z, X)
    q.setFromRotationMatrix(m.makeBasis(X, Y, Z)).premultiply(cam.quaternion)
    at.applyMatrix4(cam.matrixWorld)
    elbow.set(rest + 0.06 + x * 0.25, -0.62 - (1 - up) * 0.3, -0.36 * away).applyMatrix4(cam.matrixWorld)
    h.place(at, q, 0.03)
    if (!shown) { h.pose('wave', 0); h.root.visible = true; shown = true; h.snap() }
    h.update(dt)
    middle.copy(at).addScaledVector(X.copy(along).applyQuaternion(cam.quaternion), 0.05)
    from.subVectors(air.light.position, air.light.target.position).normalize()
    sun.target.position.copy(middle); sun.position.copy(middle).addScaledVector(from, 0.5)
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld()
    h.skin.glow.value = damp(h.skin.glow.value, 0.3 * (air.sunColor.value.x / 9.6), 4, dt)
  }, 92)
  return h
}
