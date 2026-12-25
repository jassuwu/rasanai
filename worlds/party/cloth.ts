import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { normalMap } from 'three/tsl'
import { file } from '@core/files'
import { mesh, slab, put, lathe, profile, merge } from './geo'
import { attribute, noiseAt, plain, texture, uv, vec2, type N } from './mats'
import { BATH, ROOM } from './plan'

/** Coats, a towel and a dressing gown that were really dropped and really hung, once, and then written down. */
const WEAVES = ['denim', 'wool', 'cord', 'fleece', 'leather', 'terry', 'jersey'] as const
/** Seven real cloths in one stack of small pictures. Which one, how fine and what dye are written on the corners. */
async function weaves() {
  const load = async (name: string, space: THREE.ColorSpace) => {
    const im = await new THREE.ImageLoader().loadAsync(file(`${import.meta.env.BASE_URL}worlds/party/${name}`)), S = im.width, c = document.createElement('canvas'); c.width = S; c.height = im.height
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0)
    const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, S, im.height).data.buffer), S, S, WEAVES.length)
    t.format = THREE.RGBAFormat; t.colorSpace = space; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
    return t
  }
  const [face, slope] = await Promise.all([load('weave.webp', THREE.SRGBColorSpace), load('weave-n.webp', THREE.NoColorSpace)])
  const m = new THREE.MeshPhysicalNodeMaterial({ name: 'cloth', side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color('#5c5044') })
  const tint: N = attribute('tint', 'vec4'), how: N = attribute('how', 'vec4'), at: N = uv().mul(how.y), layer: N = how.x.add(0.5).toInt()
  m.colorNode = texture(face, at).depth(layer).rgb.mul(tint.rgb)
  m.normalNode = normalMap(texture(slope, at).depth(layer).xyz, vec2(1))
  m.roughnessNode = tint.a
  return m
}
const dye = new THREE.Color()
/** Cloth `kind` cut to this shape, dyed. */
function cutFrom(g: THREE.BufferGeometry, kind: (typeof WEAVES)[number], repeat: number, tint: string, rough: number, at: THREE.Matrix4) {
  g = g.clone(); g.applyMatrix4(at); dye.set(tint)
  const n = g.attributes.position.count, a = new Float32Array(n * 4), b = new Float32Array(n * 4), l = WEAVES.indexOf(kind)
  for (let i = 0; i < n; i++) { a.set([dye.r, dye.g, dye.b, rough], i * 4); b[i * 4] = l; b[i * 4 + 1] = repeat }
  g.setAttribute('tint', new THREE.BufferAttribute(a, 4)); g.setAttribute('how', new THREE.BufferAttribute(b, 4))
  return g
}
/** Cloth has no corners: every triangle becomes four, and the new points settle between their neighbours (Loop, 1987). */
function finer(g: THREE.BufferGeometry) {
  const P = g.attributes.position.array, U = g.attributes.uv.array, T = g.index!.array, n = g.attributes.position.count
  const edge = new Map<number, number>(), ends: number[] = [], across: number[] = [], sides: number[] = [], tri = new Uint32Array(T.length * 4), mids = [0, 0, 0]
  for (let t = 0, w = 0; t < T.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = T[t + k], b = T[t + ((k + 1) % 3)], c = T[t + ((k + 2) % 3)], key = a < b ? a * n + b : b * n + a
      let e = edge.get(key); if (e === undefined) { e = ends.length / 2; edge.set(key, e); ends.push(a, b); across.push(0, 0, 0); sides.push(0) }
      for (let q = 0; q < 3; q++) across[e * 3 + q] += P[c * 3 + q]
      sides[e]++; mids[k] = n + e
    }
    for (const v of [T[t], mids[0], mids[2], mids[0], T[t + 1], mids[1], mids[2], mids[1], T[t + 2], mids[0], mids[1], mids[2]]) tri[w++] = v
  }
  const m = sides.length, p = new Float32Array((n + m) * 3), u = new Float32Array((n + m) * 2), sum = new Float32Array(n * 3), near = new Uint16Array(n), rim = new Uint8Array(n)
  for (let e = 0; e < m; e++) if (sides[e] === 1) rim[ends[e * 2]] = rim[ends[e * 2 + 1]] = 1
  for (let e = 0; e < m; e++) {
    const a = ends[e * 2], b = ends[e * 2 + 1], inner = sides[e] === 2
    for (let q = 0; q < 3; q++) p[(n + e) * 3 + q] = inner ? 0.375 * (P[a * 3 + q] + P[b * 3 + q]) + 0.125 * across[e * 3 + q] : 0.5 * (P[a * 3 + q] + P[b * 3 + q])
    u[(n + e) * 2] = 0.5 * (U[a * 2] + U[b * 2]); u[(n + e) * 2 + 1] = 0.5 * (U[a * 2 + 1] + U[b * 2 + 1])
    for (const [v, o] of [[a, b], [b, a]]) if (!rim[v] || sides[e] === 1) { near[v]++; for (let q = 0; q < 3; q++) sum[v * 3 + q] += P[o * 3 + q] }
  }
  for (let v = 0; v < n; v++) { const k = near[v], w = rim[v] ? 0.125 : k === 3 ? 0.1875 : 0.375 / k; for (let q = 0; q < 3; q++) p[v * 3 + q] = k ? P[v * 3 + q] * (1 - k * w) + sum[v * 3 + q] * w : P[v * 3 + q]; u[v * 2] = U[v * 2]; u[v * 2 + 1] = U[v * 2 + 1] }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.setAttribute('uv', new THREE.BufferAttribute(u, 2)); out.setIndex(new THREE.BufferAttribute(tri, 1)); out.computeVertexNormals()
  return out
}
const place = (x: number, y: number, z: number, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)

/** Coats, a towel and a dressing gown that were really dropped and really hung, once, and then written down. */
export async function cloth(radiatorTop: number, radiatorZ: number) {
  const [b, m] = await Promise.all([fetch(file(`${import.meta.env.BASE_URL}worlds/party/cloth.bin`)).then((r) => r.arrayBuffer()), weaves()])
  const size = new DataView(b).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, size))) as { name: string; n: number; t: number; at: number; lo: number[]; hi: number[]; uv: number[] }[]
  const geo = new Map<string, THREE.BufferGeometry>()
  for (const h of head) {
    const q = new Uint16Array(b.slice(4 + size + h.at, 4 + size + h.at + h.n * 10)), t = new Uint16Array(b.slice(4 + size + h.at + h.n * 10, 4 + size + h.at + h.n * 10 + h.t * 2))
    const p = new Float32Array(h.n * 3), u = new Float32Array(h.n * 2)
    for (let i = 0; i < h.n; i++) { for (let a = 0; a < 3; a++) p[i * 3 + a] = h.lo[a] + (q[i * 5 + a] / 65535) * (h.hi[a] - h.lo[a]); u[i * 2] = (q[i * 5 + 3] / 65535) * h.uv[0]; u[i * 2 + 1] = (q[i * 5 + 4] / 65535) * h.uv[1] }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(t, 1)); geo.set(h.name, finer(g))
  }
  const root = new THREE.Group(), all: THREE.BufferGeometry[] = []
  const tub = place((BATH.x0 + BATH.x1) / 2, BATH.h, (BATH.z0 + BATH.z1) / 2)
  const wear: [string, (typeof WEAVES)[number], number, string, number][] = [['coat-a', 'fleece', 3.7, '#4a4642', 0.95], ['coat-b', 'denim', 3.7, '#a9b6cc', 0.85], ['coat-c', 'wool', 3.1, '#ffffff', 0.95], ['coat-d', 'cord', 3.7, '#d9a45c', 0.85], ['coat-e', 'leather', 3.3, '#3a2c28', 0.42], ['coat-f', 'wool', 3.1, '#c2402f', 0.95], ['coat-g', 'fleece', 3.7, '#e6d8b6', 0.95]]
  for (const [n, kind, repeat, tint, rough] of wear) if (geo.get(n)) all.push(cutFrom(geo.get(n)!, kind, repeat, tint, rough, tub))
  if (geo.get('towel')) all.push(cutFrom(geo.get('towel')!, 'terry', 4.5, '#6f9a93', 0.95, place(ROOM.x1 - 0.085, radiatorTop - 0.005, radiatorZ + 0.03)))
  if (geo.get('robe')) {
    all.push(cutFrom(geo.get('robe')!, 'jersey', 3.8, '#a34a3e', 0.9, place(ROOM.x1 - 0.02, 1.82, -0.42, -Math.PI / 2)))
    const hook = mesh(merge(put(slab(0.03, 0.05, 0.006, 0.002), 0, 0, 0.003), put(lathe(profile([[0.004, 0], [0.004, 0.03, 0.003], [0.008, 0.034, 0.003], [0.007, 0.042, 0.003], [0, 0.044]]), 14), 0, 0.004, 0.005, Math.PI / 2 - 0.3)), plain('#b98f45', 0.3, { metal: 0.9 })); hook.position.set(ROOM.x1, 1.83, -0.42); hook.rotation.y = -Math.PI / 2; root.add(hook)
  }
  // shower curtain, pushed to the wall end and forgotten there
  const cw = 0.42, ch = 1.62, cg = new THREE.PlaneGeometry(1, 1, 150, 24), p = cg.attributes.position, u2 = cg.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) + 0.5, v = 0.5 - p.getY(i), loose = 0.35 + 0.65 * Math.min(1, v * 2.4)
    const f = Math.sin(s * 47 + Math.sin(s * 9) * 1.3) * (0.03 + 0.016 * Math.sin(s * 13)) * loose + Math.sin(s * 24 + v * 1.4) * 0.012 * v
    p.setXYZ(i, s * cw * (1 + 0.12 * v) + Math.cos(s * 47) * 0.006 * v, -v * ch, f)
    u2.setXY(i, s * 1.7, (1 - v) * ch)
  }
  cg.computeVertexNormals()
  // two paints and some mould, at each corner of a fine enough sheet
  const cream = new THREE.Color('#d9cdb0'), sage = new THREE.Color('#6d8f86'), U = (u2.array as Float32Array).slice()
  const curtain = mesh(cg, { tint: '#d9cdb0', rough: 0.34, bump: 0.02, both: true, each: (i, k) => { const x = U[i * 2], y = U[i * 2 + 1], n = noiseAt(x * 0.8, y * 0.8); k.copy(cream).lerp(sage, 0.85 * Math.min(1, Math.max(0, Math.sin(x * 52) * 2.5 + 0.5))).multiplyScalar((0.92 + 0.1 * n) * (1 - 0.5 * Math.max(0, 1 - y / 0.26) * (n > 0.5 ? 1 : 0.25))) } }, { name: 'curtain' }); curtain.position.set(ROOM.x0 + 0.03, BATH.h + 1.41, BATH.z0 + 0.03); root.add(curtain)
  // bath mat, kicked a little sideways
  const mg = new THREE.PlaneGeometry(0.72, 0.46, 60, 40); mg.rotateX(-Math.PI / 2); const mp = mg.attributes.position
  for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), z = mp.getZ(i), e = Math.min(1, Math.min(0.36 - Math.abs(x), 0.23 - Math.abs(z)) / 0.02); mp.setY(i, 0.002 + 0.012 * Math.sqrt(Math.max(0, e)) + 0.016 * Math.exp(-Math.pow((x * 0.8 + z * 0.6 - 0.17) * 16, 2)) * Math.max(0, e) + 0.002 * Math.sin(x * 40) * Math.sin(z * 37)) }
  mg.computeVertexNormals()
  all.push(cutFrom(mg, 'terry', 2.4, '#93a58f', 0.98, place(0.02, 0, 0.33, 0.13)))
  root.add(mesh(mergeGeometries(all.map((g) => (g.index ? g.toNonIndexed() : g)))!, m, { name: 'cloth' }))
  // there was no more room in the bath
  const more = ([['coat-d', 'cord', 3.7, '#7c4a2a', 0.85], ['coat-b', 'denim', 3.7, '#5d6f92', 0.85], ['coat-f', 'wool', 3.1, '#8f2a22', 0.95]] as typeof wear).filter(([n]) => geo.get(n)).map(([n, kind, repeat, tint, rough], i) => cutFrom(geo.get(n)!, kind, repeat, tint, rough, place(-1.62, 0.56, -4.9 - i * 0.12, Math.PI / 2 + i * 0.3)))
  const heap = more.length ? mesh(mergeGeometries(more.map((g) => (g.index ? g.toNonIndexed() : g)))!, m.clone(), { name: 'coats' }) : null
  return { root, heap }
}
