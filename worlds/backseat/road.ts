import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { abs, attribute, cameraPosition, color, float, floor, Fn, fract, mix, normalLocal, normalize, positionLocal, positionWorld, smoothstep, uniform, uniformTexture, uv, vec2, vec3, exp, max } from 'three/tsl'
import { colours } from './cloths.ts'
import { random } from '@core/feel'
import { ROADS, roadAt, type Drive, type Kind } from './drive.ts'
import { cloudy } from './noise.ts'
import { places } from './places.ts'
import { box, canvas, paintGeo, pane, tube, wire } from './shapes.ts'

type N = any
type Rnd = ReturnType<typeof random>
export interface Lamp { x: number; y: number; z: number; color: THREE.Color; power: number; leaves: number; wide?: number; cell: Cell }
/** Light from beside the road, out of a shop: it comes and goes over `half` metres either way. `low` ones are strong enough to reach the ceiling. */
export interface Glow { x: -1 | 1; z: number; half: number; color: THREE.Color; k: number; low?: boolean }
export interface Proto {
  group: THREE.Group; lamps: { x: number; y: number; z: number; color: string; power: number; leaves: number; wide?: number }[]; shade?: [number, number]; glows: Glow[]
  /** People slow down here, to this. */
  slow?: number
  /** Metres in, where the car stops for a train. */
  gate?: number
  /** `at` is how far the car is past the start of it. */
  step?: (at: number, d: Drive, time: number) => void
}
export interface Cell { kind: Kind; start: number; len: number; proto: Proto; parity: number }

/** Shared by everything outside: how thick the night is and what colour it glows. */
export const air = { haze: uniform(new THREE.Color('#1a1410')), thick: uniform(0.011), clouds: uniform(0.6), stars: uniform(0), glow: uniform(new THREE.Color('#5a3318')) }

// ---------------------------------------------------------------- pictures
/** Sixteen lit windows: curtains, a grille, somebody's calendar, a tube light, a cupboard with a radio on top. */
function windows() {
  const r = random('windows')
  return canvas(1024, 1024, (c) => {
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 256, y = 768 - Math.floor(i / 4) * 256
      c.save(); c.beginPath(); c.rect(x, y, 256, 256); c.clip(); c.translate(x, y)
      const warm = r.chance(0.68)
      const g = c.createRadialGradient(r.range(60, 200), r.range(10, 70), 10, 128, 110, 230)
      g.addColorStop(0, warm ? '#ffe2ab' : '#e6f3ea'); g.addColorStop(1, warm ? '#9a5a26' : '#6f9288')
      c.fillStyle = g; c.fillRect(0, 0, 256, 256)
      if (r.chance(0.7)) { c.fillStyle = 'rgba(60,34,20,.75)'; c.fillRect(r.range(10, 60), r.range(120, 160), r.range(60, 90), 140) }
      if (r.chance(0.6)) { c.fillStyle = 'rgba(250,245,230,.8)'; c.fillRect(r.range(120, 180), r.range(50, 90), 34, 46); c.fillStyle = 'rgba(180,40,30,.8)'; c.fillRect(r.range(120, 180), 70, 34, 10) }
      if (!warm) { c.fillStyle = '#fbfffb'; c.fillRect(40, 26, 170, 9) }
      const drape = r.pick(['#a33b32', '#3c6d70', '#c79a4b', '#7a4a74', '#d9cfb8', '#4a6b3c'])
      const closed = r.range(0.18, 0.62)
      for (const s of [0, 1]) for (let q = 0; q < 14; q++) {
        const w = (128 * closed) / 14, px = s ? 256 - (q + 1) * w * 1.6 : q * w * 1.6
        c.fillStyle = drape; c.globalAlpha = 0.86; c.fillRect(px, 0, w * 1.7, 256)
        c.fillStyle = q % 2 ? 'rgba(0,0,0,.28)' : 'rgba(255,230,180,.2)'; c.fillRect(px, 0, w * 0.8, 256)
      }
      c.globalAlpha = 1
      c.strokeStyle = 'rgba(16,14,14,.92)'; c.lineWidth = 5
      for (let q = 1; q < 7; q++) { c.beginPath(); c.moveTo((q * 256) / 7, 0); c.lineTo((q * 256) / 7, 256); c.stroke() }
      c.lineWidth = 12; c.strokeRect(0, 0, 256, 256); c.beginPath(); c.moveTo(128, 0); c.lineTo(128, 256); c.moveTo(0, 90); c.lineTo(256, 90); c.stroke()
      c.restore()
    }
  })
}
function boards() {
  const r = random('boards')
  const names = ['SRI KRISHNA STORES', 'NEW LIGHT TAILORS', 'MODERN MEDICALS', 'RAJ ELECTRICALS', 'LUCKY FOOTWEAR', 'S.T.D  I.S.D  P.C.O', 'ANAND SWEETS', 'POPULAR CYCLE MART']
  const cols = [['#7a1f1a', '#f6e3a0'], ['#13406b', '#f3f3e6'], ['#0f5a3a', '#ffffff'], ['#d8a21c', '#3a1410'], ['#4b2362', '#ffd9e6'], ['#e7b80f', '#14140f'], ['#a02a52', '#fff0c4'], ['#1c4f55', '#f8e8c0']]
  return canvas(1024, 1024, (c) => {
    names.forEach((n, i) => {
      const y = i * 128
      c.fillStyle = cols[i][0]; c.fillRect(0, y, 1024, 128)
      c.strokeStyle = cols[i][1]; c.lineWidth = 6; c.strokeRect(12, y + 12, 1000, 104)
      c.fillStyle = cols[i][1]; c.font = '800 76px Helvetica'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 512, y + 68, 920)
      for (let q = 0; q < 60; q++) { c.fillStyle = `rgba(20,14,8,${r.range(0.03, 0.14)})`; c.fillRect(r() * 1024, y + r() * 128, r.range(2, 60), r.range(1, 40)) }
    })
  })
}
/** Tree tops as they are at night: holes of sky in a black shape. */
function foliage(kind: 'broad' | 'palm') {
  const r = random(kind)
  return canvas(1024, 512, (c) => {
    c.clearRect(0, 0, 1024, 512)
    if (kind === 'broad') {
      for (let t = 0; t < 7; t++) {
        const cx = 70 + t * 148 + r.range(-30, 30), top = r.range(60, 200)
        c.strokeStyle = '#3a3226'; c.lineWidth = r.range(8, 16)
        const limb = (x: number, y: number, a: number, l: number, w: number, n: number) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.stroke(); if (n) for (let q = 0; q < 3; q++) limb(X, Y, a + r.range(-0.75, 0.75), l * r.range(0.6, 0.85), w * 0.62, n - 1) }
        limb(cx, 512, -Math.PI / 2 + r.range(-0.1, 0.1), (512 - top) * 0.34, 13, 5)
        for (let q = 0; q < 2600; q++) {
          const a = r() * 6.283, d = Math.sqrt(r()), x = cx + Math.cos(a) * d * 100, y = top + 110 + Math.sin(a) * d * 125
          if (Math.sin(x * 0.045 + t) * Math.cos(y * 0.05 + t * 2) > 0.45) continue
          c.fillStyle = r.pick(['#46512b', '#36411f', '#5c6636', '#2a3318']); c.save(); c.translate(x, y); c.rotate(r() * 6.28); c.beginPath(); c.ellipse(0, 0, r.range(2.5, 5.5), r.range(1.2, 2.6), 0, 0, 7); c.fill(); c.restore()
        }
      }
    } else for (let t = 0; t < 4; t++) {
      const cx = 130 + t * 256, top = r.range(110, 190)
      c.strokeStyle = '#5b5040'; c.lineWidth = 13; c.beginPath(); c.moveTo(cx + r.range(-40, 40), 512); c.quadraticCurveTo(cx + r.range(-30, 30), 330, cx, top); c.stroke()
      for (let q = 0; q < 17; q++) {
        const a = -Math.PI / 2 + ((q - 8) / 8) * 2.3 + r.range(-0.12, 0.12), l = r.range(95, 132)
        const ex = cx + Math.cos(a) * l, ey = top + Math.sin(a) * l * 0.75 + 46, mx = cx + Math.cos(a) * l * 0.55, my = top + Math.sin(a) * l * 0.8 - 14
        for (let k = 0; k <= 34; k++) {
          const u = k / 34, x = (1 - u) ** 2 * cx + 2 * u * (1 - u) * mx + u * u * ex, y = (1 - u) ** 2 * top + 2 * u * (1 - u) * my + u * u * ey
          const L = 34 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12))
          c.strokeStyle = r.pick(['#4c5a2c', '#38441f', '#66743c']); c.lineWidth = 2.4
          for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a + s * 0.95) * L * 0.75, y + Math.sin(a + s * 0.95) * L * 0.55 + L * 0.42); c.stroke() }
        }
      }
    }
  })
}
function signFace(lines: string[]) {
  return canvas(1024, 384, (c) => {
    c.fillStyle = '#0c5a38'; c.fillRect(0, 0, 1024, 384)
    c.strokeStyle = '#eef5ee'; c.lineWidth = 9; c.strokeRect(18, 18, 988, 348)
    c.fillStyle = '#f3f8f2'; c.font = '700 104px Helvetica'; c.textBaseline = 'middle'
    lines.forEach((l, i) => { const [a, b] = l.split('|'); c.textAlign = 'left'; c.fillText(a, 66, 118 + i * 150); c.textAlign = 'right'; c.fillText(b ?? '', 960, 118 + i * 150) })
  })
}

// ---------------------------------------------------------------- materials: one lamp per stretch of road, worked out in place
const toHaze = (c: N): N => {
  const d: N = (positionWorld as N).sub(cameraPosition).length()
  return mix(air.haze, c, exp(d.mul(air.thick).negate()))
}
type Shone = { map: THREE.Texture; lamp: THREE.Vector3; colour: THREE.Vector3; how: THREE.Vector4 }
const own = (k: keyof Shone, v: any): N => (uniform(v) as N).onObjectUpdate(({ object }: any) => object.userData.out[k])
function lampLit(albedo: N, two: boolean): N {
  const n: N = two ? normalize(vec3(normalLocal as N)) : normalLocal
  const to: N = own('lamp', new THREE.Vector3()).sub(positionLocal), d2: N = to.dot(to).add(1.2), c: N = to.normalize().dot(n)
  const e: N = vec3(0.012, 0.012, 0.016).add((air.glow as N).mul(n.y.mul(-0.25).add(0.5)).mul(0.12))
  return albedo.mul(e.add(own('colour', new THREE.Vector3()).mul(two ? abs(c).mul(0.7).add(0.3) : max(c, 0)).div(d2)))
}
const NONE = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t })()
const picture = (): N => (uniformTexture(NONE) as N).onObjectUpdate(({ object }: any) => object.userData.out.map)
const basic = (node: N, o: Partial<THREE.MeshBasicNodeMaterialParameters> = {}, alpha?: N) => {
  const m = new THREE.MeshBasicNodeMaterial(o as any)
  m.colorNode = node
  if (alpha) { m.opacityNode = alpha; m.alphaTest = 0.4 }
  m.fog = false
  return m
}

type Lampish = Proto['lamps'][number]
export interface Heap { solid: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[]; panes: THREE.BufferGeometry[]; boards: THREE.BufferGeometry[]; trees: { map: THREE.Texture; geo: THREE.BufferGeometry }[]; extra: THREE.Mesh[] }
/** What a stretch of road is put together with, for the places that are made elsewhere. */
export interface Kit {
  bundle(): Heap
  assemble(b: Heap, lamps: Lampish[], shade?: [number, number], lit?: Lampish, glows?: Glow[]): Proto
  pole(b: Heap, x: number, z: number, len: number, r: Rnd, h?: number): void
  house(b: Heap, x: number, z: number, w: number, r: Rnd, shop: boolean, glows?: Glow[]): void
  ground(b: Heap, len: number, wide: number, lamps: Lampish[]): void
  treeWall(map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number, off: number): Heap['trees'][number]
  dress(m: THREE.Mesh, map: THREE.Texture, how: THREE.Vector4, l: Lampish): THREE.Mesh
  built: THREE.Material; broad: THREE.Texture; palm: THREE.Texture; blank: THREE.Texture
  colorOf(c: string): THREE.Color
}

/** The road outside, as a treadmill of stretches. The car never moves; the night does. */
export async function road(scene: THREE.Scene, d: Drive) {
  const [plaster, asphalt] = await Promise.all([colours('render'), colours('asphalt')])
  const winTex = windows(), boardTex = boards(), broad = foliage('broad'), palm = foliage('palm')
  const root = new THREE.Group()
  scene.add(root)
  // Two materials for the whole way home: what stands there, and what grows there. `how`: lit by its paint, lit as it is, shining by itself.
  const built = basic((() => { const how: N = own('how', new THREE.Vector4()), tex: N = picture().sample(uv()).rgb.toVar(), vcol: N = attribute('color', 'vec3'); return toHaze(lampLit(tex.mul(vcol.mul(how.x).add(how.y)), false).add(tex.mul(vcol).mul(how.z))) })())
  const grown = (() => { const tex: N = picture().sample(uv()).toVar(); return basic(toHaze(lampLit(tex.rgb, true)), { side: THREE.DoubleSide }, tex.a) })()
  const HOW = { solid: new THREE.Vector4(1, 0, 0), shines: new THREE.Vector4(0, 0, 1), board: new THREE.Vector4(0, 1, 1), plain: new THREE.Vector4(0, 1, 0), sign: new THREE.Vector4(0, 2.2, 1) }
  const dress = (m: THREE.Mesh, map: THREE.Texture, how: THREE.Vector4, l: Proto['lamps'][number]) => { m.userData.out = { map, how, lamp: new THREE.Vector3(l.x, l.y - 0.15, l.z), colour: new THREE.Vector3(...new THREE.Color(l.color).multiplyScalar(l.power * 16).toArray()) } satisfies Shone; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; return m }
  const metres = (g: THREE.BufferGeometry, k: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / k, u.getY(i) / k); return g }

  function assemble(geos: Heap, lamps: Proto['lamps'], shade?: [number, number], lit = lamps[0], glows: Glow[] = []): Proto {
    const group = new THREE.Group()
    const mesh = (list: THREE.BufferGeometry[], map: THREE.Texture, how: THREE.Vector4) => { if (list.length) group.add(dress(new THREE.Mesh(mergeGeometries(list), built), map, how, lit)) }
    if (geos.solid.length) group.add(dress(new THREE.Mesh(metres(mergeGeometries(geos.solid), 2.2), built), plaster, HOW.solid, lit))
    mesh(geos.glow, NONE, HOW.shines); mesh(geos.panes, winTex, HOW.shines); mesh(geos.boards, boardTex, HOW.board)
    for (const t of geos.trees) group.add(dress(new THREE.Mesh(t.geo, grown), t.map, HOW.plain, lit))
    for (const m of geos.extra) group.add(m)
    group.visible = false
    root.add(group)
    return { group, lamps, shade, glows }
  }
  const tint = new Map<string, THREE.Color>()
  const colorOf = (c: string) => { let x = tint.get(c); if (!x) tint.set(c, (x = new THREE.Color(c))); return x }
  const bundle = (): Heap => ({ solid: [], glow: [], panes: [], boards: [], trees: [], extra: [] })
  const treeWall = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number, off: number) => { const g = new THREE.PlaneGeometry(w, h); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * (w / (h * 2)) + off); g.rotateY(ry); g.translate(x, y + h / 2, z); return { map, geo: g } }

  /** Tall road lamp with a bent neck and a cobra head. */
  function lampPost(b: Heap, x: number, h: number, reach: number, z: number, col: string, gain: number) {
    const s = Math.sign(reach)
    b.solid.push(tube([[x, -0.8, z], [x, h * 0.5, z], [x, h - 0.7, z]], 0.075, 7, '#6b6a66'))
    b.solid.push(tube([[x, h - 0.75, z], [x + reach * 0.12, h - 0.2, z], [x + reach * 0.45, h, z], [x + reach, h + 0.05, z]], 0.04, 6, '#6b6a66'))
    const head = new THREE.SphereGeometry(0.2, 12, 8); head.scale(2.1, 0.55, 0.85); head.translate(x + reach + s * 0.2, h + 0.06, z)
    b.solid.push(paintGeo(head, '#54534f'))
    const lens = new THREE.SphereGeometry(0.17, 12, 8); lens.scale(1.9, 0.6, 0.85); lens.translate(x + reach + s * 0.2, h - 0.02, z)
    b.glow.push(paintGeo(lens, col, gain))
  }
  function pole(b: Heap, x: number, z: number, len: number, r: Rnd, h = 7.4) {
    const tilt = r.range(-0.12, 0.12)
    b.solid.push(tube([[x, -0.6, z], [x + tilt, h, z]], 0.1, 7, '#7b776d'))
    for (const [y, w] of [[h - 0.35, 0.85], [h - 0.95, 0.6]] as const) {
      b.solid.push(box(w * 2, 0.08, 0.08, x + tilt, y, z, '#4a4640'))
      for (const k of [-1, -0.4, 0.4, 1]) { b.solid.push(box(0.05, 0.12, 0.05, x + tilt + k * w * 0.92, y + 0.09, z, '#b9b2a4')); b.solid.push(wire([x + tilt + k * w * 0.92, y + 0.13, z], [x + k * w * 0.92, y + 0.13, z - len], 0.42 + 0.12 * Math.abs(k) + r.range(0, 0.1))) }
    }
    // The loose ones that go to houses.
    for (let i = 0; i < 3; i++) b.solid.push(wire([x + tilt, h - 0.6 - i * 0.2, z], [x + r.pick([-6, 14]), r.range(4.4, 6.2), z - r.range(3, 14)], r.range(0.3, 0.9), 0.009))
  }
  function house(b: Heap, x: number, z: number, w: number, r: Rnd, shop: boolean, glows?: Glow[]) {
    const s = x < 0 ? 1 : -1 // faces the road
    const floors = shop ? r.int(2, 4) : r.int(1, 3), dpt = 7
    const c = r.pick(['#d9c7a2', '#a9bfb4', '#c99a86', '#cfd0c4', '#8fa6b8', '#c9b36f', '#b9a4b4'])
    const H = floors * 3.05 + 0.4
    const cx = x - s * (dpt / 2)
    b.solid.push(box(dpt, H, w, cx, H / 2 - 0.4, z, c))
    b.solid.push(box(dpt + 0.3, 0.16, w + 0.2, cx, H - 0.45, z, '#8f8a80'), box(0.14, 0.75, w, x - s * 0.1, H, z, c, 0.85))
    if (r.chance(0.6)) { const t = new THREE.CylinderGeometry(0.62, 0.68, 1.25, 14); t.translate(cx, H + 0.9, z + r.range(-2, 2)); b.solid.push(paintGeo(t, '#15161a')) }
    if (r.chance(0.5)) b.solid.push(tube([[cx, H - 0.4, z + 1], [cx, H + 2.4, z + 1]], 0.022, 4, '#777'), box(1.1, 0.02, 0.02, cx, H + 2.2, z + 1, '#888'), box(0.8, 0.02, 0.02, cx, H + 2.0, z + 1, '#888'))
    b.solid.push(tube([[x + s * 0.09, -0.4, z + w * 0.44], [x + s * 0.09, H - 0.5, z + w * 0.44]], 0.055, 6, '#6a675f'))
    for (let f = shop ? 1 : 0; f < floors; f++) {
      const y = f * 3.05 + 1.45, n = Math.max(1, Math.round(w / 3.1))
      const balcony = f > 0 && r.chance(0.55)
      if (balcony) {
        b.solid.push(box(1.1, 0.12, w * 0.9, x + s * 0.55, y - 1.4, z, '#a9a294'))
        for (let q = 0; q <= 14; q++) b.solid.push(box(0.03, 0.85, 0.03, x + s * 1.05, y - 0.95, z - w * 0.44 + (q * w * 0.88) / 14, '#2c2a2a'))
        b.solid.push(box(0.06, 0.05, w * 0.9, x + s * 1.05, y - 0.52, z, '#33302e'))
        if (r.chance(0.6)) for (let q = 0; q < 5; q++) b.solid.push(box(0.02, r.range(0.4, 0.8), r.range(0.3, 0.6), x + s * 0.98, y - 0.75, z - w * 0.35 + q * 0.75, r.pick(['#c8483a', '#e9e2d0', '#3d6c8f', '#d9a43a', '#6a8f58'])))
      }
      for (let q = 0; q < n; q++) {
        const wz = z - w / 2 + (w * (q + 0.5)) / n, lit = r.chance(shop ? 0.34 : 0.3)
        b.solid.push(box(0.5, 0.07, 1.5, x + s * 0.25, y + 0.72, wz, '#8f897c'), box(0.16, 0.06, 1.3, x + s * 0.05, y - 0.66, wz, '#8f897c'))
        b.panes.push(pane(1.12, 1.25, x + s * 0.02, y, wz, s * (Math.PI / 2), r.int(0, 15), '#ffffff', lit ? r.range(0.5, 1.5) : 0.02))
      }
    }
    if (shop) {
      const n = Math.max(1, Math.round(w / 3.6))
      for (let q = 0; q < n; q++) {
        const wz = z - w / 2 + (w * (q + 0.5)) / n
        const open = r.chance(0.35)
        const g = new THREE.PlaneGeometry(w / n - 0.3, 0.85), u = g.attributes.uv, row = r.int(0, 7)
        for (let i = 0; i < u.count; i++) u.setY(i, 1 - (row + 1 - u.getY(i)) / 8)
        g.rotateY(s * (Math.PI / 2)); g.rotateZ(-s * 0.12); g.translate(x + s * 0.55, 3.05, wz)
        b.boards.push(paintGeo(g, '#ffffff', open ? 0.55 : 0.03))
        b.solid.push(box(0.9, 0.06, w / n - 0.15, x + s * 0.45, 2.5, wz, '#6d675c'))
        if (open) {
          b.panes.push(pane(w / n - 0.5, 2.2, x + s * 0.03, 1.15, wz, s * (Math.PI / 2), r.pick([1, 5, 9, 12]), '#f4fff2', 1.7))
          // Now and then the owner has put a coloured tube behind the glass.
          glows?.push({ x: s < 0 ? 1 : -1, z: wz, half: 9, color: colorOf(r.chance(0.16) ? r.pick(['#ff7fae', '#7dffb4']) : '#e4fff0'), k: 0.35 })
          // tube light over the counter
          b.glow.push(box(0.05, 0.05, 1.2, x + s * 0.85, 2.36, wz, '#e6fff0', 7))
        } else for (let k = 0; k < 11; k++) b.solid.push(box(0.03 + (k % 2) * 0.03, 0.2, w / n - 0.5, x + s * 0.03, k * 0.2 + 0.05, wz, '#7d8488'))
      }
    }
  }
  const ground = (b: Heap, len: number, wide: number, lamps: Proto['lamps']) => {
    const g = new THREE.PlaneGeometry(wide, len); g.rotateX(-Math.PI / 2); g.translate(0, -0.42, -len / 2)
    const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / 4, p.getZ(i) / 4)
    b.extra.push(dress(new THREE.Mesh(paintGeo(g, '#ffffff'), built), asphalt, HOW.plain, lamps[0]))
  }

  const SODIUM = '#ff8a30', MERCURY = '#cfe9dc', TUBE = '#e2fff2'
  function motorway(seed: number, special?: 'bridge' | 'sign'): Proto {
    const r = random('m' + seed), len = ROADS.motorway.cell, b = bundle(), z = -len / 2
    const lamps = [{ x: -4.7, y: 9.6, z, color: SODIUM, power: 1, leaves: 0 }]
    lampPost(b, -7.0, 9.6, 2.1, z, SODIUM, 26); lampPost(b, 8.4, 9.6, -2.1, z, SODIUM, 26); lampPost(b, 8.4, 9.6, 2.1, z, SODIUM, 20)
    b.trees.push(treeWall(broad, len + 1, 9 + r() * 2, -17, -1, z, Math.PI / 2, r()), treeWall(seed % 2 ? palm : broad, len + 1, 11, -27, -1, z, Math.PI / 2, r()), treeWall(broad, len + 1, 9, 26, -1, z, -Math.PI / 2, r()))
    if (seed % 3 === 0) { pole(b, -12, z - 6, len, r, 8.6) }
    ground(b, len, 44, lamps)
    if (special === 'bridge') {
      const c = '#8d877c'
      b.solid.push(box(60, 1.5, 11, 0, 6.0, z - 12, c), box(60, 1.0, 0.25, 0, 7.2, z - 6.6, c), box(60, 1.0, 0.25, 0, 7.2, z - 17.4, c))
      for (const x of [-9.5, 5.4, 14]) b.solid.push(box(0.9, 6.4, 9.4, x, 2.6, z - 12, c))
      for (let q = 0; q < 7; q++) b.solid.push(box(60, 0.5, 0.45, 0, 5.05, z - 7.6 - q * 1.5, '#6f6a60'))
      for (const x of [-6, 3]) b.glow.push(box(0.09, 0.06, 1.4, x, 4.72, z - 12, TUBE, 9))
      return assemble(b, lamps, [z - 6.4, z - 17.6])
    }
    if (special === 'sign') {
      const face = signFace(seed % 2 ? ['Nandipura|14', 'City centre|22'] : ['Nandipura|3', 'Lake Road|5'])
      const g = new THREE.PlaneGeometry(6.4, 2.4); g.translate(-1.4, 6.9, z + 7)
      b.extra.push(dress(new THREE.Mesh(paintGeo(g, '#ffffff', 0.11), built), face, HOW.sign, { ...lamps[0], z: z + 13, y: 8 }))
      b.solid.push(box(0.28, 8.8, 0.28, -6.2, 3.6, z + 6.8, '#77756f'), box(0.28, 8.8, 0.28, 5.2, 3.6, z + 6.8, '#77756f'), box(11.4, 0.2, 0.2, -0.5, 8.0, z + 6.8, '#77756f'), box(11.4, 0.2, 0.2, -0.5, 6.0, z + 6.8, '#77756f'))
      for (let q = 0; q < 12; q++) b.solid.push(tube([[-6.2 + q * 0.95, 6.0, z + 6.7], [-5.7 + q * 0.95, 8.0, z + 6.7]], 0.04, 4, '#77756f'))
    }
    return assemble(b, lamps)
  }
  function town(seed: number): Proto {
    const glows: Glow[] = []
    const r = random('t' + seed), len = ROADS.town.cell, b = bundle(), z = -len / 2
    const left = seed % 2 === 0
    const lamps = [{ x: left ? -4.1 : 5.4, y: 7.2, z, color: seed % 3 === 0 ? TUBE : SODIUM, power: seed % 3 === 0 ? 0.7 : 1, leaves: seed % 3 === 1 ? 0.6 : 0 }]
    lampPost(b, left ? -5.6 : 7.0, 7.2, left ? 1.3 : -1.4, z, lamps[0].color, 24)
    let a = 0
    while (a < len - 3) { const w = Math.min(r.range(5.5, 10), len - a); house(b, -8.2 - r.range(0, 0.6), -a - w / 2, w - 0.15, r, true, glows); a += w }
    a = 0
    while (a < len - 3) { const w = Math.min(r.range(6, 11), len - a); house(b, 11 + r.range(0, 1), -a - w / 2, w - 0.15, r, true, glows); a += w }
    pole(b, left ? 7.6 : -6.2, z - 9, len, r)
    for (let q = 0; q < 4; q++) { const zz = -r() * len; b.solid.push(wire([-8, r.range(5.5, 8), zz], [11, r.range(5.5, 8.5), zz - r.range(-3, 3)], r.range(0.5, 1.3), 0.012)) }
    if (seed % 4 === 2) {
      // Little coloured bulbs strung over the road for some festival that has been.
      const zz = z - 5
      b.solid.push(wire([-8, 6.4, zz], [11, 6.4, zz], 1.0, 0.012))
      for (let q = 1; q < 26; q++) { const k = q / 26, s = new THREE.SphereGeometry(0.045, 6, 5); s.translate(-8 + 19 * k, 6.4 - 4 * k * (1 - k) - 0.07, zz); b.glow.push(paintGeo(s, ['#ff4a2a', '#ffd23a', '#49ff7a', '#4a8cff'][q % 4], 7)) }
    }
    if (seed % 3 === 2) b.trees.push(treeWall(broad, 13, 8, -6.6, 0, z + 8, 0.5, 0.1))
    ground(b, len, 24, lamps)
    return assemble(b, lamps, undefined, undefined, glows)
  }
  function street(seed: number, home = false): Proto {
    const r = random('s' + seed), len = ROADS.street.cell, b = bundle(), z = -len / 2
    // A lamp on the wire pole itself: that is how small streets do it. Outside your own house it stands across the road.
    const lz = home ? z - 5.5 : z, px = home ? 5.6 : -4.9, lx = home ? 4.3 : -3.6, k = home ? -1 : 1
    const lamps = [{ x: lx, y: 6.3, z: lz, color: seed % 3 === 0 && !home ? MERCURY : SODIUM, power: 0.85, leaves: home ? 0.2 : seed % 2 ? 0.95 : 0.35 }]
    pole(b, px, lz, len, r)
    b.solid.push(tube([[px, 6.0, lz], [px + k * 0.5, 6.5, lz], [px + k * 1.2, 6.45, lz]], 0.03, 5, '#66645e'))
    const lens = new THREE.SphereGeometry(0.14, 10, 8); lens.scale(1.5, 0.7, 0.9); lens.translate(px + k * 1.35, 6.38, lz); b.glow.push(paintGeo(lens, lamps[0].color, 20))
    const shade = new THREE.ConeGeometry(0.24, 0.14, 12, 1, true); shade.translate(px + k * 1.35, 6.5, lz); b.solid.push(paintGeo(shade, '#8a887e'))
    let a = 0
    while (a < len - 4) { const w = Math.min(r.range(7, 10.5), len - a); if (home ? a + w < len / 2 - 6.5 || a > len / 2 + 6.5 : r.chance(0.85)) house(b, home ? -6.4 : -9.5 - r.range(0, 1.5), -a - w / 2, w - 1.4, r, false); a += w }
    a = 0
    while (a < len - 4) { const w = Math.min(r.range(7, 10.5), len - a); if (r.chance(0.8)) house(b, 10 + r.range(0, 2), -a - w / 2, w - 1.4, r, false); a += w }
    b.solid.push(box(0.2, 1.5, len, 7.4, 0.3, z, '#a9a79a'))
    if (home) for (const s of [-1, 1]) b.solid.push(box(0.2, 1.6, len / 2 - 9, -3.5, 0.45, z + s * (len / 4 + 4.5), '#b8a98a'), box(2, 0.2, len / 2 - 9, -2.7, -0.4, z + s * (len / 4 + 4.5), '#8f8a80'))
    else b.solid.push(box(0.2, 1.5, len, -6.9, 0.3, z, '#b8a98a'))
    if (home) b.trees.push(treeWall(palm, 12, 9.5, -8.2, 0, z - 12, 1.3, 0.3), treeWall(broad, 14, 8, 7.8, 0, z + 7, -1.2, 0.2))
    else b.trees.push(treeWall(seed % 2 ? broad : palm, 15, 8.5, -6.4, 0, z + r.range(-10, 3), 0.9, r()), treeWall(palm, 15, 9.5, -7.4, 0, z - 9, 1.4, r()), treeWall(broad, 14, 8, 6.4, 0, z + r.range(-8, 8), -1, r()))
    ground(b, len, 20, lamps)
    return assemble(b, lamps)
  }

  const special = places({ bundle, assemble, pole, house, ground, treeWall, dress, built, broad, palm, blank: NONE, colorOf })
  const pools: Record<Kind, Proto[]> = {
    country: special.dark,
    motorway: [motorway(1), motorway(2), motorway(3), motorway(4, 'sign'), motorway(5), motorway(6), motorway(7, 'bridge'), motorway(8), motorway(9, 'sign')],
    town: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => town(i)),
    street: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => street(i)),
  }
  const ours = street(12, true)
  const cells: Cell[] = []
  let soon: null | { thing: (typeof special.due)[number]; at: number } = null
  const lamps: Lamp[] = []
  const glows: { glow: Glow; z: number }[] = []
  const turn: Record<Kind, number> = { motorway: 0, country: 0, town: 0, street: 0 }
  let parity = 0

  function next(kind: Kind) {
    const pool = pools[kind]
    for (let i = 0; i < pool.length; i++) { const p = pool[turn[kind]++ % pool.length]; if (!cells.some((c) => c.proto === p)) return p }
    return null
  }
  const AHEAD: Record<Kind, number> = { motorway: 260, country: 150, town: 150, street: 130 }
  function fill() {
    for (;;) {
      const end = cells.length ? cells[cells.length - 1].start + cells[cells.length - 1].len : d.s - 60
      if (end - d.s > AHEAD[roadAt(d.way)]) break
      // Every stretch is laid for the moment the car will get to it.
      const at = Math.min(d.way < ROADS.street.from ? ROADS.street.from : 1, special.when(d, end - d.s, d.v)), kind = roadAt(at)
      const thing = special.due.find((x) => !x.met && !cells.some((c) => c.proto === x.proto) && (soon ? soon.thing === x && end >= soon.at : at >= x.way && at < x.way + 0.03))
      if (thing) soon = null
      const proto = thing?.proto ?? next(kind)
      if (!proto) break
      cells.push({ kind, start: end, len: thing && thing.proto.gate ? ROADS.country.cell : ROADS[thing ? 'town' : kind].cell, proto, parity: parity++ % 2 })
      proto.group.visible = true
    }
  }

  // Sky: town light on low cloud, holes with a few stars in them.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(230, 48, 24), basic(Fn(() => {
    const v: N = (positionLocal as N).normalize()
    const up: N = v.y.max(0.02)
    const q: N = v.xz.div(up.add(0.18)).mul(0.9).add(vec2(0, drift))
    const n: N = cloudy(q).mul(0.5).add(0.5)
    const cloud: N = smoothstep(float(0.62).sub((air.clouds as N).mul(0.35)), float(0.92).sub((air.clouds as N).mul(0.2)), n)
    const low: N = exp(up.mul(-3.4))
    const night: N = vec3(0.0019, 0.0021, 0.0029).add(vec3(0.0026, 0.0025, 0.0031).mul(low))
    const g: N = (air.glow as N)
    const s: N = v.mul(150), id: N = floor(s), f: N = fract(s).sub(0.5)
    const h: N = fract(id.dot(vec3(12.9898, 78.233, 37.719)).sin().mul(43758.5453))
    const star: N = smoothstep(0.17, 0.02, f.length()).mul(smoothstep(0.988, 1, h)).mul(1.8).mul(air.stars)
    return night.add(g.mul(low.mul(0.34).add(0.018))).add(vec3(star).mul(cloud.oneMinus())).add(g.mul(cloud).mul(low.mul(0.32).add(0.06)))
  })(), { side: THREE.BackSide, depthWrite: false }))
  sky.renderOrder = -10
  sky.frustumCulled = false
  scene.add(sky)
  // It keeps up with the car. It always did.
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), basic(Fn(() => {
    const p: N = (uv() as N).sub(0.5).mul(2), r: N = p.length()
    const seas: N = cloudy(p.mul(2.1).add(3)).mul(0.25).add(0.85)
    const bite: N = smoothstep(0.42, 0.55, p.sub(vec2(-0.2, 0.09)).length())
    return vec3(1, 0.95, 0.84).mul(smoothstep(0.46, 0.43, r)).mul(seas).mul(bite.mul(0.96).add(0.04)).mul(2.6).add(vec3(0.5, 0.42, 0.34).mul(exp(r.mul(-4.6))).mul(0.20)).mul(smoothstep(1, 0.6, r))
  })(), { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  moon.position.set(-128, 116, -92)
  moon.lookAt(0, 0.6, 0.7)
  moon.renderOrder = -9
  scene.add(moon)

  const api = {
    root, sky, moon, lamps, cells, glows, due: special.due,
    /** Start over from here: nobody can see it change through shut eyes. */
    rebuild() { for (const c of cells) c.proto.group.visible = false; cells.length = 0; d.gate = null; soon = null; fill() },
    /** They are about to open their eyes. Whatever there is to see on this part of the way had better be close. */
    waking() {
      const thing = special.due.find((x) => !x.met && Math.abs(x.way - d.way) < 0.035)
      if (!thing) return
      this.rebuild()
      for (const c of cells) c.proto.group.visible = false
      cells.length = 0
      d.v = Math.min(d.v, 8); soon = { thing, at: d.s + (thing.proto.gate ? 24 : 16) }
      fill()
    },
    /** The last stretch: lays the street so that your gate is beside the car when it has gone `to`. */
    arrive(to: number) {
      for (const c of cells) c.proto.group.visible = false
      cells.length = 0
      const len = ROADS.street.cell, gate = to - len / 2, n = Math.ceil((gate - d.s + 60) / len)
      for (let i = -n; i < 4; i++) { const proto = i ? next('street') : ours; if (!proto) continue; cells.push({ kind: 'street', start: gate + i * len, len, proto, parity: parity++ % 2 }); proto.group.visible = true }
    },
    /** How much a bridge overhead is shading the car, 0..1. */
    under: 0,
    step(time: number) {
      if (d.way < 0.02) for (const x of special.due) x.met = false
      while (cells.length && d.s - (cells[0].start + cells[0].len) > 52) cells.shift()!.proto.group.visible = false
      fill()
      lamps.length = glows.length = 0
      d.slow = 99
      let under = 0
      for (const c of cells) {
        const z = d.s - c.start
        c.proto.group.position.z = z
        // What lies behind the back seat nobody can turn far enough to see. Its lamps still shine in.
        c.proto.group.visible = z - c.len < 13
        const x = special.due.find((q) => q.proto === c.proto)
        if (x && z - c.len * 0.5 > 4) x.met = true
        if (c.proto.slow && z > -34 && z < c.len * 0.75) d.slow = c.proto.slow
        if (c.proto.gate !== undefined && z < c.proto.gate && !d.gate) d.gate = { at: c.start + c.proto.gate, waited: 0, open: false }
        c.proto.step?.(z, d, time)
        for (const g of c.proto.glows) glows.push({ glow: g, z: z + g.z })
        const sh = c.proto.shade
        if (sh) under = Math.max(under, Math.min(1, Math.max(0, Math.min((z + sh[0] + 2) / 3, (-(z + sh[1]) + 2) / 3))))
        for (const l of c.proto.lamps) lamps.push({ x: l.x, y: l.y, z: z + l.z, color: colorOf(l.color), power: l.power, leaves: l.leaves, wide: l.wide, cell: c })
      }
      api.under = under
      ;(drift as any).value = -d.s * 0.00012
    },
    /** Every stretch there is, for showing each of them to the graphics card before it is needed. */
    all: [...Object.values(pools).flat(), ...special.due.map((x) => x.proto), ours].map((p) => p.group),
  }
  fill()
  return api
}
const drift = uniform(0)
export type Road = Awaited<ReturnType<typeof road>>

