// What stands around a stove that is used every day.
import * as THREE from 'three/webgpu'
import { float, length, mix, positionLocal, smoothstep as _s, step, uv, vec2, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { random } from '@core/feel'
import { COUNTER, POT, WALL_Z } from './dims'
import { fuse, join, rod, sheet, slab, turned } from './geo'
import { steel } from './kitchen'
import { fbm2, noise2, smoothstep, WIN, bump } from './optics'

const V = THREE.Vector3
const rnd = random('props')

export const LID_REST = new V(-0.128, 0.018, -0.281)
export const CAN_REST = new V(0.112, 0.0006, -0.152)
export const SPOUT = new V(-0.0665, 0.0925, 0)
export const KNOB_AT = new V(0.035, 0.012, 0.137)
const LIGHTER_POS = new V(0.128, 0.0106, 0.02), LIGHTER_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.62, 'ZYX'))
/** The middle of its red handle, and the end the spark jumps at. */
export const LIGHTER_AT = new V(0, 0.135, 0).applyQuaternion(LIGHTER_Q).add(LIGHTER_POS)
export const LIGHTER_TIP = new V(0, 0.002, 0).applyQuaternion(LIGHTER_Q).add(LIGHTER_POS)

/** The oil can: a steel cylinder with a long thin beak, always a little greasy on the pouring side. */
export function oilCan() {
  const g = new THREE.Group()
  const m = steel({ brush: 'none', rough: 0.2, dirt: 0.35 })
  g.add(new THREE.Mesh(turned([[0, 0], [0.034, 0], [0.036, 0.003], [0.036, 0.072], [0.034, 0.0755], [0.0215, 0.09], [0.0205, 0.0935], [0.0222, 0.095], [0.0222, 0.1015], [0.0195, 0.104], [0.006, 0.1065], [0.005, 0.111], [0.0075, 0.1145], [0.0055, 0.1175], [0, 0.118]], 72, 0.0022), m))
  const beak = sheet(16, 30, (a, v, o) => {
    const t = v, w = a * Math.PI * 2
    const x = -0.033 - 0.0335 * t, y = 0.028 + 0.0645 * Math.pow(t, 0.8), r = 0.0062 * (1 - t) + 0.0019
    const tilt = 0.9 - t * 0.35
    o.set(x + Math.cos(w) * r * Math.sin(tilt), y + Math.cos(w) * r * Math.cos(tilt), Math.sin(w) * r)
  })
  const b = new THREE.Mesh(beak, m); (m as any).side = THREE.DoubleSide
  g.add(b)
  g.add(new THREE.Mesh(rod([new V(0.034, 0.074, 0), new V(0.052, 0.076, 0), new V(0.063, 0.062, 0), new V(0.06, 0.036, 0), new V(0.047, 0.018, 0), new V(0.0345, 0.016, 0)], 0.0026, 40, 10), m))
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  fuse(g).position.copy(CAN_REST)
  return g
}

export function knob() {
  const g = new THREE.Group()
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const p = positionLocal
  const grease = fbm2(p.xz.mul(130))
  m.colorNode = mix(vec3(0.012, 0.0115, 0.011), vec3(0.05, 0.036, 0.022), smoothstep(0.5, 0.8, grease).mul(0.7))
  m.roughnessNode = float(0.32).add(grease.mul(0.25))
  g.add(new THREE.Mesh(turned([[0.0205, 0.0004], [0.0205, 0.004], [0.0172, 0.0058], [0.0162, 0.0165], [0.0145, 0.0185], [0, 0.019]], 56, 0.0016), m))
  g.add(new THREE.Mesh(slab(0.0075, 0.009, 0.031, 0.0018, 3).translate(0, 0.0172, 0), m))
  const mark = new THREE.Mesh(slab(0.0016, 0.0008, 0.011, 0.0003, 1).translate(0, 0.0262, -0.0085), new THREE.MeshPhysicalNodeMaterial({ color: '#c9bfae', roughness: 0.6 }))
  g.add(mark)
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return fuse(g)
}

/** The gas lighter every Indian kitchen owns two of, one of which works. */
function lighter() {
  const g = new THREE.Group()
  const m = steel({ brush: 'none', rough: 0.22, dirt: 0.3 })
  const red = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  red.colorNode = mix(vec3(0.32, 0.018, 0.012), vec3(0.09, 0.01, 0.008), smoothstep(0.45, 0.8, fbm2(uv().mul(vec2(5, 22)))))
  red.roughnessNode = float(0.36)
  g.add(new THREE.Mesh(turned([[0, 0], [0.0048, 0], [0.0052, 0.002], [0.0052, 0.088], [0.0062, 0.09], [0.0062, 0.096]], 32, 0.0006), m))
  g.add(new THREE.Mesh(turned([[0.0062, 0.094], [0.0102, 0.099], [0.0108, 0.13], [0.0098, 0.158], [0.0105, 0.17], [0.007, 0.1755], [0, 0.176]], 40, 0.002), red))
  g.add(new THREE.Mesh(turned([[0, 0.174], [0.0056, 0.175], [0.0056, 0.192], [0.0038, 0.195], [0, 0.195]], 24, 0.001), m))
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return g
}

function canister(r: number, h: number) {
  const g = new THREE.Group()
  const m = steel({ brush: 'round', rough: 0.19, dirt: 0.22 })
  g.add(new THREE.Mesh(turned([[0, 0], [r - 0.002, 0], [r, 0.003], [r, h * 0.3], [r + 0.0012, h * 0.31], [r, h * 0.32], [r, h * 0.8], [r - 0.001, h * 0.82]], 96, 0.002), m))
  g.add(new THREE.Mesh(turned([[r + 0.0018, h * 0.79], [r + 0.0022, h * 0.8], [r + 0.002, h * 0.985], [r - 0.004, h], [r * 0.6, h * 1.005], [r * 0.56, h * 0.985], [0, h * 0.99]], 96, 0.002), m))
  g.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return fuse(g)
}

/** A cotton cloth that has been through a thousand washes, dropped and not folded. */
function cloth() {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.95, side: THREE.DoubleSide })
  const q = uv()
  const stripe = step(0.86, q.x).mul(step(q.x, 0.93)).add(step(0.05, q.x).mul(step(q.x, 0.12))).add(step(0.94, q.x).mul(step(q.x, 0.955)))
  const weave = noise2(q.mul(vec2(260, 380))).mul(0.25).add(0.8)
  const stain = smoothstep(0.55, 0.8, fbm2(q.mul(5).add(2)))
  m.colorNode = mix(mix(vec3(0.66, 0.6, 0.49), vec3(0.42, 0.05, 0.035), stripe.min(1).mul(0.85)), vec3(0.5, 0.32, 0.1), stain.mul(0.5)).mul(weave)
  m.normalNode = bump(noise2(q.mul(vec2(260, 380))).mul(0.00009))
  m.sheen = 0.3; m.sheenRoughness = 0.7
  const g = sheet(90, 60, (a, v, o) => {
    const x = (a - 0.5) * 0.2, z = (v - 0.5) * 0.15
    const fold = Math.sin(x * 62 + z * 17) * 0.006 + Math.sin(x * 25 - z * 60 + 1) * 0.005 + Math.sin(z * 95 + x * 20 + 2) * 0.0025
    const hump = 0.012 * Math.exp(-((x * 9) ** 2 + (z * 12) ** 2))
    o.set(x * (1 - 0.12 * Math.cos(z * 20)), Math.max(0.0012, 0.0035 + fold + hump + 0.004), z * (1 - 0.18 * Math.sin(x * 14 + 1)) + Math.sin(x * 22) * 0.006)
  }, true)
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

export async function dressing() {
  const g = new THREE.Group()
  const put = (o: THREE.Object3D, x: number, y: number, z: number, yaw = 0, s = 1) => { o.position.set(x, y, z); o.rotation.y = yaw; o.scale.multiplyScalar(s); g.add(o); return o }
  put(canister(0.056, 0.165), 0.5, COUNTER, -0.268, 0.4)
  put(canister(0.049, 0.13), 0.625, COUNTER, -0.262, 1)
  put(canister(0.041, 0.1), 0.728, COUNTER, -0.25, 2)
  const l = lighter()
  l.quaternion.copy(LIGHTER_Q)
  l.position.copy(LIGHTER_POS)
  g.add(l)
  put(cloth(), -0.36, 0.0005, 0.118, 0.35)
  const [onion, lime, ginger, plant, jug, board] = await Promise.all([model('yellow_onion'), model('food_lime_01'), model('food_ginger_01'), model('potted_plant_04'), model('jug_01').catch(() => new THREE.Group()), model('wooden_cutting_board')])
  put(board, 0.62, COUNTER, -0.02, 1.35, 0.8)
  put(onion, 0.585, COUNTER + 0.033, 0.0, 0.7)
  put(onion.clone(), 0.655, COUNTER + 0.033, -0.045, 2.4, 0.92)
  put(lime, 0.6, COUNTER + 0.033, 0.085, 1, 0.75)
  ginger.rotation.z = Math.PI / 2
  const gg = new THREE.Group(); gg.add(ginger); ginger.scale.setScalar(0.2); ginger.position.set(0.05, 0.012, 0)
  put(gg, 0.67, COUNTER + 0.033, 0.05, 0.6)
  put(plant, 0.215, WIN.y0 + 0.005, WALL_Z + 0.03, 0.6, 0.52)
  put(jug, -0.62, COUNTER, -0.2, 2.2, 0.8)
  const tumbler = new THREE.Mesh(turned([[0, 0], [0.024, 0], [0.026, 0.002], [0.034, 0.088], [0.0352, 0.0892], [0.0338, 0.0896], [0.025, 0.004], [0, 0.003]], 72, 0.001), steel({ brush: 'none', rough: 0.2, dirt: 0.25 }))
  tumbler.castShadow = tumbler.receiveShadow = true
  put(tumbler, -0.43, WIN.y0 + 0.005, WALL_Z + 0.036)
  void [POT, rnd, join, length, _s]
  return fuse(g)
}
