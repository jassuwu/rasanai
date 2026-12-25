import * as THREE from 'three/webgpu'
import { bar, block, Kit, tube } from './kit'
import { exposed } from './waves'
import { U } from './mood'
import { float, mix, mx_noise_float, positionWorld, smoothstep, step, uv, vec3 } from './tsl'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** An old upright bicycle, the kind with a rack and a bell. Built to life size, front wheel toward -x. */
export function bicycle() {
  const p = positionWorld
  const wet = U.wet.mul(exposed(p.x, p.z).mul(0.8).add(0.2))
  // Paint, chrome, rubber and leather in one material. Which of them a piece is made of travels in its uv.
  const m = new THREE.MeshPhysicalNodeMaterial({ clearcoatRoughness: 0.12 })
  m.name = 'bicycle'
  const what = uv().x, is = (k: number) => step(k - 0.5, what).mul(step(what, k + 0.5))
  const chip = smoothstep(0.32, 0.4, mx_noise_float(p.mul(38)).mul(0.7).add(mx_noise_float(p.mul(11)).mul(0.5)))
  const pit = smoothstep(0.2, 0.5, mx_noise_float(p.mul(47)).add(mx_noise_float(p.mul(13)).mul(0.5)))
  m.colorNode = mix(vec3(0.018, 0.05, 0.042), vec3(0.16, 0.07, 0.03), chip).mul(is(0)).add(mix(vec3(0.62, 0.62, 0.6), vec3(0.24, 0.12, 0.06), pit).mul(is(1))).add(vec3(0.004).mul(is(2))).add(vec3(0.025, 0.0075, 0.0033).mul(is(3)))
  m.roughnessNode = mix(float(0.42), float(0.2), wet).add(chip.mul(0.4)).mul(is(0)).add(mix(float(0.22), float(0.75), pit).mul(is(1))).add(mix(float(0.85), float(0.28), wet).mul(is(2))).add(mix(float(0.6), float(0.22), wet).mul(is(3)))
  m.metalnessNode = is(1)
  m.clearcoatNode = is(0).mul(0.7)
  const paint = 0, chrome = 1, rubber = 2, leather = 3
  const all = new Kit()
  const kit = { add(k: number, g: THREE.BufferGeometry, ...at: number[]) {
    const n = g.attributes.position.count, a = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) a[i * 2] = k
    g.setAttribute('uv', new THREE.BufferAttribute(a, 2))
    all.add(m, g, ...at)
  } }
  const R = 0.335, wheel = [V(-0.53, R, 0), V(0.53, R, 0)]
  for (const c of wheel) {
    kit.add(rubber, new THREE.TorusGeometry(R - 0.018, 0.018, 12, 56), c.x, c.y, c.z)
    kit.add(chrome, new THREE.TorusGeometry(R - 0.042, 0.011, 8, 56), c.x, c.y, c.z)
    kit.add(chrome, new THREE.CylinderGeometry(0.019, 0.019, 0.09, 14).rotateX(Math.PI / 2), c.x, c.y, c.z)
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, b = a + (i % 2 ? 0.42 : -0.42), side = i % 4 < 2 ? 0.032 : -0.032
      kit.add(chrome, bar(V(c.x + Math.cos(b) * 0.018, c.y + Math.sin(b) * 0.018, side), V(c.x + Math.cos(a) * (R - 0.048), c.y + Math.sin(a) * (R - 0.048), 0), 0.0011, 4))
    }
    // mudguard
    const front = c.x < 0
    const g: THREE.Vector3[] = []
    for (let i = 0; i <= 12; i++) { const a = (front ? 0.12 : -0.35) + (i / 12) * 2.75; g.push(V(c.x + Math.cos(a) * (R + 0.024), c.y + Math.sin(a) * (R + 0.024), 0)) }
    const curve = new THREE.CatmullRomCurve3(g)
    const half = new THREE.Shape(); half.absarc(0, 0, 0.027, -Math.PI / 2, Math.PI / 2, false); half.absarc(0, 0, 0.024, Math.PI / 2, -Math.PI / 2, true)
    kit.add(paint, new THREE.ExtrudeGeometry(half, { steps: 40, extrudePath: curve, bevelEnabled: false }))
  }
  const bb = V(0.08, 0.29, 0), seat = V(0.2, 0.72, 0), headT = V(-0.34, 0.86, 0), headB = V(-0.375, 0.68, 0)
  kit.add(paint, bar(bb, V(0.235, 0.84, 0), 0.0145, 12)); kit.add(paint, bar(headB, bb, 0.0165, 12)); kit.add(paint, bar(headT.clone().lerp(headB, 0.2), seat, 0.0145, 12)); kit.add(paint, bar(V(-0.33, 0.9, 0), headB, 0.019, 12))
  for (const z of [-0.055, 0.055]) {
    kit.add(paint, bar(V(bb.x, bb.y, z * 0.5), V(wheel[1].x, wheel[1].y, z), 0.0085)); kit.add(paint, bar(V(seat.x, seat.y, z * 0.3), V(wheel[1].x, wheel[1].y, z), 0.007))
    kit.add(paint, tube([V(headB.x, headB.y - 0.01, z), V(headB.x - 0.03, 0.55, z), V(-0.49, 0.42, z), V(wheel[0].x, wheel[0].y, z)], 0.0095, 8, 16))
    // rack
    kit.add(chrome, bar(V(0.33, 0.73, z * 1.3), V(0.86, 0.73, z * 1.3), 0.0055, 7)); kit.add(chrome, bar(V(0.7, 0.73, z * 1.3), V(wheel[1].x, wheel[1].y, z * 1.15), 0.0045, 7))
  }
  kit.add(paint, block(0.03, 0.03, 0.13, 0.006), headB.x, headB.y - 0.005, 0)
  for (let i = 0; i < 5; i++) kit.add(chrome, bar(V(0.4 + i * 0.105, 0.73, -0.07), V(0.4 + i * 0.105, 0.73, 0.07), 0.004, 6))
  // bars that sweep back
  kit.add(chrome, bar(V(-0.33, 0.9, 0), V(-0.345, 1.0, 0), 0.0115))
  for (const s of [-1, 1]) {
    kit.add(chrome, tube([V(-0.345, 1.0, 0), V(-0.37, 1.02, s * 0.1), V(-0.33, 1.06, s * 0.23), V(-0.2, 1.05, s * 0.28), V(-0.1, 1.035, s * 0.29)], 0.0105, 9, 26))
    kit.add(rubber, bar(V(-0.2, 1.05, s * 0.28), V(-0.085, 1.032, s * 0.29), 0.0165, 12))
    kit.add(chrome, tube([V(-0.29, 1.045, s * 0.25), V(-0.27, 1.02, s * 0.26), V(-0.16, 1.0, s * 0.275)], 0.004, 6, 10))
  }
  kit.add(chrome, new THREE.SphereGeometry(0.028, 18, 10, 0, 6.29, 0, Math.PI / 2), -0.34, 1.055, -0.16)
  // lamp, saddle, chain guard, cranks, stand
  kit.add(chrome, new THREE.CylinderGeometry(0.043, 0.03, 0.06, 20).rotateZ(Math.PI / 2), -0.43, 0.88, 0)
  kit.add(chrome, bar(V(0.235, 0.84, 0), V(0.255, 0.93, 0), 0.0115))
  const saddle = new THREE.SphereGeometry(1, 22, 14)
  const sp = saddle.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i); sp.setXYZ(i, x * 0.135, y * (y > 0 ? 0.03 : 0.05) + Math.max(0, x) * 0.012, z * (0.028 + 0.062 * Math.pow((x + 1) / 2, 1.4))) }
  saddle.computeVertexNormals()
  kit.add(leather, saddle, 0.27, 0.955, 0)
  kit.add(paint, block(0.5, 0.075, 0.016, 0.006), 0.29, 0.315, -0.045, 0, 0, 0.06)
  kit.add(chrome, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 14).rotateX(Math.PI / 2), bb.x, bb.y, 0)
  kit.add(chrome, bar(V(bb.x, bb.y, -0.06), V(bb.x - 0.12, bb.y - 0.12, -0.065), 0.008)); kit.add(chrome, bar(V(bb.x, bb.y, 0.06), V(bb.x + 0.12, bb.y + 0.12, 0.065), 0.008))
  kit.add(rubber, block(0.085, 0.022, 0.085, 0.006), bb.x - 0.12, bb.y - 0.125, -0.115); kit.add(rubber, block(0.085, 0.022, 0.085, 0.006), bb.x + 0.12, bb.y + 0.12, 0.115)
  kit.add(chrome, bar(V(0.2, 0.3, 0.05), V(0.27, 0.02, 0.2), 0.007))
  return all.build()
}
