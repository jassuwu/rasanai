// Everything that never moves and has no story of its own: one material, one picture for every printed label, a few meshes.
import * as THREE from 'three/webgpu'
import { abs, attribute, clamp, dot, float, floor, Fn, fract, If, max, min, mix, mx_noise_float, normalView, normalize, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, step, struct, texture, uv, vec2, vec3, vec4 } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const FONT = '"Karla Variable", Helvetica, sans-serif'

/** Things with a pattern of their own. They still share the one material: a first visit waits for every different one. */
const STYLES = ['plain', 'moulded', 'frosted', 'tin', 'glaze', 'brass', 'bottle', 'edge', 'board', 'cloth', 'resin', 'nib', 'lead'] as const
export type Style = (typeof STYLES)[number]

/** What a plain surface is made of. `wear` brings dirt and rubbed patches. */
export interface Plain { colour: THREE.Color; rough: number; metal: number; coat: number; wear: number; print?: Region; style: Style; core?: number[] }
export interface Region { u: number; v: number; w: number; h: number }

const SIZE = 2048
let atlas: { t: THREE.CanvasTexture; g: CanvasRenderingContext2D; x: number; y: number; row: number } | null = null
export function sheetOfLabels() {
  if (atlas) return atlas
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, SIZE, SIZE)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.flipY = false
  // the first corner stays white: that is what unprinted things read
  return (atlas = { t, g, x: 80, y: 0, row: 0 })
}

/** Print something once. Give the region to `plain`. */
export function print(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): Region {
  const a = sheetOfLabels(), gap = 8
  if (a.x + w > SIZE) { a.x = 0; a.y += a.row + gap; a.row = 0 }
  a.g.save()
  a.g.translate(a.x, a.y)
  a.g.beginPath(); a.g.rect(0, 0, w, h); a.g.clip()
  paint(a.g, w, h)
  a.g.restore()
  const r = { u: a.x / SIZE, v: a.y / SIZE, w: w / SIZE, h: h / SIZE }
  a.x += w + gap; a.row = Math.max(a.row, h)
  a.t.needsUpdate = true
  return r
}

/** A stand-in: remembered on the mesh until `fuse` turns it into numbers on the vertices. */
export function plain(colour: THREE.ColorRepresentation, rough: number, o: { metal?: number; coat?: number; wear?: number; print?: Region; style?: Style; core?: number[] } = {}): THREE.Material {
  const m = new THREE.Material()
  m.userData.plain = { colour: new THREE.Color(colour), rough, metal: o.metal ?? 0, coat: o.coat ?? 0, wear: o.wear ?? 0, print: o.print, style: o.style ?? 'plain', core: o.core } satisfies Plain
  return m
}

/** One of the patterns. What it looks like is in `material`. */
export const styled = (style: Style) => plain('#ffffff', 0.5, { style })

/** Bakes a plain surface into a geometry: `tint` is its colour, `kind` is roughness, metal, coat, wear. */
export function dress(g: THREE.BufferGeometry, p: Plain) {
  const n = g.attributes.position.count
  const tint = new Float32Array(n * 3), kind = new Uint8Array(n * 4), style = new Float32Array(n).fill(STYLES.indexOf(p.style)), own = p.style === 'nib' || p.style === 'lead', at = g.attributes.uv as THREE.BufferAttribute, uvs = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    tint[i * 3] = p.colour.r; tint[i * 3 + 1] = p.colour.g; tint[i * 3 + 2] = p.colour.b
    kind[i * 4] = p.rough * 255; kind[i * 4 + 1] = p.metal * 255; kind[i * 4 + 2] = p.coat * 255; kind[i * 4 + 3] = p.wear * 255
    // what is inside a frosted tube, by square roots: it is nearly black, and a byte is coarse down there
    if (p.core) for (let c = 0; c < 4; c++) kind[i * 4 + c] = Math.sqrt(p.core[c]) * 255
    if (own) { uvs[i * 2] = at.getX(i); uvs[i * 2 + 1] = at.getY(i) } else if (p.print) { uvs[i * 2] = p.print.u + at.getX(i) * p.print.w; uvs[i * 2 + 1] = p.print.v + (1 - at.getY(i)) * p.print.h } else { uvs[i * 2] = uvs[i * 2 + 1] = 0.01 }
  }
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3))
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 4, true))
  g.setAttribute('style', new THREE.BufferAttribute(style, 1))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return g
}

const cell = (p: any, k: number): any => fract(sin(dot(floor(p) as any, vec2(12.9898, 78.233 + k))).mul(43758.5453))
const noise = (p: any): any => mx_noise_float(p)

const Look = struct({ tone: 'vec4', make: 'vec4' })
/** `tone` is colour and roughness, `make` is metal, coat and the roughness of the coat. Only its own branch is run. */
const patterns = Fn(() => {
  const p: any = (positionLocal as any).toVar(), w: any = (positionWorld as any).toVar(), at: any = (uv() as any).toVar()
  const tint: any = (attribute('tint', 'vec3') as any).toVar(), kind: any = (attribute('kind', 'vec4') as any).toVar(), style: any = (attribute('style', 'float') as any).toVar()
  const face: any = (dot(normalize(normalView), positionViewDirection) as any).toVar()
  // read before any branch: a picture cannot choose its own sharpness inside one
  const ink: any = (texture(sheetOfLabels().t, at) as any).rgb.toVar()
  const tone: any = (vec4(tint.mul(ink), kind.x) as any).toVar(), make: any = (vec4(kind.y, kind.z, 0.2, 0) as any).toVar()
  const looks: Record<Style, () => void> = {
    plain() {
      const n = noise(w.mul(60)).mul(0.5).add(noise(w.mul(190)).mul(0.3)).toVar()
      tone.assign(vec4(mix(tone.rgb, tone.rgb.mul(vec3(0.34, 0.27, 0.2)).add(0.012), smoothstep(0.1, 0.6, n).mul(0.36).mul(kind.w)), kind.x.add(n.mul(0.22).mul(kind.w)).clamp(0.05, 1)))
    },
    // scuffs along the barrel, a duller patch where fingers have been, rings where metal was turned
    moulded() {
      const scuff = smoothstep(0.86, 1, cell(vec2(p.x.mul(2.2).add(p.z.mul(3.1)), p.y.mul(0.16)), 1)).mul(cell(vec2(p.x.mul(9), p.y.mul(0.6)), 5))
      const held = smoothstep(16, 26, p.y).mul(smoothstep(52, 40, p.y))
      tone.w.assign(clamp(kind.x.add(scuff.mul(0.3).add(held.mul(0.1)).mul(kind.w)).add(cell(vec2(p.y.mul(7), 1), 3).mul(0.1).mul(kind.y)), 0.05, 1))
      make.z.assign(0.16)
    },
    // a tube with something in it. The dark core is only what a tube shows when you look through its middle
    frosted() {
      const core = kind.mul(kind).toVar()
      const inside = smoothstep(0.72, 0.92, face).mul(smoothstep(44, 46, p.y)).mul(smoothstep(113.2, 112, p.y))
      const flakes = smoothstep(0.93, 0.99, cell(vec2(p.x.add(p.z).mul(6), p.y.mul(6)), 2)).mul(0.8).mul(core.w)
      tone.assign(vec4(mix(mix(tint.mul(mix(1.15, 0.72, face)), core.rgb, inside.mul(0.92)), vec3(0.95, 0.97, 1), flakes), 0.2))
      make.assign(vec4(0, 0.8, 0.08, 0))
    },
    tin() {
      const n = noise(p.mul(140)).mul(0.6).add(noise(p.mul(420)).mul(0.4)).toVar()
      const bare = (smoothstep(0.24, 0.42, n.add(smoothstep(0.0095, 0.0115, p.y).mul(0.32))) as any).toVar()
      tone.assign(vec4(mix(vec3(0.36, 0.035, 0.03), vec3(0.42, 0.4, 0.37), bare), mix(float(0.42), float(0.38), bare).add(n.mul(0.1))))
      make.assign(vec4(bare.mul(0.9), 0.4, 0.3, 0))
    },
    glaze() {
      const speck = smoothstep(0.62, 0.75, noise(p.mul(420)))
      const band = smoothstep(0.0007, 0, abs(p.y.sub(0.071).add(noise(p.mul(60)).mul(0.0006))).sub(0.0032))
      const band2 = smoothstep(0.0005, 0, abs(p.y.sub(0.0635).add(noise(p.mul(70)).mul(0.0005))).sub(0.0007))
      const chip = (smoothstep(0.0056, 0.0044, p.sub(vec3(0.026, 0.0905, 0.029)).length().add(noise(p.mul(500)).mul(0.0012))) as any).toVar()
      const cream = mix(vec3(0.74, 0.68, 0.55), vec3(0.32, 0.22, 0.13), speck.mul(0.5))
      tone.assign(vec4(mix(mix(cream, vec3(0.045, 0.1, 0.23), max(band, band2)), vec3(0.42, 0.24, 0.14), chip), mix(float(0.24), float(0.9), chip)))
      make.assign(vec4(0, chip.oneMinus().mul(0.8), 0.09, 0))
    },
    brass() {
      const n = noise(p.mul(110)).mul(0.6).add(noise(p.mul(340)).mul(0.4))
      const tarnish = (smoothstep(-0.1, 0.55, n.add(smoothstep(0.016, 0.0, p.y).mul(0.5))) as any).toVar()
      tone.assign(vec4(mix(vec3(0.83, 0.58, 0.24), vec3(0.24, 0.15, 0.07), tarnish.mul(0.75)), float(0.15).add(tarnish.mul(0.32))))
      make.assign(vec4(1, 0, 0.2, 0))
    },
    bottle() {
      tone.assign(vec4(mix(vec3(0.003, 0.006, 0.022), vec3(0.16, 0.2, 0.22), smoothstep(0.023, 0.0255, p.y)), 0.06))
      make.assign(vec4(0, 1, 0.03, 0))
    },
    // the cut side of a stack of paper
    edge() {
      const line = fract(p.y.mul(5200).add(noise(p.mul(vec3(30, 0, 30))).mul(1.4)))
      tone.assign(vec4(vec3(0.78, 0.73, 0.62).mul(smoothstep(0.05, 0.5, line).mul(0.32).add(0.68)).mul(noise(p.mul(35)).mul(0.12).add(0.95)), 0.95))
      make.assign(vec4(0, 0, 0.2, 0))
    },
    board() {
      tone.assign(vec4(mix(vec3(0.33, 0.27, 0.19), vec3(0.45, 0.38, 0.28), noise(p.mul(300)).mul(0.5).add(0.5)), 0.95))
      make.assign(vec4(0, 0, 0.2, 0))
    },
    cloth() {
      const weave = (fract(p.x.mul(2100)) as any).sub(0.5).abs().add((fract(p.z.mul(2100)) as any).sub(0.5).abs())
      const rub = smoothstep(0.1, 0.65, noise(p.mul(vec3(90, 60, 200))).add(smoothstep(0.0, 0.006, p.z).mul(0.25)))
      tone.assign(vec4(mix(vec3(0.2, 0.018, 0.02), vec3(0.42, 0.27, 0.2), rub.mul(0.7)).mul(weave.mul(0.35).add(0.75)), 0.72))
      make.assign(vec4(0, 0, 0.2, 0))
    },
    // a swirl deep in it
    resin() {
      const swirl = (sin(p.y.mul(0.22).add(sin(p.x.mul(0.8).add(p.y.mul(0.09))).mul(2.2)).add(p.z.mul(0.7))) as any).mul(0.5).add(0.5)
      tone.assign(vec4(mix(vec3(0.006, 0.012, 0.035), vec3(0.018, 0.075, 0.17), smoothstep(0.35, 0.95, swirl)), 0.14))
      make.assign(vec4(0, 1, 0.05, 0))
    },
    nib() {
      const slit = smoothstep(0.09, 0.04, abs(at.x)).mul(step(at.y, 11.6))
      const hole = smoothstep(0.75, 0.62, at.sub(vec2(0, 11.8)).length())
      const inlay = smoothstep(0.1, 0, abs(abs(at.x).sub(min(at.y.mul(0.17), 2.4))).sub(0.05)).mul(step(6, at.y))
      const gone = (max(slit, hole) as any).toVar()
      tone.assign(vec4(mix(mix(vec3(0.78, 0.79, 0.8), vec3(0.85, 0.6, 0.27), inlay.mul(0.9)), vec3(0.02), gone), float(0.17).add(gone.mul(0.6))))
      make.assign(vec4(1, 0, 0.2, 0))
    },
    // a pencil: paint, the wood under it where the knife has been, the point, and what teeth did to the end
    lead() {
      const painted = (smoothstep(-0.04, 0.05, at.x.add(sin(p.x.mul(5).add(p.z.mul(7))).mul(0.05))) as any).toVar()
      const point = (smoothstep(5.3, 4.9, p.y.add(sin(p.x.mul(9)).mul(0.25))) as any).toVar()
      const wood = (mix(vec3(0.62, 0.4, 0.2), vec3(0.74, 0.53, 0.3), cell(vec2(p.x.mul(5).add(p.z.mul(4)), p.y.mul(0.35)), 2)) as any).toVar()
      const side = floor(p.x.atan(p.z).div(Math.PI / 3).add(0.5)).mod(2).abs()
      const paint = mix(vec3(0.42, 0.012, 0.016), vec3(0.012), step(0.5, side))
      const chewed = (smoothstep(0.8, 0.95, cell(vec2(p.x.add(p.z).mul(1.6), p.y.mul(0.9)), 7)).mul(smoothstep(112, 130, p.y)) as any).toVar()
      tone.assign(vec4(mix(mix(mix(wood, paint, painted), wood.mul(0.8), chewed.mul(painted).mul(0.7)), vec3(0.07, 0.07, 0.075), point), mix(mix(float(0.85), float(0.3).add(chewed.mul(0.4)), painted), float(0.42), point)))
      make.assign(vec4(0, painted.mul(0.5), 0.2, 0))
    },
  }
  let chain: any = null
  STYLES.forEach((name, i) => { chain = chain ? chain.ElseIf(style.lessThan(i + 0.5), looks[name]) : If(style.lessThan(i + 0.5), looks[name]) })
  return (Look as any)(tone, make)
})

let shared: THREE.Material | null = null
export function material() {
  if (shared) return shared
  const m = new THREE.MeshPhysicalNodeMaterial(), look: any = patterns(), tone = look.get('tone'), make = look.get('make')
  m.colorNode = tone.rgb
  m.roughnessNode = tone.w
  m.metalnessNode = make.x
  m.clearcoatNode = make.y
  m.clearcoatRoughnessNode = make.z
  return (shared = m)
}

/** For a thing that moves by itself, or whose pattern hangs on where it is: the shared material, but its own mesh. */
export function own(mesh: THREE.Mesh) {
  const p = (mesh.material as THREE.Material).userData.plain as Plain
  mesh.geometry = dress(strip(mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, ['position', 'normal', 'uv']), p)
  mesh.material = material()
  return mesh
}

/** A photographed model, dressed the way our own photographed surfaces are, so that both are one shader. */
export function kin(root: THREE.Object3D, like: THREE.MeshPhysicalNodeMaterial) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshStandardMaterial
    if (m?.transparent) m.side = THREE.FrontSide
    if (!m?.map || !m.normalMap || !m.roughnessMap || m.transparent) return
    const k = like.clone()
    k.name = m.name; k.userData = {}
    k.map = m.map; k.normalMap = m.normalMap; k.roughnessMap = m.roughnessMap
    k.color.copy(m.color); k.roughness = m.roughness; k.metalness = 0; k.aoMapIntensity = 0; k.normalScale.copy(m.normalScale)
    strip(mesh.geometry, ['position', 'normal', 'uv'])
    mesh.material = k
  })
  return root
}

/** Thin things seen from both sides get a real back. */
export function both(g: THREE.BufferGeometry) {
  const front = g.index ? g.toNonIndexed() : g, back = front.clone(), n = back.attributes.normal
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  for (const a of Object.values(back.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) { const t = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, t) }
  return mergeGeometries([front, back])!
}

const strip = (g: THREE.BufferGeometry, keep: string[]) => { for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); g.morphAttributes = {}; return g }

/** Fold what is plain in a still group into one mesh, and what asks for it with `userData.fuse` by material. The rest stays. */
export function fuse(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert(), at = new THREE.Matrix4()
  const by = new Map<string, { m: THREE.Material; list: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>()
  const gone: THREE.Object3D[] = []
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as any).isInstancedMesh || Array.isArray(mesh.material) || mesh.material.transparent) return
    const p = mesh.material.userData.plain as Plain | undefined
    if (!p && !mesh.material.userData.fuse) return
    let g = strip(mesh.geometry.clone(), ['position', 'normal', 'uv'])
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    if (g.index) g = g.toNonIndexed()
    g.applyMatrix4(at.multiplyMatrices(inv, mesh.matrixWorld))
    if (p) dress(g, p)
    const m = p ? material() : mesh.material, key = `${m.uuid} ${mesh.castShadow} ${mesh.receiveShadow}`
    let e = by.get(key)
    if (!e) by.set(key, e = { m, list: [], cast: mesh.castShadow, receive: mesh.receiveShadow })
    e.list.push(g)
    gone.push(mesh)
  })
  for (const m of gone) m.removeFromParent()
  for (const e of by.values()) {
    const mesh = new THREE.Mesh(e.list.length > 1 ? mergeGeometries(e.list)! : e.list[0], e.m)
    mesh.castShadow = e.cast; mesh.receiveShadow = e.receive
    root.add(mesh)
  }
}

/**
 * A pattern worked out once, on the graphics card, instead of again at every pixel of every frame. `f` is given 0..1
 * across it and returns four numbers, 0..1. `tile` carries on past the edge as a mirror image.
 */
export function baked(renderer: THREE.WebGPURenderer, w: number, h: number, f: (at: any) => any, tile = false) {
  const wrap = tile ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping
  const rt = new THREE.RenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap, anisotropy: 8 })
  const m = new THREE.NodeMaterial()
  m.fragmentNode = f(uv())
  const quad = new THREE.QuadMesh(m), was = renderer.getRenderTarget()
  renderer.setRenderTarget(rt)
  quad.render(renderer)
  renderer.setRenderTarget(was)
  m.dispose()
  return rt.texture
}

export function box(w: number, h: number, d: number, r = 0.001, m: THREE.Material) {
  const k = Math.min(r, w / 2.1, h / 2.1, d / 2.1)
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, k < 0.0008 ? 1 : k < 0.003 ? 2 : 3, k), m)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
export function lathe(points: [number, number][], m: THREE.Material, sides = 64) {
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides), m)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
