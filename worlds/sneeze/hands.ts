import * as THREE from 'three/webgpu'
import { hand, type Hand } from '@core/hand'
import { damp, drift, smooth } from '@core/feel'
import { TABLE_Y } from './room.ts'

/** A hand that has been lying on a page for an hour. */
const LYING = { index: { mcp: 7, pip: 12, dip: 5, spread: 5 }, middle: { mcp: 8, pip: 13, dip: 6, spread: 0 }, ring: { mcp: 9, pip: 15, dip: 7, spread: -3 }, pinky: { mcp: 10, pip: 16, dip: 7, spread: -8 } }

/** Your own two hands. One keeps the place in the book. The other comes up by itself, as if it could help. */
export async function hands(scene: THREE.Scene) {
  const [L, R] = await Promise.all([hand({ side: 'left', skin: 'brown', sleeve: 'sweater', sleeveLength: 0.56, sleeveColor: '#46524a' }), hand({ side: 'right', skin: 'brown', sleeve: 'sweater', sleeveLength: 0.56, sleeveColor: '#46524a' })])
  for (const x of [L, R]) { scene.add(x.root); x.root.traverse((o) => { const m = o as THREE.Mesh; o.receiveShadow = true; o.frustumCulled = false; o.castShadow = m.isMesh && !(m.material as THREE.Material).transparent && (m.material as THREE.Material).name !== 'nails' }) }
  const flat = (x: number, z: number, yaw: number, pitch: number, roll: number) => ({ p: new THREE.Vector3(x, TABLE_Y, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')) })
  const homeL = flat(-0.835, -0.42, -0.5, 0.05, 0.1), homeR = flat(-0.35, -0.4, 0.48, 0.03, -0.1)
  homeL.p.y = TABLE_Y + 0.05; homeR.p.y = TABLE_Y + 0.04
  L.elbow = new THREE.Vector3(-0.98, TABLE_Y + 0.02, 0.12); R.elbow = new THREE.Vector3(-0.16, TABLE_Y + 0.02, 0.14)
  const elbowR = R.elbow.clone(), elbowUp = new THREE.Vector3(-0.17, TABLE_Y + 0.03, 0.06)
  L.pose(LYING, 0); R.pose(LYING, 0)
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3(), uq = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ')
  let raise = 0, state: 'down' | 'up' | 'hold' = 'down', slam = 0
  const show = (h: Hand, p: THREE.Vector3, q: THREE.Quaternion, lag: number) => h.place(p, q, lag)
  show(L, homeL.p, homeL.q, 0.1); show(R, homeR.p, homeR.q, 0.1)
  L.snap(); R.snap()
  return {
    L, R,
    /** `p` how close, `t` time, `big` 1 while the real one is happening */
    step(dt: number, t: number, p: number, camera: THREE.Camera, big: number) {
      raise = damp(raise, smooth(p, 0.36, 0.8), p > 0.3 ? 3.4 : 2.1, dt)
      slam = damp(slam, big, big > slam ? 22 : 1.2, dt)
      const next = big > 0.5 ? 'down' : raise > 0.72 ? 'hold' : raise > 0.2 ? 'up' : 'down'
      if (next !== state) { state = next; R.pose(state === 'hold' ? 'spread' : state === 'up' ? 'open' : LYING, state === 'hold' ? 0.7 : 0.5) }
      // in front of the face, low and to the right, palm turned in
      up.set(0.135, -0.155, -0.36).applyMatrix4(camera.matrixWorld)
      const shake = smooth(p, 0.6, 0.97)
      up.x += drift(t * 11, 21) * 0.0035 * shake; up.y += drift(t * 12.5, 22) * 0.004 * shake
      e.set(1.05, 0.55, 0.5); uq.setFromEuler(e)
      const k = raise * raise * (3 - 2 * raise)
      pos.copy(homeR.p).lerp(up, k); pos.y += Math.sin(k * Math.PI) * 0.03 - slam * 0.012
      quat.copy(homeR.q).slerp(uq, k)
      R.elbow!.copy(elbowR).lerp(elbowUp, k)
      show(R, pos, quat, 0.085)
      pos.copy(homeL.p); pos.y += drift(t * 0.4, 31) * 0.001 - slam * 0.012 + p * 0.003
      show(L, pos, homeL.q, 0.09)
      for (const f of ['index', 'middle', 'ring', 'pinky'] as const) { const c = Math.max(smooth(p, 0.5, 0.95) * 0.34 + drift(t * 14, 40) * 0.03 * shake, slam * 0.42); L.curl(f, c > 0.02 ? c : (null as any)) }
      const bristle = smooth(p, 0.35, 0.9)
      for (const h of [L, R]) { h.skin.goosebumps.value = damp(h.skin.goosebumps.value, bristle, bristle > 0.1 ? 3 : 0.6, dt); h.skin.hair.value = damp(h.skin.hair.value, bristle, 2, dt) }
      L.update(dt); R.update(dt)
    },
  }
}
