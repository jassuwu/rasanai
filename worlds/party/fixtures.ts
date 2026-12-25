import * as THREE from 'three/webgpu'
import { lathe, loft, merge, mesh, oval, profile, put, slab, tube, type Ring } from './geo'
import { china, float, metal, paint, plain, positionLocal, smoothstep, vec3, type N } from './mats'
import { BASIN, BATH, MIRROR, ROOM, TOILET } from './plan'

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const chrome = metal('#d9d6cf', 0.09, { tarnish: 0.12 })
export { chrome }

/** Basin on its pedestal, with a spout and two cross-head taps. Local origin: middle of the back edge, at rim height. */
export function basin() {
  const root = new THREE.Group()
  root.position.set(BASIN.x, BASIN.y, ROOM.z0)
  const ware = china('#e6e0d2', { stain: 0.35 })
  const D = BASIN.d, R = BASIN.w / 2
  const cz = D / 2 + 0.004
  const rings: Ring[] = [
    oval(0, -0.235, 0.17, 0.085, 0.075), oval(0, -0.205, 0.17, 0.105, 0.09), oval(0, -0.165, 0.18, 0.165, 0.125, 2.2), oval(0, -0.11, 0.195, 0.228, 0.17, 2.6),
    oval(0, -0.062, 0.205, 0.262, 0.196, 3), oval(0, -0.038, cz, R - 0.008, D / 2 - 0.008, 3.6), oval(0, -0.03, cz, R - 0.001, D / 2 - 0.001, 3.8),
    oval(0, -0.012, cz, R, D / 2, 3.8), oval(0, -0.004, cz, R - 0.003, D / 2 - 0.003, 3.8), oval(0, 0, cz, R - 0.01, D / 2 - 0.01, 3.7),
    oval(0, 0.0005, cz, R - 0.02, D / 2 - 0.02, 3.6), oval(0, -0.0025, 0.262, 0.222, 0.142, 2.6), oval(0, -0.008, 0.262, 0.214, 0.134, 2.5),
    oval(0, -0.02, 0.262, 0.207, 0.127, 2.45), oval(0, -0.05, 0.262, 0.192, 0.115, 2.35), oval(0, -0.085, 0.262, 0.16, 0.096, 2.2), oval(0, -0.11, 0.262, 0.115, 0.07, 2.1),
    oval(0, -0.124, 0.262, 0.06, 0.042), oval(0, -0.129, 0.262, 0.026, 0.026), oval(0, -0.136, 0.262, 0.022, 0.022),
  ]
  root.add(mesh(loft(rings, 96, { flip: true }), ware, { name: 'basin' }))
  const foot = loft([oval(0, -BASIN.y, 0.16, 0.115, 0.1, 2.6), oval(0, -BASIN.y + 0.03, 0.16, 0.113, 0.098, 2.6), oval(0, -BASIN.y + 0.06, 0.16, 0.1, 0.085, 2.4), oval(0, -0.55, 0.165, 0.078, 0.07), oval(0, -0.33, 0.168, 0.076, 0.068), oval(0, -0.22, 0.17, 0.09, 0.078)], 64, { flip: true })
  root.add(mesh(foot, ware))
  // plug hole
  root.add(mesh(put(lathe(profile([[0.008, -0.001], [0.0225, 0.0015, 0.002], [0.0245, -0.003]]), 32), 0, -0.128, 0.262), chrome))
  const dark = mesh(new THREE.CircleGeometry(0.02, 24), plain('#0b0a09', 0.6), { cast: false }); dark.rotation.x = -Math.PI / 2; dark.position.set(0, -0.1305, 0.262); root.add(dark)

  // spout: a swan's neck that ends 13 cm above the bowl
  const spout = tube([V(0, 0.018, 0.062), V(0, 0.07, 0.062), V(0, 0.118, 0.072), V(0, 0.142, 0.105), V(0, 0.142, 0.145), V(0, 0.126, 0.176), V(0, 0.105, 0.185)], 0.0095, 60, 20)
  const base = lathe(profile([[0, 0], [0.024, 0, 0.003], [0.023, 0.006, 0.003], [0.015, 0.012, 0.006], [0.0135, 0.034, 0.004], [0.0105, 0.038], [0.01, 0.05]]), 32)
  const lip = put(lathe(profile([[0.0072, 0], [0.0112, 0, 0.0015], [0.0112, 0.014, 0.002], [0.0095, 0.016]]), 28), 0, 0.098, 0.1853, -0.28)
  root.add(mesh(merge(spout, put(base, 0, 0, 0.062), lip), chrome, { name: 'spout' }))
  const mouth = V(0, 0.099, 0.1855)

  const tap = (side: number) => {
    const g = new THREE.Group()
    g.position.set(side * 0.098, 0, 0.06)
    g.add(mesh(lathe(profile([[0, 0], [0.021, 0, 0.003], [0.02, 0.005, 0.003], [0.0125, 0.012, 0.006], [0.0115, 0.028, 0.004], [0.007, 0.032], [0.007, 0.036]]), 28), chrome))
    const head = new THREE.Group()
    head.position.y = 0.036
    const arms: THREE.BufferGeometry[] = [lathe(profile([[0.007, 0], [0.0105, 0.002, 0.002], [0.0105, 0.017, 0.003], [0.0085, 0.019]]), 24)]
    for (let i = 0; i < 4; i++) {
      const spoke = lathe(profile([[0.0042, 0.006], [0.0042, 0.02, 0.004], [0.0066, 0.0255, 0.004], [0.0066, 0.0315, 0.0045], [0, 0.0345]]), 16)
      arms.push(put(spoke.rotateX(Math.PI / 2), 0, 0.0095, 0).rotateY((i * Math.PI) / 2))
    }
    head.add(mesh(merge(...arms), chrome))
    head.add(mesh(put(lathe(profile([[0.0082, 0], [0.0082, 0.0015, 0.001], [0, 0.0028]]), 24), 0, 0.0186, 0), plain(side < 0 ? '#a8362a' : '#2f5f9c', 0.22)))
    head.rotation.y = side * 0.4 + 0.2
    g.add(head)
    root.add(g)
    // an easier thing to grab than two centimetres of brass
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), new THREE.MeshBasicNodeMaterial({ visible: false })); pad.position.y = 0.045; pad.name = side < 0 ? 'hot' : 'cold'; g.add(pad)
    return { head, pad, at: V(BASIN.x + side * 0.098, BASIN.y + 0.045, ROOM.z0 + 0.06) }
  }
  const hot = tap(-1), cold = tap(1)
  return { root, hot, cold, mouth: mouth.clone().add(root.position), bowl: V(BASIN.x, BASIN.y - 0.129, ROOM.z0 + 0.262), ware }
}

/** A frameless bevelled mirror on four clips, and the bulb above it. */
export function bulbs(u: { bulb: any }) {
  const root = new THREE.Group()
  const at = V(MIRROR.x + 0.012, MIRROR.y + MIRROR.h / 2 + 0.145, ROOM.z0 + 0.115)
  const porcelain = china('#d9cfb9', { stain: 0.8 })
  // batten holder: a china rose on the wall, an elbow, a bakelite cup
  root.add(mesh(put(lathe(profile([[0, 0], [0.043, 0, 0.004], [0.041, 0.014, 0.01], [0.026, 0.024, 0.006], [0.02, 0.034, 0.004], [0, 0.036]]), 40), at.x, at.y, ROOM.z0, Math.PI / 2), porcelain))
  root.add(mesh(put(lathe(profile([[0, 0], [0.0165, 0, 0.003], [0.0175, 0.02, 0.003], [0.0165, 0.034, 0.003], [0.014, 0.036]]), 32), at.x, at.y, ROOM.z0 + 0.034, Math.PI / 2), metal('#b98f45', 0.3, { tarnish: 0.6 })))
  const glass = new THREE.MeshBasicNodeMaterial()
  const p: N = positionLocal
  // the filament burns through the frosting as a hotter patch low in the globe
  const hot: N = smoothstep(0.03, 0.002, p.sub(vec3(0, 0.05, 0)).length())
  glass.colorNode = vec3(1.0, 0.56, 0.2).mul(float(1.6).add(hot.mul(9))).mul(u.bulb).add(vec3(0.05, 0.045, 0.038))
  const globe = mesh(put(lathe(profile([[0.012, 0], [0.0125, 0.012, 0.006], [0.0185, 0.03, 0.012], [0.0295, 0.05, 0.016], [0.0275, 0.072, 0.016], [0.0135, 0.083, 0.01], [0, 0.0845]], 8), 36), 0, 0, 0), glass, { cast: false, receive: false })
  globe.rotation.x = Math.PI / 2
  globe.position.set(at.x, at.y, ROOM.z0 + 0.068)
  root.add(globe)
  return { root, at }
}

/** Shelf under the mirror. */
export function shelf() {
  const g = new THREE.Group()
  const y = MIRROR.y - MIRROR.h / 2 - 0.05
  const wood = paint({ color: '#b9a57c', rough: 0.42, bump: 0.05, dirt: 0.8, streak: true })
  const board = mesh(slab(0.56, 0.016, 0.115, 0.004), wood); board.position.set(MIRROR.x, y, ROOM.z0 + 0.0585); board.rotation.z = 0.004
  g.add(board)
  for (const s of [-1, 1]) {
    const b = mesh(merge(put(slab(0.012, 0.07, 0.004, 0.001), 0, -0.035, 0.002), tube([V(0, -0.064, 0.004), V(0, -0.045, 0.03), V(0, -0.012, 0.075), V(0, -0.006, 0.095)], 0.0034, 20, 10)), chrome)
    b.position.set(MIRROR.x + s * 0.21, y - 0.006, ROOM.z0); g.add(b)
  }
  return { root: g, y: y + 0.008 }
}

export async function bath() {
  const root = new THREE.Group()
  const w = (BATH.x1 - BATH.x0), d = BATH.z1 - BATH.z0
  root.position.set((BATH.x0 + BATH.x1) / 2, BATH.h, (BATH.z0 + BATH.z1) / 2)
  const enamel = china('#e2dccd', { stain: 0.5 })
  const X = w / 2, Z = d / 2
  const r: Ring[] = [
    oval(0, -0.045, 0, X, Z, 16), oval(0, -0.012, 0, X, Z, 16), oval(0, -0.003, 0, X - 0.004, Z - 0.004, 15), oval(0, 0, 0, X - 0.014, Z - 0.014, 14),
    oval(0, 0, 0, X - 0.055, Z - 0.05, 9), oval(0, -0.005, 0, X - 0.068, Z - 0.062, 7), oval(0, -0.02, 0, X - 0.076, Z - 0.07, 6.5),
    oval(0.01, -0.12, 0, X - 0.095, Z - 0.085, 5.6), oval(0.02, -0.28, 0, X - 0.14, Z - 0.112, 4.6), oval(0.03, -0.36, 0, X - 0.19, Z - 0.145, 4), oval(0.04, -0.395, 0, X - 0.27, Z - 0.2, 3.4), oval(0.05, -0.405, 0, X - 0.4, Z - 0.28, 3),
  ]
  root.add(mesh(loft(r, 128, { flip: true, capEnd: true }), enamel, { name: 'tub' }))
  // tongue and groove front, painted with whatever was left from the door
  const board = paint({ color: '#c9bb98', rough: 0.36, bump: 0.05, dirt: 0.7, streak: true })
  const planks: THREE.BufferGeometry[] = []
  const n = 19, pw = w / n
  for (let i = 0; i < n; i++) planks.push(put(slab(pw - 0.0025, BATH.h - 0.12, 0.014, 0.004), -X + pw * (i + 0.5), -0.045 - (BATH.h - 0.12) / 2 + 0.005, -Z + 0.022))
  planks.push(put(slab(w, 0.078, 0.02, 0.004), 0, -BATH.h + 0.04, -Z + 0.016))
  root.add(mesh(merge(...planks), board, { name: 'bathfront' }))
  // end panel on the open side
  root.add(mesh(put(slab(0.016, BATH.h - 0.04, d - 0.02, 0.004), X - 0.012, -BATH.h / 2, 0), board))
  // bath taps at the open end, and an overflow
  const t = lathe(profile([[0, 0], [0.024, 0, 0.003], [0.02, 0.01, 0.004], [0.014, 0.03, 0.004], [0.014, 0.05, 0.003], [0.02, 0.054, 0.004], [0.02, 0.066, 0.004], [0, 0.07]]), 28)
  root.add(mesh(merge(put(t.clone(), X - 0.05, 0, -0.09), put(t, X - 0.05, 0, 0.09), tube([V(X - 0.05, 0.028, -0.09), V(X - 0.05, 0.03, 0), V(X - 0.05, 0.028, 0.09)], 0.011, 20, 14), tube([V(X - 0.05, 0.03, 0), V(X - 0.1, 0.036, 0), V(X - 0.15, 0.028, 0), V(X - 0.163, 0.008, 0)], 0.0125, 26, 16)), chrome))
  // rail and rings for the curtain
  root.add(mesh(merge(tube([V(-X, 1.42, -Z + 0.03), V(0, 1.418, -Z + 0.03), V(X + 0.5, 1.42, -Z + 0.03)], 0.0095, 10, 14)), chrome))
  return { root }
}

export function toilet() {
  const root = new THREE.Group()
  root.position.set(ROOM.x0, 0, TOILET.z)
  const ware = china('#e4decf', { stain: 0.3 })
  // built facing +x: x is depth from the wall
  const ring = (y: number, cx: number, front: number, back: number, half: number, k = 2.3): Ring => (a) => {
    const t = a * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / k
    return [cx + Math.sign(c) * Math.pow(Math.abs(c), e) * (c > 0 ? front : back), y, Math.sign(s) * Math.pow(Math.abs(s), e) * half]
  }
  root.add(mesh(loft([ring(0, 0.34, 0.15, 0.17, 0.105, 2.8), ring(0.02, 0.34, 0.148, 0.168, 0.103, 2.8), ring(0.1, 0.34, 0.13, 0.15, 0.09, 2.4), ring(0.2, 0.36, 0.15, 0.17, 0.11), ring(0.3, 0.39, 0.21, 0.2, 0.155), ring(0.365, 0.41, 0.245, 0.215, 0.18), ring(0.39, 0.41, 0.252, 0.22, 0.186), ring(0.4, 0.41, 0.246, 0.214, 0.18)], 72, { flip: true, capEnd: true }), ware))
  const lidMat = plain('#d8cfbb', 0.22)
  root.add(mesh(loft([ring(0.402, 0.415, 0.248, 0.2, 0.186), ring(0.406, 0.415, 0.254, 0.205, 0.191), ring(0.42, 0.415, 0.254, 0.205, 0.191), ring(0.424, 0.415, 0.248, 0.2, 0.186)], 72, { flip: true, capStart: true, capEnd: true }), lidMat))
  root.add(mesh(loft([ring(0.426, 0.415, 0.25, 0.205, 0.188), ring(0.43, 0.415, 0.256, 0.21, 0.194), ring(0.442, 0.415, 0.254, 0.21, 0.193), ring(0.452, 0.415, 0.23, 0.19, 0.17), ring(0.455, 0.415, 0.14, 0.12, 0.1)], 72, { flip: true, capStart: true, capEnd: true }), lidMat, { name: 'lid' }))
  const tank = loft([oval(0.1, 0.42, 0, 0.085, 0.19, 9), oval(0.1, 0.44, 0, 0.09, 0.2, 9), oval(0.1, 0.74, 0, 0.096, 0.215, 9), oval(0.1, 0.752, 0, 0.094, 0.213, 9)], 72, { flip: true, capStart: true, capEnd: true })
  root.add(mesh(tank, ware))
  root.add(mesh(loft([oval(0.1, 0.754, 0, 0.1, 0.22, 9), oval(0.1, 0.758, 0, 0.104, 0.224, 9), oval(0.1, 0.776, 0, 0.104, 0.224, 9), oval(0.1, 0.785, 0, 0.097, 0.217, 9), oval(0.1, 0.787, 0, 0.08, 0.2, 9)], 72, { flip: true, capStart: true, capEnd: true }), ware))
  root.add(mesh(put(lathe(profile([[0, 0], [0.017, 0, 0.002], [0.016, 0.006, 0.003], [0, 0.008]]), 24), 0.1, 0.787, 0), chrome))
  root.add(mesh(merge(put(slab(0.06, 0.1, 0.12, 0.02, 3), 0.18, 0.37, 0)), ware))
  return { root, top: 0.787 }
}

/** Old column radiator on the right wall. */
export function radiator() {
  const root = new THREE.Group()
  root.position.set(ROOM.x1 - 0.085, 0, 0.2)
  const m = paint({ color: '#bfb08d', rough: 0.4, bump: 0.12, dirt: 0.9 })
  const parts: THREE.BufferGeometry[] = []
  const n = 9, pitch = 0.05
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * pitch
    for (const x of [-0.034, 0.034]) parts.push(put(new THREE.CapsuleGeometry(0.0145, 0.44, 6, 12), x, 0.36, z))
    parts.push(put(new THREE.CapsuleGeometry(0.021, 0.055, 6, 12), 0, 0.605, z, Math.PI / 2, Math.PI / 2, 0).rotateY(0), put(new THREE.CapsuleGeometry(0.021, 0.055, 6, 12), 0, 0.115, z, Math.PI / 2, Math.PI / 2, 0))
  }
  for (const y of [0.115, 0.605]) parts.push(put(new THREE.CylinderGeometry(0.016, 0.016, n * pitch + 0.02, 14), 0, y, 0, Math.PI / 2))
  for (const s of [-1, 1]) parts.push(put(slab(0.04, 0.09, 0.03, 0.006), 0, 0.045, s * (n / 2 - 1) * pitch))
  parts.push(tube([V(0, 0.115, -(n * pitch) / 2), V(0, 0.115, -(n * pitch) / 2 - 0.05), V(0.02, 0.06, -(n * pitch) / 2 - 0.06), V(0.02, 0, -(n * pitch) / 2 - 0.06)], 0.009, 24, 12))
  root.add(mesh(merge(...parts), m))
  root.add(mesh(put(lathe(profile([[0, 0], [0.017, 0, 0.003], [0.02, 0.03, 0.004], [0.016, 0.042, 0.004], [0, 0.044]]), 18), 0, 0.12, -(n * pitch) / 2 - 0.05), plain('#d6cfbf', 0.4)))
  return { root, top: 0.63, z: 0.2, half: (n * pitch) / 2 }
}
