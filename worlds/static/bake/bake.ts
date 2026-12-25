import * as THREE from 'three/webgpu'
import { cubeTexture, Fn, uv, vec3, vec4 } from 'three/tsl'
import { GLASS } from '../place'
import { room } from './room'
import { badge, television } from './set'

type Canvas = HTMLCanvasElement
interface Tile { x: number; y: number; w: number; h: number }
const PAD = 5

/** One picture for everything small. Colour at full size, normals and roughness at half. */
const ATLAS = { w: 3072, h: 2560 }
const TILES: Record<string, Tile> = {
  clock: { x: 0, y: 0, w: 1024, h: 1024 }, books: { x: 1024, y: 0, w: 1024, h: 1024 }, lace: { x: 2048, y: 0, w: 1024, h: 1024 },
  cup: { x: 0, y: 1024, w: 512, h: 512 }, elephant: { x: 0, y: 1536, w: 512, h: 512 }, leaves: { x: 512, y: 1024, w: 512, h: 512 }, pot: { x: 512, y: 1536, w: 512, h: 512 },
  canvas: { x: 1024, y: 1024, w: 512, h: 512 }, rug: { x: 1024, y: 1536, w: 512, h: 512 }, news: { x: 1536, y: 1024, w: 512, h: 704 }, stand: { x: 1536, y: 1728, w: 320, h: 320 },
  frame: { x: 2048, y: 1024, w: 512, h: 512 }, photo: { x: 2048, y: 1536, w: 512, h: 512 }, glasses: { x: 2560, y: 1024, w: 512, h: 512 },
  badge: { x: 2560, y: 1536, w: 512, h: 128 }, dirt: { x: 2560, y: 1664, w: 256, h: 256 }, artwork: { x: 2816, y: 1664, w: 256, h: 256 }, paper: { x: 2560, y: 1920, w: 128, h: 128 },
  sleeve: { x: 0, y: 2048, w: 1024, h: 512 }, paint: { x: 1024, y: 2048, w: 512, h: 512 }, ceiling: { x: 1536, y: 2048, w: 256, h: 256 },
  brass: { x: 1792, y: 2048, w: 64, h: 64 }, chrome: { x: 1856, y: 2048, w: 64, h: 64 }, plastic: { x: 1920, y: 2048, w: 64, h: 64 },
}
const FROM: [RegExp, string][] = [
  [/mantel_clock_01$/, 'clock'], [/encyclopedia_set_01_paper/, 'paper'], [/encyclopedia/, 'books'], [/tea_set/, 'cup'], [/elephant/, 'elephant'], [/leaves/, 'leaves'], [/dirt/, 'dirt'], [/potted_plant/, 'pot'],
  [/fancy.*canvas/, 'canvas'], [/fancy/, 'frame'], [/artwork/, 'artwork'], [/standing_picture_frame/, 'photo'], [/spectacles/, 'glasses'], [/side_table/, 'stand'],
  [/^(lace|rug|news|badge|paint|ceiling|brass|chrome|plastic)$/, '$'],
]

const canvasOf = (w: number, h: number): [Canvas, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] }
const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055)
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const step3 = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const rgb = (hex: string) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b] }

/** Soft noise, -1..1, that repeats every `n` cells. */
function noise(x: number, y: number, n = 1e6, salt = 0) {
  const h = (i: number, j: number) => { const v = Math.sin((((i % n) + n) % n) * 127.1 + (((j % n) + n) % n) * 311.7 + salt * 74.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1 }
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v)
}

/** Pixels of an image at the size we want, 0..1, as stored. `v` runs down. */
function pixels(image: any, w: number, h: number) {
  const [, c] = canvasOf(w, h)
  c.drawImage(image, 0, 0, w, h)
  const d = c.getImageData(0, 0, w, h).data
  return (u: number, v: number, k: number) => {
    const x = (((u % 1) + 1) % 1) * w - 0.5, y = (((v % 1) + 1) % 1) * h - 0.5
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
    const at = (a: number, b: number) => d[(((b + h) % h) * w + ((a + w) % w)) * 4 + k] / 255
    return mix(mix(at(i, j), at(i + 1, j), fx), mix(at(i, j + 1), at(i + 1, j + 1), fx), fy)
  }
}

export async function bake() {
  const st = (window as any).__stage.stage
  const scene: any = new THREE.Scene()
  const place = await room({ scene } as any)
  const tv = await television()
  scene.add(tv.root)
  scene.updateMatrixWorld(true)
  const pic = scene.userData.pictures
  const notes: string[] = []
  const pictures: Record<string, Canvas> = {}

  // ---------- the room as the dark glass sees it, unrolled
  {
    const cube = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    const eye = new THREE.CubeCamera(0.05, 9, cube)
    eye.position.set(GLASS.x, GLASS.y, GLASS.z + 0.06)
    place.street.intensity = 190; place.fill.intensity = 0.2; place.fill.color.set('#7c8eae'); place.fill.groundColor.set('#7c8eae').multiplyScalar(0.55); place.pane.value = 7
    tv.root.visible = false
    eye.update(st.renderer, scene)
    tv.root.visible = true
    const W = 512, H = 256
    const flat = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false })
    const m = new THREE.NodeMaterial()
    m.fragmentNode = Fn(() => {
      const a = uv().x.sub(0.5).mul(Math.PI * 2)
      const b = uv().y.mul(Math.PI)
      const dir: any = vec3((a as any).cos().mul(b.sin()), b.cos(), a.sin().mul(b.sin()))
      return vec4((cubeTexture as any)(cube.texture, dir).level(0).rgb, 1)
    })()
    const before = st.renderer.getRenderTarget()
    st.renderer.setRenderTarget(flat)
    new THREE.QuadMesh(m).render(st.renderer)
    st.renderer.setRenderTarget(before)
    const half = (await st.renderer.readRenderTargetPixelsAsync(flat, 0, 0, W, H)) as Uint16Array
    const [c, x] = canvasOf(W, H)
    const o = x.createImageData(W, H)
    let top = 0
    const stride = half.length / H
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      for (let k = 0; k < 3; k++) { const v = THREE.DataUtils.fromHalfFloat(half[j * stride + i * 4 + k]); top = Math.max(top, v); o.data[(j * W + i) * 4 + k] = Math.min(1, Math.max(0, v / 4) ** (1 / 2.2)) * 255 }
      o.data[(j * W + i) * 4 + 3] = 255
    }
    x.putImageData(o, 0, 0)
    pictures['room-view'] = c
    notes.push(`brightest reflection ${top.toFixed(2)}`)
  }

  // ---------- what the street lamp shines through, as its projector slide
  {
    const N = 512
    const flowers = pixels(pic.lace.image, 160, 160)
    const [c, x] = canvasOf(N, N)
    const o = x.createImageData(N, N)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const qx = ((i + 0.5) / N - 0.5) * 2, qy = ((j + 0.5) / N - 0.5) * 2
      const sash = step3(0.86, 0.74, Math.abs(qx)) * step3(0.93, 0.84, Math.abs(qy))
      const bars = step3(0.018, 0.05, Math.abs(qx - 0.06)) * step3(0.018, 0.05, Math.abs(qy - 0.16)) * 0.9 + 0.1
      const folds = 0.84 + 0.3 * noise(qx * 5.5 + 40, 4.4, 1e6, 3)
      const v = Math.max(0, sash * bars * (1 - 0.46 * flowers(qx * 0.62, 1 - qy * 0.62, 0)) * folds)
      const p = (j * N + i) * 4
      o.data[p] = o.data[p + 1] = o.data[p + 2] = Math.min(1, v) * 255
      o.data[p + 3] = 255
    }
    x.putImageData(o, 0, 0)
    pictures['slide-view'] = c
  }

  // ---------- pictures for the big surfaces
  const sheet = (name: string, w: number, h: number, dw: number, dh: number) => {
    const s = { col: canvasOf(w, h), nor: canvasOf(dw, dh), arm: canvasOf(dw, dh) }
    s.nor[1].fillStyle = 'rgb(128,128,255)'; s.nor[1].fillRect(0, 0, dw, dh)
    s.arm[1].fillStyle = 'rgb(255,230,0)'; s.arm[1].fillRect(0, 0, dw, dh)
    pictures[`${name}-col`] = s.col[0]; pictures[`${name}-nor`] = s.nor[0]; pictures[`${name}-arm`] = s.arm[0]
    return s
  }
  type Sheet = ReturnType<typeof sheet>
  /** Paints per pixel. `f` answers linear colour, roughness, metalness and a height in metres; `size` is how many metres the tile spans. */
  const paint = (s: Sheet, t: Tile, size: [number, number], f: (u: number, v: number) => { c: number[]; rough: number; metal?: number; height?: number; n?: [number, number] }) => {
    const a = s.col[1].createImageData(t.w, t.h)
    for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) { const r = f((i + 0.5) / t.w, (j + 0.5) / t.h).c; const p = (j * t.w + i) * 4; for (let k = 0; k < 3; k++) a.data[p + k] = srgb(Math.min(1, r[k])) * 255; a.data[p + 3] = 255 }
    s.col[1].putImageData(a, t.x, t.y)
    const kx = s.nor[0].width / s.col[0].width
    const w = Math.round(t.w * kx), h = Math.round(t.h * kx)
    const n = s.nor[1].createImageData(w, h), m = s.arm[1].createImageData(w, h)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w, v = (j + 0.5) / h
      const q = f(u, v)
      const p = (j * w + i) * 4
      let nx = 0, ny = 0
      if (q.height !== undefined) { const e = 1 / w, g = 1 / h; nx = -(f(u + e, v).height! - f(u - e, v).height!) / ((2 * size[0]) / w); ny = (f(u, v + g).height! - f(u, v - g).height!) / ((2 * size[1]) / h) }
      if (q.n) { nx += q.n[0]; ny += q.n[1] }
      const l = Math.hypot(nx, ny, 1)
      n.data[p] = (nx / l) * 127.5 + 127.5; n.data[p + 1] = (ny / l) * 127.5 + 127.5; n.data[p + 2] = (1 / l) * 127.5 + 127.5; n.data[p + 3] = 255
      m.data[p] = 255; m.data[p + 1] = Math.min(1, q.rough) * 255; m.data[p + 2] = (q.metal ?? 0) * 255; m.data[p + 3] = 255
    }
    s.nor[1].putImageData(n, Math.round(t.x * kx), Math.round(t.y * kx))
    s.arm[1].putImageData(m, Math.round(t.x * kx), Math.round(t.y * kx))
  }
  /** Puts a scan into its tile, with its own edge carried a little way past the border. */
  const stamp = (s: Sheet, t: Tile, m: any) => {
    const put = (c: [Canvas, CanvasRenderingContext2D], image: any, under?: string) => {
      const k = c[0].width / s.col[0].width
      const [x, y, w, h, p] = [t.x * k, t.y * k, t.w * k, t.h * k, PAD * k]
      if (under) { c[1].fillStyle = under; c[1].fillRect(x, y, w, h) }
      c[1].drawImage(image, x, y, w, h)
      c[1].drawImage(image, x + p, y + p, w - 2 * p, h - 2 * p)
    }
    if (m.map) put(s.col, m.map.image, '#2c3a1c')
    else { s.col[1].fillStyle = '#fff'; s.col[1].fillRect(t.x, t.y, t.w, t.h) }
    if (m.normalMap) put(s.nor, m.normalMap.image)
    const k = s.arm[0].width / s.col[0].width
    const arm = m.roughnessMap ?? m.metalnessMap
    if (arm) put(s.arm, arm.image)
    const d = s.arm[1].getImageData(t.x * k, t.y * k, t.w * k, t.h * k)
    for (let i = 0; i < d.data.length; i += 4) { if (!m.aoMap) d.data[i] = 255; d.data[i + 1] = (arm ? d.data[i + 1] : 255) * m.roughness; d.data[i + 2] = (m.metalnessMap ? d.data[i + 2] : 255) * m.metalness; d.data[i + 3] = 255 }
    s.arm[1].putImageData(d, t.x * k, t.y * k)
  }

  const figure = pixels(pic.figure.image, 1024, 1024)
  const plaster = pixels(pic.plaster, 512, 512)
  {
    // three repeats of the figure across two strips of paper: 1.14 m either way
    const [g0, g1, s0, s1, sprig] = [rgb('#6f6a4e'), rgb('#82795a'), rgb('#a3966f'), rgb('#938a66'), rgb('#5d5c44')]
    paint(sheet('wall', 2048, 2048, 1024, 1024), { x: 0, y: 0, w: 2048, h: 2048 }, [1.14, 1.14], (u, v) => {
      const f = figure(u * 3, v * 3, 0), g = figure(u * 3, v * 3, 1)
      const fine = linear(plaster(u, v, 0))
      const strip = Math.abs(((u * 2 + 0.25) % 1) - 0.5)
      const joint = step3(0.4965, 0.4988, strip)
      const old = 0.5 + 0.5 * noise(u * 5, v * 5, 5, 1)
      const c = [0, 1, 2].map((k) => mix(mix(mix(g0[k], g1[k], old), sprig[k], g * 0.55), mix(s0[k], s1[k], old), f * 0.8) * (fine * 0.35 + 0.72) * (1 - 0.16 * joint))
      return { c, rough: mix(0.86, 0.5, f) + old * 0.06, height: f * 0.0011 + g * 0.0006 + fine * 0.0012 - joint * 0.0008 }
    })
  }
  {
    const wood = pixels(pic.veneer, 1024, 1024), bump = pixels(pic.veneerNormal, 512, 512)
    paint(sheet('teak', 1024, 1024, 512, 512), { x: 0, y: 0, w: 1024, h: 1024 }, [1, 1], (u, v) => {
      // the scan is a red mahogany; this is teak that has had forty summers
      const raw = [0, 1, 2].map((k) => linear(wood(u, v, k)))
      const wear = 0.5 + 0.5 * noise(u * 9, v * 6, 18, 5), smear = 0.5 + 0.5 * noise(u * 28, v * 90, 1260, 6)
      return { c: [0.62, 0.42, 0.26].map((q, k) => mix(raw[k], raw[0] * q, 0.82) * 1.5 * (wear * 0.3 + 0.75)), rough: 0.34 + smear * 0.13 + wear * 0.08, n: [(bump(u, v, 0) * 2 - 1) * 0.22, (bump(u, v, 1) * 2 - 1) * 0.22] }
    })
  }

  // ---------- pictures for everything small
  const props = sheet('props', ATLAS.w, ATLAS.h, ATLAS.w / 2, ATLAS.h / 2)
  const cut = canvasOf(ATLAS.w, ATLAS.h)
  cut[1].fillStyle = '#fff'; cut[1].fillRect(0, 0, ATLAS.w, ATLAS.h)
  pictures['props-cut'] = cut[0]
  const flat = (name: string, hex: string, rough: number, metal: number) => paint(props, TILES[name], [1, 1], () => ({ c: rgb(hex), rough, metal }))
  flat('brass', '#8f7340', 0.42, 1); flat('chrome', '#b9b6ae', 0.22, 1); flat('plastic', '#1b1815', 0.36, 0)
  {
    const p = rgb('#8d8268'), w = rgb('#b9b09a')
    paint(props, TILES.paint, [1, 1], (u, v) => { const k = 1 + 0.06 * noise(u * 9, v * 60, 1e6, 7); return { c: p.map((x) => x * k), rough: 0.42 + 0.05 * noise(u * 6, v * 6, 1e6, 8) } })
    paint(props, TILES.ceiling, [1.6, 1.6], (u, v) => { const k = linear(plaster(u, v, 0)) * 0.2 + 0.86; return { c: w.map((x) => x * k), rough: 0.9 } })
  }
  {
    const wool = pixels(pic.wool, 512, 512)
    const [a, b, c, d] = [rgb('#4c1f1a'), rgb('#7a5a38'), rgb('#1e2230'), rgb('#6a4d33')]
    paint(props, TILES.rug, [2.4, 1.7], (u, v) => {
      const x = (u - 0.5) * 2.4, y = (0.5 - v) * 1.7
      const border = Math.max(step3(0, 0.01, Math.abs(x) - 1.05), step3(0, 0.01, Math.abs(y) - 0.72))
      const i = figure(x * 1.35, -y * 1.35, 0) * 0.8, o = figure(x * 3.1, -y * 3.1, 0), w = linear(wool(u * 3, v * 2, 0)) * 0.7 + 0.5
      return { c: [0, 1, 2].map((k) => mix(mix(a[k], b[k], i), mix(c[k], d[k], o), border) * w), rough: 1 }
    })
  }
  {
    // pyjamas: u once round the arm, v up it
    const [a, b, c] = [rgb('#a9b2b8'), rgb('#4d5f78'), rgb('#7a3f3c')]
    paint(props, TILES.sleeve, [0.3, 0.12], (u, v) => {
      const f = (u * 22) % 1
      const stripe = step3(0.32, 0.38, f) * step3(0.62, 0.56, f), pin = step3(0.88, 0.9, f) * step3(0.96, 0.94, f)
      const weave = 0.5 + 0.5 * Math.sin(u * 1300) * Math.sin(v * 700)
      const k = (weave * 0.16 + 0.86) * (0.95 + 0.14 * noise(u * 9, v * 5, 1e6, 9))
      return { c: [0, 1, 2].map((q) => mix(mix(a[q], b[q], stripe), c[q], pin * 0.8) * k), rough: 0.96, height: weave * 0.00012 + noise(u * 26 + 3, v * 9, 1e6, 10) * 0.0011 }
    })
  }

  // ---------- geometry
  interface Lump { pos: number[]; nor: number[]; uv: number[]; tint: number[]; index: number[] }
  const lumps: Record<string, Lump> = {}
  const lump = (n: string) => (lumps[n] ??= { pos: [], nor: [], uv: [], tint: [], index: [] })
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), box = new THREE.Box3()
  const done = new Set<string>()
  const put = (into: string, g: THREE.BufferGeometry, world: THREE.Matrix4, map: (u: number, w: number, x: number, y: number, z: number) => [number, number], tint: (x: number, y: number, z: number) => number[], both = false, keep?: (n: THREE.Vector3) => boolean) => {
    const o = lump(into)
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv
    nm.getNormalMatrix(world)
    const index = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i)
    for (const flip of both ? [1, -1] : [1]) {
      const base = o.pos.length / 3
      // welds what is the same after rounding, and leaves out what no triangle uses
      const seat = new Int32Array(p.count).fill(-1)
      const twin = new Map<string, number>()
      let count = 0
      const wanted: number[] = []
      for (let i = 0; i < index.length; i += 3) if (!keep || keep(v.fromBufferAttribute(n, index[i]).applyMatrix3(nm).normalize())) wanted.push(index[i], index[i + 1], index[i + 2])
      for (const i of wanted) {
        if (seat[i] >= 0) continue
        const id = [p.getX(i) * 2e4, p.getY(i) * 2e4, p.getZ(i) * 2e4, n.getX(i) * 40, n.getY(i) * 40, n.getZ(i) * 40, (t ? t.getX(i) : 0) * 4e3, (t ? t.getY(i) : 0) * 4e3].map(Math.round).join()
        const same = twin.get(id)
        if (same !== undefined) { seat[i] = same; continue }
        seat[i] = count; twin.set(id, count++)
        v.fromBufferAttribute(p, i)
        const [a, b] = map(t ? t.getX(i) : 0, t ? t.getY(i) : 0, v.x, v.y, v.z)
        o.uv.push(a, b)
        v.applyMatrix4(world); o.pos.push(v.x, v.y, v.z)
        o.tint.push(...tint(v.x, v.y, v.z).slice(0, 3))
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().multiplyScalar(flip); o.nor.push(v.x, v.y, v.z)
      }
      for (let i = 0; i < wanted.length; i += 3) o.index.push(base + seat[wanted[i]], base + seat[wanted[flip > 0 ? i + 1 : i + 2]], base + seat[wanted[flip > 0 ? i + 2 : i + 1]])
    }
  }
  const inTile = (t: Tile, flipped: boolean, repeat = 1) => (a: number, b: number): [number, number] => {
    const u = a * repeat, w = (flipped ? 1 - b : b) * repeat
    return [(t.x + PAD + Math.min(1, Math.max(0, u)) * (t.w - PAD * 2)) / ATLAS.w, (t.y + PAD + Math.min(1, Math.max(0, w)) * (t.h - PAD * 2)) / ATLAS.h]
  }
  const one = () => [1, 1, 1]

  scene.traverse((o: any) => {
    if (!o.isMesh) return
    const m = [].concat(o.material)[0] as any
    const g = o.geometry as THREE.BufferGeometry
    const name: string = m.name
    box.setFromObject(o)
    if (/^(Television|badge)/.test(name)) return
    if (name === 'wall') {
      if (box.min.z > 3) return // behind the player, only ever seen in the glass
      const { width, height } = (g as any).parameters
      const fine = new THREE.PlaneGeometry(width, height, Math.round(width / 0.12), Math.round(height / 0.12))
      return put('wall', fine, o.matrixWorld, (a, b) => [(a * width) / 1.14, ((1 - b) * height) / 1.14], (x, y, z) => { const k = (1 + 0.09 * noise(x * 1.3 + z * 1.1 + 9, y * 1.3, 1e6, 2)) * (step3(-0.2, 0.5, y) * 0.22 + 0.78) * 0.92; return [k, k, k] })
    }
    if (name === 'floor') return put('floor', g, o.matrixWorld, (a, b) => [a * 2.2, (1 - b) * 2.2], one)
    if (name === 'teak') { const c = rgb(m.userData.tint); return put('teak', g, o.matrixWorld, (_a, _b, x, y, z) => [x * 1.1 + z * 0.13, -(y * 1.6 + z * 1.6)], () => c) }
    if (name === 'drape') return
    if (m.transparent) { if (box.min.z < 1) put('panes', g, o.matrixWorld, (a, b) => [a, b], one); return }
    if (box.min.z > 1.5 || /sofa|armchair/i.test(name) || m.isMeshBasicNodeMaterial || (name === 'brass' && box.min.x > 1.9)) return
    const hit = /dirt/.test(o.name) ? [/dirt/, 'dirt'] as [RegExp, string] : FROM.find(([r]) => r.test(name))
    if (!hit) { notes.push('no tile for ' + name); return }
    const key = hit[1] === '$' ? name : hit[1]
    const t = TILES[key]
    const drawn = /^(lace|rug|news|badge|paint|ceiling|brass|chrome|plastic)$/.test(key)
    if (!drawn && !done.has(key)) {
      done.add(key)
      stamp(props, t, m)
      if (m.alphaTest > 0) { const s = cut[1]; s.clearRect(t.x, t.y, t.w, t.h); s.drawImage(m.map.image, t.x + PAD, t.y + PAD, t.w - PAD * 2, t.h - PAD * 2); const d = s.getImageData(t.x, t.y, t.w, t.h); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = d.data[i + 3]; d.data[i + 3] = 255 } s.putImageData(d, t.x, t.y) }
    }
    if (!drawn && g.attributes.uv) { let a = 9, b = -9; for (let i = 0; i < g.attributes.uv.count; i++) { a = Math.min(a, g.attributes.uv.getX(i), g.attributes.uv.getY(i)); b = Math.max(b, g.attributes.uv.getX(i), g.attributes.uv.getY(i)) } if (a < -0.01 || b > 1.01) notes.push(`${key} uv ${a.toFixed(2)}..${b.toFixed(2)}`) }
    if (key === 'dirt') {
      // fifty thousand triangles of soil nobody can look down into
      const r = (box.max.x - box.min.x) / 2
      const disc = new THREE.CircleGeometry(r * 0.96, 24).rotateX(-Math.PI / 2)
      return put('props', disc, new THREE.Matrix4().makeTranslation((box.min.x + box.max.x) / 2, mix(box.min.y, box.max.y, 0.45), (box.min.z + box.max.z) / 2), inTile(t, false), one)
    }
    const into = key === 'ceiling' ? 'lid' : 'props'
    const c = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1]
    if (key === 'paint' || key === 'ceiling') return put(into, g, o.matrixWorld, (_a, _b, x, y, z) => inTile(t, false)((((x + z) * 0.7) % 1 + 1) % 1, ((y * 0.7) % 1 + 1) % 1), one)
    if (key === 'rug') return put(into, g, o.matrixWorld, (_a, _b, x, y) => inTile(t, true)(x / 2.4 + 0.5, y / 1.7 + 0.5), one)
    put(into, g, o.matrixWorld, inTile(t, drawn), drawn ? one : () => c, key === 'leaves' || key === 'lace' || key === 'news', key === 'paper' ? (n) => n.y > 0.5 : undefined)
  })
  // the drawn ones
  {
    const c = props.col[1]
    scene.traverse((o: any) => { const m = o.isMesh ? ([].concat(o.material)[0] as any) : null; if (m?.name === 'news' && !done.has('news')) { done.add('news'); const t = TILES.news; c.drawImage(m.map.image, t.x, t.y, t.w, t.h); c.drawImage(m.map.image, t.x + PAD, t.y + PAD, t.w - PAD * 2, t.h - PAD * 2); const k = 0.5; props.arm[1].fillStyle = 'rgb(255,242,0)'; props.arm[1].fillRect(t.x * k, t.y * k, t.w * k, t.h * k) }
      if (m?.name === 'lace' && !done.has('lace')) {
        done.add('lace')
        const t = TILES.lace
        const yarn = pixels(m.userData.yarn.image, 1024, 1024)
        const a = rgb('#8f866f'), b = rgb('#ded5bf')
        const s = 1024 / (1024 - PAD * 2)
        const at = (u: number, w: number) => { const x = (u - 0.5) * s + 0.5, y = (w - 0.5) * s + 0.5; return x < 0 || y < 0 || x > 1 || y > 1 ? 0 : yarn(x, y, 0) }
        paint(props, t, [0.41, 0.41], (u, w) => { const y = at(u, w); const n = 0.95 + 0.13 * noise(u * 290, w * 290, 1e6, 11); return { c: [0, 1, 2].map((k) => mix(a[k], b[k], y) * n), rough: 0.94, height: y * 0.0009 } })
        const d = cut[1].createImageData(t.w, t.h)
        for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) { const y = at((i + 0.5) / t.w, (j + 0.5) / t.h) * 255; const p = (j * t.w + i) * 4; d.data[p] = d.data[p + 1] = d.data[p + 2] = y; d.data[p + 3] = 255 }
        cut[1].putImageData(d, t.x, t.y)
      }
    })
    if (!badge.canvas) notes.push('no badge')
    const ink = pixels(badge.canvas, 976, 232)
    const a = rgb('#2b2a28'), b = rgb('#d9d3c4')
    paint(props, TILES.badge, [0.122, 0.029], (u, w) => { const worn = step3(0.1, 0.5, noise(u * 32, w * 8, 1e6, 12) + 0.95) * linear(ink(u, w, 0)); const k = 1 + 0.12 * noise(u * 5, w * 1.2, 1e6, 13); return { c: [0, 1, 2].map((q) => mix(a[q] * k, b[q], worn)), rough: mix(0.52, 0.24, worn), metal: 0.25 } })
  }

  // ---------- the set, in three pieces that can move
  {
    let m: any
    const origin: Record<string, number[]> = {}
    // forty years of hands and cigarettes on what was once silver paint
    const paintwork = () => [0.7, 0.69, 0.66]
    for (const [name, group] of [['channel', tv.channel.group], ['volume', tv.volume.group]] as const) {
      const mesh = group.children[0] as THREE.Mesh
      put(name, mesh.geometry, new THREE.Matrix4(), (a, b) => [a, b], paintwork)
      origin[name] = tv[name].centre.toArray()
      m = mesh.material
    }
    tv.root.traverse((o: any) => {
      if (!o.isMesh || o.parent === tv.channel.group || o.parent === tv.volume.group) return
      if (o.material.name === 'badge') put('props', o.geometry, o.matrixWorld, inTile(TILES.badge, true), one)
      else put('tv', o.geometry, o.matrixWorld, (a, b) => [a, b], paintwork)
    })
    const s = sheet('tv', 2048, 2048, 1024, 1024)
    s.col[1].drawImage(m.map.image, 0, 0, 2048, 2048)
    s.nor[1].drawImage(m.normalMap.image, 0, 0, 1024, 1024)
    s.arm[1].drawImage(m.roughnessMap.image, 0, 0, 1024, 1024)
    const d = s.arm[1].getImageData(0, 0, 1024, 1024)
    for (let i = 0; i < d.data.length; i += 4) { if (!m.aoMap) d.data[i] = 255; d.data[i + 1] *= m.roughness; d.data[i + 2] *= m.metalness * 0.3 }
    s.arm[1].putImageData(d, 0, 0)
    notes.push('knobs ' + JSON.stringify(origin))
    ;(bake as any).origin = origin
  }
  {
    // floor boards straight from the scan, a size down
    let m: any
    scene.traverse((o: any) => { if (o.isMesh && ([].concat(o.material)[0] as any).name === 'floor') m = [].concat(o.material)[0] })
    const s = sheet('floor', 1024, 1024, 512, 512)
    s.col[1].drawImage(m.map.image, 0, 0, 1024, 1024); s.nor[1].drawImage(m.normalMap.image, 0, 0, 512, 512); s.arm[1].drawImage(m.roughnessMap.image, 0, 0, 512, 512)
    const d = s.arm[1].getImageData(0, 0, 512, 512)
    for (let i = 0; i < d.data.length; i += 4) { d.data[i + 1] *= 0.8; d.data[i + 2] = 0 }
    s.arm[1].putImageData(d, 0, 0)
  }

  const base64 = (bytes: Uint8Array) => { let t = ''; for (let i = 0; i < bytes.length; i += 32768) t += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(t) }
  for (const [n, l] of Object.entries(lumps)) notes.push(`${n} ${l.pos.length / 3}v ${l.index.length / 3}t`)
  return {
    notes, pictures,
    async png(name: string) { const b: Blob = await new Promise((ok) => pictures[name].toBlob(ok as any, 'image/png')); return base64(new Uint8Array(await b.arrayBuffer())) },
    /** A line of JSON saying what is where, then the arrays themselves. */
    geometry() {
      const parts: ArrayBufferView[] = []
      let at = 0
      const add = (a: ArrayBufferView) => { const from = at; parts.push(a); at += a.byteLength; const rest = (4 - (at % 4)) % 4; if (rest) { parts.push(new Uint8Array(rest)); at += rest } return from }
      const s = TILES.sleeve
      const head: any = { knobs: (bake as any).origin, sleeve: [(s.x + PAD) / ATLAS.w, (s.y + PAD) / ATLAS.h, (s.w - PAD * 2) / ATLAS.w, (s.h - PAD * 2) / ATLAS.h], lumps: {} }
      for (const [n, l] of Object.entries(lumps)) {
        const count = l.pos.length / 3
        const nor = new Int8Array(count * 4), tint = new Uint8Array(count * 4).fill(255)
        for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { nor[i * 4 + k] = Math.round(l.nor[i * 3 + k] * 127); tint[i * 4 + k] = Math.round(Math.min(1, l.tint[i * 3 + k]) * 255) }
        const wide = count > 65535
        head.lumps[n] = { count, triangles: l.index.length / 3, wide, pos: add(new Float32Array(l.pos)), nor: add(nor), uv: add(new Float32Array(l.uv)), tint: add(tint), index: add(wide ? new Uint32Array(l.index) : new Uint16Array(l.index)) }
      }
      let text = JSON.stringify(head)
      while ((text.length + 4) % 4) text += ' '
      const all = new Uint8Array(4 + text.length + at)
      new DataView(all.buffer).setUint32(0, text.length, true)
      all.set(new TextEncoder().encode(text), 4)
      let o = 4 + text.length
      for (const p of parts) { all.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), o); o += p.byteLength }
      return base64(all)
    },
  }
}
