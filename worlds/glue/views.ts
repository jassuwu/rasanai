// Where you look from, and how the left hand lies on the desk.
import * as THREE from 'three/webgpu'
import type { Hand, HandPose } from '@core/hand'

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const views = {
  // From a little way back with a longer lens, so the hand that works does not dwarf the one that holds still.
  palm: { eye: vec(0.0264, 0.479, 0.3344), look: vec(0.014, 0.035, -0.012), fov: 15.6, focus: 0.56, range: 0.13, bokeh: 1.9, exposure: 1 },
  window: { eye: vec(-0.01, 0.3, 0.2), look: vec(-0.36, 0.66, -0.45), fov: 34, focus: 0.31, range: 0.16, bokeh: 3.2, exposure: 0.62 },
  pour: { eye: vec(0.0245, 0.39, 0.272), look: vec(0.02, 0.05, -0.01), fov: 22, focus: 0.44, range: 0.15, bokeh: 1.9, exposure: 1 },
  // Up from the palm, to where there is more.
  bottle: { eye: vec(0.045, 0.4, 0.3), look: vec(0.045, 0.035, -0.045), fov: 26, focus: 0.5, range: 0.2, bokeh: 1.8, exposure: 1 },
  close: { eye: vec(0.016, 0.33, 0.215), look: vec(0.01, 0.035, -0.012), fov: 19, focus: 0.37, range: 0.12, bokeh: 2, exposure: 1 },
}
export const LEFT: HandPose = { thumb: { out: 46, drop: 12, roll: 26, mcp: 8, ip: 8 }, index: { mcp: 6, pip: 12, dip: 6, spread: 5 }, middle: { mcp: 9, pip: 15, dip: 7, spread: 0 }, ring: { mcp: 13, pip: 19, dip: 9, spread: -5 }, pinky: { mcp: 15, pip: 21, dip: 10, spread: -12 }, cup: 0.22, wrist: 0 }

export function setHand(left: Hand) {
  left.root.position.set(-0.052, 0.027, 0.062)
  left.root.quaternion.setFromAxisAngle(vec(0, 1, 0), -0.62).multiply(new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), Math.PI))
  left.elbow = vec(-0.24, 0.03, 0.3)
  left.life = 0.25
  left.pose(LEFT, 0)
  left.snap()
}
