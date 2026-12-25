import * as THREE from 'three/webgpu'
import { damp, spring } from '@core/feel'
import type { Hand } from '@core/hand'
import type { Arm } from './arm'
import { brassThing, today } from './brass'

/** What is at the bottom today, and where it is right now. */
export function makeThing(scene: THREE.Scene, h: Hand, arm: Arm, heightAt: (x: number, z: number) => number, which = today()) {
  const { mesh, radius } = brassThing(which)
  mesh.visible = false
  scene.add(mesh)
  const palm = new THREE.Vector3(), n = new THREE.Vector3(), ahead = new THREE.Vector3(), q = new THREE.Quaternion(), flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), own = new THREE.Quaternion(), e = new THREE.Euler()
  const v = new THREE.Vector3(), w = new THREE.Vector3(), last = new THREE.Vector3(), rollX = spring(0, 2.2, 0.35), rollZ = spring(0, 2, 0.35)
  let state: 'lost' | 'held' | 'falling' | 'lying' = 'lost'
  let drops = 0
  const collider = arm.colliders[arm.colliders.length - 1]
  const api = {
    mesh, radius, which,
    get state() { return state },
    /** Set for one frame when it lands. */
    landed: 0,
    hold() { state = 'held'; mesh.visible = true; last.set(0, 0, 0) },
    letGo() { if (state === 'held') { state = 'falling'; drops++ } },
    update(dt: number) {
      api.landed = 0
      if (state === 'held') {
        h.tip('palm', palm)
        h.root.getWorldQuaternion(q)
        n.set(0, -1, 0).applyQuaternion(q); ahead.set(0, 0, -1).applyQuaternion(q)
        palm.addScaledVector(n, radius * 0.42 + 0.002).addScaledVector(ahead, 0.012)
        if (last.lengthSq() > 0) { v.copy(palm).sub(last).divideScalar(Math.max(dt, 1e-3)) }
        last.copy(palm)
        // It rocks in the hollow of the hand as the hand moves.
        rollX.target = THREE.MathUtils.clamp(-n.z * 0.9 + v.z * 0.8, -0.8, 0.8); rollZ.target = THREE.MathUtils.clamp(n.x * 0.9 - v.x * 0.8, -0.8, 0.8)
        rollX.step(dt); rollZ.step(dt)
        own.setFromEuler(e.set(rollX.value, 0.2 + drops * 0.8, rollZ.value))
        mesh.position.copy(palm)
        mesh.quaternion.copy(q).multiply(flip).multiply(own)
        w.set(2.5, 1, -3)
      } else if (state === 'falling') {
        v.y -= 9.81 * dt
        mesh.position.addScaledVector(v, dt)
        mesh.quaternion.premultiply(q.setFromEuler(e.set(w.x * dt, w.y * dt, w.z * dt)))
        const g = heightAt(mesh.position.x, mesh.position.z) + 0.0105 + radius * 0.25
        if (mesh.position.y < g) { mesh.position.y = g; api.landed = Math.min(1, -v.y / 2); state = 'lying'; v.set(0, 0, 0) }
      } else if (state === 'lying') {
        const g = heightAt(mesh.position.x, mesh.position.z) + 0.009 + radius * 0.2
        let under = 0
        const d = Math.hypot(arm.wrist.x - mesh.position.x, arm.tipZ - mesh.position.z)
        if (d < 0.075 && arm.depth > 0) under = arm.depth
        mesh.position.y = damp(mesh.position.y, g - under, under > 0 ? 18 : 6, dt)
        if (under > 0.05) { state = 'lost'; mesh.visible = false }
      }
      const out = state === 'lost'
      collider.a.copy(mesh.position); collider.b.copy(mesh.position); collider.q.identity()
      if (out) { collider.a.y = collider.b.y = -5 }
      collider.ra = collider.rb = out ? 0.001 : radius * 0.62
    },
  }
  return api
}
export type Thing = ReturnType<typeof makeThing>
