// Your hand. It stays in your lap until the pointer goes near something a finger could press.
import * as THREE from 'three/webgpu'
import { hand } from '@core/hand'

const LAP = new THREE.Vector3(0.34, 0.6, 0.98)

export async function reachingHand(scene: THREE.Scene) {
  const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none' })
  scene.add(h.root)
  // The model stops a little below the elbow. The far end is drawn out, skin and hair alike, so that the arm has left the picture before it ends.
  const FROM = 0.15, far = h.mesh.geometry.boundingBox!.max.z - FROM
  h.root.traverse((o: any) => {
    if (!o.isMesh || !o.geometry.attributes.position) return
    const g = o.geometry.clone(), a = g.attributes.position
    for (let i = 0; i < a.count; i++) { const z = a.getZ(i) - FROM; if (z > 0) a.setZ(i, FROM + z * (1 + 1.5 * (z / far))) }
    o.geometry = g; o.frustumCulled = false
  })
  // It comes in from below on a wide screen, from the right on an upright phone.
  const elbow = h.elbow = new THREE.Vector3()
  const seat = () => elbow.set(...(innerWidth < innerHeight ? [0.67, 0.44, 0.74] : [0.38, 0.42, 0.95]) as [number, number, number])
  seat(); addEventListener('resize', seat)
  // From the lower right and tipped down, so that one finger bends over the key and the numbers stay in sight.
  const ahead = new THREE.Vector3(-0.35, -0.5, -0.8)
  h.pose('rest')
  const at = new THREE.Vector3(), normal = new THREE.Vector3(), lap = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), smooth = LAP.clone(), up = new THREE.Vector3(0, 1, 0)
  let doing: 'lap' | 'key' | 'knob' = 'lap', gone = 0
  // Left visible on purpose: a hand that is hidden while the room compiles has its skin compiled after everything else.
  h.reach(LAP, lap); h.snap()
  return {
    hand: h,
    /** `down` presses. Give it null to send it home. */
    step(dt: number, on: THREE.Object3D | null, down: boolean) {
      const next = !on ? 'lap' : on.userData.knob ? 'knob' : 'key'
      if (next !== doing) { doing = next; h.pose(next === 'key' ? 'point' : next === 'knob' ? 'pinch' : 'rest', next === 'lap' ? 0.5 : 0.22) }
      if (on) {
        on.updateWorldMatrix(true, false)
        on.getWorldQuaternion(q)
        normal.copy(up).applyQuaternion(q)
        if (next === 'key') at.set(0, 0.0052, 0.024).applyMatrix4(on.matrixWorld)
        else at.set(0.002, 0.0185, 0.004).applyMatrix4(on.matrixWorld)
        gone = 0
      } else { at.copy(LAP); normal.copy(lap); gone += dt }
      smooth.lerp(at, 1 - Math.exp(-dt * (on ? 16 : 5)))
      h.root.visible = gone < 1.1
      if (!h.root.visible) return
      h.reach(smooth, normal, { lag: on ? 0.045 : 0.12, press: down ? 0.0015 : -0.011, tip: 'index', forward: ahead })
      h.update(dt)
    },
  }
}
