import * as THREE from 'three/webgpu'
import { kit, rounded, type Kit } from './kit.ts'
import { CAB, LOCO } from './plan.ts'

/** A broad-gauge electric, two flat-faced cabs. The nose is at x = 0 and it faces +x. */
export function loco() {
  const k = kit()
  const L = LOCO - 0.6, H = 1.655, W = '#ffffff'
  const back = -L
  const side = new THREE.Shape([
    [-0.05, 0.95], [0, 1.15], [0, 2.32], [-0.5, 3.42], [-0.95, 3.72], [-1.6, 3.8],
    [back + 1.6, 3.8], [back + 0.95, 3.72], [back + 0.5, 3.42], [back, 2.32], [back, 1.15], [back + 0.05, 0.95],
  ].map(([x, y]) => new THREE.Vector2(x, y)))
  // The front cab is a room, not a picture of one: the shell is hollow there and two thin sides close it again.
  const room = { x0: -3.34, x1: -0.86, y0: 1.5, y1: 3.44 }
  side.holes.push(rounded(room.x0 + 0.1, room.y0, room.x1 + 0.1, room.y1, 0.05))
  const g = new THREE.ExtrudeGeometry(side, { depth: H * 2 - 0.2, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 4 })
  g.translate(-0.1, 0, -H + 0.1)
  k.add('paint', g, W)
  const dark = '#100e0d'
  for (const e of [0, 1]) {
    const flip = (x: number) => (e ? back - 0.2 - x : x)
    const s = e ? -1 : 1
    // windscreens, set in rubber
    for (const z of [-0.72, 0.72]) {
      const pane = new THREE.ExtrudeGeometry(rounded(-0.6, -0.44, 0.6, 0.44, 0.09, new THREE.Shape()) as THREE.Shape, { depth: 0.03, bevelEnabled: false }).rotateX(-0.427)
      k.add('glass', pane, '#12161a', { at: [flip(-0.17), 2.86, z], turn: [0, (s * Math.PI) / 2, 0], tag: 3 })
    }
    k.box('metal', 0.09, 0.42, 1.9, flip(-0.02), 0.62, 0, '#c9b13a')
    for (let i = -5; i <= 5; i++) k.box('metal', 0.1, 0.42, 0.05, flip(-0.016), 0.62, i * 0.17, '#17130f', { turn: [0.5, 0, 0] })
    for (const z of [-0.98, 0.98]) {
      k.add('metal', new THREE.CylinderGeometry(0.1, 0.13, 0.5, 12), '#2a2521', { at: [flip(0.28), 1.09, z], turn: [0, 0, Math.PI / 2] })
      k.add('metal', new THREE.CylinderGeometry(0.24, 0.24, 0.04, 18), '#463d35', { at: [flip(0.54), 1.09, z], turn: [0, 0, Math.PI / 2] })
      k.add(e ? 'metal' : 'marker', new THREE.CylinderGeometry(0.075, 0.075, 0.05, 14), '#ffb070', { at: [flip(0.12), 1.62, z], turn: [0, 0, Math.PI / 2] })
      k.rod('bright', [flip(0.16), 1.5, z * 1.22], [flip(0.16), 2.2, z * 1.22], 0.016, '#cfc6b4', 7)
    }
    k.box('metal', 0.12, 0.3, 0.72, flip(0.1), 2.06, 0, '#2a2521')
    for (const z of [-0.17, 0.17]) k.add(e ? 'metal' : 'head', new THREE.CylinderGeometry(0.115, 0.115, 0.04, 20), '#fff2cf', { at: [flip(0.175), 2.06, z], turn: [0, 0, Math.PI / 2] })
    k.box('metal', 0.5, 0.25, 0.34, flip(0.25), 1.02, 0, '#1b1714')
  }
  k.both((s) => {
    const z = s * (H + 0.01)
    cab(k, s, H, room)
    // the rear cab, shut
    for (const x of [back + 1.95]) {
      k.box('paint', 0.72, 1.95, 0.02, x, 2.2, z, W)
      k.box('glass', 0.46, 0.5, 0.012, x, 2.86, z + s * 0.012, '#12161a', { tag: 3 })
      for (const e of [-1, 1]) k.rod('bright', [x + e * 0.44, 1.35, z + s * 0.05], [x + e * 0.44, 2.5, z + s * 0.05], 0.015, '#cfc6b4', 7)
      for (let i = 0; i < 4; i++) k.box('metal', 0.5, 0.025, 0.16, x, 1.0 - i * 0.24, s * 1.5, '#4b4138')
    }
    k.box('glass', 0.62, 0.56, 0.012, back + 1.05, 2.84, z, '#12161a', { tag: 3 })
    // louvres the length of the machine room
    for (let i = 0; i < 9; i++) {
      const x = -4.2 - i * 1.28
      k.box('metal', 1.04, 0.86, 0.014, x, 2.76, z, '#26211d')
      for (let j = 0; j < 9; j++) k.box('metal', 1.0, 0.07, 0.012, x, 2.4 + j * 0.092, z + s * 0.012, '#4a423a', { turn: [s * 0.55, 0, 0] })
    }
    k.box('paint', L - 5.2, 0.035, 0.02, back / 2 - 0.1, 2.2, z, W)
    k.box('metal', L - 0.6, 0.16, 0.1, back / 2 - 0.1, 0.96, s * 1.42, '#1f1a16')
    k.box('metal', 3.4, 0.56, 0.6, back / 2, 0.62, s * 1.12, '#241d17')
  })
  // two three-axle trucks
  const wheel = new THREE.CylinderGeometry(0.545, 0.545, 0.13, 26).rotateX(Math.PI / 2)
  for (const c of [-4.4, back + 4.2]) {
    for (const a of [-1.85, 0, 1.85]) k.both((s) => {
      k.add('metal', wheel, '#453b33', { at: [c + a, 0.545, s * 0.84] })
      k.add('metal', new THREE.TorusGeometry(0.535, 0.026, 5, 26), '#968b7e', { at: [c + a, 0.545, s * 0.905] })
      k.box('metal', 0.36, 0.32, 0.2, c + a, 0.55, s * 1.2, '#2b241e')
      k.add('metal', new THREE.CylinderGeometry(0.1, 0.1, 0.3, 9), '#3c2a1c', { at: [c + a + 0.42, 0.68, s * 1.2] })
    })
    k.both((s) => { k.box('metal', 4.9, 0.2, 0.14, c, 0.84, s * 1.2, dark); k.box('metal', 0.5, 0.2, 0.25, c + 2.3, 0.7, s * 1.22, '#6b5f52') })
  }
  // roof: resistors, insulators, the bow that reaches for the wire
  k.box('metal', 6, 0.34, 1.7, back / 2 + 1, 3.95, 0, '#3a332c')
  for (let i = 0; i < 8; i++) k.box('metal', 0.05, 0.4, 1.76, back / 2 - 1.6 + i * 0.72, 3.95, 0, '#26211d')
  const bow = (x: number, up: boolean) => {
    for (const z of [-0.55, 0.55]) for (const o of [-0.5, 0.5]) k.add('metal', new THREE.CylinderGeometry(0.07, 0.09, 0.3, 9), '#5b2a1c', { at: [x + o, 3.98, z] })
    k.box('metal', 1.3, 0.06, 1.3, x, 4.15, 0, '#3a332c')
    const elbow: [number, number] = up ? [x - 1.05, 4.86] : [x - 1.3, 4.25]
    const top: [number, number] = up ? [x + 0.1, 5.5] : [x + 0.2, 4.33]
    for (const z of [-0.36, 0.36]) {
      k.rod('metal', [x + 0.45, 4.17, z], [elbow[0], elbow[1], z * 0.7], 0.026, '#7d2a1e', 6)
      k.rod('metal', [elbow[0], elbow[1], z * 0.7], [top[0], top[1], z * 1.2], 0.02, '#7d2a1e', 6)
    }
    for (const o of [-0.14, 0.14]) k.rod('metal', [top[0] + o, top[1] + 0.02, -0.75], [top[0] + o, top[1] + 0.02, 0.75], 0.022, '#6a6a6a', 6)
    k.rod('metal', [top[0], top[1] + 0.02, 0.75], [top[0], top[1] - 0.18, 0.95], 0.016, '#6a6a6a', 6)
    k.rod('metal', [top[0], top[1] + 0.02, -0.75], [top[0], top[1] - 0.18, -0.95], 0.016, '#6a6a6a', 6)
  }
  bow(-3.6, false)
  bow(back + 3.2, true)
  return k.done()
}

/** The driver's own room. The near window is open, and that is where he leans. */
function cab(k: Kit, s: 1 | -1, H: number, room: { x0: number; x1: number; y0: number; y1: number }) {
  const { x, low, high, wide } = CAB
  const rubber = '#17130f', steel = '#8d8478', cream = '#a7ab92', green = '#64745f'
  const front = { x0: -1.5, x1: -0.98, y0: low + 0.03, y1: high - 0.05 }
  const skin = new THREE.Shape([[room.x0 - 0.1, room.y0 - 0.12], [room.x1 + 0.07, room.y0 - 0.12], [room.x1 + 0.07, room.y1 + 0.06], [room.x0 - 0.1, room.y1 + 0.06]].map(([a, b]) => new THREE.Vector2(a, b)))
  skin.holes.push(rounded(x - wide / 2, low, x + wide / 2, high, 0.06), rounded(front.x0, front.y0, front.x1, front.y1, 0.06))
  k.add('paint', new THREE.ExtrudeGeometry(skin, { depth: 0.03, bevelEnabled: false }), '#ffffff', { at: [0, 0, s > 0 ? H - 0.008 : -H - 0.022] })
  const z = s * (H + 0.022)
  // Rubber round both openings, a gutter over them, and a sill as deep as a forearm, worn bright where arms have lain.
  const rim = (x0: number, x1: number, y0: number, y1: number, t: number) => {
    for (const y of [y0 - t / 2 + 0.008, y1 + t / 2 - 0.008]) k.box('metal', x1 - x0 + t * 2, t, 0.05, (x0 + x1) / 2, y, z, rubber)
    for (const e of [x0 - t / 2 + 0.008, x1 + t / 2 - 0.008]) k.box('metal', t, y1 - y0, 0.05, e, (y0 + y1) / 2, z, rubber)
  }
  rim(x - wide / 2, x + wide / 2, low, high, 0.042); rim(front.x0, front.x1, front.y0, front.y1, 0.034)
  k.box('metal', wide + 0.16, 0.035, 0.15, x, low - 0.008, s * (H + 0.045), '#5c5146')
  k.box('bright', wide + 0.16, 0.012, 0.012, x, low + 0.012, s * (H + 0.12), '#d8cfbf')
  k.box('metal', wide + 0.95, 0.022, 0.07, x + 0.36, high + 0.075, s * (H + 0.04), '#3a1a12')
  k.box('glass', front.x1 - front.x0, front.y1 - front.y0, 0.008, (front.x0 + front.x1) / 2, (front.y0 + front.y1) / 2, s * (H + 0.004), '#6f7a72', { tag: 1 })
  // The sliding pane, pushed back as far as it goes.
  k.box('glass', 0.15, high - low, 0.008, x - wide / 2 + 0.07, (high + low) / 2, s * (H - 0.02), '#8a968c', { tag: 1 })
  k.box('metal', 0.022, high - low, 0.02, x - wide / 2 + 0.155, (high + low) / 2, s * (H - 0.02), steel)
  // The door he climbed in by, and what he climbed.
  for (const e of [-1, 1]) {
    k.box('metal', 0.014, 1.12, 0.008, x + e * 0.44, 1.96, z - s * 0.012, rubber)
    k.rod('bright', [x + e * 0.52, 1.35, s * (H + 0.075)], [x + e * 0.52, 2.5, s * (H + 0.075)], 0.015, '#cfc6b4', 7)
    for (const y of [1.35, 2.5]) k.rod('bright', [x + e * 0.52, y, s * (H + 0.075)], [x + e * 0.52, y, s * H], 0.012, '#cfc6b4', 6)
  }
  k.box('metal', 0.06, 0.03, 0.03, x + 0.32, 2.28, s * (H + 0.035), steel)
  for (let i = 0; i < 4; i++) k.box('metal', 0.5, 0.025, 0.16, x, 1.0 - i * 0.24, s * 1.5, '#4b4138')
  if (s < 0) return
  const L = room.x1 - room.x0, mid = (room.x0 + room.x1) / 2
  const inner = H * 2 - 0.1
  k.box('inside', L, 0.03, inner, mid, room.y0 + 0.06, 0, '#4a3f33')
  k.box('inside', L, 0.03, inner, mid, room.y1 - 0.1, 0, '#c2c0a6')
  k.box('inside', 0.03, room.y1 - room.y0, inner, room.x0 + 0.13, (room.y0 + room.y1) / 2, 0, cream)
  k.box('inside', 0.03, room.y1 - room.y0, inner, room.x1 - 0.1, (room.y0 + room.y1) / 2, 0, cream)
  // The way back to the machine room, and a bag on its hook.
  k.box('inside', 0.02, 1.72, 0.62, room.x0 + 0.155, 2.42, -0.25, green)
  k.box('metal', 0.03, 0.05, 0.12, room.x0 + 0.18, 2.4, 0.0, steel)
  k.box('inside', 0.12, 0.34, 0.3, room.x0 + 0.23, 2.52, 0.72, '#7a4a24')
  k.box('inside', 0.03, 0.3, 0.03, room.x0 + 0.2, 2.82, 0.72, '#3c2614')
  // His desk: gauges, the brake, the long brass handle.
  k.box('inside', 0.4, 0.7, 2.5, room.x1 - 0.3, 1.92, 0, green)
  k.box('inside', 0.34, 0.04, 2.5, room.x1 - 0.32, 2.3, 0, '#39463a', { turn: [0, 0, 0.22] })
  for (const dz of [0.55, 0.78, 1.01]) {
    k.add('metal', new THREE.CylinderGeometry(0.085, 0.085, 0.05, 16), rubber, { at: [room.x1 - 0.2, 2.47, dz], turn: [0, 0, Math.PI / 2] })
    k.add('inside', new THREE.CylinderGeometry(0.07, 0.07, 0.056, 16), '#d9d2b4', { at: [room.x1 - 0.202, 2.47, dz], turn: [0, 0, Math.PI / 2] })
  }
  k.rod('bright', [room.x1 - 0.4, 2.28, 1.2], [room.x1 - 0.46, 2.52, 1.2], 0.014, '#caa24e', 7)
  k.add('metal', new THREE.SphereGeometry(0.03, 10, 8), '#7a1e14', { at: [room.x1 - 0.46, 2.54, 1.2] })
  k.box('lamp', 0.36, 0.03, 0.07, x - 0.1, room.y1 - 0.13, 1.47, '#fff3d6')
  // Marigolds, from whoever saw them off this morning.
  for (let i = 0; i <= 13; i++) {
    const a = i / 13, w = front.x1 - front.x0 + 0.1
    k.add('inside', new THREE.IcosahedronGeometry(0.024, 0), i % 3 ? '#ff8a12' : '#ffc21e', { at: [front.x0 - 0.05 + a * w, front.y1 + 0.03 - Math.sin(a * Math.PI) * 0.13, H - 0.05], turn: [i, i * 2, 0] })
  }
}
