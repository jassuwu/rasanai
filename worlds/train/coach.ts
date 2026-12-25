import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { kit, pulled, rounded, type Kit } from './kit.ts'
import { COACH, windows } from './plan.ts'

export type CoachKind = 'sleeper' | 'cold' | 'van'
/** Which window lets an arm out: no bars on the emergency exits. */
export const EXITS = [3, 14]

const C = COACH
/** Which doors stand open: `e` is the end of the carriage (-1, 1), `s` the side. People may only stand where one does. */
export const doorOpen = (kind: CoachKind, seed: number, e: number, s: number) =>
  kind === 'sleeper' ? !(seed === 1 && e === 1 && s === -1) : kind === 'van' ? e === -1 : e === s
const END = C.body / 2
const NAVY = '#ffffff'

/** Coach-local: x along the train, y above the rail, z across. The same on both sides. */
export function coach(kind: CoachKind, seed: number) {
  const k = kit()
  const r = random(`coach${kind}${seed}`)
  sides(k, kind)
  roof(k, kind, r)
  ends(k)
  under(k, r)
  inside(k, kind, r)
  k.both((s) => {
    if (kind === 'van') vanDoors(k, s)
    else openings(k, kind, s, r)
    for (const e of [-1, 1]) doorway(k, e * C.door, s, doorOpen(kind, seed, e, s), r)
  })
  return k.done()
}

function sides(k: Kit, kind: CoachKind) {
  const low = 0.98
  const shape = new THREE.Shape([new THREE.Vector2(-END, low), new THREE.Vector2(END, low), new THREE.Vector2(END, C.cant), new THREE.Vector2(-END, C.cant)])
  for (const e of [-1, 1]) {
    shape.holes.push(rounded(e * C.door - C.doorWide / 2, C.floor - 0.02, e * C.door + C.doorWide / 2, C.doorTop, 0.05))
    if (kind !== 'van') shape.holes.push(rounded(e * 8.55 - 0.2, 2.3, e * 8.55 + 0.2, 2.72, 0.04))
  }
  if (kind === 'sleeper') for (const x of windows) shape.holes.push(rounded(x - C.win / 2, C.winLow, x + C.win / 2, C.winHigh, 0.05))
  if (kind === 'cold') for (let b = 0; b < C.bays; b++) shape.holes.push(rounded((b - 4) * C.bay - 0.62, 2.0, (b - 4) * C.bay + 0.62, 2.72, 0.09))
  if (kind === 'van') {
    for (const x of [-4.6, 4.6]) shape.holes.push(rounded(x - 0.95, C.floor - 0.02, x + 0.95, 3.15, 0.05))
    for (const x of [-0.445, 0.445, -1.335, 1.335]) shape.holes.push(rounded(x - C.win / 2, C.winLow, x + C.win / 2, C.winHigh, 0.05))
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 3 })
  k.both((s) => {
    k.add('paint', g, NAVY, { at: [0, 0, s > 0 ? C.half - 0.058 : -C.half + 0.058], turn: [0, s > 0 ? 0 : Math.PI, 0] })
    // Belt rails, the gutter, and the lip the side stands on.
    for (const [y, h, d] of [[1.9, 0.045, 0.018], [2.86, 0.04, 0.018], [1.0, 0.09, 0.022]] as const) {
      for (const [a, b] of [[-END, -C.door - 0.47], [-C.door + 0.47, C.door - 0.47], [C.door + 0.47, END]]) k.box('paint', b - a, h, d, (a + b) / 2, y, s * (C.half + d / 2), NAVY)
    }
    k.box('paint', C.body, 0.05, 0.05, 0, C.cant + 0.02, s * (C.half + 0.012), NAVY, { tag: 1 })
  })
}

function roof(k: Kit, kind: CoachKind, r: ReturnType<typeof random>) {
  const profile: [number, number][] = []
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI
    // Flat in the middle, tight at the shoulders, like the real one.
    const c = Math.cos(a), s = Math.sin(a)
    profile.push([Math.sign(c) * Math.pow(Math.abs(c), 0.72) * C.half, C.cant + Math.pow(s, 0.62) * (C.roof - C.cant)])
  }
  k.add('paint', smoothed(pulled(profile, -END, END, false)), NAVY, { tag: 1 })
  for (let i = 0; i < 9; i++) k.box('paint', 0.03, 0.012, 2.3, (i - 4) * 2.3, C.roof - 0.012, 0, NAVY, { tag: 1 })
  if (kind === 'cold') for (const e of [-1, 1]) k.box('paint', 2.3, 0.26, 2.0, e * 8.6, C.roof + 0.03, 0, '#cfcfcf', { tag: 1 })
  else {
    const cap = new THREE.CylinderGeometry(0.16, 0.2, 0.13, 10)
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) if (r.chance(0.94)) k.add('paint', cap, '#bdb8ad', { at: [(i - 4.5) * 1.9 + s * 0.3, C.roof + 0.005, s * 0.62], tag: 1 })
  }
}

function smoothed(g: THREE.BufferGeometry) {
  // The roof turns, it does not fold.
  const p = g.attributes.position, n = g.attributes.normal
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / C.half, y = (p.getY(i) - C.cant) / (C.roof - C.cant)
    const v = new THREE.Vector3(0, Math.pow(Math.max(0.02, y), 1.6) * 1.15 + 0.03, Math.sign(z) * Math.pow(Math.abs(z), 2.2)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

function ends(k: Kit) {
  for (const e of [-1, 1]) {
    k.box('paint', 0.05, C.cant - 0.98, C.half * 2 - 0.02, e * (END - 0.03), (C.cant + 0.98) / 2, 0, NAVY, { tag: 2 })
    // the round top of the end wall
    const arc = new THREE.Shape()
    arc.moveTo(-C.half, C.cant)
    for (let i = 0; i <= 14; i++) { const a = Math.PI - (i / 14) * Math.PI; const c = Math.cos(a), s = Math.sin(a); arc.lineTo(Math.sign(c) * Math.pow(Math.abs(c), 0.72) * C.half, C.cant + Math.pow(Math.max(0, s), 0.62) * (C.roof - C.cant)) }
    k.add('paint', new THREE.ShapeGeometry(arc), NAVY, { at: [e * END, 0, 0], turn: [0, (e * Math.PI) / 2, 0], tag: 2 })
    // bellows between carriages
    for (let i = 0; i < 4; i++) k.box('metal', 0.075, 2.15 - (i % 2) * 0.1, 1.1 - (i % 2) * 0.1, e * (END + 0.06 + i * 0.105), 2.32, 0, '#141210')
    k.box('metal', 0.45, 0.2, 0.3, e * (END + 0.2), 1.02, 0, '#1c1916')
    for (const s of [-1, 1]) {
      k.add('metal', new THREE.CylinderGeometry(0.09, 0.11, 0.42, 10), '#26211d', { at: [e * (END + 0.2), 1.09, s * 0.98], turn: [0, 0, Math.PI / 2] })
      k.add('metal', new THREE.CylinderGeometry(0.23, 0.23, 0.035, 14), '#37302a', { at: [e * (END + 0.42), 1.09, s * 0.98], turn: [0, 0, Math.PI / 2] })
    }
    for (let i = 0; i < 6; i++) k.rod('metal', [e * (END + 0.06), 1.35 + i * 0.36, 1.12], [e * (END + 0.06), 1.35 + i * 0.36, 1.45], 0.011, '#2d2a27', 5)
  }
}

function under(k: Kit, r: ReturnType<typeof random>) {
  const dark = '#231d18', rust = '#3a281b'
  k.both((s) => k.box('metal', C.body - 0.3, 0.2, 0.09, 0, 0.93, s * 1.36, dark))
  k.box('metal', C.body - 0.6, 0.06, 2.6, 0, 1.0, 0, '#15110e')
  const wheel = new THREE.CylinderGeometry(0.457, 0.457, 0.13, 22).rotateX(Math.PI / 2)
  const hub = new THREE.CylinderGeometry(0.12, 0.16, 0.2, 12).rotateX(Math.PI / 2)
  for (const e of [-1, 1]) {
    const bx = e * 7.32
    for (const a of [-1.448, 1.448]) {
      k.both((s) => {
        k.add('metal', wheel, '#4a4038', { at: [bx + a, 0.457, s * 0.84] })
        k.add('metal', new THREE.TorusGeometry(0.45, 0.025, 5, 22), '#8d8378', { at: [bx + a, 0.457, s * 0.905] })
        k.add('metal', hub, rust, { at: [bx + a, 0.457, s * 1.06] })
        k.box('metal', 0.3, 0.26, 0.18, bx + a, 0.47, s * 1.17, dark)
        for (const o of [-0.29, 0.29]) k.add('metal', new THREE.CylinderGeometry(0.085, 0.085, 0.3, 9), rust, { at: [bx + a + o, 0.6, s * 1.17] })
      })
      k.rod('metal', [bx + a, 0.457, -0.84], [bx + a, 0.457, 0.84], 0.09, '#3b332c', 8)
    }
    k.both((s) => {
      k.box('metal', 3.55, 0.17, 0.12, bx, 0.79, s * 1.17, dark)
      k.box('metal', 1.1, 0.24, 0.13, bx, 0.62, s * 1.17, dark)
      for (const o of [-0.26, 0.26]) k.add('metal', new THREE.CylinderGeometry(0.12, 0.12, 0.34, 10), rust, { at: [bx + o, 0.5, s * 1.2] })
      k.rod('metal', [bx + 0.7, 0.86, s * 1.24], [bx + 0.98, 0.45, s * 1.24], 0.035, '#57483a', 7)
    })
    k.box('metal', 2.0, 0.2, 2.0, bx, 0.68, 0, '#15110e')
  }
  // What hangs between: batteries, tanks, pipes, all of it furred with brown dust.
  k.both((s) => {
    k.box('metal', 1.7, 0.56, 0.62, s * 2.6, 0.62, s * 1.08, '#2b231c')
    for (let i = 0; i < 4; i++) k.box('metal', 0.02, 0.5, 0.012, s * 2.6 - 0.62 + i * 0.42, 0.62, s * 1.396, '#1a1512')
    k.add('metal', new THREE.CylinderGeometry(0.29, 0.29, 2.1, 16).rotateZ(Math.PI / 2), '#33291f', { at: [-s * 1.7, 0.6, s * 1.0] })
    k.box('metal', 0.9, 0.42, 0.5, -s * 3.9, 0.68, s * 1.12, '#241d17')
    k.box('metal', 0.55, 0.34, 0.4, s * 4.4, 0.74, s * 1.16, '#2f261d')
    k.rod('metal', [-5.2, 0.86, s * 1.27], [5.2, 0.86, s * 1.27], 0.022, '#4b3d30', 6)
    k.rod('metal', [-5.2, 0.8, s * 1.3], [4.1, 0.8, s * 1.3], 0.014, '#3f3429', 5)
  })
  void r
}

function openings(k: Kit, kind: CoachKind, s: 1 | -1, r: ReturnType<typeof random>) {
  const z = s * (C.half - 0.03)
  const steel = '#8e8b84'
  for (const e of [-1, 1]) k.box('glass', 0.42, 0.44, 0.008, e * 8.55, 2.51, z - s * 0.02, '#b9c2bd', { tag: 1 })
  if (kind === 'cold') {
    for (let b = 0; b < C.bays; b++) {
      const x = (b - 4) * C.bay
      k.box('glass', 1.26, 0.74, 0.01, x, 2.36, z, '#3a3322', { tag: 2 })
      frame(k, x, 1.24, 0.72, 2.36, s * (C.half + 0.004), 0.022, '#25282b')
    }
    return
  }
  windows.forEach((x, i) => {
    const out = EXITS.includes(i)
    frame(k, x, C.win, C.winHigh - C.winLow, (C.winLow + C.winHigh) / 2, s * (C.half + 0.004), 0.018, out ? '#8f2f20' : steel)
    if (!out) for (let b = 1; b < 7; b++) k.rod('metal', [x - C.win / 2, C.winLow + b * 0.1, s * (C.half - 0.012)], [x + C.win / 2, C.winLow + b * 0.1, s * (C.half - 0.012)], 0.0065, '#a29c90', 5)
    const roll = r()
    if (out) return
    if (roll < 0.17) {
      // the steel louvre, dropped all the way or left halfway
      const h = r.chance(0.5) ? 0.68 : r.range(0.2, 0.45)
      const n = Math.round(h / 0.04)
      for (let j = 0; j < n; j++) k.box('metal', C.win - 0.03, 0.036, 0.006, x, C.winHigh - 0.025 - j * 0.04, z - s * 0.03, '#7c8f92', { turn: [s * 0.6, 0, 0] })
    } else if (roll < 0.36) {
      const h = r.chance(0.55) ? 0.68 : 0.34
      k.box('glass', C.win - 0.02, h, 0.006, x, C.winHigh - h / 2, z - s * 0.02, '#9fae9f')
      k.box('metal', C.win - 0.02, 0.028, 0.014, x, C.winHigh - h, z - s * 0.02, steel)
    }
  })
}

function frame(k: Kit, x: number, w: number, h: number, y: number, z: number, t: number, color: string) {
  k.box('metal', w + t * 2, t, 0.016, x, y - h / 2 - t / 2, z, color)
  k.box('metal', w + t * 2, t, 0.016, x, y + h / 2 + t / 2, z, color)
  k.box('metal', t, h, 0.016, x - w / 2 - t / 2, y, z, color)
  k.box('metal', t, h, 0.016, x + w / 2 + t / 2, y, z, color)
}

function vanDoors(k: Kit, s: 1 | -1) {
  for (const x of [-4.6, 4.6]) {
    k.box('paint', 1.94, 1.9, 0.03, x + 0.03, 2.2, s * (C.half - 0.075), NAVY)
    for (let i = 0; i < 6; i++) k.box('paint', 1.9, 0.03, 0.02, x, 1.42 + i * 0.31, s * (C.half - 0.05), NAVY)
    k.box('metal', 0.05, 0.24, 0.03, x + 0.8, 2.1, s * (C.half - 0.03), '#a59c8e')
  }
  for (const x of [-0.445, 0.445, -1.335, 1.335]) for (let b = 1; b < 7; b++) k.rod('metal', [x - C.win / 2, C.winLow + b * 0.1, s * (C.half - 0.012)], [x + C.win / 2, C.winLow + b * 0.1, s * (C.half - 0.012)], 0.0065, '#a29c90', 5)
}

function doorway(k: Kit, x: number, s: 1 | -1, open: boolean, r: ReturnType<typeof random>) {
  const w = C.doorWide, h = C.doorTop - C.floor
  const y = C.floor + h / 2
  if (open) k.box('inside', 0.035, h - 0.06, w - 0.04, x - (w / 2 - 0.03) * Math.sign(x), y, s * (C.half - 0.07 - w / 2), '#8f9c94')
  else {
    k.box('paint', w - 0.03, h - 0.03, 0.035, x, y, s * (C.half - 0.05), NAVY)
    k.box('glass', 0.3, 0.44, 0.01, x, C.floor + 1.35, s * (C.half - 0.028), '#8d9a92')
    k.box('metal', 0.03, 0.13, 0.05, x + 0.3, C.floor + 1, s * (C.half - 0.01), '#b3aa9a')
  }
  // Grab rails, polished by every hand that ever swung aboard.
  for (const e of [-1, 1]) {
    const hx = x + e * (w / 2 + 0.065), z = s * (C.half + 0.055)
    k.rod('bright', [hx, C.floor + 0.32, z], [hx, C.floor + 1.3, z], 0.014, '#d8cfbf', 7)
    for (const o of [0.32, 1.3]) k.rod('bright', [hx, C.floor + o, z], [hx, C.floor + o, s * (C.half - 0.02)], 0.012, '#d8cfbf', 6)
  }
  for (let i = 0; i < 4; i++) {
    const sy = 0.98 - i * 0.24
    k.box('metal', 0.56, 0.022, 0.2, x, sy, s * (1.5 + i * 0.012), '#5a5046')
    for (const e of [-1, 1]) if (i < 3) k.box('metal', 0.03, 0.26, 0.03, x + e * 0.29, sy - 0.12, s * (1.46 + i * 0.012), '#2f2720')
  }
  k.box('metal', w + 0.02, 0.02, 0.1, x, C.floor + 0.005, s * (C.half - 0.05), '#9a917f')
  void r
}

function inside(k: Kit, kind: CoachKind, r: ReturnType<typeof random>) {
  const wall = kind === 'cold' ? '#c9c2ad' : r.pick(['#b9c0a6', '#c3b99c', '#a9b8b4'])
  const rexine = kind === 'cold' ? '#7c2f2a' : r.pick(['#23487a', '#2a5b52', '#23487a'])
  const L = C.body - 0.12
  k.box('inside', L, 0.03, C.half * 2 - 0.14, 0, C.floor - 0.02, 0, '#5b4a3a')
  // ceiling, a shallow arch
  k.add('inside', pulled([[-1.55, 3.25], [-0.9, 3.56], [0, 3.62], [0.9, 3.56], [1.55, 3.25]], -L / 2, L / 2, false).scale(1, 1, -1), '#cfcab4')
  for (const e of [-1, 1]) for (const w of [8.1, 9.12]) k.both((s) => k.box('inside', 0.035, 2.25, 1.05, e * w, 2.4, s * 1.02, wall))
  if (kind === 'van') { for (const x of [-7, -2.2, 2.2]) k.box('inside', 0.04, 2.3, 3.1, x, 2.42, 0, '#8b7a5e'); for (let i = 0; i < 16; i++) k.box('inside', r.range(0.4, 0.9), r.range(0.3, 0.8), r.range(0.4, 0.8), r.range(3, 7), C.floor + r.range(0.2, 0.9), r.range(-1, 1), r.pick(['#8f7a52', '#6d5a3d', '#a08a5e', '#4d5a48'])) }
  else for (let b = 0; b <= C.bays; b++) {
    const x = (b - C.bays / 2) * C.bay
    // the partition, its berths, and the chains that hold them
    k.box('inside', 0.03, 2.2, 1.92, x, 2.38, -0.6, wall)
    k.box('inside', 0.03, 2.2, 0.62, x, 2.38, 1.27, wall)
    for (const e of [-1, 1]) {
      if ((b === 0 && e < 0) || (b === C.bays && e > 0)) continue
      k.box('inside', 0.56, 0.1, 1.84, x + e * 0.3, C.floor + 0.43, -0.6, rexine)
      k.box('inside', 0.07, 0.52, 1.84, x + e * 0.07, C.floor + 0.85, -0.6, rexine, { turn: [0, 0, -e * 0.09] })
      k.box('inside', 0.56, 0.07, 1.84, x + e * 0.3, C.floor + 1.72, -0.6, rexine)
      k.rod('bright', [x + e * 0.56, C.floor + 1.7, 0.33], [x + e * 0.56, 3.45, 0.33], 0.011, '#b9b2a4', 5)
      // things people carry
      if (r.chance(0.7)) k.box('inside', r.range(0.34, 0.5), r.range(0.24, 0.36), r.range(0.4, 0.7), x + e * 0.3, C.floor + 1.92, r.range(-1.1, 0), r.pick(['#5c2b2b', '#2c3e33', '#6f5a35', '#30303a', '#7d4a22', '#3d5a6b']))
    }
    if (b < C.bays) {
      k.box('inside', C.bay - 0.1, 0.09, 0.6, x + C.bay / 2, C.floor + 0.43, 1.25, rexine)
      k.box('inside', C.bay - 0.1, 0.07, 0.6, x + C.bay / 2, C.floor + 1.55, 1.25, rexine)
      k.box('lamp', 0.62, 0.035, 0.05, x + C.bay / 2, 3.52, b % 2 ? -0.5 : 0.35, '#fff3d6')
      if (kind !== 'cold') for (const z of [-0.95, 0.1]) {
        k.add('metal', new THREE.TorusGeometry(0.2, 0.008, 4, 14).rotateX(Math.PI / 2), '#59564e', { at: [x + C.bay / 2 + 0.25, 3.32, z] })
        k.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), '#3b3934', { at: [x + C.bay / 2 + 0.25, 3.38, z] })
        for (let i = 0; i < 3; i++) k.box('metal', 0.36, 0.006, 0.07, x + C.bay / 2 + 0.25, 3.32, z, '#6b675d', { turn: [0.3, (i * Math.PI) / 3, 0] })
      }
      if (kind !== 'cold' && r.chance(0.3)) k.box('inside', 0.5, 0.34, 0.012, x + C.bay / 2 + r.range(-0.4, 0.4), 2.6, r.range(0.4, 0.9), r.pick(['#a8352a', '#c98f2f', '#3f7a6a', '#d8cfb8', '#6a3a72']))
    }
  }
  for (const e of [-1, 1]) k.box('lamp', 0.5, 0.035, 0.05, e * C.door, 3.5, 0, '#fff3d6')
}
