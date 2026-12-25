import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { FLOOR, GROUND, type Layout, type Opening } from './layout.ts'
import { mesher, place, Skin, type Mesher } from './mesher.ts'

export interface Slots {
  aircon: { x: number; y: number; z: number; old: boolean }[]
  plants: { x: number; y: number; z: number; size: number; turn: number }[]
  washing: { x0: number; x1: number; y: number; z: number }[]
  ledges: { x0: number; x1: number; y: number; z: number }[]
}

const WALL = '#a89a7c'
const TOWER = '#5f7f7c'
const DADO = '#5a4636'
const TRIM = '#8f8875'
const PAINTS = ['#a89a7c', '#a89a7c', '#9fa088', '#b08f74', '#8a9aa0', '#a89a7c', '#b3a27a']
const DEEP = 0.24

const unit = new THREE.CylinderGeometry(1, 1, 1, 14, 1)
const ball = new THREE.SphereGeometry(1, 12, 8)

export function facade(L: Layout): { geometry: THREE.BufferGeometry; glass: THREE.BufferGeometry; slots: Slots } {
  const rng = random('bricks and paint')
  const m = mesher()
  const g = mesher()
  const slots: Slots = { aircon: [], plants: [], washing: [], ledges: [] }
  wall(m, L.left, L.right, 0, L.roof + 0.9, 0, L.openings, (x, y) => {
    if (y < 1.05) return DADO
    const floor = y < GROUND ? 0 : 1 + Math.floor((y - GROUND) / FLOOR)
    // People repaint their own stretch of wall and nobody else's.
    const bay = L.tall ? (x < -0.75 ? 0 : x < 1.15 ? 1 : 2) : L.pipes.reduce((n, p) => n + (x > p ? 1 : 0), 0)
    return floor === 0 ? '#8d7f68' : PAINTS[(bay * 3 + floor * 5 + bay * floor) % PAINTS.length]
  })
  for (const x of [L.left, L.right]) {
    const s = x === L.left ? -1 : 1
    if (s < 0) m.quad([x, 0, -9], [x, 0, 0], [x, L.roof + 0.9, 0], [x, L.roof + 0.9, -9], WALL, Skin.plaster)
    else m.quad([x, 0, 0], [x, 0, -9], [x, L.roof + 0.9, -9], [x, L.roof + 0.9, 0], WALL, Skin.plaster)
  }

  if (L.tower) {
    const { x, w, z } = L.tower
    const top = L.roof + 2.35
    const holes = L.openings.filter((o) => o.z === z)
    wall(m, x - w / 2, x + w / 2, 0, top, z, holes, (_x, y) => (y < 1.05 ? DADO : TOWER))
    m.quad([x - w / 2, 0, -0.3], [x - w / 2, 0, z], [x - w / 2, top, z], [x - w / 2, top, -0.3], TOWER, Skin.plaster)
    m.quad([x + w / 2, 0, z], [x + w / 2, 0, -0.3], [x + w / 2, top, -0.3], [x + w / 2, top, z], TOWER, Skin.plaster)
    m.box(x - w / 2 - 0.18, top, -2.4, x + w / 2 + 0.18, top + 0.14, z + 0.2, TRIM, Skin.concrete)
    m.box(x - w / 2, L.roof, -2.3, x + w / 2, top, -0.3, TOWER, Skin.plaster)
    for (const sx of [-1, 1]) m.box(x + sx * (w / 2 - 0.14) - 0.07, 0.4, z, x + sx * (w / 2 - 0.14) + 0.07, top, z + 0.05, '#7d9692', Skin.plaster)
  }

  // Floor bands, interrupted by the tower.
  const runs = L.tower ? [[L.left, L.tower.x - L.tower.w / 2], [L.tower.x + L.tower.w / 2, L.right]] : [[L.left, L.right]]
  for (let y = GROUND; y <= L.roof + 0.01; y += FLOOR) for (const [a, b] of runs) {
    m.box(a, y - 0.1, 0, b, y + 0.05, 0.075, TRIM, Skin.concrete)
    m.box(a, y + 0.05, 0, b, y + 0.09, 0.04, TRIM, Skin.concrete)
  }
  for (const [a, b] of runs) {
    m.box(a - 0.02, L.roof + 0.82, -0.25, b + 0.02, L.roof + 0.95, 0.11, TRIM, Skin.concrete, true)
    slots.ledges.push({ x0: a + 0.4, x1: b - 0.4, y: L.roof + 0.95, z: -0.05 })
  }

  for (const o of L.openings) opening(m, g, o, slots, rng)
  services(m, L, rng)
  roof(m, L, rng)
  neighbours(m, g, L, rng)
  return { geometry: m.build(), glass: g.build(), slots }
}

/** A wall with holes: cut along every edge of every hole and keep the pieces that are not inside one. */
function wall(m: Mesher, x0: number, x1: number, y0: number, y1: number, z: number, holes: Opening[], paint: (x: number, y: number) => string) {
  const xs = new Set([x0, x1])
  const ys = new Set([y0, y1, 1.05])
  for (let y = GROUND; y < y1; y += FLOOR) ys.add(y)
  for (const h of holes) { xs.add(h.x - h.w / 2); xs.add(h.x + h.w / 2); ys.add(h.y - h.h / 2); ys.add(h.y + h.h / 2) }
  const sx = [...xs].filter((v) => v >= x0 && v <= x1).sort((a, b) => a - b)
  const sy = [...ys].filter((v) => v >= y0 && v <= y1).sort((a, b) => a - b)
  for (let i = 0; i < sx.length - 1; i++) for (let j = 0; j < sy.length - 1; j++) {
    const cx = (sx[i] + sx[i + 1]) / 2
    const cy = (sy[j] + sy[j + 1]) / 2
    if (holes.some((h) => Math.abs(cx - h.x) < h.w / 2 && Math.abs(cy - h.y) < h.h / 2)) continue
    m.quad([sx[i], sy[j], z], [sx[i + 1], sy[j], z], [sx[i + 1], sy[j + 1], z], [sx[i], sy[j + 1], z], paint(cx, cy), Skin.plaster)
  }
}

function opening(m: Mesher, g: Mesher, o: Opening, slots: Slots, rng: ReturnType<typeof random>) {
  const l = o.x - o.w / 2, r = o.x + o.w / 2, b = o.y - o.h / 2, t = o.y + o.h / 2, z = o.z
  const zi = z - DEEP
  const inner = '#b8ae98'
  m.quad([l, b, z], [l, b, zi], [l, t, zi], [l, t, z], inner, Skin.plaster)
  m.quad([r, b, zi], [r, b, z], [r, t, z], [r, t, zi], inner, Skin.plaster)
  m.quad([l, b, z], [r, b, z], [r, b, zi], [l, b, zi], inner, Skin.concrete)
  m.quad([l, t, zi], [r, t, zi], [r, t, z], [l, t, z], inner, Skin.plaster)

  const lit = !!o.slug
  const closed = o.kind === 'shop' && !lit
  if (!lit && !o.dim && !closed) m.quad([l, b, z - 0.95], [r, b, z - 0.95], [r, t, z - 0.95], [l, t, z - 0.95], '#1a1e26', Skin.paint)

  const zf = z - 0.17
  const frame = (x0: number, y0: number, x1: number, y1: number, d = 0.05) => m.box(x0, y0, zf - 0.025, x1, y1, zf + d, o.frame, Skin.paint)
  const pane = (x0: number, y0: number, x1: number, y1: number) => {
    // Old glass never sits flat, so each pane mirrors a slightly different piece of the street.
    const a = rng.range(-0.012, 0.012), c = rng.range(-0.012, 0.012)
    g.quad([x0, y0, zf + a], [x1, y0, zf - a], [x1, y1, zf - a + c], [x0, y1, zf + a + c], lit || o.dim ? '#404040' : '#ffffff', 0)
  }
  const leaves = (n: number, transom: number, mid: number) => {
    const T = 0.055
    frame(l, b, l + T, t); frame(r - T, b, r, t); frame(l, t - T, r, t); frame(l, b, r, b + T)
    const top = transom > 0 ? t - transom : t
    if (transom > 0) frame(l, top - T / 2, r, top + T / 2)
    for (let i = 0; i < n; i++) {
      const x0 = l + (o.w * i) / n, x1 = l + (o.w * (i + 1)) / n
      const open = (o.ajar < 0 && i === 0) || (o.ajar > 0 && i === n - 1)
      if (i > 0) frame(x0 - 0.035, b, x0 + 0.035, t, 0.06)
      if (open) sash(m, g, o.ajar < 0 ? l : r, b + 0.05, top - 0.04, z - 0.02, o.w / n, o.ajar, o.frame)
      else {
        if (mid > 0) frame(x0, b + mid - 0.022, x1, b + mid + 0.022, 0.035)
        pane(x0 + 0.03, b + 0.04, x1 - 0.03, top - 0.03)
      }
      if (transom > 0) pane(x0 + 0.03, top + 0.03, x1 - 0.03, t - 0.04)
    }
  }

  if (o.kind === 'wide') leaves(3, rng.chance(0.55) ? 0.42 : 0, 0)
  else if (o.kind === 'single') leaves(2, 0.4, 0)
  else if (o.kind === 'tall') leaves(2, 0.45, 0.75)
  else if (o.kind === 'balcony') leaves(3, 0.46, 0)
  else if (o.kind === 'landing') {
    for (let i = 0; i <= 2; i++) frame(l + (o.w * i) / 2 - 0.022, b, l + (o.w * i) / 2 + 0.022, t, 0.03)
    for (let j = 0; j <= 4; j++) frame(l, b + (o.h * j) / 4 - 0.016, r, b + (o.h * j) / 4 + 0.016, 0.02)
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) pane(l + (o.w * i) / 2 + 0.02, b + (o.h * j) / 4 + 0.02, l + (o.w * (i + 1)) / 2 - 0.02, b + (o.h * (j + 1)) / 4 - 0.02)
  } else if (o.kind === 'vent') {
    frame(l, b, l + 0.05, t); frame(r - 0.05, b, r, t); frame(l, t - 0.05, r, t); frame(l, b, r, b + 0.05); frame(o.x - 0.02, b, o.x + 0.02, t)
    if (!lit) for (let i = 0; i < 6; i++) { const y = b + 0.1 + (o.h - 0.2) * (i / 5); m.quad([l, y - 0.05, zf + 0.05], [r, y - 0.05, zf + 0.05], [r, y + 0.05, zf - 0.03], [l, y + 0.05, zf - 0.03], '#5b6a70', Skin.paint) }
  } else if (o.kind === 'door') {
    frame(l, b, l + 0.09, t, 0.08); frame(r - 0.09, b, r, t, 0.08); frame(l, t - 0.09, r, t, 0.08)
    if (!lit) { m.box(l + 0.09, b, zf - 0.06, r - 0.09, t - 0.09, zf - 0.02, o.frame, Skin.paint); for (const s of [-1, 1]) for (const [y0, y1] of [[0.12, 0.95], [1.1, 2.1]]) m.box(o.x + s * 0.4 - 0.28, b + y0, zf - 0.02, o.x + s * 0.4 + 0.28, b + y1, zf, o.frame, Skin.paint) }
    m.box(l - 0.25, 0, z, r + 0.25, b, z + 0.42, TRIM, Skin.concrete)
  } else if (o.kind === 'shop') {
    if (closed) m.box(l, b, z - 0.16, r, t - 0.18, z - 0.1, rng.pick(['#5f7a86', '#7c6f5a', '#6d7f6a']), Skin.shutter)
    m.box(l, t - 0.24, z - 0.2, r, t, z - 0.02, '#6a6a66', Skin.metal)
    for (const x of [l, r - 0.05]) m.box(x, b, z - 0.12, x + 0.05, t - 0.2, z - 0.04, '#5d5d5a', Skin.metal)
    // A faded board above, with nothing written on it any more.
    m.box(l - 0.12, t + 0.12, z, r + 0.12, t + 0.6, z + 0.09, rng.pick(['#7c4038', '#3f5f6b', '#8b7a45', '#5c6d4a']), Skin.paint)
    if (lit) { m.box(l + 0.02, b, z - 0.1, r - 0.02, b + 0.5, z + 0.16, rng.pick(['#6b4a33', '#5b6d70']), Skin.paint); m.box(l - 0.02, b + 0.5, z - 0.2, r + 0.02, b + 0.55, z + 0.22, '#9a9484', Skin.paint) }
    m.box(l - 0.2, 0, z, r + 0.2, b, z + 0.5, TRIM, Skin.concrete)
  }

  if (o.kind === 'wide' || o.kind === 'single' || o.kind === 'landing' || o.kind === 'vent' || o.kind === 'tall')
    m.box(l - 0.09, b - 0.075, z - 0.02, r + 0.09, b, z + 0.13, TRIM, Skin.concrete)

  hood(m, o, l, r, t, z)
  if (o.kind === 'balcony') balcony(m, o, l, r, b, z, slots, rng)
  else grille(m, o, l, r, b, t, z, slots, rng)

  if (o.aircon !== 'none') {
    const x = o.aircon === 'below' ? o.x + rng.range(-0.3, 0.3) : o.aircon === 'left' ? l - 0.62 : r + 0.62
    const y = o.aircon === 'below' ? b - 0.98 : o.y - 0.55
    slots.aircon.push({ x, y, z, old: rng.chance(0.5) })
    m.tube([new THREE.Vector3(x + 0.34, y + 0.5, z + 0.12), new THREE.Vector3(x + 0.5, y + 0.55, z + 0.05), new THREE.Vector3(x + 0.52, y + 0.95, z + 0.04), new THREE.Vector3(Math.min(r - 0.05, x + 0.5), b + 0.08, z - 0.05)], 0.022, '#c9c4b4', Skin.paint, 5, 3)
    m.rod(x - 0.2, y + 0.12, z + 0.08, x - 0.22, y - 0.42, z + 0.02, 0.012, '#b9b4a4', Skin.paint)
  }
  if (o.washing && o.kind !== 'balcony') slots.washing.push({ x0: l - 0.2, x1: r + 0.2, y: b - 0.15, z: z + 0.5 })
  if (o.plant && o.kind !== 'balcony' && o.grille !== 'box') slots.plants.push({ x: l + o.w * rng.range(0.15, 0.3), y: b, z: z + 0.02, size: rng.range(0.34, 0.46), turn: rng.range(0, 6) })
}

function sash(m: Mesher, g: Mesher, x: number, y0: number, y1: number, z: number, w: number, side: number, hex: string) {
  const a = side * 1.25
  const dx = -side * Math.cos(a) * w * 0.35 + side * w * 0.55
  const dz = Math.sin(Math.abs(a)) * w
  const at = (k: number, y: number, o: number) => [x + dx * k + o * 0.03, y, z + dz * k]
  const bar = (k0: number, ya: number, k1: number, yb: number) => {
    const p = at(k0, ya, 0), q = at(k1, yb, 0)
    m.rod(p[0], p[1], p[2], q[0], q[1], q[2], 0.024, hex, Skin.paint, 4)
  }
  bar(0, y0, 1, y0); bar(0, y1, 1, y1); bar(0, y0, 0, y1); bar(1, y0, 1, y1); bar(0, (y0 + y1) / 2, 1, (y0 + y1) / 2)
  const c = [at(0, y0, 0), at(1, y0, 0), at(1, y1, 0), at(0, y1, 0)]
  if (side > 0) c.reverse()
  g.quad(c[0], c[1], c[2], c[3], '#909090', 0)
}

function hood(m: Mesher, o: Opening, l: number, r: number, t: number, z: number) {
  const y = t + 0.13
  if (o.hood === 'slab' || o.hood === 'long') {
    const e = o.hood === 'long' ? 0.55 : 0.26
    m.quad([l - e, y + 0.03, z + 0.56], [r + e, y + 0.03, z + 0.56], [r + e, y + 0.09, z], [l - e, y + 0.09, z], TRIM, Skin.concrete)
    m.quad([l - e, y - 0.04, z + 0.56], [r + e, y - 0.04, z + 0.56], [r + e, y + 0.03, z + 0.56], [l - e, y + 0.03, z + 0.56], TRIM, Skin.concrete)
    m.quad([l - e, y - 0.02, z], [r + e, y - 0.02, z], [r + e, y - 0.04, z + 0.56], [l - e, y - 0.04, z + 0.56], TRIM, Skin.concrete)
    m.quad([l - e, y - 0.02, z], [l - e, y - 0.04, z + 0.56], [l - e, y + 0.03, z + 0.56], [l - e, y + 0.09, z], TRIM, Skin.concrete)
    m.quad([r + e, y - 0.04, z + 0.56], [r + e, y - 0.02, z], [r + e, y + 0.09, z], [r + e, y + 0.03, z + 0.56], TRIM, Skin.concrete)
  } else if (o.hood === 'tin') {
    const e = o.kind === 'shop' ? 0.3 : 0.2
    const d = o.kind === 'shop' ? 1.25 : 0.7
    const yt = y + (o.kind === 'shop' ? 0.62 : 0.2)
    const drop = o.kind === 'shop' ? 0.42 : 0.26
    const n = Math.round((o.w + e * 2) / 0.09)
    // Corrugations are real, because the light from the window runs along the underside of them.
    for (let i = 0; i < n; i++) {
      const x0 = l - e + ((o.w + e * 2) * i) / n, x1 = l - e + ((o.w + e * 2) * (i + 1)) / n, xm = (x0 + x1) / 2
      m.quad([x0, yt - drop, z + d], [xm, yt - drop + 0.022, z + d], [xm, yt + 0.022, z], [x0, yt, z], '#77807d', Skin.metal)
      m.quad([xm, yt - drop + 0.022, z + d], [x1, yt - drop, z + d], [x1, yt, z], [xm, yt + 0.022, z], '#77807d', Skin.metal)
      m.quad([x0, yt - 0.01, z], [xm, yt + 0.012, z], [xm, yt - drop + 0.012, z + d], [x0, yt - drop - 0.01, z + d], '#77807d', Skin.metal)
      m.quad([xm, yt + 0.012, z], [x1, yt - 0.01, z], [x1, yt - drop - 0.01, z + d], [xm, yt - drop + 0.012, z + d], '#77807d', Skin.metal)
    }
    for (const x of [l - e + 0.1, r + e - 0.1]) m.rod(x, yt - drop, z + d - 0.06, x, yt - 0.75, z, 0.016, '#4b4a46', Skin.metal)
  } else if (o.hood === 'cloth') {
    const e = 0.3, d = 1.55, yt = y + 0.6, drop = 0.72, n = 14
    for (let i = 0; i < n; i++) {
      const x0 = l - e + ((o.w + e * 2) * i) / n, x1 = l - e + ((o.w + e * 2) * (i + 1)) / n
      const hex = i % 2 ? '#b9ad92' : '#3f6a66'
      const sag = (x: number) => -0.06 * Math.sin((Math.PI * (x - l + e)) / (o.w + e * 2))
      const s0 = sag(x0), s1 = sag(x1)
      m.quad([x0, yt - drop + s0, z + d], [x1, yt - drop + s1, z + d], [x1, yt, z], [x0, yt, z], hex, Skin.paint)
      m.quad([x0, yt - 0.01, z], [x1, yt - 0.01, z], [x1, yt - drop + s1 - 0.01, z + d], [x0, yt - drop + s0 - 0.01, z + d], hex, Skin.paint)
      m.quad([x0, yt - drop + s0 - 0.2, z + d + 0.01], [x1, yt - drop + s1 - 0.2, z + d + 0.01], [x1, yt - drop + s1, z + d], [x0, yt - drop + s0, z + d], hex, Skin.paint)
    }
    for (const x of [l - e + 0.05, r + e - 0.05]) { m.rod(x, yt - drop, z + d - 0.03, x, yt - drop, z, 0.015, '#4b4a46', Skin.metal); m.rod(x, yt - drop, z + d - 0.05, x, yt - drop - 0.7, z, 0.015, '#4b4a46', Skin.metal) }
  }
}

function grille(m: Mesher, o: Opening, l: number, r: number, b: number, t: number, z: number, slots: Slots, rng: ReturnType<typeof random>) {
  const hex = '#33322f'
  if (o.grille === 'bars') {
    const n = Math.round(o.w / 0.15)
    for (let i = 1; i < n; i++) { const x = l + (o.w * i) / n; m.rod(x, b, z - 0.05, x, t, z - 0.05, 0.0085, hex, Skin.metal, 4) }
    for (const k of [0.06, 0.5, 0.94]) m.box(l, b + o.h * k - 0.012, z - 0.06, r, b + o.h * k + 0.012, z - 0.045, hex, Skin.metal)
  } else if (o.grille === 'diamond') {
    const s = 0.3
    for (let x = l - o.h; x < r; x += s) for (const d of [1, -1]) {
      const x0 = d > 0 ? x : x + o.h
      const k0 = Math.max(0, d > 0 ? (l - x0) / o.h : (x0 - r) / o.h), k1 = Math.min(1, d > 0 ? (r - x0) / o.h : (x0 - l) / o.h)
      if (k1 > k0) m.rod(x0 + d * k0 * o.h, b + k0 * o.h, z - 0.05, x0 + d * k1 * o.h, b + k1 * o.h, z - 0.05, 0.008, hex, Skin.metal, 4)
    }
  } else if (o.grille === 'box') {
    // The cage people hang outside the window, to have half a metre more of home.
    const e = 0.1, d = 0.46, y0 = b - 0.1, y1 = t + 0.02
    const n = Math.round((o.w + e * 2) / 0.16)
    for (let i = 0; i <= n; i++) { const x = l - e + ((o.w + e * 2) * i) / n; m.rod(x, y0, z + d, x, y1, z + d, 0.009, hex, Skin.metal, 4) }
    for (const y of [y0, y0 + 0.5, y0 + 1.05, y1]) { m.rod(l - e, y, z + d, r + e, y, z + d, 0.013, hex, Skin.metal, 4); for (const x of [l - e, r + e]) m.rod(x, y, z, x, y, z + d, 0.011, hex, Skin.metal, 4) }
    for (const x of [l - e, r + e]) for (const k of [0.33, 0.66]) m.rod(x, y0, z + d * k, x, y1, z + d * k, 0.009, hex, Skin.metal, 4)
    m.box(l - e, y0 - 0.015, z, r + e, y0 + 0.01, z + d, '#6d6a60', Skin.metal)
    m.quad([l - e - 0.05, y1 - 0.02, z + d + 0.1], [r + e + 0.05, y1 - 0.02, z + d + 0.1], [r + e + 0.05, y1 + 0.14, z], [l - e - 0.05, y1 + 0.14, z], '#6f7f8c', Skin.metal)
    if (o.plant) for (const k of [0.16, 0.44, 0.8]) slots.plants.push({ x: l + o.w * k + rng.range(-0.05, 0.05), y: y0 + 0.01, z: z + d * 0.55, size: rng.range(0.32, 0.58), turn: rng.range(0, 6) })
    m.box(r - 0.42, y0 + 0.01, z + 0.12, r - 0.1, y0 + 0.26, z + 0.36, '#4d6d8a', Skin.paint)
  }
}

function balcony(m: Mesher, o: Opening, l: number, r: number, b: number, z: number, slots: Slots, rng: ReturnType<typeof random>) {
  const e = 0.24, d = 1.02, x0 = l - e, x1 = r + e, y = b - 0.02, high = y + 1.0
  m.box(x0, y - 0.15, z, x1, y, z + d, TRIM, Skin.concrete)
  m.box(x0 - 0.03, y - 0.06, z, x1 + 0.03, y + 0.02, z + d + 0.04, TRIM, Skin.concrete)
  const hex = rng.pick(['#33322f', '#3a4a44', '#4a3b30'])
  const zr = z + d - 0.05
  const solid = rng.chance(0.3) ? 0.34 : 0.0
  if (solid) { m.box(x0, y, zr - 0.05, x1, y + solid, zr + 0.05, WALL, Skin.plaster, true); for (const x of [x0, x1 - 0.1]) m.box(x, y, z, x + 0.1, y + solid, zr, WALL, Skin.plaster) }
  const n = Math.round((x1 - x0) / 0.13)
  for (let i = 0; i <= n; i++) { const x = x0 + 0.03 + ((x1 - x0 - 0.06) * i) / n; m.rod(x, y + solid, zr, x, high, zr, i % 6 ? 0.0085 : 0.016, hex, Skin.metal, 4) }
  for (let i = 1; i < 7; i++) for (const x of [x0 + 0.03, x1 - 0.03]) m.rod(x, y + solid, z + (d * i) / 7, x, high, z + (d * i) / 7, 0.0085, hex, Skin.metal, 4)
  for (const h of [y + solid + 0.09, high]) {
    const q = h === high ? 0.024 : 0.012
    m.box(x0, h - q, zr - q, x1, h + q, zr + q, hex, Skin.metal, true)
    for (const x of [x0 + 0.03, x1 - 0.03]) m.box(x - q, h - q, z, x + q, h + q, zr, hex, Skin.metal, true)
  }
  if (o.washing) slots.washing.push({ x0: x0 + 0.05, x1: x1 - 0.05, y: high + 0.62, z: zr - 0.12 })
  if (o.plant) {
    const at = [0.08, 0.2, 0.86, 0.95].filter(() => rng.chance(0.75))
    for (const k of at) slots.plants.push({ x: x0 + (x1 - x0) * k, y, z: zr - 0.2, size: rng.range(0.45, 0.95), turn: rng.range(0, 6) })
  }
  slots.ledges.push({ x0: x0 + 0.1, x1: x1 - 0.1, y: high + 0.02, z: zr })
}

function services(m: Mesher, L: Layout, rng: ReturnType<typeof random>) {
  L.pipes.forEach((x, i) => {
    const r = i % 3 === 1 ? 0.036 : 0.058
    const hex = ['#6d5040', '#8f8d84', '#54605e'][i % 3]
    m.rod(x, 0, 0.13, x, L.roof + 0.6, 0.13, r, hex, Skin.metal, 10)
    for (let y = 0.6; y < L.roof; y += 1.39) { m.add(unit, place(x, y, 0.13, 0, 0, 0, r + 0.014, 0.07, r + 0.014), hex, Skin.metal); m.box(x - 0.09, y - 0.02, 0, x + 0.09, y + 0.02, 0.09, '#4b4a46', Skin.metal) }
    if (i % 2 === 0) { m.rod(x + 0.16, 2.2, 0.08, x + 0.16, L.roof + 0.4, 0.08, 0.019, '#4b4a46', Skin.metal, 6) }
  })
  // Cables that somebody meant to tidy up.
  const run = (x0: number, x1: number, y: number, sag: number, z = 0.14, r = 0.011) => {
    const pts: THREE.Vector3[] = []
    const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 2.1))
    for (let i = 0; i <= n * 6; i++) { const k = i / 6; const f = k - Math.floor(k); pts.push(new THREE.Vector3(x0 + ((x1 - x0) * k) / n, y - sag * 4 * f * (1 - f) * (0.6 + 0.8 * Math.abs(Math.sin(Math.floor(k) * 12.9 + y))), z)) }
    m.tube(pts, r, '#191a1c', Skin.rubber, 4, 1)
  }
  const { left: a, right: b } = L
  run(a, b, GROUND - 0.18, 0.12, 0.62)
  run(a, b, GROUND - 0.24, 0.2, 0.63, 0.008)
  run(a, L.tall ? b : -2.9, GROUND + FLOOR - 0.16, 0.16)
  run(L.tall ? a : 3.3, b, GROUND + FLOOR * 2 - 0.2, 0.18)
  if (!L.tall) run(-14, -5.4, GROUND + FLOOR * 3 - 0.18, 0.2)
  for (let i = 0; i < (L.tall ? 2 : 6); i++) {
    const x = rng.range(a + 1, b - 1)
    const p = L.pipes.reduce((q, v) => (Math.abs(v - x) < Math.abs(q - x) ? v : q))
    m.rod(p + 0.12 + 0.03 * i, GROUND - 0.2, 0.05, p + 0.12 + 0.03 * i, L.roof + 0.7, 0.05, 0.009, '#1c1d20', Skin.rubber, 4)
  }
  for (const x of L.tall ? [1.6] : [-11.1, 3.5]) { m.box(x - 0.2, 1.5, 0, x + 0.2, 2.1, 0.17, '#6b6e68', Skin.metal); m.box(x - 0.12, 2.35, 0, x + 0.14, 2.62, 0.12, '#4d5552', Skin.metal) }
}

function roof(m: Mesher, L: Layout, rng: ReturnType<typeof random>) {
  const y = L.roof + 0.55
  const tank = (x: number, z: number, r: number, h: number) => {
    for (const dx of [-0.5, 0.5]) m.box(x + dx * r - 0.07, y - 0.5, z - r, x + dx * r + 0.07, y + 0.75, z + r, TRIM, Skin.concrete)
    m.add(unit, place(x, y + 0.75 + h / 2, z, 0, 0, 0, r, h, r), '#15171a', Skin.rubber)
    for (let i = 1; i < 6; i++) m.add(unit, place(x, y + 0.75 + (h * i) / 6, z, 0, 0, 0, r * 1.035, 0.05, r * 1.035), '#15171a', Skin.rubber)
    m.add(ball, place(x, y + 0.75 + h, z, 0, 0, 0, r, 0.26, r), '#15171a', Skin.rubber)
    m.add(unit, place(x, y + 0.75 + h + 0.25, z, 0, 0, 0, 0.22, 0.12, 0.22), '#15171a', Skin.rubber)
    m.rod(x + r, y + 0.9, z + 0.1, x + r + 0.05, L.roof - 0.2, 0.1, 0.03, '#8f8d84', Skin.metal)
  }
  const dish = (x: number, z: number, turn: number) => {
    const g = new THREE.SphereGeometry(0.62, 16, 5, 0, Math.PI * 2, 0, 0.62)
    m.rod(x, L.roof + 0.7, z, x, y + 1.05, z, 0.025, '#5b5d5c', Skin.metal)
    m.add(g, place(x, y + 0.62, z + 0.42, -1.15, turn, 0), '#8c8f8c', Skin.paint)
    const h = g.clone(); h.scale(1, 1, 1); const ix = h.index!; for (let i = 0; i < ix.count; i += 3) { const q = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, q) } h.computeVertexNormals()
    m.add(h, place(x, y + 0.62, z + 0.42, -1.15, turn, 0), '#7a7d7b', Skin.paint)
  }
  const aerial = (x: number, z: number, h: number, turn: number) => {
    m.rod(x, L.roof + 0.6, z, x + rng.range(-0.08, 0.08), y + h, z, 0.018, '#3a3b3c', Skin.metal)
    const c = Math.cos(turn), s = Math.sin(turn)
    m.rod(x - c * 0.6, y + h - 0.12, z - s * 0.6, x + c * 0.6, y + h - 0.12, z + s * 0.6, 0.011, '#3a3b3c', Skin.metal)
    for (let i = -4; i <= 4; i++) { const q = (0.24 + 0.02 * i) * 1.2; m.rod(x + c * i * 0.14 + s * q, y + h - 0.12, z + s * i * 0.14 - c * q, x + c * i * 0.14 - s * q, y + h - 0.12, z + s * i * 0.14 + c * q, 0.007, '#3a3b3c', Skin.metal, 4) }
  }
  if (L.tall) { tank(-3.1, -1.6, 0.62, 1.25); dish(2.2, -0.5, 0.5); aerial(0.4, -0.8, 2.3, 0.4); aerial(3.6, -1.2, 1.8, 0.9) }
  else {
    tank(-11.6, -1.8, 0.68, 1.35); tank(-9.7, -2.0, 0.6, 1.1); tank(7.2, -1.9, 0.68, 1.35)
    dish(-6.3, -0.5, 0.45); dish(4.4, -0.6, 0.6); dish(12.3, -0.5, 0.35)
    aerial(-3.3, -1.0, 2.5, 0.35); aerial(-13.4, -1.4, 1.9, 0.8); aerial(9.9, -1.2, 2.7, 0.5); aerial(2.4, -1.5, 3.9, 0.9)
  }
}

/** Whoever lives either side. Dark, plain, and set back, so that this block is the one you look at. */
function neighbours(m: Mesher, g: Mesher, L: Layout, rng: ReturnType<typeof random>) {
  const side = (x0: number, x1: number, h: number, z: number, hex: string) => {
    m.box(x0, 0, z - 8, x1, h, z, hex, Skin.plaster)
    m.box(x0 - 0.1, h, z - 8, x1 + 0.1, h + 0.16, z + 0.12, TRIM, Skin.concrete)
    const n = Math.max(1, Math.floor((x1 - x0) / 2.6))
    for (let i = 0; i < n; i++) for (let y = 1.0; y < h - 1.8; y += 2.95) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / n + rng.range(-0.1, 0.1)
      m.box(x - 0.68, y - 0.08, z, x + 0.68, y, z + 0.12, TRIM, Skin.concrete)
      m.box(x - 0.75, y + 1.5, z, x + 0.75, y + 1.57, z + 0.42, TRIM, Skin.concrete)
      m.quad([x - 0.6, y, z + 0.01], [x + 0.6, y, z + 0.01], [x + 0.6, y + 1.42, z + 0.01], [x - 0.6, y + 1.42, z + 0.01], '#0e1116', Skin.paint)
      for (const q of [-0.6, -0.02, 0.56]) m.box(x + q, y, z + 0.01, x + q + 0.045, y + 1.42, z + 0.05, '#4c4a42', Skin.paint)
      for (const s of [-1, 1]) g.quad([x + (s < 0 ? -0.56 : 0.02), y, z + 0.03], [x + (s < 0 ? -0.02 : 0.56), y, z + 0.03 + rng.range(-0.015, 0.015)], [x + (s < 0 ? -0.02 : 0.56), y + 1.42, z + 0.03], [x + (s < 0 ? -0.56 : 0.02), y + 1.42, z + 0.03 + rng.range(-0.015, 0.015)], '#ffffff', 0)
    }
  }
  side(L.left - 15, L.left - 1.5, L.roof - 3.4, -0.7, '#77736a')
  side(L.right + 1.6, L.right + 17, L.roof + 2.6, -1.2, '#6d6a6c')
}
