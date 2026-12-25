import * as THREE from 'three/webgpu'
import type { Person } from '@core/people'
import { clamp, smooth, spring } from '@core/feel'
import { follow, leaf } from './matter.ts'
import { printed } from './own.ts'

const W = 0.2, H = 0.284, NX = 8, NZ = 10

/** The plane in which a sheet comes to rest on that cap: its middle and its way up, as the head bone sees them. */
const FLAT = { at: new THREE.Vector3(0.2284, -0.0147, -0.0039), up: new THREE.Vector3(0.9317, -0.362, -0.0317) }

/** One sheet that takes its time, and comes down on somebody. He does not move. Neither does it. */
export function lastPage(scene: THREE.Scene, who: Person, eye: { x: number; z: number }) {
  const g = new THREE.PlaneGeometry(W, H, NX, NZ).rotateX(-Math.PI / 2)
  const words = 'whoever finds this page is asked to return it to the desk where it will be put back with the others in the order in which they were before'
  const map = printed(420, 596, words, 'of the humours', '212', 77)
  const mesh = new THREE.Mesh(g, leaf(map, map, 0.4))
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false
  scene.add(mesh); follow(mesh)
  const rest = Float32Array.from(g.attributes.position.array as Float32Array)
  const droop = spring(0, 3.4, 0.5), top = new THREE.Vector3(), headQ = new THREE.Quaternion(), start = new THREE.Vector3(), at = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ')
  const local = new THREE.Matrix4(), M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1)
  const TIME = 6.2, YAW = -0.15
  let mode: 'away' | 'falling' | 'landed' = 'away', t = 0, bend = 0
  const up = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3(), rest4 = new THREE.Quaternion()
  /** where it is going: flat on the cap, one end of it over the edge towards you */
  const crownAt = () => {
    const h = who.bone('head'); h.updateWorldMatrix(true, false)
    top.copy(FLAT.at).applyMatrix4(h.matrixWorld); up.copy(FLAT.up).transformDirection(h.matrixWorld)
    out.set(eye.x - top.x, 0, eye.z - top.z).normalize(); side.set(out.z, 0, -out.x); out.addScaledVector(side, 0.3)
    out.addScaledVector(up, -out.dot(up)).normalize(); side.crossVectors(up, out)
    rest4.setFromRotationMatrix(M.makeBasis(side, up, out))
    top.addScaledVector(up, 0.0025).addScaledVector(out, 0.03)
  }
  const shape = (b: number) => {
    if (Math.abs(b - bend) < 0.0005) return
    bend = b
    const p = g.attributes.position.array as Float32Array
    for (let i = 0; i < p.length; i += 3) {
      const z = rest[i + 2] / (H / 2)
      // flat on the flat of the cap, and over the edge of it on all sides
      const oz = Math.max(0, rest[i + 2] > 0 ? rest[i + 2] - 0.06 : -rest[i + 2] - 0.1), ox = Math.max(0, Math.abs(rest[i]) - 0.07)
      p[i + 1] = -b * (0.8 * oz * oz / (oz + 0.05) + 0.7 * ox * ox / (ox + 0.03))
      p[i + 2] = rest[i + 2] * (1 - Math.abs(b) * 0.09 * z * z)
    }
    g.attributes.position.needsUpdate = true; g.computeVertexNormals()
  }
  return {
    mesh,
    get landed() { return mode === 'landed' },
    fall() { if (mode === 'landed') return; crownAt(); start.copy(top); mode = 'falling'; t = 0; mesh.visible = true; droop.set(-0.2) },
    /** Only another one could move it. */
    off() { mode = 'away'; mesh.visible = false },
    step(dt: number) {
      if (mode === 'away') return
      t += dt; follow(mesh)
      if (mode === 'falling') {
        crownAt()
        const s = clamp(t / TIME), left = 1 - s
        // a sheet falls in swings: it stalls at the end of each, tips over its own edge and goes back the other way
        const a = s * Math.PI * 7.2, wide = 0.46 * Math.pow(left, 0.75)
        const swing = Math.sin(a), rate = Math.cos(a)
        at.set(top.x + swing * wide * 0.8 - left * 0.25, top.y + 2.5 * (left * 0.82 + left * left * 0.18) + 0.1 * left * Math.cos(a * 2) * smooth(left, 0, 0.2), top.z + swing * wide * 0.5 + left * 0.3)
        mesh.position.copy(at)
        const k = Math.pow(left, 0.6)
        e.set(rate * 0.42 * k, YAW + left * 2.4, -rate * 0.62 * k); mesh.quaternion.setFromEuler(e).slerp(rest4, smooth(s, 0.8, 1))
        shape(-0.35 * Math.abs(rate) * k)
        if (s >= 1) {
          mode = 'landed'; droop.set(-0.05); droop.target = 1
          M.compose(mesh.position, mesh.quaternion, one); local.copy(who.bone('head').matrixWorld).invert().multiply(M)
        }
      } else if (mode === 'landed') {
        crownAt()
        M.multiplyMatrices(who.bone('head').matrixWorld, local).decompose(mesh.position, mesh.quaternion, one); one.set(1, 1, 1)
        droop.step(dt); shape(droop.value)
      }
    },
  }
}
