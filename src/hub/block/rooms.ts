import * as THREE from 'three/webgpu'
import { attribute, float, Fn, mix, positionLocal, positionPrevious, positionWorld, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl'
import { clamp, damp, random } from '@core/feel'
import { manifest, worlds, type World } from '../worlds.ts'
import { litBy, swaying } from './dressing.ts'
import { uEye, type Glow } from './light.ts'
import type { Layout, Opening } from './layout.ts'
import { file } from '@core/files'

const COLS = 6, ROWS = 4, TW = 384, TH = 240

export interface Room {
  o: Opening
  world: World
  /** Its place in the light arrays. */
  k: number
  /** Where its picture hangs, and how big. */
  at: THREE.Vector3
  w: number
  h: number
  /** How much of the picture fits between the neighbours' walls: left, bottom, right, top as fractions of it. */
  cut: [number, number, number, number]
  /** The middle of the pane you would climb through. */
  way: THREE.Vector2
  /** 0 off, 1 as usual, more while someone is looking at it. */
  on: number
  want: number
  delay: number
  colour: THREE.Color
  /** What makes its picture readable from across the street, and what that is while its loop plays. */
  gain: number
  seen: number
  /** 0..1: how far the light spills out, and how far the curtains have been pulled aside. */
  spill: number
  open: number
  pull: number
  shown: number
  flicker: (t: number) => number
}

/** The picture hangs at the back of the room, on the line from the opposite window, so from there it is centred. */
function hang(o: Opening, eye: THREE.Vector3, tall: boolean) {
  const depth = tall ? 0.85 : 1.15
  const span = eye.z - o.z
  const x = o.x + ((o.x - eye.x) / span) * depth
  const y = o.y + ((o.y - (tall ? o.y : eye.y)) / span) * depth
  const h = Math.max(o.h * 1.06 + (tall ? 0.62 : 0.34), (o.w * 1.06 + 0.4) / 1.6)
  return { at: new THREE.Vector3(x, y, o.z - 0.24 - depth), w: h * 1.6, h }
}

/** The walls either side, the floor and the ceiling are halfway to the next opening. */
function crop(o: Opening, all: Opening[], p: { at: THREE.Vector3; w: number; h: number }): [number, number, number, number] {
  let l = -Infinity, r = Infinity, b = -Infinity, t = Infinity
  for (const q of all) {
    if (q === o) continue
    const gapX = Math.abs(q.x - o.x) - (q.w + o.w) / 2, gapY = Math.abs(q.y - o.y) - (q.h + o.h) / 2
    if (gapX > 0 && gapY < 0.3) { if (q.x < o.x) l = Math.max(l, o.x - o.w / 2 - gapX / 2); else r = Math.min(r, o.x + o.w / 2 + gapX / 2) }
    if (gapY > 0 && gapX < 0.3) { if (q.y < o.y) b = Math.max(b, o.y - o.h / 2 - gapY / 2); else t = Math.min(t, o.y + o.h / 2 + gapY / 2) }
  }
  const u = (x: number) => clamp((x - p.at.x) / p.w + 0.5), v = (y: number) => clamp((y - p.at.y) / p.h + 0.5)
  return [u(l), v(b), u(r), v(t)]
}

/** Windows with a bar down the middle are entered to one side of it. */
function pane(o: Opening) {
  const split = o.kind === 'single' || o.kind === 'tall' || o.kind === 'vent' || o.kind === 'landing'
  return new THREE.Vector2(o.x + (split ? (o.x > 0 ? 1 : -1) * o.w * 0.25 : 0), o.y - (o.kind === 'landing' ? o.h / 8 : 0))
}

/** Until a world brings a photograph: a room with a lamp in it, out of focus. */
function paintRoom(c: CanvasRenderingContext2D, x: number, y: number, light: string, seed: string) {
  const rng = random(seed)
  const col = new THREE.Color(light)
  const css = (k: number, lift = 0) => { const q = col.clone().multiplyScalar(k); q.r += lift; q.g += lift; q.b += lift * 1.2; return `#${q.getHexString()}` }
  c.save()
  c.beginPath(); c.rect(x, y, TW, TH); c.clip()
  c.translate(x, y)
  c.fillStyle = css(0.32); c.fillRect(0, 0, TW, TH)
  const lx = rng.range(0.25, 0.75) * TW, ly = rng.range(0.2, 0.4) * TH
  const g = c.createRadialGradient(lx, ly, 4, lx, ly + 20, TW * 0.75)
  g.addColorStop(0, css(1.15, 0.22)); g.addColorStop(0.18, css(0.95, 0.03)); g.addColorStop(0.5, css(0.45)); g.addColorStop(1, css(0.1))
  c.fillStyle = g; c.fillRect(0, 0, TW, TH)
  c.filter = 'blur(4.5px)'
  c.fillStyle = css(0.1); c.fillRect(0, TH * 0.86, TW, TH * 0.2)
  const dark = (k = 0.07) => { c.fillStyle = css(k) }
  dark(0.14)
  for (let i = 0; i < 2; i++) { const w = rng.range(34, 60), px = rng.range(20, TW - 80); c.fillRect(px, rng.range(40, 70), w, w * 0.75) }
  dark()
  const sx = rng.chance(0.5) ? rng.range(0, 40) : rng.range(TW - 130, TW - 90)
  c.fillRect(sx, TH * 0.36, 92, TH * 0.6)
  for (let i = 0; i < 12; i++) { c.fillStyle = css(rng.range(0.12, 0.4)); c.fillRect(sx + 8 + (i % 6) * 13, TH * (i < 6 ? 0.42 : 0.62), 9, 26) }
  dark()
  const tx = TW * rng.range(0.35, 0.6)
  c.fillRect(tx, TH * 0.7, 110, 9); c.fillRect(tx + 8, TH * 0.7, 6, 80); c.fillRect(tx + 96, TH * 0.7, 6, 80)
  c.beginPath(); c.ellipse(tx + 40, TH * 0.64, 15, 17, 0, 0, 7); c.fill()
  c.filter = 'blur(2.2px)'
  c.fillStyle = css(1.2, 0.5); c.beginPath(); c.moveTo(lx - 15, ly + 12); c.lineTo(lx - 7, ly - 8); c.lineTo(lx + 7, ly - 8); c.lineTo(lx + 15, ly + 12); c.fill()
  c.filter = 'none'
  c.restore()
}

const readable = (luma: number) => clamp(0.36 / Math.max(0.05, luma), 1.05, 2.7)

export function rooms(L: Layout, light: Glow, eye: THREE.Vector3, uTime: any, reduced: boolean) {
  const group = new THREE.Group()
  const canvas = document.createElement('canvas')
  canvas.width = COLS * TW; canvas.height = ROWS * TH
  const c = canvas.getContext('2d')!
  const atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.generateMipmaps = true
  atlas.minFilter = THREE.LinearMipmapLinearFilter
  atlas.anisotropy = 4
  const slot = (slug: string) => { const i = worlds.findIndex((w) => w.slug === slug); return { x: (i % COLS) * TW, y: Math.floor(i / COLS) * TH } }

  const list: Room[] = []
  const rng = random('rooms')
  for (const o of L.openings) {
    if (!o.slug) continue
    const world = worlds.find((w) => w.slug === o.slug)!
    const s = slot(world.slug)
    paintRoom(c, s.x, s.y, world.light, world.slug)
    const seed = rng.range(0, 100)
    const hung = hang(o, eye, L.tall)
    list.push({
      o, world, k: light.indexOf.get(o.i)!, ...hung, cut: crop(o, L.openings, hung), way: pane(o), on: 0, want: 1, delay: 0,
      colour: new THREE.Color(world.light), gain: 1.35, seen: 0, spill: 0, open: 0, pull: 0, shown: 1.35, flicker: flickerOf(world.slug, seed),
    })
  }

  function retune(r: Room, m: { glow?: string; luma?: number } | undefined) {
    if (!m?.glow) return
    // Some worlds are nearly black on purpose. From across a street they still have to read as somebody being in.
    r.gain = readable(m.luma ?? 0.3)
    const seen = new THREE.Color(m.glow)
    const peak = Math.max(seen.r, seen.g, seen.b, 0.001)
    r.colour.set(r.world.light).lerp(seen.multiplyScalar(0.8 / peak), 0.45)
  }
  const ready = (async () => {
    if (!Object.values(manifest.worlds).some((w) => w.poster)) return
    const img = await photo('/hub/windows.webp?' + manifest.version)
    for (const r of list) {
      if (!r.world.poster) continue
      const s = slot(r.world.slug)
      c.clearRect(s.x, s.y, TW, TH)
      c.drawImage(img, s.x, s.y, TW, TH, s.x, s.y, TW, TH)
      retune(r, manifest.worlds[r.world.slug])
    }
    atlas.needsUpdate = true
  })().catch(() => {})

  let meter: CanvasRenderingContext2D | null = null
  /** A photograph that was not in the sheet: hung at once, and measured here for the light it gives. */
  async function take(slug: string, url: string) {
    const r = list.find((q) => q.world.slug === slug)
    if (!r) return
    const img = await photo(url)
    const s = slot(slug)
    const k = Math.max(TW / img.naturalWidth, TH / img.naturalHeight), w = TW / k, h = TH / k
    c.imageSmoothingQuality = 'high'
    c.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, s.x, s.y, TW, TH)
    meter ??= Object.assign(document.createElement('canvas'), { width: 24, height: 15 }).getContext('2d', { willReadFrequently: true })!
    meter.drawImage(canvas, s.x, s.y, TW, TH, 0, 0, 24, 15)
    const d = meter.getImageData(0, 0, 24, 15).data
    const sum = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j]
    const [red, green, blue] = sum.map((v) => Math.round(v / (d.length / 4)))
    retune(r, { glow: '#' + [red, green, blue].map((v) => v.toString(16).padStart(2, '0')).join(''), luma: (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255 })
    atlas.needsUpdate = true
  }

  // --- what is in the room: the picture, and walls that run from the window back to its edges
  const uGain = uniformArray(light.lit.map(() => new THREE.Vector4(1, 1, 1, 0)), 'vec4') as any
  /** How far each window's curtains are pulled aside, now and one frame ago. */
  const uOpen = uniformArray(light.lit.map(() => new THREE.Vector4()), 'vec4') as any
  const pos: number[] = [], auv: number[] = [], which: number[] = [], deep: number[] = []
  const put = (p: number[], u: number, v: number, k: number, d: number) => { pos.push(...p); auv.push(u, v); which.push(k); deep.push(d) }
  for (const r of list) {
    const { o, at, w, h, k } = r
    const s = slot(r.world.slug)
    const U = (f: number) => (s.x + 3 + f * (TW - 6)) / canvas.width
    const V = (f: number) => 1 - (s.y + 3 + (1 - f) * (TH - 6)) / canvas.height
    const [cl, cb, cr, ct] = r.cut
    const l = at.x + (cl - 0.5) * w, rr = at.x + (cr - 0.5) * w, b = at.y + (cb - 0.5) * h, t = at.y + (ct - 0.5) * h
    const quad = (v: [number[], number, number, number][]) => { for (const i of [0, 1, 2, 0, 2, 3]) put(v[i][0], U(v[i][1]), V(v[i][2]), k, v[i][3]) }
    quad([[[l, b, at.z], cl, cb, 0], [[rr, b, at.z], cr, cb, 0], [[rr, t, at.z], cr, ct, 0], [[l, t, at.z], cl, ct, 0]])
    const e = 0.03, z0 = o.z - 0.23
    const a = [o.x - o.w / 2 - e, o.y - o.h / 2 - e, o.x + o.w / 2 + e, o.y + o.h / 2 + e]
    quad([[[a[0], a[1], z0], 0, 0, 1], [[l, b, at.z], 0.02, 0.02, 0.35], [[l, t, at.z], 0.02, 0.98, 0.35], [[a[0], a[3], z0], 0, 1, 1]])
    quad([[[rr, b, at.z], 0.98, 0.02, 0.35], [[a[2], a[1], z0], 1, 0, 1], [[a[2], a[3], z0], 1, 1, 1], [[rr, t, at.z], 0.98, 0.98, 0.35]])
    quad([[[a[0], a[1], z0], 0, 0, 1], [[a[2], a[1], z0], 1, 0, 1], [[rr, b, at.z], 0.98, 0.02, 0.35], [[l, b, at.z], 0.02, 0.02, 0.35]])
    quad([[[l, t, at.z], 0.02, 0.98, 0.35], [[rr, t, at.z], 0.98, 0.98, 0.35], [[a[2], a[3], z0], 1, 1, 1], [[a[0], a[3], z0], 0, 1, 1]])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('auv', new THREE.Float32BufferAttribute(auv, 2))
  g.setAttribute('which', new THREE.Float32BufferAttribute(which, 1))
  g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1))
  const pm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const at2: any = attribute('auv', 'vec2')
  const d: any = attribute('deep', 'float')
  const wall = smoothstep(0.05, 0.3, d)
  const gain = uGain.element((attribute('which', 'float') as any).add(0.5).toInt())
  const crisp = texture(atlas, at2).rgb as any
  const soft = (texture(atlas, at2) as any).level(4.4).rgb
  pm.colorNode = mix(crisp, soft.mul(mix(float(0.62), float(0.16), d)), wall).mul(gain.xyz)
  const pictures = new THREE.Mesh(g, pm)
  pictures.frustumCulled = false
  group.add(pictures)

  const tile = (slug: string): [number, number, number, number] => {
    const s = slot(slug)
    return [(s.x + 3) / canvas.width, 1 - (s.y + TH - 3) / canvas.height, (s.x + TW - 3) / canvas.width, 1 - (s.y + 3) / canvas.height]
  }
  const curtains = drapes(L, light, list, atlas, uGain, uOpen, uTime, reduced, slot, canvas)
  group.add(curtains.mesh)
  const lamps = visitLamps(light)
  group.add(lamps)

  return { group, list, sheet: { atlas, tile }, uGain, uOpen, ready, take, walker: curtains.walker }
}

/** Light has habits. A television never holds still, a match shivers, a tube light just hums. */
function flickerOf(slug: string, seed: number): (t: number) => number {
  const n = (t: number) => Math.sin(t * 1.7 + seed) * 0.5 + Math.sin(t * 4.3 + seed * 2.1) * 0.3 + Math.sin(t * 9.1 + seed * 0.7) * 0.2
  switch (slug) {
    case 'static': return (t) => 1 + 0.1 * n(t * 1.6) + 0.05 * Math.sin(t * 13 + seed)
    case 'match': return (t) => 0.86 + 0.16 * n(t * 1.3)
    case 'party': return (t) => 1 + 0.14 * Math.sin(t * 2.1)
    case 'train': return (t) => 1 + 0.05 * n(t)
    case 'backseat': return (t) => 0.78 + 0.5 * Math.max(0, Math.sin(t * 0.9 + seed)) ** 6
    case 'tadka': case 'chai': return (t) => 1 + 0.05 * n(t * 1.2)
    case 'powercut': return (t) => 0.9 + 0.06 * n(t * 0.8)
    default: return () => 1
  }
}

function drapes(L: Layout, light: Glow, list: Room[], atlas: THREE.Texture, uGain: any, uOpen: any, uTime: any, reduced: boolean, slot: (s: string) => { x: number; y: number }, canvas: HTMLCanvasElement) {
  const rng = random('cloth')
  const pos: number[] = [], tint: number[] = [], info: number[] = [], pic: number[] = [], tile: number[] = [], rail: number[] = [], index: number[] = []
  const col = new THREE.Color()
  const none = [0, 0, 1, 1]
  function cloth(o: Opening, x0: number, x1: number, y0: number, y1: number, hex: string, sheer: number, folds: number, part: number, deep = 0.34) {
    const k = light.indexOf.get(o.i) ?? -1
    const room = list.find((r) => r.o === o)
    const p = room ? [room.at.x, room.at.y, room.w, room.h] : none
    const s = room ? slot(room.world.slug) : { x: 0, y: 0 }
    col.set(hex)
    const nx = Math.max(6, Math.round(folds * 7)), ny = 7
    const from = pos.length / 3
    const seed = rng.range(0, 20)
    // The end that stays put when somebody pulls the curtain aside. One that covers the whole window has none.
    const fixed = x1 - x0 > o.w * 0.7 ? [0, 0] : [(x0 + x1) / 2 < o.x ? x0 : x1, 1]
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny
      const f = u * folds * Math.PI * 2 + seed
      // Gathered at the rail, looser towards the floor.
      const z = o.z - deep + Math.sin(f + Math.sin(v * 2.2 + seed) * 0.5) * (0.026 + 0.022 * v)
      const waist = part * 0.12 * Math.sin(Math.PI * Math.min(1, v * 1.15)) * (x1 - x0)
      pos.push(x0 + (x1 - x0) * u + waist * (part > 0 ? 1 - u : u), y1 + (y0 - y1) * v, z)
      tint.push(col.r, col.g, col.b)
      info.push(k, sheer, f, v)
      pic.push(...p)
      rail.push(...fixed)
      tile.push(s.x / canvas.width, s.y / canvas.height)
      if (i < nx && j < ny) { const a = from + j * (nx + 1) + i; index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
    }
  }
  for (const o of L.openings) {
    const l = o.x - o.w / 2 - 0.05, r = o.x + o.w / 2 + 0.05, b = o.y - o.h / 2 - 0.04, t = o.y + o.h / 2 + 0.03
    const lit = !!o.slug
    const w = r - l
    const q = lit ? rng.range(0.15, 0.2) : rng.range(0.22, 0.42)
    if (o.drape === 'pair') { cloth(o, l, l + w * q, b, t, o.cloth, 0.12, w * q * 11, -1); cloth(o, r - w * q * rng.range(0.8, 1.2), r, b, t, o.cloth, 0.12, w * q * 11, 1) }
    else if (o.drape === 'left') cloth(o, l, l + w * q * 1.35, b, t, o.cloth, 0.15, w * q * 13, -1)
    else if (o.drape === 'right') cloth(o, r - w * q * 1.35, r, b, t, o.cloth, 0.15, w * q * 13, 1)
    else if (o.drape === 'drawn') { const s = rng.range(0.44, 0.56); cloth(o, l, l + w * s + 0.02, b, t, o.cloth, 0.05, w * 4.4, 0); cloth(o, l + w * s, r, b, t, o.cloth, 0.05, w * 4.2, 0) }
    else if (o.drape === 'sheer') { cloth(o, l, l + w * 0.36, b, t, o.cloth, 0.72, w * 2.6, 0); cloth(o, r - w * 0.24, r, b, t, o.cloth, 0.72, w * 2, 0) }
    else if (o.drape === 'lace') { cloth(o, l, l + w * 0.27, b, t, o.cloth, 0.5, w * 2.2, -0.6); cloth(o, r - w * 0.27, r, b, t, o.cloth, 0.5, w * 2.2, 0.6); cloth(o, l, r, t - o.h * 0.2, t, o.cloth, 0.5, w * 4, 0) }
    else if (o.drape === 'cafe') cloth(o, l, r, b, b + o.h * 0.36, o.cloth, 0.35, w * 4, 0)
    else if (o.drape === 'wall') { cloth(o, l - 0.9, r + 0.9, b - 0.5, t + 0.6, o.cloth, 0.02, 0.01, 0, 1.5); cloth(o, l, l + w * 0.16, b, t, '#6d5a4a', 0.05, w * 1.8, -1) }
    else if (o.drape === 'blind') cloth(o, l + 0.04, r - 0.04, b + o.h * rng.range(0.2, 0.6), t, '#a39a82', 0.03, 0.01, 0)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4))
  g.setAttribute('pic', new THREE.Float32BufferAttribute(pic, 4))
  g.setAttribute('tile', new THREE.Float32BufferAttribute(tile, 2))
  g.setAttribute('rail', new THREE.Float32BufferAttribute(rail, 2))
  g.setIndex(index)

  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const I: any = attribute('info', 'vec4')
  const T: any = attribute('tint', 'vec3')
  const Q: any = attribute('pic', 'vec4')
  const P: any = positionWorld
  if (!reduced) {
    const p: any = positionLocal
    const R: any = attribute('rail', 'vec2')
    const free = I.w.mul(I.w)
    const pulled = uOpen.element(I.x.add(0.5).toInt().max(0))
    m.positionNode = swaying(uTime, (t, before) => {
      const gust = t.mul(0.7).add(p.x.mul(0.35)).sin().mul(0.5).add(t.mul(0.31).add(p.y).sin().mul(0.5))
      // The rail moves first and the hem comes after.
      const aside = R.x.sub(p.x).mul(R.y).mul(before ? pulled.y : pulled.x).mul(I.w.mul(-0.14).add(0.46))
      return vec3(gust.mul(free).mul(0.018).add(aside), 0, t.mul(1.6).add(I.z.mul(0.5)).sin().mul(0.5).add(gust).mul(free).mul(0.03))
    })
  }
  const k = I.x.add(0.5).toInt().max(0)
  const has = I.x.greaterThan(-0.5)
  const fold = I.z.sin()
  const power = light.uPower.element(k)
  // Look through the weave to where the picture hangs and take a very blurred piece of it.
  const V = P.sub(uEye)
  const back = Q.z.greaterThan(1.001)
  const hit = P.xy.add(V.xy.div(V.z).mul(-0.9))
  const at = hit.sub(Q.xy).div(Q.zw).add(0.5).clamp(0.02, 0.98)
  const where = vec2((attribute('tile', 'vec2') as any).x.add(at.x.mul(TW / canvas.width)), float(1).sub((attribute('tile', 'vec2') as any).y.add(at.y.oneMinus().mul(TH / canvas.height))))
  const blurred = (texture(atlas, where) as any).level(3.1).rgb.mul(uGain.element(k).xyz)
  const walker: any = uniform(new THREE.Vector4(-1, 0, 0, 0))
  const body = figure(P.xy.sub(walker.yz), walker.w)
  const shadow = I.x.sub(walker.x).abs().lessThan(0.5).select(body.mul(0.86).oneMinus(), float(1))
  const through = power.xyz.mul(T).mul(fold.mul(0.17).add(0.34)).mul(I.w.mul(-0.22).add(1.1))
  const veil = back.select(blurred.mul(mix(vec3(1), T, 0.5)).mul(fold.mul(0.1).add(0.72)), vec3(0))
  const street = T.mul(vec3(0.021, 0.027, 0.044).mul(fold.mul(0.35).add(0.65))).add(T.mul(vec3(0.05, 0.028, 0.012)).mul(smoothstep(8, 1, P.y)))
  m.colorNode = has.select(mix(through.mul(shadow), veil, I.y), vec3(0)).add(street)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  return { mesh, walker }
}

/** The outline of somebody walking, softened by a curtain. `p` is measured from the floor under their hips. */
export const figure = Fn(([p, phase]: any[]) => {
  const limb = (a: any, b: any, r: number) => { const pa = p.sub(a), ba = b.sub(a); const h = pa.dot(ba).div(ba.dot(ba)).clamp(0, 1); return pa.sub(ba.mul(h)).length().sub(r) }
  const s = phase.sin()
  const bob = phase.mul(2).cos().mul(0.012)
  const head = p.sub(vec2(0.02, bob.add(1.57))).div(vec2(0.86, 1.08)).length().sub(0.1)
  const neck = limb(vec2(0.01, bob.add(1.36)), vec2(0.015, bob.add(1.5)), 0.045)
  const chest = limb(vec2(0, bob.add(1.0)), vec2(0.0, bob.add(1.29)), 0.145)
  const hips = limb(vec2(0, bob.add(0.86)), vec2(0, bob.add(1.05)), 0.125)
  const arm = limb(vec2(0, bob.add(1.32)), vec2(s.mul(-0.17), bob.add(0.98)), 0.05).min(limb(vec2(s.mul(-0.17), bob.add(0.98)), vec2(s.mul(-0.2).add(0.09), bob.add(0.78)), 0.04))
  const legA = limb(vec2(0, 0.88), vec2(s.mul(0.24), 0.04), 0.075)
  const legB = limb(vec2(0, 0.88), vec2(s.mul(-0.24), 0.04), 0.075)
  const d = head.min(neck).min(chest).min(hips).min(arm).min(legA).min(legB)
  return smoothstep(0.05, -0.035, d)
}) as any

/** The same somebody, facing you. `wave` lifts a hand and moves it. */
export const facing = Fn(([p, lift, sway]: any[]) => {
  const limb = (a: any, b: any, r: number) => { const pa = p.sub(a), ba = b.sub(a); const h = pa.dot(ba).div(ba.dot(ba)).clamp(0, 1); return pa.sub(ba.mul(h)).length().sub(r) }
  const head = p.sub(vec2(sway.mul(0.012), 1.57)).div(vec2(0.82, 1.06)).length().sub(0.103)
  const neck = limb(vec2(0, 1.36), vec2(0, 1.5), 0.05)
  const chest = limb(vec2(-0.1, 1.3), vec2(0.1, 1.3), 0.095).min(limb(vec2(-0.06, 1.02), vec2(0.06, 1.02), 0.13)).min(limb(vec2(0, 1.0), vec2(0, 1.28), 0.155))
  const legs = limb(vec2(-0.08, 0.9), vec2(-0.09, 0.02), 0.085).min(limb(vec2(0.08, 0.9), vec2(0.09, 0.02), 0.085))
  const still = limb(vec2(-0.2, 1.3), vec2(-0.25, 1.02), 0.05).min(limb(vec2(-0.25, 1.02), vec2(-0.22, 0.78), 0.042))
  const elbow = mix(vec2(0.25, 1.02), vec2(0.37, 1.2), lift)
  const hand = mix(vec2(0.22, 0.78), vec2(sway.mul(0.12).add(0.4), 1.5), lift)
  const other = limb(vec2(0.2, 1.3), elbow, 0.05).min(limb(elbow, hand, 0.04)).min(p.sub(hand.add(vec2(sway.mul(0.02).mul(lift), lift.mul(0.055)))).div(vec2(0.85, 1.25)).length().sub(0.047))
  return smoothstep(0.02, -0.02, head.min(neck).min(chest).min(legs).min(still).min(other))
}) as any

/** One enamel shade by every window. It is lit once you have been in, and stays lit. */
function visitLamps(light: Glow) {
  const at = light.lit.map((o, i) => ({ i, o, p: light.lampAt[i] })).filter((l) => l.o.slug)
  const shade = new THREE.CylinderGeometry(0.028, 0.115, 0.1, 18, 1, true)
  shade.translate(0, 0.03, 0)
  const arm = new THREE.TorusGeometry(0.09, 0.009, 6, 12, Math.PI)
  arm.rotateY(Math.PI / 2); arm.translate(0, 0.08, -0.1)
  const bulb = new THREE.SphereGeometry(0.036, 12, 8)
  const lampUniform = (k: any) => light.uPower.element(k).w
  const make = (geo: THREE.BufferGeometry, kind: 'shade' | 'arm' | 'bulb') => {
    geo = geo.clone()
    geo.setAttribute('lampIndex', new THREE.InstancedBufferAttribute(new Float32Array(at.map((l) => l.i)), 1))
    let m: THREE.NodeMaterial
    if (kind === 'bulb') {
      m = new THREE.MeshBasicNodeMaterial()
      m.colorNode = mix(vec3(0.012, 0.012, 0.013), vec3(9, 4.6, 1.7), lampUniform((attribute('lampIndex', 'float') as any).add(0.5).toInt()))
    } else {
      const paint = kind === 'shade' ? vec3(0.03, 0.062, 0.054) : vec3(0.02, 0.02, 0.021)
      const e = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5 })
      e.colorNode = paint
      e.emissiveNode = litBy(light, paint)
      m = e
    }
    const mesh = new THREE.InstancedMesh(geo, m, at.length)
    const M = new THREE.Matrix4()
    at.forEach((l, i) => mesh.setMatrixAt(i, M.makeTranslation(l.p.x, l.p.y - (kind === 'bulb' ? 0.005 : 0), l.p.z)))
    mesh.frustumCulled = false
    return mesh
  }
  const group = new THREE.Group()
  group.add(make(shade, 'shade'), make(arm, 'arm'), make(bulb, 'bulb'))
  return group
}

/** Without these every window is dark, so what is missing on the other host is looked for beside the page. */
async function photo(url: string) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = file(url)
  await img.decode().catch(() => { img.src = url; return img.decode() })
  return img
}

const clips = new Map<string, Promise<string>>()
/** A loop is fetched whole and played from memory. Safari only plays a file its host will cut into pieces, and not every host does. */
function clip(slug: string): Promise<string> {
  let p = clips.get(slug)
  if (!p) {
    p = fetch(file(`/worlds/${slug}/loop.mp4`)).then((r) => { if (!r.ok) throw new Error('no loop for ' + slug); return r.blob() }).then((b) => URL.createObjectURL(b))
    clips.set(slug, p)
  }
  return p
}

/** Moving pictures for the few windows that are being looked at. Everything else is a still. */
export function cinema(uGain: any, sheet: { atlas: THREE.Texture; tile: (slug: string) => [number, number, number, number] }, size = 4) {
  const group = new THREE.Group()
  const geo = new THREE.PlaneGeometry(1, 1)
  interface Reel { video: HTMLVideoElement; tex: THREE.VideoTexture; mesh: THREE.Mesh; room: Room | null; fade: any; k: any; cut: any; tile: any; want: number; playing: boolean }
  const reels: Reel[] = []
  const failed = new Set<string>()
  // The picture on the screen is averaged over time, and a film is not a thing that stands still: it would leave dots
  // where a hand has been. It says it was miles away a frame ago, so there is nothing to average it with.
  const away = vec3(1e3, 0, 0)
  const tiny = document.createElement('canvas')
  tiny.width = 6; tiny.height = 4
  const eyes = tiny.getContext('2d', { willReadFrequently: true })!
  for (let i = 0; i < size; i++) {
    const video = document.createElement('video')
    video.muted = true; video.loop = true; video.playsInline = true; video.preload = 'none'
    const tex = new THREE.VideoTexture(video)
    tex.colorSpace = THREE.SRGBColorSpace
    // Six times smaller on the wall than on the disk. Without smaller copies, rice is a snowstorm.
    tex.generateMipmaps = true
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.anisotropy = 4
    const fade: any = uniform(0), k: any = uniform(0, 'int'), cut: any = uniform(new THREE.Vector4(0, 0, 1, 1)), tile: any = uniform(new THREE.Vector4(0, 0, 1, 1))
    // Solid, with the photograph behind it mixed in, because only solid things tell the upscaler where they are.
    const m = new THREE.MeshBasicNodeMaterial()
    const at: any = mix(cut.xy, cut.zw, uv())
    m.positionNode = (Fn as any)(() => { (positionPrevious as any).assign((positionLocal as any).add(away)); return positionLocal })()
    m.colorNode = (mix((texture(sheet.atlas, mix(tile.xy, tile.zw, at)) as any).rgb, (texture(tex, at) as any).rgb, fade)).mul(uGain.element(k).xyz)
    const mesh = new THREE.Mesh(geo, m)
    mesh.visible = false
    group.add(mesh)
    const reel: Reel = { video, tex, mesh, room: null, fade, k, cut, tile, want: 0, playing: false }
    video.addEventListener('playing', () => { reel.playing = true })
    video.addEventListener('error', () => { if (reel.room && video.src) failed.add(reel.room.world.slug); reel.playing = false; reel.want = 0 })
    reels.push(reel)
  }
  /** The average colour of what a reel shows, into `live`. From the bake if it knows; a loop it has not seen is read back, seldom. */
  function colour(q: Reel) {
    const track = manifest.worlds[q.room!.world.slug]?.track
    if (track) {
      const f = clamp(Math.floor(q.video.currentTime * 5), 0, track.length / 6 - 1) * 6
      live.setRGB((parseInt(track.slice(f, f + 2), 16) / 255) ** 2.2, (parseInt(track.slice(f + 2, f + 4), 16) / 255) ** 2.2, (parseInt(track.slice(f + 4, f + 6), 16) / 255) ** 2.2)
      return true
    }
    if (turn % 24 > 3) return false
    eyes.drawImage(q.video, 0, 0, 6, 4)
    const d = eyes.getImageData(0, 0, 6, 4).data
    let r = 0, g = 0, b = 0
    for (let i = 0; i < d.length; i += 4) { r += (d[i] / 255) ** 2.2; g += (d[i + 1] / 255) ** 2.2; b += (d[i + 2] / 255) ** 2.2 }
    live.setRGB(r / 24, g / 24, b / 24)
    return true
  }
  let turn = 0
  return {
    group,
    /** `seconds` from now somebody will stand right in front of it. If it goes dark now and then, not at that moment. */
    meet(r: Room, seconds: number) {
      const q = reels.find((q) => q.room === r), at = manifest.worlds[r.world.slug]?.at
      if (!q || at === undefined) return
      const then = performance.now() + seconds * 1000
      const wind = () => { const d = q.video.duration; if (q.room === r) q.video.currentTime = (((at - (then - performance.now()) / 1000) % d) + d) % d }
      // Its film may still be on the way.
      if (q.video.readyState) wind()
      else q.video.addEventListener('loadedmetadata', wind, { once: true })
    },
    on: () => reels.filter((q) => q.room && q.fade.value > 0.5).map((q) => q.room!.o),
    /** The windows that should be moving now, most important first. */
    show(list: Room[]) {
      const wanted = list.filter((r) => r.world.loop && !failed.has(r.world.slug)).slice(0, size)
      for (const q of reels) q.want = q.room && wanted.includes(q.room) ? 1 : 0
      for (const r of wanted) {
        if (reels.some((q) => q.room === r)) continue
        const free = reels.find((q) => !q.room) ?? reels.filter((q) => q.want === 0 && q.fade.value < 0.02)[0]
        if (!free) continue
        free.room = r; free.want = 1; free.playing = false; free.fade.value = 0
        // The film of the last window stops here. Left on, it would come up in this one when it loops or is wound.
        free.video.pause(); free.video.removeAttribute('src'); free.video.load()
        free.tile.value.set(...sheet.tile(r.world.slug))
        free.k.value = r.k
        const [x0, y0, x1, y1] = r.cut
        free.cut.value.set(x0, y0, x1, y1)
        free.mesh.position.set(r.at.x + ((x0 + x1) / 2 - 0.5) * r.w, r.at.y + ((y0 + y1) / 2 - 0.5) * r.h, r.at.z + 0.012)
        free.mesh.scale.set(r.w * (x1 - x0), r.h * (y1 - y0), 1)
        const slug = r.world.slug
        clip(slug).then((src) => { if (free.room === r) { free.video.src = src; free.video.play().catch(() => {}) } }, () => { failed.add(slug); if (free.room === r) free.want = 0 })
      }
    },
    update(dt: number, frame: number) {
      for (const q of reels) {
        const to = q.want && q.playing ? 1 : 0
        q.fade.value = damp(q.fade.value, to, to ? 5 : 3, dt)
        q.mesh.visible = q.fade.value > 0.01
        if (!q.want && q.fade.value < 0.01 && q.room) { q.video.pause(); q.video.removeAttribute('src'); q.video.load(); q.room.seen = 0; q.room = null; q.playing = false }
      }
      // One reel per few frames tells its window what colour it is throwing on the sill.
      if (frame % 3 === 0) {
        const q = reels[turn++ % reels.length]
        if (q.room && q.fade.value > 0.4 && q.video.readyState >= 2 && colour(q)) {
          const lum = live.r * 0.21 + live.g * 0.72 + live.b * 0.07
          const room = q.room as Room & { base?: THREE.Color; mean?: number }
          // An eye that settles on whatever is on now, so a match flaring up does not turn the window white. It never
          // strains for more than the photograph needed: dark on purpose is dark.
          const suits = Math.min(room.gain, readable(Math.pow(lum, 1 / 2.2)))
          room.seen = room.seen ? room.seen + (suits - room.seen) * (suits < room.seen ? 0.5 : 0.1) : suits
          room.base ??= room.colour.clone()
          room.mean = room.mean === undefined ? lum : room.mean * 0.92 + lum * 0.08
          const swing = clamp(lum / Math.max(0.004, room.mean), 0.45, 1.8)
          const peak = Math.max(live.r, live.g, live.b, 0.001)
          mixed.copy(live).multiplyScalar(0.8 / peak).lerp(room.base, 0.45).multiplyScalar(swing)
          room.colour.lerp(mixed, 0.35)
        }
      }
    },
  }
}
const live = new THREE.Color()
const mixed = new THREE.Color()
