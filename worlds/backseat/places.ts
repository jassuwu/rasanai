import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, random, smooth } from '@core/feel'
import { BEAT, PACE, ROADS, TRAIN, type Drive } from './drive.ts'
import type { Heap, Kit, Proto } from './road.ts'
import { box, canvas, paintGeo, pane, tube, wire } from './shapes.ts'

/** Words the night has on its walls. Eight rows, the last of them film posters. */
function signs() {
  const r = random('signs')
  return canvas(1024, 1024, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 1024); c.textAlign = 'center'; c.textBaseline = 'middle'
    const line = (row: number, text: string, ground: string, ink: string, font = '800 84px Helvetica') => { c.fillStyle = ground; c.fillRect(0, row * 128, 1024, 128); c.fillStyle = ink; c.font = font; c.fillText(text, 512, row * 128 + 68, 960) }
    line(0, 'MODERN MEDICALS', '#04180f', '#9dffc9'); line(1, '24 HOURS', '#02100a', '#4dffa0')
    line(2, 'NOW SHOWING', '#f3e3b8', '#1a0c08'); line(3, 'PETROL   DIESEL   AIR', '#0d2f7a', '#f4f7ff'); line(4, 'BHAVANI KALYANA MANTAPA', '#2a0f06', '#ffd98a', '700 72px Georgia')
    // REGAL, one letter to a cell, to be read downwards
    c.fillStyle = '#120202'; c.fillRect(0, 640, 1024, 128)
    ;[...'REGAL'].forEach((l, i) => { c.font = '900 118px Helvetica'; c.lineWidth = 9; c.strokeStyle = '#ff3a20'; c.strokeText(l, 64 + i * 128, 710); c.lineWidth = 3; c.strokeStyle = '#ffd0b8'; c.strokeText(l, 64 + i * 128, 710) })
    // Four hand painted posters: a face, a face, a sunset, a motorcycle seen from the front.
    for (let i = 0; i < 4; i++) {
      c.save(); c.beginPath(); c.rect(i * 256, 768, 256, 256); c.clip(); c.translate(i * 256, 768)
      const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, ['#d8401c', '#2a5a8c', '#e09020', '#7a1c50'][i]); g.addColorStop(1, ['#f0b040', '#d86a48', '#7a1e14', '#e8a058'][i]); c.fillStyle = g; c.fillRect(0, 0, 256, 256)
      for (const [x, y, s, skin, hair] of [[92, 118, 1, '#c98a5c', '#160d0a'], [172, 146, 0.8, '#d9a070', '#22100c']] as const) {
        c.fillStyle = hair; c.beginPath(); c.ellipse(x, y - 12 * s, 48 * s, 60 * s, 0, 0, 7); c.fill()
        c.fillStyle = skin; c.beginPath(); c.ellipse(x, y, 37 * s, 48 * s, 0, 0, 7); c.fill(); c.fillRect(x - 16 * s, y + 34 * s, 32 * s, 50 * s)
        c.fillStyle = 'rgba(70,20,8,.45)'; c.beginPath(); c.ellipse(x + 17 * s, y + 4 * s, 20 * s, 42 * s, 0, 0, 7); c.fill()
        c.fillStyle = hair; for (const q of [-1, 1]) { c.fillRect(x + q * 16 * s - 10 * s, y - 14 * s, 20 * s, 5 * s); c.beginPath(); c.ellipse(x + q * 16 * s, y - 3 * s, 7 * s, 3.4 * s, 0, 0, 7); c.fill() }
        if (s === 1) c.fillRect(x - 15, y + 20, 30, 6); else { c.fillStyle = '#b3201c'; c.beginPath(); c.ellipse(x, y + 19, 10, 5, 0, 0, 7); c.fill() }
      }
      c.fillStyle = ['#ffe9a8', '#ffffff', '#fff0c0', '#ffd23a'][i]; c.font = '900 40px Georgia'; c.save(); c.translate(128, 226); c.rotate(-0.06); c.fillText(['SURYA', 'KAADAL', 'VEERA', 'RANI'][i], 0, 0, 230); c.restore()
      for (let q = 0; q < 40; q++) { c.fillStyle = `rgba(30,16,8,${r.range(0.04, 0.16)})`; c.fillRect(r() * 256, r() * 256, r.range(2, 40), r.range(1, 8)) }
      c.restore()
    }
  })
}

/**
 * What there is to see between the motorway and the streets you know, one thing at a time and all of it slow: the dark, a
 * level crossing, a petrol station, a picture house, the red light, a chemist, a wedding hall. `way` is where each belongs.
 */
export function places(kit: Kit) {
  const { bundle, assemble, pole, house, ground, treeWall, dress, broad, palm } = kit
  const atlas = signs()
  const L = ROADS.town.cell, C = ROADS.country.cell
  /** One row of the atlas, or part of it, on a flat board. ry turns it: 0 faces the car as it comes. */
  const board = (w: number, h: number, x: number, y: number, z: number, ry: number, row: number, u0 = 0, u1 = 1, rows = 1) => {
    const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv
    for (let i = 0; i < u.count; i++) u.setXY(i, u0 + (u1 - u0) * u.getX(i), 1 - (row + rows - u.getY(i) * rows) / 8)
    g.rotateY(ry); g.translate(x, y, z)
    return paintGeo(g, '#ffffff')
  }
  const show = (b: Heap, g: THREE.BufferGeometry, k: number, lamp: Proto['lamps'][number]) => { const m = dress(new THREE.Mesh(g, kit.built), atlas, new THREE.Vector4(0, 0, k), lamp); b.extra.push(m); return m }
  const bulbs = (b: Heap, pts: number[][], c: string, k: number, r = 0.05) => { for (const [x, y, z] of pts) { const s = new THREE.OctahedronGeometry(r); s.translate(x, y, z); b.glow.push(paintGeo(s, c, k)) } }
  /** The far side of the road, ordinary. */
  const across = (b: Heap, r: ReturnType<typeof random>, x: number, glows: Proto['glows']) => { let a = 0; while (a < L - 3) { const w = Math.min(r.range(6, 11), L - a); house(b, x < 0 ? x - r.range(0, 0.6) : x + r.range(0, 1), -a - w / 2, w - 0.15, r, true, glows); a += w } }

  /** No lamps. Trees, a wall, a wire, and what your own headlights find. */
  function country(seed: number): Proto {
    const r = random('c' + seed), b = bundle(), z = -C / 2, dark = { x: 0, y: 0.5, z: 0, color: '#ffe6c0', power: 0, leaves: 0 }
    b.trees.push(treeWall(broad, C + 1, 9 + r() * 3, -8.5 - r() * 2, -0.8, z, Math.PI / 2, r()), treeWall(seed % 2 ? palm : broad, C + 1, 9, 10.5, -0.8, z, -Math.PI / 2, r()))
    if (seed % 2) b.trees.push(treeWall(broad, 12, 9, -6.4, -0.6, z + r.range(-9, 9), 0.7, r()))
    if (seed % 3 === 0) b.solid.push(box(0.3, 1.3, C, -6.2, 0.1, z, '#8f8674'))
    for (const zz of [z - 14, z + 6]) b.solid.push(box(0.2, 0.75, 0.2, -4.3, -0.1, zz, '#d8d4c8'), box(0.2, 0.75, 0.2, 4.6, -0.1, zz, '#d8d4c8'))
    pole(b, 7.4, z - 7, C, r)
    ground(b, C, 26, [dark])
    const p = assemble(b, [], undefined, dark)
    // The lamp that lights this stretch is the pair on the front of the car.
    const own = p.group.children.map((m) => m.userData.out).filter(Boolean)
    for (const o of own) o.colour.set(15, 12.4, 9)
    p.step = (at) => { for (const o of own) o.lamp.set(0.1, 0.7, -at - 1.5) }
    return p
  }

  /** Two red lamps on either side that take turns, a bell, a bar, and after a while a train. */
  function crossing(): Proto {
    const r = random('crossing'), b = bundle(), rail = -24, dark = { x: -4.2, y: 3.4, z: rail + 4, color: '#ff2a12', power: 0.25, leaves: 0 }
    b.trees.push(treeWall(broad, C - 14, 9, -9, -0.8, -8, Math.PI / 2, r()), treeWall(palm, C - 14, 9, 10.5, -0.8, -8, -Math.PI / 2, r()))
    b.solid.push(box(3, 2.7, 3.4, -7.6, 0.9, rail + 6, '#c9b48a'), box(3.6, 0.14, 4, -7.6, 2.3, rail + 6, '#7a6f62'))
    b.panes.push(pane(0.9, 0.9, -7.6, 1.2, rail + 7.72, 0, 6, '#ffffff', 1.1))
    for (const s of [-1.45, 1.45, 0.4, -0.4]) b.solid.push(box(60, 0.12, Math.abs(s) > 1 ? 0.09 : 0.02, 0, -0.38, rail + s * 0.58, '#9a938a'))
    for (const s of [-1, 1]) {
      const x = s < 0 ? -4.2 : 4.6, z = rail + 4
      b.solid.push(tube([[x, -0.6, z], [x, 1.8, z], [x, 3.5, z]], 0.07, 7, '#d9d9d4'), box(1.25, 0.34, 0.06, x, 3.0, z - 0.02, '#15110f'))
      for (const t of [-0.6, 0.6]) { const g = new THREE.BoxGeometry(1.5, 0.17, 0.03); g.rotateZ(t); g.translate(x, 3.75, z + 0.03); b.solid.push(paintGeo(g, '#e4e2da')) }
      // The bar, red and white, down across one half.
      for (let q = 0; q < 9; q++) b.solid.push(box(0.5, 0.11, 0.06, x - s * (0.35 + q * 0.5), 0.72, z + 0.1, q % 2 ? '#e9e6de' : '#b3261c'))
    }
    pole(b, 7.4, -9, C, r)
    ground(b, C, 26, [dark])
    const lens = [0, 1].map((w) => {
      const list: THREE.BufferGeometry[] = []
      for (const s of [-1, 1]) { const g = new THREE.CircleGeometry(0.15, 18); g.translate((s < 0 ? -4.2 : 4.6) + (w ? 0.4 : -0.4), 3.0, rail + 4.04); list.push(paintGeo(g, '#ff2410')) }
      const m = dress(new THREE.Mesh(mergeGeometries(list), kit.built), kit.blank, new THREE.Vector4(0, 0, 0), dark); b.extra.push(m)
      return m.userData.out.how as THREE.Vector4
    })
    // Blue carriages with bars at the windows and every light on.
    const cars = bundle(), t = random('train')
    for (let q = 0; q < 5; q++) {
      const x = q * 21 + 10.5
      cars.solid.push(box(20.2, 2.75, 2.9, x, 2.25, 0, q % 2 ? '#24406e' : '#28476f'), box(20.2, 0.3, 2.5, x, 3.72, 0, '#8b8f92'), box(19, 0.5, 1.8, x, 0.4, 0, '#121214'), box(20.2, 0.34, 2.94, x, 1.35, 0, '#cbb27a'))
      for (let k = 0; k < 11; k++) if (k !== 0 && k !== 10) cars.panes.push(pane(1.15, 0.85, x - 9 + k * 1.8, 2.5, 1.47, 0, [5, 9, 1, 12, 6][t.int(0, 4)], '#fff2cf', t.range(1.3, 2.1)))
        else cars.glow.push(box(0.85, 1.9, 0.04, x - 9 + k * 1.8, 2.05, 1.47, '#ffdf9e', 0.9))
      for (const k of [-7, 7]) for (const j of [-0.9, 0.9]) { const w = new THREE.CylinderGeometry(0.46, 0.46, 0.12, 16); w.rotateX(Math.PI / 2); w.translate(x + k + j, 0.05, 1); cars.solid.push(paintGeo(w, '#1b1a1a')) }
    }
    const train = assemble(cars, [], undefined, { ...dark, power: 0 }).group
    train.removeFromParent()
    const p = assemble(b, [], undefined, dark), near = p.group.children.map((m) => m.userData.out).filter((o) => o && o.how.z === 0)
    p.group.add(train); train.position.z = rail; train.visible = true
    p.gate = -(rail + 10.2)
    p.step = (_at, d, time) => {
      const g = d.gate, w = g?.waited ?? 0, ringing = !!g && !g.open && w < TRAIN.gone - 1
      // A filament warms up and cools down. It never snaps.
      const beat = (time * BEAT) % 1, on = (k: number) => (ringing ? smooth(k, 0, 0.16) * (1 - smooth(k, 0.5, 0.7)) : 0)
      const l = on(beat), q = on((beat + 0.5) % 1)
      lens[0].z = 0.05 + 13 * l; lens[1].z = 0.05 + 13 * q
      p.glows[0].k = 0.6 * l; p.glows[1].k = 0.6 * q
      for (const o of near) o.colour.set(9, 1.3, 0.5).multiplyScalar(0.12 + l + q)
      const run = clamp((w - TRAIN.from) / (TRAIN.to - TRAIN.from))
      train.visible = !!g && run > 0 && run < 1
      train.position.x = 46 - run * (TRAIN.long + 92)
    }
    p.glows.push({ x: -1, z: rail + 4, half: 26, color: kit.colorOf('#ff2412'), k: 0, low: true }, { x: 1, z: rail + 4, half: 26, color: kit.colorOf('#ff2412'), k: 0, low: true })
    return p
  }

  /** A roof made of light. */
  function petrol(): Proto {
    const r = random('petrol'), b = bundle(), z = -L / 2, glows: Proto['glows'] = [], lamps = [{ x: -7.2, y: 4.5, z, color: '#eef6ff', power: 1.75, leaves: 0, wide: 8.5 }]
    b.solid.push(box(11, 0.7, 19, -11.2, 5.1, z, '#e8ecee'), box(8, 3.4, 11, -19, 1.2, z - 1, '#dfe3e2'))
    for (const s of [-1, 1]) for (const x of [-7.6, -14.4]) b.solid.push(box(0.42, 5.4, 0.42, x, 2.2, z + s * 6.2, '#dfe4e6'))
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) b.glow.push(box(1.7, 0.04, 1.0, -7.8 - i * 3.3, 4.73, z - 7.4 + j * 3.7, '#f2f8ff', 5.2))
    b.glow.push(box(0.05, 0.16, 19, -5.68, 5.36, z, '#ff3020', 1.6), box(0.05, 0.16, 19, -5.68, 4.86, z, '#1c50ff', 2.2), box(11, 0.16, 0.05, -11.2, 5.36, z + 9.52, '#ff3020', 1.6), box(11, 0.16, 0.05, -11.2, 4.86, z + 9.52, '#1c50ff', 2.2))
    for (const q of [-1, 1]) for (const x of [-9.4, -12.8]) {
      b.solid.push(box(0.6, 1.75, 1.0, x, 0.55, z + q * 3.4, '#c8271c'), box(1.3, 0.2, 3, x, -0.32, z + q * 3.4, '#cfd2cf'))
      b.glow.push(box(0.62, 0.36, 0.72, x, 1.05, z + q * 3.4, '#fff4d8', 1.5))
      b.solid.push(tube([[x + 0.32, 1.2, z + q * 3.4 + 0.4], [x + 0.62, 0.4, z + q * 3.4 + 0.5], [x + 0.34, 0.5, z + q * 3.4 + 0.2]], 0.025, 5, '#111'))
    }
    for (let q = 0; q < 3; q++) b.panes.push(pane(2.9, 2.3, -14.97, 1.1, z - 4.6 + q * 3.5, Math.PI / 2, [5, 9, 12][q], '#f6fff8', 1.9))
    show(b, board(7.4, 0.62, -5.64, 5.11, z, Math.PI / 2, 3), 1.5, lamps[0]); show(b, board(4.9, 0.62, -11.2, 5.11, z + 9.54, 0, 3), 1.5, lamps[0])
    across(b, r, 11, glows)
    pole(b, 7.6, z - 9, L, r)
    ground(b, L, 34, lamps)
    return Object.assign(assemble(b, lamps, undefined, undefined, glows), { slow: 5.6 })
  }

  /** The last show has gone in. */
  function cinema(): Proto {
    const r = random('cinema'), b = bundle(), z = -L / 2 - 1, X = 9.4, glows: Proto['glows'] = [], lamps = [{ x: 6.4, y: 5.4, z: z + 1, color: '#ff2a16', power: 1.35, leaves: 0, wide: 7.5 }]
    b.solid.push(box(8, 11.5, 21, X + 4.05, 5.2, z, '#a8493c'), box(1.2, 0.35, 19, X - 0.6, 3.5, z, '#d8b98a'), box(8.4, 0.4, 21.6, X + 4, 11, z, '#d8c9a8'))
    for (let q = 0; q < 6; q++) b.solid.push(box(0.5, 6.6, 0.5, X - 0.1, 7.4, z - 9.2 + q * 3.68, '#c9a878'))
    // Tubes: three red lines along the front, one bent round the top.
    for (const y of [4.6, 5.0, 10.3]) b.glow.push(box(0.05, 0.07, 20, X - 0.22, y, z, '#ff2a14', 6))
    for (const s of [-1, 1]) b.glow.push(box(0.05, 5.4, 0.07, X - 0.24, 7.6, z + s * 9.95, '#ff2a14', 6))
    // The blade, hung out over the road, so that you read it coming.
    b.solid.push(box(1.7, 7.1, 0.34, X - 1.3, 7.7, z + 8.2, '#2b0c0a'))
    for (const s of [0, 1]) for (let q = 0; q < 5; q++) show(b, board(1.45, 1.32, X - 1.3, 10.5 - q * 1.39, z + 8.2 + (s ? -0.19 : 0.19), s ? Math.PI : 0, 5, q / 8, (q + 1) / 8), 5, lamps[0])
    // Bulbs round the marquee, every one of them on.
    const row: number[][] = []
    for (let q = 0; q <= 46; q++) row.push([X - 1.22, 3.32, z - 9.4 + q * 0.41]); for (let q = 0; q <= 46; q++) row.push([X - 1.22, 3.68, z - 9.4 + q * 0.41])
    for (let q = 0; q < 5; q++) for (let j = 0; j < 12; j++) row.push([X - 0.2 - q * 0.22, 3.3, z - 8.6 + j * 1.56])
    bulbs(b, row, '#ffcf80', 6, 0.055)
    show(b, board(8, 0.7, X - 1.26, 4.12, z, -Math.PI / 2, 2), 0.75, lamps[0])
    for (let q = 0; q < 4; q++) show(b, board(2.5, 2.5, X - 0.03, 1.25, z - 6.9 + q * 4.6, -Math.PI / 2, 6, q / 4, (q + 1) / 4, 2), 0.7, lamps[0])
    for (let q = 0; q < 3; q++) b.glow.push(box(0.04, 2.2, 1.5, X - 0.03, 0.8, z - 4.6 + q * 4.6, '#ffb060', 0.7))
    across(b, r, -8.2, glows)
    pole(b, -6.2, z - 9, L, r)
    ground(b, L, 24, lamps)
    return Object.assign(assemble(b, lamps, undefined, undefined, glows), { slow: 5 })
  }

  /** The one that is always open. */
  function chemist(): Proto {
    const r = random('chemist'), b = bundle(), z = -L / 2, glows: Proto['glows'] = [], lamps = [{ x: -6.0, y: 4.2, z: z + 1.2, color: '#38ff96', power: 0.95, leaves: 0, wide: 7 }]
    house(b, -8.4, z + 11, 9.6, r, true, glows); house(b, -8.4, z - 11, 9.6, r, true, glows)
    b.solid.push(box(7, 9.6, 11.6, -11.9, 4.4, z, '#dfe6dc'), box(1.4, 0.1, 11.4, -7.8, 3.75, z, '#cfd6cc'))
    for (let q = 0; q < 3; q++) b.panes.push(pane(3.3, 2.5, -8.37, 1.05, z - 3.7 + q * 3.7, Math.PI / 2, [9, 5, 12][q], '#e2ffee', 2.2), pane(1.2, 1.3, -8.37, 6.6, z - 3.7 + q * 3.7, Math.PI / 2, 3 + q * 4, '#ffffff', q === 1 ? 1.1 : 0.02))
    for (let q = 0; q < 3; q++) b.glow.push(box(0.06, 0.06, 2.6, -7.3, 3.66, z - 3.7 + q * 3.7, '#d8ffe8', 6))
    show(b, board(8.4, 1.05, -7.08, 4.35, z - 0.6, Math.PI / 2, 0), 1.5, lamps[0]); show(b, board(4.4, 0.55, -7.08, 5.2, z - 0.6, Math.PI / 2, 1), 2.4, lamps[0])
    // The cross, one tube inside the other, on an arm over the pavement.
    b.solid.push(box(1.3, 0.07, 0.07, -7.6, 6.9, z + 5.4, '#555'), box(1.72, 1.72, 0.2, -6.2, 6.4, z + 5.4, '#07130d'))
    for (const [s, k] of [[0.8, 7], [0.56, 4.4]] as const) for (const f of [-0.12, 0.12]) {
      const a = s * 0.36, pts = [[-a, s], [a, s], [a, a], [s, a], [s, -a], [a, -a], [a, -s], [-a, -s], [-a, -a], [-s, -a], [-s, a], [-a, a]]
      pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % 12]; b.glow.push(box(Math.abs(x1 - x0) + 0.055, Math.abs(y1 - y0) + 0.055, 0.05, -6.2 + (x0 + x1) / 2, 6.4 + (y0 + y1) / 2, z + 5.4 + f, '#24ff84', k)) })
    }
    across(b, r, 11, glows)
    pole(b, 7.6, z - 9, L, r)
    ground(b, L, 24, lamps)
    return Object.assign(assemble(b, lamps, undefined, undefined, glows), { slow: 6 })
  }

  /** Somebody else's happiest day: a whole wall of small warm lamps, and nobody left on the steps. */
  function wedding(): Proto {
    const r = random('wedding'), b = bundle(), z = -L / 2, X = -8.6, glows: Proto['glows'] = [], lamps = [{ x: -6.2, y: 5, z, color: '#ffb455', power: 1.25, leaves: 0, wide: 9 }]
    b.solid.push(box(8, 9, 20, X - 4, 4.1, z, '#e6d2ac'), box(8.4, 0.35, 20.6, X - 4, 8.7, z, '#cdb88f'), box(2.2, 0.3, 7.6, X + 1.1, 4.4, z, '#c98a5a'))
    for (const s of [-1, 1]) { b.solid.push(box(0.5, 4.9, 0.5, X + 1.9, 2, z + s * 3.4, '#d9a066')); for (let q = 0; q < 9; q++) { const g = new THREE.IcosahedronGeometry(0.2 + 0.04 * (q % 3)); g.translate(X + 1.9, 0.2 + q * 0.5, z + s * 3.4); b.solid.push(paintGeo(g, q % 2 ? '#e88a1c' : '#f4e6c8')) } }
    const pts: number[][] = []
    for (let q = 0; q < 34; q++) { const zz = z - 9.7 + q * 0.588; for (let j = 0; j < 17; j++) { const y = 8.4 - j * 0.42 - 0.12 * (q % 2); if (y < 4.8 && Math.abs(zz - z) < 3.9) continue; if (r.chance(0.96)) pts.push([X + 0.06 + 0.05 * r(), y, zz + 0.03 * r()]) } }
    bulbs(b, pts, '#ffbe5e', 5.5, 0.042)
    const arch: number[][] = []
    for (let q = 0; q <= 40; q++) { const a = (q / 40) * Math.PI; arch.push([X + 2.24, 2.5 + Math.sin(a) * 1.7, z + Math.cos(a) * 3.1]) }
    bulbs(b, arch, '#ff5a3a', 5, 0.055)
    b.panes.push(pane(5.6, 3.8, X + 0.04, 1.6, z, Math.PI / 2, 10, '#ffe2b0', 1.5))
    show(b, board(7, 0.8, X + 2.24, 4.95, z, Math.PI / 2, 4), 1.7, lamps[0])
    // Across the road and back.
    for (let k = 0; k < 4; k++) { const zz = z - 9 + k * 6, line: number[][] = []; for (let q = 1; q < 34; q++) { const u = q / 34; line.push([-8.4 + 19.4 * u, 7.6 - 4.4 * u * (1 - u), zz + 0.6 * Math.sin(k + u * 3)]) } bulbs(b, line, k % 2 ? '#ffd890' : '#ff9a4a', 6, 0.045); b.solid.push(wire([-8.4, 7.62, zz], [11, 7.62, zz], 1.1, 0.01)) }
    across(b, r, 11, glows)
    ground(b, L, 24, lamps)
    return Object.assign(assemble(b, lamps, undefined, undefined, glows), { slow: 5.4 })
  }

  const due = ([[0.394, crossing()], [0.455, petrol()], [0.5, cinema()], [0.592, chemist()], [0.64, wedding()]] as [number, Proto][]).map(([way, proto]) => ({ way, proto, met: false }))
  return {
    due, dark: [0, 1, 2, 3, 4, 5].map(country),
    /** Where on the way a stretch will be when the car gets to it, eyes open. */
    when: (d: Drive, ahead: number, speed: number) => d.way + (ahead / Math.max(4, speed)) * PACE,
  }
}
