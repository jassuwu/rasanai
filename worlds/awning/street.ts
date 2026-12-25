import * as THREE from 'three/webgpu'
import { sin, vec3 } from './tsl'
import { model, part, surface } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { alike, bar, block, boxUV, Kit, tube, wall } from './kit'
import { glow, plaster, printed, sheet, signboard, weathered, windowLight } from './paint'
import { lamps, P } from './place'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

interface House {
  /** Where its left corner stands, and which way it faces (0 looks at you, +90 looks right). */
  x: number; z: number; turn: number
  w: number; h: number; floors: number; bays: number
  skin: THREE.Material; trim: THREE.Material; shutter: THREE.Material
  /** Openings on the ground floor: [x, width, height, y, 1 if somebody else furnishes it]. */
  ground?: number[][]
  lit: number; seed: number; balcony?: boolean; pipe?: number; dark?: boolean
}

export async function street(st: Stage) {
  const group = new THREE.Group()
  const [ochre, rose, white, grey, pale, stone, wood, green, blue, rust, pane, iron] = await Promise.all([
    plaster('yellow_plaster', '#bdb19e', 0.5), plaster('red_plaster_weathered', '#a8a6a6', 0.5), plaster('white_rough_plaster', '#b9ad9b', 0.6), plaster('grey_plaster', '#a39c92', 0.7),
    plaster('white_rough_plaster', '#8fa39a', 0.5), plaster('grey_plaster', '#77726c', 0.8),
    surface('green_rough_planks', { repeat: 0.7, tint: '#b08a72' }).then((m) => weathered(m, { grime: 0.3 })),
    surface('green_rough_planks', { repeat: 0.6 }).then((m) => weathered(m, { grime: 0.3 })),
    surface('green_rough_planks', { repeat: 0.6, tint: '#8fa6c8' }).then((m) => weathered(m, { grime: 0.3 })),
    surface('rusty_metal_02', { repeat: 1, tint: '#7a6a60' }).then((m) => weathered(m, { grime: 0.3 })),
    Promise.resolve(weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#07090b', roughness: 0.08, metalness: 0, specularIntensity: 1 }), { grime: 0, soak: 0 })),
    Promise.resolve(weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#23211f', roughness: 0.55, metalness: 0.6 }), { grime: 0.2 })),
  ])
  pane.name = 'glass'; iron.name = 'iron'
  const paintG = weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#2f4a3d', roughness: 0.6 }), { grime: 0.5 })
  const paintB = weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#39505c', roughness: 0.6 }), { grime: 0.5 })
  const paintR = weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#5c3a2c', roughness: 0.6 }), { grime: 0.5 })
  const paintW = weathered(new THREE.MeshPhysicalNodeMaterial({ color: '#a79f90', roughness: 0.6 }), { grime: 0.6 })
  const homes = [0, 1, 2, 3, 4, 5].map((i) => glow(windowLight(i), 2.1))
  const kit = new Kit()

  // Slats are instanced by merging once and reusing: one leaf of a shutter, both hands.
  const leaf = (w: number, h: number) => {
    const list: THREE.BufferGeometry[] = []
    const add = (g: THREE.BufferGeometry, x: number, y: number, z = 0, rx = 0) => { g.applyMatrix4(new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z)); list.push(g) }
    const b = 0.055
    add(block(b, h, 0.035, 0.004), -w / 2 + b / 2, h / 2); add(block(b, h, 0.035, 0.004), w / 2 - b / 2, h / 2)
    add(block(w - 2 * b, b * 1.3, 0.034, 0.004), 0, b * 0.65); add(block(w - 2 * b, b * 1.3, 0.034, 0.004), 0, h - b * 0.65); add(block(w - 2 * b, b, 0.034, 0.004), 0, h * 0.5)
    for (let y = b * 1.6; y < h - b * 1.6; y += 0.052) if (Math.abs(y - h * 0.5) > 0.04) add(boxUV(new THREE.BoxGeometry(w - 2 * b, 0.05, 0.007)), 0, y, 0, 0.7)
    return list
  }

  function house(o: House) {
    const r = random('house' + o.seed)
    const base = new THREE.Matrix4().makeRotationY((o.turn * Math.PI) / 180).setPosition(o.x, 0, o.z)
    kit.frame.copy(base)
    const gh = 3.25
    const fh = (o.h - gh - 0.5) / Math.max(1, o.floors)
    const holes: number[][] = []
    const wins: { x: number; y: number; w: number; h: number }[] = []
    for (const [x, w, h, y] of o.ground ?? []) holes.push([x, y ?? 0.16, w, h])
    for (let f = 0; f < o.floors; f++) for (let b = 0; b < o.bays; b++) {
      const w = 0.92, h = Math.min(1.62, fh - 1.05), x = ((b + 0.5) / o.bays) * o.w - w / 2 + r.range(-0.04, 0.04), y = gh + 0.72 + f * fh
      wins.push({ x, y, w, h }); holes.push([x, y, w, h])
    }
    kit.add(o.skin, wall(o.w, o.h, holes, 0.26))
    // plinth, string course, cornice
    let at = 0
    for (const [x, w] of [...(o.ground ?? []).filter((g) => (g[3] ?? 0.16) < 0.3).sort((a, b) => a[0] - b[0]), [o.w, 0]]) {
      if (x - at > 0.05) kit.add(stone, block(x - at, 0.72, 0.09, 0.012), (at + x) / 2, 0.36, 0.0)
      at = x + w
    }
    kit.add(o.trim, block(o.w, 0.13, 0.12, 0.02), o.w / 2, gh + 0.1, 0.03)
    kit.add(o.trim, block(o.w + 0.06, 0.16, 0.2, 0.03), o.w / 2, o.h - 0.42, 0.06)
    kit.add(o.trim, block(o.w + 0.16, 0.09, 0.36, 0.02), o.w / 2, o.h - 0.29, 0.12)
    kit.add(iron, new THREE.CylinderGeometry(0.075, 0.075, o.w + 0.2, 10, 1, false).rotateZ(Math.PI / 2), o.w / 2, o.h - 0.17, 0.31)
    for (const w of wins) {
      const lit = r.chance(o.lit)
      const z = -0.17
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2
      kit.add(lit ? r.pick(homes) : pane, new THREE.PlaneGeometry(w.w, w.h), cx, cy, z)
      const f = 0.055
      for (const s of [-1, 1]) kit.add(paintW, block(f, w.h, 0.05, 0.004), cx + s * (w.w / 2 - f / 2), cy, z + 0.02)
      kit.add(paintW, block(f, w.h, 0.045, 0.004), cx, cy, z + 0.02)
      for (const y of [w.y + f / 2, w.y + w.h * 0.68, w.y + w.h - f / 2]) kit.add(paintW, block(w.w, f, 0.045, 0.004), cx, y, z + 0.02)
      kit.add(o.trim, block(w.w + 0.22, 0.07, 0.2, 0.012), cx, w.y - 0.035, 0.04)
      kit.add(o.trim, block(w.w + 0.26, 0.12, 0.07, 0.012), cx, w.y + w.h + 0.08, 0.02)
      const open = r.chance(0.82)
      for (const s of [-1, 1]) {
        const a = open ? s * (Math.PI - r.range(0.02, 0.3)) : s * r.range(0.0, 0.12)
        const hx = cx + (s * w.w) / 2
        // hinge at the reveal, swing out flat against the wall
        for (const g of leaf(w.w / 2 - 0.005, w.h)) {
          const mm = new THREE.Matrix4().makeRotationY(a).setPosition(hx, w.y, open ? 0.03 : -0.03).multiply(new THREE.Matrix4().makeTranslation((-s * w.w) / 4, 0, 0))
          const gg = g.clone(); gg.applyMatrix4(mm); kit.add(o.shutter, gg)
        }
      }
    }
    for (const [x, w, h, y0, own] of o.ground ?? []) {
      if (own) continue
      const y = y0 ?? 0.16, cx = x + w / 2
      if (w < 1.2) {
        const m = r.pick([blue, green, wood])
        kit.add(m, block(w, h - 0.42, 0.06, 0.008), cx, y + (h - 0.42) / 2, -0.17)
        kit.add(r.chance(0.5) ? r.pick(homes) : pane, new THREE.PlaneGeometry(w, 0.4), cx, y + h - 0.2, -0.17)
        kit.add(o.trim, block(w, 0.06, 0.1, 0.008), cx, y + h - 0.42, -0.14)
        kit.add(iron, new THREE.SphereGeometry(0.028, 10, 8), cx + w * 0.38, y + 1.0, -0.12)
        kit.add(stone, block(w + 0.2, 0.17, 0.4, 0.02), cx, y - 0.075, 0.08)
      } else {
        const lit = r.chance(o.lit + 0.2)
        kit.add(lit ? r.pick(homes) : pane, new THREE.PlaneGeometry(w, h), cx, y + h / 2, -0.18)
        for (let i = 0; i <= 2; i++) kit.add(paintW, block(0.055, h, 0.05, 0.005), x + 0.03 + (i * (w - 0.06)) / 2, y + h / 2, -0.15)
        for (const v of [0.03, h * 0.72, h - 0.03]) kit.add(paintW, block(w, 0.05, 0.05, 0.005), cx, y + v, -0.15)
        kit.add(o.trim, block(w + 0.2, 0.08, 0.2, 0.012), cx, y - 0.04, 0.03)
      }
    }
    if (o.balcony) {
      const w = wins[Math.floor(o.bays / 2)]
      if (w) {
        const bw = 1.9, y = w.y - 0.12, cx = w.x + w.w / 2
        kit.add(o.trim, block(bw, 0.12, 0.75, 0.02), cx, y, 0.37)
        for (let i = 0; i <= 15; i++) kit.add(iron, new THREE.CylinderGeometry(0.008, 0.008, 0.9, 6), cx - bw / 2 + 0.04 + (i * (bw - 0.08)) / 15, y + 0.5, 0.7)
        for (const s of [-1, 1]) for (let i = 1; i < 6; i++) kit.add(iron, new THREE.CylinderGeometry(0.008, 0.008, 0.9, 6), cx + s * (bw / 2 - 0.04), y + 0.5, 0.7 - i * 0.12)
        kit.add(iron, block(bw, 0.03, 0.04, 0.006), cx, y + 0.96, 0.7)
        for (const s of [-1, 1]) kit.add(iron, block(0.04, 0.03, 0.7, 0.006), cx + s * (bw / 2 - 0.04), y + 0.96, 0.37)
      }
    }
    if (o.pipe !== undefined) {
      const x = o.pipe
      kit.add(rust, tube([V(x, o.h - 0.2, 0.3), V(x, o.h - 0.5, 0.26), V(x, o.h - 0.8, 0.09), V(x, o.h - 1.2, 0.08)], 0.045, 8, 14))
      kit.add(rust, new THREE.CylinderGeometry(0.045, 0.045, o.h - 1.5, 9), x, (o.h - 1.5) / 2 + 0.32, 0.08)
      for (let y = 0.7; y < o.h - 1.4; y += 1.7) kit.add(iron, new THREE.CylinderGeometry(0.056, 0.056, 0.035, 9), x, y, 0.08)
      kit.add(rust, tube([V(x, 0.36, 0.08), V(x, 0.26, 0.09), V(x, 0.2, 0.16), V(x, 0.19, 0.24)], 0.046, 8, 10))
    }
    kit.frame.identity()
    return base
  }

  const put = (m: THREE.Matrix4, o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
    const g = new THREE.Group(); g.applyMatrix4(m)
    o.position.set(x, y, z); o.rotation.y = ry; g.add(o); group.add(g)
    return o
  }

  // --- left corner: the laundry, the one cold light in the street
  const L = house({ x: P.laneL - 6.2, z: P.farZ, turn: 0, w: 6.2, h: 9.6, floors: 2, bays: 4, skin: ochre, trim: white, shutter: paintG, ground: [[0.7, 2.5, 2.35, 0.55, 1], [3.75, 1.0, 2.55, 0.16, 1]], lit: 0.35, seed: 5, pipe: 6.02 })
  laundry(L)
  // --- right corner: shut for the day, the street lamp on its wall
  const R = house({ x: P.laneR, z: P.farZ, turn: 0, w: 5.6, h: 8.8, floors: 2, bays: 3, skin: rose, trim: white, shutter: paintB, ground: [[1.15, 2.46, 2.36, 0.16, 1], [4.15, 0.95, 2.4]], lit: 0.4, seed: 12, balcony: true, pipe: 5.45 })
  // --- the lane, both sides, each house a little out of line with the last
  const left = [
    { w: 5.4, h: 9.6, skin: ochre, sh: paintG, bays: 3 }, { w: 4.6, h: 8.3, skin: pale, sh: paintR, bays: 2 }, { w: 6.0, h: 10.2, skin: rose, sh: paintG, bays: 3 },
    { w: 5.2, h: 8.8, skin: white, sh: paintB, bays: 3 }, { w: 7.2, h: 11, skin: ochre, sh: paintR, bays: 4 }, { w: 7, h: 9.4, skin: grey, sh: paintG, bays: 3 },
  ]
  let x = P.laneL, z = P.farZ
  left.forEach((h, i) => {
    const turn = 90 + [0, -2, -3, -6, -11, -17][i]
    const a = ((turn - 90) * Math.PI) / 180
    house({ x, z, turn, w: h.w, h: h.h, floors: 2, bays: h.bays, skin: h.skin, trim: white, shutter: h.sh, lit: [0.3, 0.5, 0.4, 0.55, 0.5, 0.5][i], seed: 30 + i,
      ground: i === 0 ? [[1.1, 1.0, 2.4], [2.9, 1.7, 1.9, 0.75]] : [[0.8, 1.0, 2.35], [2.5, 1.5, 1.7, 0.85]], pipe: h.w - 0.12, balcony: i === 2 })
    x += -Math.sin(a) * h.w * 1; z -= Math.cos(a) * h.w
    x += [0.02, -0.06, 0.05, 0, 0, 0][i]
  })
  const right = [
    { w: 4.8, h: 8.8, skin: rose, sh: paintB, bays: 2 }, { w: 5.6, h: 9.8, skin: white, sh: paintG, bays: 3 }, { w: 5.0, h: 8.2, skin: ochre, sh: paintR, bays: 2 },
    { w: 6.0, h: 10.4, skin: grey, sh: paintB, bays: 3 }, { w: 6.4, h: 9.2, skin: pale, sh: paintG, bays: 3 },
  ]
  x = P.laneR; z = P.farZ
  right.forEach((h, i) => {
    const bend = ([1, 0, -4, -9, -16][i] * Math.PI) / 180
    const nx = x - Math.sin(bend) * h.w, nz = z - Math.cos(bend) * h.w
    house({ x: nx, z: nz, turn: -90 + (bend * 180) / Math.PI, w: h.w, h: h.h, floors: 2, bays: h.bays, skin: h.skin, trim: white, shutter: h.sh, lit: [0.35, 0.45, 0.6, 0.5, 0.5][i], seed: 60 + i,
      ground: [[h.w - 2, 1.0, 2.35], [0.8, 1.6, 1.8, 0.8]], pipe: 0.14, balcony: i === 1 })
    x = nx; z = nz
  })
  // --- the ends of our own street, seen only when you lean out
  house({ x: P.laneL - 6.2 - 7.4, z: P.farZ - 0.12, turn: 0, w: 7.4, h: 10.4, floors: 2, bays: 4, skin: grey, trim: white, shutter: paintR, lit: 0.4, seed: 81, ground: [[1, 1, 2.4], [3.4, 2.4, 2.2, 0.3]], pipe: 0.15 })
  house({ x: P.laneL - 6.2 - 7.4 - 8, z: P.farZ + 0.1, turn: 0, w: 8, h: 9, floors: 2, bays: 4, skin: rose, trim: white, shutter: paintG, lit: 0.4, seed: 82, ground: [[2, 1, 2.4]] })
  house({ x: P.laneR + 5.6, z: P.farZ + 0.1, turn: 0, w: 6.8, h: 9.9, floors: 2, bays: 3, skin: pale, trim: white, shutter: paintG, lit: 0.45, seed: 83, ground: [[1, 1, 2.4], [3.2, 2.4, 2.2, 0.3]], pipe: 0.15 })
  house({ x: P.laneR + 12.4, z: P.farZ - 0.1, turn: 0, w: 8, h: 10.6, floors: 2, bays: 4, skin: ochre, trim: white, shutter: paintB, lit: 0.45, seed: 84, ground: [[1, 1, 2.4]] })
  for (const [hx, w, seed, skin] of [[P.awnL - 0.35, 7, 90, pale], [P.awnL - 7.35, 8, 91, ochre], [P.awnL - 15.35, 9, 92, rose]] as const)
    house({ x: hx, z: P.wallZ, turn: 180, w, h: 9.4, floors: 2, bays: 3, skin, trim: white, shutter: paintR, lit: 0.3, seed, ground: [[w - 2.2, 1, 2.4], [1.4, 2.2, 2.0, 0.5]] })
  for (const [hx, w, seed, skin] of [[P.awnR + 7.3, 7, 95, white], [P.awnR + 15.3, 8, 96, rose], [P.awnR + 24.3, 9, 97, ochre]] as const)
    house({ x: hx, z: P.wallZ, turn: 180, w, h: 9.4, floors: 2, bays: 3, skin, trim: white, shutter: paintG, lit: 0.3, seed, ground: [[w - 2.2, 1, 2.4], [1.4, 2.2, 2.0, 0.5]] })
  house({ x: P.laneR + 20.4, z: P.farZ + 0.05, turn: 0, w: 6, h: 9.2, floors: 2, bays: 3, skin: white, trim: white, shutter: paintG, lit: 0.45, seed: 85, ground: [[1, 1, 2.4]] })
  // both ways the street runs into another one, so the eye always lands on somebody's windows
  house({ x: -26, z: 3.5, turn: 90, w: 16, h: 11, floors: 2, bays: 7, skin: white, trim: white, shutter: paintB, lit: 0.45, seed: 101, ground: [[2, 1, 2.4], [6, 2.2, 2, 0.5], [11, 1, 2.4]] })
  house({ x: 26, z: -12.5, turn: -90, w: 16, h: 10.4, floors: 2, bays: 7, skin: grey, trim: white, shutter: paintR, lit: 0.45, seed: 102, ground: [[3, 1, 2.4], [7, 2.2, 2, 0.5], [12, 1, 2.4]] })
  // our own shop's wall, above and around the shutter
  kit.frame.makeRotationY(Math.PI).setPosition(P.awnR + 0.3, 0, P.wallZ)
  const own = P.awnR + 0.3 - (P.awnL - 0.35)
  kit.add(ochre, wall(own, 9, [[1.62, 0.16, 2.78, 2.35]], 0.26))
  kit.add(stone, block(1.6, 0.72, 0.07, 0.012), 0.8, 0.5, 0); kit.add(stone, block(own - 4.42, 0.72, 0.07, 0.012), (own + 4.42) / 2, 0.5, 0)
  kit.frame.identity()

  function laundry(at: THREE.Matrix4) {
    // a shallow lit room behind the big window, drawn once as light
    const room = glow(sheet(1024, 640, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#cfe9ee'); g.addColorStop(0.5, '#a5c8cb'); g.addColorStop(1, '#4f6d70')
      c.fillStyle = g; c.fillRect(0, 0, w, h)
      c.strokeStyle = 'rgba(40,70,72,.25)'; c.lineWidth = 2
      for (let y = 0; y < h * 0.5; y += 26) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
      for (let x = 0; x < w; x += 26) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h * 0.5); c.stroke() }
      c.fillStyle = '#ffffff'; for (const [a, b] of [[80, 380], [560, 900]]) { c.shadowColor = '#fff'; c.shadowBlur = 40; c.fillRect(a, 26, b - a, 16) }
      c.shadowBlur = 0
      for (let i = 0; i < 6; i++) {
        const x0 = 24 + i * 166, y0 = h * 0.44, s = 150
        const b = c.createLinearGradient(x0, y0, x0 + s, y0 + s * 1.5)
        b.addColorStop(0, '#dfeaea'); b.addColorStop(1, '#8aa0a0')
        c.fillStyle = b; c.fillRect(x0, y0, s, s * 1.55)
        c.fillStyle = 'rgba(20,40,44,.5)'; c.fillRect(x0, y0 + 26, s, 3)
        c.fillStyle = '#31474a'; c.fillRect(x0 + 12, y0 + 8, 44, 11); c.fillStyle = i === 2 ? '#ff8a4a' : '#4a6a68'; c.beginPath(); c.arc(x0 + s - 20, y0 + 14, 5, 0, 7); c.fill()
        c.fillStyle = '#97adad'; c.beginPath(); c.arc(x0 + s / 2, y0 + 118, 58, 0, 7); c.fill()
        const d = c.createRadialGradient(x0 + s / 2 - 12, y0 + 100, 6, x0 + s / 2, y0 + 118, 46)
        d.addColorStop(0, i === 2 ? '#8b6b52' : '#4a5f62'); d.addColorStop(1, '#0f1b1e')
        c.fillStyle = d; c.beginPath(); c.arc(x0 + s / 2, y0 + 118, 46, 0, 7); c.fill()
      }
      c.fillStyle = 'rgba(10,20,22,.55)'; c.fillRect(0, h - 26, w, 26)
    }), 1.5)
    kit.frame.copy(at)
    kit.add(room, new THREE.PlaneGeometry(3.3, 2.05), 1.95, 1.72, -1.1)
    const side = glow(sheet(8, 8, (c) => { c.fillStyle = '#7fa3a6'; c.fillRect(0, 0, 8, 8) }), 0.8)
    kit.add(side, new THREE.PlaneGeometry(1.0, 2.5), 0.45, 1.7, -0.7, Math.PI / 2); kit.add(side, new THREE.PlaneGeometry(1.0, 2.5), 3.45, 1.7, -0.7, -Math.PI / 2)
    // and a ceiling, or from across the road you see the evening over the back wall
    kit.add(side, new THREE.PlaneGeometry(3.4, 1.05).rotateX(Math.PI / 2), 1.95, 2.89, -0.62); kit.add(side, new THREE.PlaneGeometry(3.4, 0.22), 1.95, 2.8, -1.098)
    // frame and transom
    for (const px of [0.73, 1.95, 3.17]) kit.add(paintW, block(0.05, 2.35, 0.06, 0.005), px, 1.72, -0.12)
    for (const py of [0.58, 2.45, 2.87]) kit.add(paintW, block(2.5, 0.05, 0.06, 0.005), 1.95, py, -0.12)
    // the doorway beside it: lit, open, somewhere to stand
    const hall = glow(sheet(320, 640, (c, w, h) => {
      const g = c.createRadialGradient(w * 0.5, h * 0.1, 10, w * 0.5, h * 0.3, h * 0.8)
      g.addColorStop(0, '#d5e8ea'); g.addColorStop(0.35, '#8fb0b3'); g.addColorStop(1, '#2f4447')
      c.fillStyle = g; c.fillRect(0, 0, w, h)
      // tiles to the shoulder, a stair going up, a noticeboard nobody reads
      c.fillStyle = 'rgba(24,62,64,.35)'; c.fillRect(0, h * 0.5, w, h * 0.36)
      c.strokeStyle = 'rgba(12,30,32,.35)'; c.lineWidth = 1.5
      for (let y = h * 0.5; y < h * 0.86; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
      for (let x = 0; x < w; x += 22) { c.beginPath(); c.moveTo(x, h * 0.5); c.lineTo(x, h * 0.86); c.stroke() }
      c.fillStyle = '#54402c'; c.fillRect(34, h * 0.26, 118, 92); c.fillStyle = '#7c6446'; c.fillRect(39, h * 0.26 + 5, 108, 82)
      for (const [x, y, a, b, f] of [[46, 12, 30, 38, '#dcd8c8'], [82, 10, 26, 30, '#c9b46a'], [114, 16, 24, 34, '#d9d4c6'], [50, 56, 40, 24, '#a9bcc4'], [98, 56, 34, 22, '#c98a78']] as const) { c.fillStyle = f; c.fillRect(x, h * 0.26 + y, a, b) }
      for (let i = 0; i < 9; i++) { const y = h * 0.86 - i * 30, x = 176 + i * 17; c.fillStyle = `rgb(${66 + i * 7},${84 + i * 8},${86 + i * 8})`; c.fillRect(x, y - 30, w - x, 30); c.fillStyle = 'rgba(8,18,20,.55)'; c.fillRect(x, y - 3, w - x, 3) }
      c.strokeStyle = '#1c2b2d'; c.lineWidth = 7; c.beginPath(); c.moveTo(168, h * 0.6); c.lineTo(w, h * 0.22); c.stroke()
      const f = c.createLinearGradient(0, h * 0.86, 0, h); f.addColorStop(0, '#24383a'); f.addColorStop(1, '#4b6163'); c.fillStyle = f; c.fillRect(0, h * 0.86, w, h * 0.14)
    }), 0.85)
    kit.add(hall, new THREE.PlaneGeometry(1.3, 2.7), 4.25, 1.4, -1.3)
    const jamb = glow(sheet(64, 64, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#45605f'); g.addColorStop(1, '#6f9092'); c.fillStyle = g; c.fillRect(0, 0, w, h); const d = c.createLinearGradient(0, 0, 0, h); d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(6,14,16,.7)'); c.fillStyle = d; c.fillRect(0, 0, w, h) }), 0.6)
    kit.add(jamb, new THREE.PlaneGeometry(1.2, 2.6), 3.72, 1.4, -0.75, Math.PI / 2); kit.add(jamb, new THREE.PlaneGeometry(1.2, 2.6), 4.78, 1.4, -0.75, -Math.PI / 2)
    kit.add(jamb, new THREE.PlaneGeometry(1.2, 1.3).rotateX(Math.PI / 2), 4.25, 2.69, -0.7)
    kit.add(stone, block(1.16, 0.16, 0.42, 0.02), 4.25, 0.2, 0.1)
    // the name, painted, with tubes above it
    const board = printed(signboard('LAUNDRY', { w: 3.4, h: 0.46, ground: '#d9d5c4', ink: '#28505a', small: '' }), 0.5)
    kit.add(board, new THREE.PlaneGeometry(3.4, 0.46), 2.2, 3.06, 0.075); kit.add(paintW, block(3.46, 0.52, 0.06, 0.01), 2.2, 3.06, 0.04)
    const tubeM = new THREE.MeshBasicNodeMaterial(); tubeM.colorNode = vec3(0.78, 0.95, 1).mul(9); tubeM.userData.glow = true
    for (const px of [1.35, 3.05]) { kit.add(tubeM, new THREE.CylinderGeometry(0.013, 0.013, 1.15, 8).rotateZ(Math.PI / 2), px, 3.37, 0.2); kit.add(paintW, block(1.24, 0.05, 0.07, 0.01), px, 3.41, 0.19) }
    kit.frame.identity()
  }

  // --- the tailor on the right corner: shutter down, board above
  put(R, alike(await part('rollershutter_door', 'rollershutter_door_graffiti').catch(() => model('rollershutter_door'))), 2.38, 0.14, -0.13).scale.set(2.46 / 1.08, 0.99, 1)
  kit.frame.copy(R)
  kit.add(printed(signboard('J. MORAES', { w: 2.9, h: 0.5, ground: '#24362d', ink: '#d8bd84', font: 'Georgia, "Times New Roman", serif', small: 'TAILOR  ·  ALTERATIONS' }), 0.45), new THREE.PlaneGeometry(2.9, 0.5), 2.38, 2.92, 0.085)
  kit.add(paintG, block(2.98, 0.58, 0.07, 0.012), 2.38, 2.92, 0.045)
  kit.frame.identity()

  // --- BAR: bent glass, hung out over the lane, facing you
  const neon = new THREE.MeshBasicNodeMaterial(); neon.name = 'neon'
  const hum = sin(st.uTime.mul(39)).mul(0.03).add(0.97)
  neon.colorNode = vec3(1, 0.115, 0.075).mul(hum).mul(11); neon.userData.glow = true
  const strokes: number[][][] = [
    [[0, 0], [0, 1], [0.38, 0.98], [0.52, 0.76], [0.38, 0.54], [0.02, 0.52]], [[0.38, 0.54], [0.58, 0.28], [0.4, 0.02], [0, 0]],
    [[0.86, 0], [1.12, 1], [1.16, 1], [1.42, 0]], [[0.97, 0.36], [1.31, 0.36]],
    [[1.78, 0], [1.78, 1], [2.16, 0.98], [2.3, 0.74], [2.16, 0.5], [1.8, 0.48]], [[2.0, 0.48], [2.34, 0]],
  ]
  const size = 0.3, nx = P.laneL + 0.24, ny = 2.5, nz = -9.6
  for (const s of strokes) kit.add(neon, tube(s.map(([a, b]) => V(nx + a * size * 0.9, ny + b * size, nz)), 0.0085, 7, s.length * 9))
  kit.add(neon, tube([V(nx - 0.05, ny - 0.09, nz), V(nx + 0.35, ny - 0.1, nz), V(nx + 0.72, ny - 0.09, nz)], 0.0085, 7, 20))
  kit.add(iron, block(0.95, 0.56, 0.05, 0.01), nx + 0.31, ny + 0.12, nz - 0.05)
  kit.add(iron, bar(V(P.laneL, ny + 0.46, nz - 0.05), V(nx + 0.75, ny + 0.46, nz - 0.05), 0.014))
  kit.add(iron, bar(V(P.laneL, ny + 0.95, nz - 0.05), V(nx + 0.7, ny + 0.46, nz - 0.05), 0.006))

  // --- HOTEL: a tall box with a tube in it
  const box = glow(signboard('HOTEL', { w: 0.46, h: 2.1, ground: '#ffe9bd', ink: '#8c1f16', vertical: true, wear: 0.4 }), 2.6)
  const hx = P.laneR - 0.5, hz = -19.6, hy = 4.3
  for (const s of [1, -1]) kit.add(box, new THREE.PlaneGeometry(0.46, 2.1), hx + 0.1, hy, hz + s * 0.081, s > 0 ? 0 : Math.PI)
  kit.add(iron, block(0.52, 2.16, 0.155, 0.01), hx + 0.1, hy, hz)
  kit.add(iron, bar(V(hx, hy + 1.12, hz), V(P.laneR + 0.5, hy + 1.12, hz), 0.014)); kit.add(iron, bar(V(hx, hy - 1.12, hz), V(P.laneR + 0.5, hy - 1.12, hz), 0.014))

  // --- wires: the street's own handwriting
  for (const [a, b, sag] of [
    [V(P.laneL, 6.4, -8.6), V(P.laneR, 6.9, -9.1), 0.35], [V(P.laneL, 6.0, -8.7), V(P.laneR, 5.7, -13), 0.5], [V(P.laneL, 5.6, -15), V(P.laneR, 6.1, -14.6), 0.3], [V(P.laneL, 7, -19), V(P.laneR + 0.2, 6.6, -20), 0.4],
    [V(-20, 6.6, P.farZ + 0.4), V(P.laneL, 6.2, P.farZ + 0.35), 0.7], [V(P.laneL, 6.2, P.farZ + 0.35), V(P.laneR, 6.1, P.farZ + 0.35), 0.32], [V(P.laneR, 6.1, P.farZ + 0.35), V(20, 6.5, P.farZ + 0.4), 0.7],
    [V(P.laneL, 6.35, P.farZ + 0.35), V(P.laneR, 6.3, P.farZ + 0.35), 0.45],
  ] as const) {
    const pts = Array.from({ length: 9 }, (_, i) => { const k = i / 8; return a.clone().lerp(b, k).add(V(0, -sag * 4 * k * (1 - k), 0)) })
    kit.add(iron, tube(pts, 0.008, 4, 22))
  }
  const built = kit.build()
  group.add(built)

  // --- scanned things
  const lampHead = new THREE.MeshBasicNodeMaterial(); lampHead.colorNode = vec3(1, 0.5, 0.16).mul(26); lampHead.userData.glow = true
  // the bulb inside the scanned lantern sits at (0, 1.07, 0.21) and its bracket meets the wall at z = -0.4
  const off = V(0, 1.07, 0.21)
  for (const [i, turn] of [[0, 0], [1, 90], [2, -98], [8, 0]] as const) {
    const l = alike(await model('street_lamp_02', { shadows: false }))
    const a = (turn * Math.PI) / 180
    l.rotation.y = a
    l.position.copy(lamps[i].at).sub(off.clone().applyAxisAngle(V(0, 1, 0), a))
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), lampHead)
    bulb.scale.set(1, 1.35, 1)
    bulb.position.copy(lamps[i].at)
    group.add(l, bulb)
  }
  const items = await Promise.all([
    model('utility_box_01'), part('metal_trash_can', 'metal_trash_can_rust'), model('trashbag'), model('water_manhole_cover'), model('potted_plant_02'),
  ])
  const place = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1) => { o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); group.add(alike(o)) }
  place(items[0], P.laneR + 0.55, P.walkY - 0.02, P.farZ + 0.24)
  place(items[1], P.laneL - 0.42, P.walkY - 0.02, P.farZ + 0.36, 0.4)
  place(items[2], P.laneL - 0.95, P.walkY - 0.02, P.farZ + 0.34, 1.1)
  place(items[3], -0.35, -0.052, -4.25, 0.5)
  place(items[4], P.laneR - 0.4, 0, -10.6, 0.8, 0.95)

  st.scene.add(group)
  return { group, lampHead, kit, skins: { ochre, stone, white, iron, rust, wood }, corner: { L, R } }
}
