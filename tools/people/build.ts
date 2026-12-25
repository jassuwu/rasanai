// Rocketbox FBX + TGA -> public/lib/people/<id>.glb (full) and <id>.light.glb (crowds).
//   bun tools/people/fetch.ts && bun tools/people/build.ts [id ...]
import { Document, NodeIO, type Material, type Node } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { quantize, reorder } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deserialize, serialize } from 'node:v8'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { cast, type Role } from './cast.ts'
import { THREE, readFbx } from './fbx.ts'
import { CACHE } from './fetch.ts'
import { average, blur, fillGaps, flow, rasterise, recolour, readTga, sample, sat, skin, step, toLab, webp, type Lab, type Raster } from './maps.ts'
import { occlusion, pack, pick, tessellate, tree, weld, type Packed, type Soup } from './mesh.ts'
import { eye } from './iris.ts'
import { growLashes } from './lashes.ts'
import { repaint } from './repaint.ts'
import { SHAPES, rename } from './rig.ts'

const OUT = process.env.PEOPLE_OUT ?? resolve(import.meta.dirname, '../../public/lib/people')
/** `--light`: only the small files, the full ones stay as they are */
const ONLY_LIGHT = process.argv.includes('--light')
/** `--repaint`: only new pictures for the full ones, after a change to maps.ts or the masks below */
const REPAINT = process.argv.includes('--repaint')
const LIGHT_SHAPES = ['blinkL', 'blinkR', 'smileL', 'smileR', 'jawOpen', 'browUp']
/**
 * A real smile is made of ten shapes and a resting face of four more, and light people carry six. So theirs have the rest folded in,
 * weighed as src/core/people/face.ts weighs it on a full head: change one, change the other, and build again with --light.
 */
const RESTING: Record<string, number> = { frown: -0.14, browDown: -0.3, squint: 0.08, browInnerUp: 0.07 }
const GLAD: Record<string, number> = { cheekSquint: 0.85, squint: 0.3, stretch: 0.8, frown: -0.72, browDown: -0.25, upperLipUp: 0.2 }
/** face.ts drives the corners of a smile of 1 to about this */
const CORNERS = 1.45
/** metres that the corner of the mouth goes up on top of the scan, at the full shape */
const BEND = Number(process.env.BEND ?? 0.0022)
const EYE = 512

export interface Built { id: string; height: number; eyeHeight: number; tris: number; light: number; bytes: number; lightBytes: number }

async function source(role: Role) {
  const g = await readFbx(join(CACHE, role.id, 'facial.fbx'))
  const m = g.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh
  const geo = m.geometry
  const n = geo.attributes.position.count
  const rot = new THREE.Matrix3().setFromMatrix4(m.bindMatrix)
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2)
  const v = new THREE.Vector3()
  let low = Infinity, high = -Infinity
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(geo.attributes.position as any, i).applyMatrix4(m.bindMatrix).multiplyScalar(0.01).toArray(pos, i * 3)
    low = Math.min(low, v.y); high = Math.max(high, v.y)
    v.fromBufferAttribute(geo.attributes.normal as any, i).applyMatrix3(rot).normalize().toArray(nor, i * 3)
    uv[i * 2] = geo.attributes.uv.getX(i)
    uv[i * 2 + 1] = 1 - geo.attributes.uv.getY(i)
  }
  for (let i = 0; i < n; i++) pos[i * 3 + 1] -= low
  const morph: Soup['morph'] = {}
  const dict = m.morphTargetDictionary!
  for (const [name, parts] of Object.entries(SHAPES)) {
    const d = (morph[name] = new Float32Array(n * 3))
    for (const p of parts) {
      const a = geo.morphAttributes.position![dict[`blendShape1.${p}`]]
      if (!a) throw new Error(`${role.id}: no shape ${p}`)
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(a as any, i).applyMatrix3(rot).multiplyScalar(0.01); d[i * 3] += v.x; d[i * 3 + 1] += v.y; d[i * 3 + 2] += v.z }
    }
  }
  const ji = new Uint16Array(n * 4), jw = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { jw[i * 4 + k] = geo.attributes.skinWeight.getComponent(i, k); ji[i * 4 + k] = jw[i * 4 + k] > 0 ? geo.attributes.skinIndex.getComponent(i, k) : 0 }
  const mats = [m.material].flat() as THREE.Material[]
  const kind = new Uint8Array(n / 3)
  for (const gr of geo.groups) {
    const name = mats[gr.materialIndex!].name
    const k = /glass/i.test(name) ? 3 : /opacity/i.test(name) ? 2 : /head/i.test(name) ? 1 : 0
    for (let i = gr.start; i < gr.start + gr.count; i += 3) kind[i / 3] = k
  }
  const soup: Soup = { n, pos, nor, uv, ji, jw, morph }
  // the biped's root carries no skin, so the file leaves it out of the joints; clips need it
  const root = g.getObjectByName('Bip01') as THREE.Bone
  const bones = m.skeleton.bones.includes(root) ? m.skeleton.bones : [...m.skeleton.bones, root]
  return { soup, kind, bones, low, height: high - low, names: mats.map((x) => x.name) }
}

/** connected pieces of the surface, by welded corner */
/** Returns a function that turns a shape of one half of the head into the same shape of the other half. */
function mirrored(s: Soup, tris: number[]) {
  const points = new Map<string, number[]>()
  for (const t of tris) for (let c = t * 3; c < t * 3 + 3; c++) {
    const key = [0, 1, 2].map((k) => Math.round(s.pos[c * 3 + k] * 1e5)).join() + '|' + [0, 1, 2].map((k) => Math.round(s.nor[c * 3 + k] * 20)).join()
    points.get(key)?.push(c) ?? points.set(key, [c])
  }
  const one = [...points.values()].map((c) => c[0])
  // the normal keeps the two lips apart where they touch
  const from = [...points.values()].map((all) => {
    const i = all[0] * 3
    const near = one.map((o) => { const j = o * 3; return { o, e: (s.pos[i] + s.pos[j]) ** 2 + (s.pos[i + 1] - s.pos[j + 1]) ** 2 + (s.pos[i + 2] - s.pos[j + 2]) ** 2
      + 0.004 ** 2 * ((s.nor[i] + s.nor[j]) ** 2 + (s.nor[i + 1] - s.nor[j + 1]) ** 2 + (s.nor[i + 2] - s.nor[j + 2]) ** 2) } }).sort((a, b) => a.e - b.e).slice(0, 3)
    const w = near.map((q) => 1 / (q.e + 1e-9)), sum = w.reduce((a, b) => a + b)
    return { all, near: near.map((q, k) => [q.o, w[k] / sum] as const) }
  })
  return (d: Float32Array) => {
    const out = new Float32Array(d.length)
    for (const { all, near } of from) for (const c of all) for (const [o, w] of near) { out[c * 3] -= d[o * 3] * w; out[c * 3 + 1] += d[o * 3 + 1] * w; out[c * 3 + 2] += d[o * 3 + 2] * w }
    return out
  }
}

function islands(s: Soup, tris: number[], byUv = false): number[][] {
  let id = weld(s.pos)
  if (byUv) {
    const seen = new Map<string, number>()
    id = id.map((v, i) => { const k = `${v}|${Math.round(s.uv[i * 2] * 4096)},${Math.round(s.uv[i * 2 + 1] * 4096)}`; if (!seen.has(k)) seen.set(k, seen.size); return seen.get(k)! })
  }
  const up = new Map<number, number>()
  const find = (a: number): number => { let r = a; while (up.get(r) !== r) r = up.get(r)!; while (up.get(a) !== r) { const x = up.get(a)!; up.set(a, r); a = x } return r }
  for (const t of tris) for (let k = 0; k < 3; k++) if (!up.has(id[t * 3 + k])) up.set(id[t * 3 + k], id[t * 3 + k])
  for (const t of tris) { up.set(find(id[t * 3]), find(id[t * 3 + 1])); up.set(find(id[t * 3 + 1]), find(id[t * 3 + 2])) }
  const by = new Map<number, number[]>()
  for (const t of tris) { const r = find(id[t * 3]); by.set(r, [...(by.get(r) ?? []), t]) }
  return [...by.values()]
}

/** a round eye that fits the source's, with a flat iris-centred uv; gaze is done in the shader */
function eyeball(s: Soup, tris: number[], centre: THREE.Vector3, bone: number, segments: number) {
  const pts = tris.flatMap((t) => [0, 1, 2].map((k) => new THREE.Vector3().fromArray(s.pos, (t * 3 + k) * 3).sub(centre)))
  const front = pts.map((p, i) => ({ p, c: tris[Math.floor(i / 3)] * 3 + (i % 3) })).filter((x) => x.p.z > 0)
  const r = front.reduce((a, x) => a + x.p.length(), 0) / front.length
  // uv = m * (x, y) + o, least squares over the front of the ball
  const fit = (k: 0 | 1) => {
    const A = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0), b = new THREE.Vector3(), e = A.elements
    e.fill(0)
    for (const { p, c } of front) {
      if (p.z < r * 0.5) continue
      const row = [p.x, p.y, 1], w = s.uv[c * 2 + k]
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) e[j * 3 + i] += row[i] * row[j]; b.setComponent(i, b.getComponent(i) + row[i] * w) }
    }
    return b.applyMatrix3(A.invert())
  }
  const fu = fit(0), fv = fit(1)
  const geo = new THREE.SphereGeometry(r, segments, segments, 0, Math.PI, 0.35, Math.PI - 0.7) // the half that can be seen
  const P = geo.attributes.position, idx = geo.index!
  const n = idx.count
  const out: Soup = { n, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), ji: new Uint16Array(n * 4), jw: new Float32Array(n * 4), morph: {} }
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P as any, idx.getX(i))
    v.clone().add(centre).toArray(out.pos, i * 3)
    v.clone().normalize().toArray(out.nor, i * 3)
    out.uv[i * 2] = v.x / r / 2 + 0.5
    out.uv[i * 2 + 1] = 0.5 - v.y / r / 2
    out.ji[i * 4] = bone
    out.jw[i * 4] = 1
  }
  // where the scan's iris (texel 542, 1912 of 2048) sits on the ball: straight ahead is a few degrees outwards
  const at = new THREE.Vector2(542 / 2048 - fu.z, 1912 / 2048 - fv.z)
  const det = fu.x * fv.y - fu.y * fv.x
  const ix = (at.x * fv.y - at.y * fu.y) / det / r, iy = (at.y * fu.x - at.x * fv.x) / det / r
  // one scan keeps its iris somewhere else on the sheet; he gets what everyone else has
  const sane = Math.abs(ix) < 0.2 && Math.abs(iy) < 0.15
  return { soup: out, r, fu, fv, rest: (sane ? [Math.asin(ix), Math.asin(iy)] : [0.127, -0.016]) as [number, number] }
}

/** the same head with the smile and the ease of a full one, in the six shapes it has */
function gladly(s: Soup): Soup {
  const sum = (w: Record<string, number>, k: number, onto: Float32Array) => { const o = onto.slice(); for (const name in w) { const d = s.morph[name]; for (let i = 0; i < o.length; i++) o[i] += d[i] * w[name] * k } return o }
  return { ...s, pos: sum(RESTING, 1, s.pos), morph: { ...s.morph, smileL: sum(GLAD, 0.5 / CORNERS, s.morph.smileL), smileR: sum(GLAD, 0.5 / CORNERS, s.morph.smileR) } }
}

interface Pictures { out: Record<string, Uint8Array>; skin: Lab; cheek: Lab; palm: Lab }
/** finished maps, kept beside the downloads until the recipe or the person's entry changes */
async function pictures(role: Role, cards: boolean, make: () => Promise<Pictures>): Promise<Pictures> {
  const file = join(CACHE, role.id, `maps-${Bun.hash(JSON.stringify([role.tone, role.bare, role.hero, BAKE, ...(cards || role.hair ? ['hair', role.hair ?? 0] : []), ...(role.fair ? ['fair'] : []), ...(role.bare?.includes('chest') ? ['chest'] : [])])).toString(36)}.bin`)
  if (existsSync(file)) return deserialize(readFileSync(file)) as Pictures
  const p = await make()
  writeFileSync(file, serialize(p))
  return p
}
/** bump when maps.ts or the masks in this file change */
const BAKE = 4

const cpu = () => process.cpuUsage().user / 1e6
async function build(role: Role): Promise<Built> {
  const marks: string[] = []
  let last = cpu()
  const mark = (n: string) => { const c = cpu(); marks.push(`${n} ${(c - last).toFixed(1)}`); last = c }
  const src = await source(role)
  const { soup, kind, bones } = src
  mark('fbx')
  const B = bones.map((b) => b.name)
  const strongest = (c: number) => { let j = 0, w = -1; for (let k = 0; k < 4; k++) if (soup.jw[c * 4 + k] > w) { w = soup.jw[c * 4 + k]; j = soup.ji[c * 4 + k] } return B[j] }
  const tri = Array.from({ length: soup.n / 3 }, (_, i) => i)
  const isEye = (t: number) => /[LR]Eye$/.test(strongest(t * 3))
  const eyes = tri.filter((t) => kind[t] === 1 && isEye(t))
  const head = tri.filter((t) => kind[t] === 1 && !isEye(t))
  const body = tri.filter((t) => kind[t] === 0)
  const glasses = tri.filter((t) => kind[t] === 3)
  const blink = soup.morph.blinkL
  const blinkR = soup.morph.blinkR
  const eyeC = (side: 'L' | 'R') => { const b = bones.find((x) => x.name === `Bip01_${side}Eye`)!; return b.getWorldPosition(new THREE.Vector3()).multiplyScalar(0.01).setY(b.getWorldPosition(new THREE.Vector3()).y * 0.01 - src.low) }
  const lash: number[] = [], hair: number[] = []
  const surface = tree(soupPart(soup, head)), at = new THREE.Vector3()
  // a big sheet lying flat on the skull only repeats the hair painted under it, and shows a hard edge doing so
  const flat = (isle: number[]) => {
    const box = new THREE.Box3(), off: number[] = []
    for (const t of isle) for (let k = 0; k < 3; k++) { box.expandByPoint(at.fromArray(soup.pos, (t * 3 + k) * 3)); off.push(surface.closestPointToPoint(at)!.distance) }
    off.sort((a, b) => a - b)
    return box.getSize(at).length() > 0.05 && off[off.length >> 1] < 0.004 && off[off.length - 1] < 0.009
  }
  const [lidL, lidR] = [eyeC('L'), eyeC('R')]
  // the scan lets a blink tug at one woman's whole bob, by up to 19 mm: lids move at the eyes and nowhere else
  for (const name of ['blinkL', 'blinkR', 'squint', 'wide', 'lidsDown', 'lidsUp']) {
    const d = soup.morph[name]
    for (let c = 0; c < soup.n; c++) { at.fromArray(soup.pos, c * 3); const k = step(0.055, 0.038, Math.min(at.distanceTo(lidL), at.distanceTo(lidR))); for (let q = 0; q < 3; q++) d[c * 3 + q] *= k }
  }
  // The left half of every mouth shape is bad: it lifts the upper lip alone and tears the corner open, or pulls twice as far as the
  // right one. The heads are mirror images of themselves to 0.3 mm, so the right half serves for both.
  const twin = mirrored(soup, head)
  const most = (d: Float32Array, side: number) => { let m = 0; for (let c = 0; c < soup.n; c++) if (side * soup.pos[c * 3] > 0.004) m = Math.max(m, Math.hypot(d[c * 3], d[c * 3 + 1], d[c * 3 + 2])); return m }
  soup.morph.smileL = twin(soup.morph.smileR)
  for (const name of ['frown', 'stretch', 'upperLipUp', 'lowerLipDown', 'mouthPress']) {
    const d = soup.morph[name], other = twin(d), k = (most(d, 1) + most(d, -1)) / 2 / most(d, -1)
    for (let c = 0; c < soup.n; c++) {
      const w = step(-0.001, 0.001, soup.pos[c * 3])
      for (let q = 0; q < 3; q++) d[c * 3 + q] = k * (d[c * 3 + q] * (1 - w) + other[c * 3 + q] * w)
    }
  }
  // some scans hardly lift the corners of the mouth: everybody's go up by about as much
  for (const name of ['smileL', 'smileR']) {
    const d = soup.morph[name]
    let most = 0, lift = 0
    for (let c = 0; c < soup.n; c++) { const m = Math.hypot(d[c * 3], d[c * 3 + 1], d[c * 3 + 2]); if (m > most) { most = m; lift = d[c * 3 + 1] } }
    const k = Math.min(1.3, Math.max(0.9, 0.0035 / lift))
    // Even then the corners end up level with the middle of the lips, which is a mouth pulled wide and not a smile. So both lips
    // go up together at the corner, by BEND more. Only skin that the scan moves takes part: teeth stay where they are.
    const side = name === 'smileL' ? 1 : -1, corner = [0, 0]
    let wide = 0
    for (let c = 0; c < soup.n; c++) if (side * d[c * 3] > wide) { wide = side * d[c * 3]; corner[0] = side * soup.pos[c * 3]; corner[1] = soup.pos[c * 3 + 1] }
    for (let c = 0; c < soup.n; c++) {
      const m = Math.hypot(d[c * 3], d[c * 3 + 1], d[c * 3 + 2]), x = side * soup.pos[c * 3] - corner[0], y = soup.pos[c * 3 + 1] - corner[1]
      const g = m > 1e-5 ? BEND * step(0, 0.2, m / most) * Math.exp(-(x * x) / (2 * 0.015 ** 2) - (y * y) / (2 * 0.013 ** 2)) : 0
      d[c * 3] = d[c * 3] * k + side * 0.35 * g; d[c * 3 + 1] = d[c * 3 + 1] * k + g; d[c * 3 + 2] = d[c * 3 + 2] * k - 0.3 * g
    }
  }
  const atEye = (isle: number[]) => isle.every((t) => [0, 1, 2].every((k) => { at.fromArray(soup.pos, (t * 3 + k) * 3); return Math.min(at.distanceTo(lidL), at.distanceTo(lidR)) < 0.045 }))
  for (const isle of islands(soup, oneSided(soup, tri.filter((t) => kind[t] === 2)))) {
    const moves = isle.some((t) => [0, 1, 2].some((k) => { const o = (t * 3 + k) * 3; return Math.abs(blink[o + 1]) + Math.abs(blinkR[o + 1]) > 2e-4 }))
    if (moves && atEye(isle)) lash.push(...isle)
    else if (!flat(isle)) hair.push(...isle)
  }

  // --- pieces and eyes
  // teeth, tongue and mouth lining are their own pieces, or hang on the jaw behind the lips
  const parts = islands(soup, head, true).sort((a, b) => b.length - a.length)
  const [eL, eR] = (['L', 'R'] as const).map((side) => {
    const c = eyeC(side)
    return eyeball(soup, eyes.filter((t) => strongest(t * 3) === `Bip01_${side}Eye`), c, B.indexOf('Bip01_Head'), 28)
  })
  // the painted iris covers about the same part of the ball as the scanned one: 35 of 2048 texels
  const irisR = 35 / 2048 / Math.hypot(eL.fu.x, eL.fv.x) / eL.r
  const lips = [0, 1].map((k) => { const c = head.flatMap((t) => [0, 1, 2].map((q) => t * 3 + q)).filter((q) => /BottomLip|MUpperLip/.test(strongest(q))); return c.reduce((a, q) => a + soup.pos[q * 3 + 1 + k], 0) / c.length })
  const inside = (isle: number[]) => {
    let y = 0, z = 0
    for (const t of isle) for (let k = 0; k < 3; k++) { y += soup.pos[(t * 3 + k) * 3 + 1]; z += soup.pos[(t * 3 + k) * 3 + 2] }
    y /= isle.length * 3; z /= isle.length * 3
    return Math.abs(y - lips[0]) < 0.035 && z < lips[1] - 0.004 && z > lips[1] - 0.08 && isle.every((t) => [0, 1, 2].every((k) => Math.abs(soup.pos[(t * 3 + k) * 3]) < 0.045))
  }
  const inner = parts.slice(1).filter(inside).flat()


  const mid = eyeC('L').add(eyeC('R')).multiplyScalar(0.5)
  const scalp = (y: number, z: number) => Math.max(step(0.045, 0.065, y - mid.y), step(-0.06, -0.08, z - mid.z))

  // --- pictures: slow, and they only change with this recipe
  const uvs = (ts: number[]) => ts.map((t) => Array.from(soup.uv.subarray(t * 6, t * 6 + 6)))
  const uvOf = (test: (n: string) => boolean, ts: number[]) => ts.flatMap((t) => [0, 1, 2].map((k) => t * 3 + k)).filter((c) => test(strongest(c))).map((c) => [soup.uv[c * 2], soup.uv[c * 2 + 1]] as [number, number])
  const pics = await pictures(role, hair.length > 0, async () => {
    const dir = join(CACHE, role.id)
    // nothing is worked on at a size it will not ship at
    const tga = async (n: string) => {
      const r = await readTga(join(dir, `${n}.tga`)), to = role.hero && !n.startsWith('body') ? 2048 : 1024
      const side = Math.min(to, Math.max(r.w, r.h))
      if (r.w === side && r.h === side) return r
      // some sheets are wide: squared up, a texel is as wide as it is tall in uv, which the strand map relies on
      return { ...r, w: side, h: side, px: new Uint8Array(await sharp(r.px, { raw: { width: r.w, height: r.h, channels: r.c as 3 } }).resize(side, side, { fit: 'fill' }).raw().toBuffer()) }
    }
    const has = (n: string) => existsSync(join(dir, `${n}.tga`))
    const [hc, hn, hs, bc, bn, bs] = await Promise.all(['head_color', 'head_normal', 'head_specular', 'body_color', 'body_normal', 'body_specular'].map(tga))
    const oc = has('opacity_color') ? await tga('opacity_color') : null
    const cheek = sample(hc, uvOf((n) => /Cheek|MNose|Caninus|Masseter/.test(n), head))
    const palm = sample(bc, uvOf((n) => /Hand$|Finger/.test(n), body))
    const S = hc.w
    const headArea = await rasterise(uvs(head.filter((t) => !inner.includes(t))), S, 6)
    const innerArea = await rasterise(uvs(inner.concat(eyes)), S, 4)
    const region = headArea.map((v, i) => (innerArea[i] > 100 ? 0 : v)) as Uint8Array
    const found = skin(hc, { region, from: cheek, to: role.tone })
    // blond and white hair is as light as a face and nearly its hue, but has none of the blood in it
    if (role.fair) {
      const lab: Lab = [0, 0, 0]
      for (let i = 0; i < S * S; i++) if (found[i]) { toLab(hc.px[i * hc.c], hc.px[i * hc.c + 1], hc.px[i * hc.c + 2], lab); found[i] *= 1 - step(0.72, 0.5, lab[1] / cheek[1]) }
    }
    const headSkin = await blur(found, S, 1.6)
    const limbs = { forearm: /Forearm$/, upperarm: /UpperArm$|Clavicle$/, calf: /Calf$/, foot: /Foot$|Toe0$/, thigh: /Thigh$|Pelvis$/ }
    const bare = (role.bare ?? []).flatMap((k) => (k === 'chest' ? [] : [limbs[k]]))
    const on = (t: number, r: RegExp) => [0, 1, 2].some((k) => r.test(strongest(t * 3 + k)))
    // a cuff moves with the hand too, but is cut from the sleeve
    const hands = islands(soup, body, true).filter((isle) => isle.some((t) => on(t, /Finger/))).flat()
    const bareArea = await rasterise(uvs([...hands, ...body.filter((t) => bare.some((r) => on(t, r)))]), bc.w, 6)
    const target: Lab = role.tone ?? cheek
    // hands follow the face: scans were lit differently, so without this they read as gloves
    const limb = skin(bc, { region: bareArea, from: palm, to: [target[0] * 0.97, target[1], target[2]] })
    if (role.bare?.includes('chest')) {
      // the chest runs on from the neck, so it takes the neck's colour, not the cheek's
      const chest = body.filter((t) => on(t, /Spine\d?$|Neck$|Clavicle$/))
      const region = await rasterise(uvs(chest), bc.w, 4)
      const like = skin(bc, { region, from: cheek })
      // both sheets hold the seam between them, so read the same points in each
      const place = (c: number) => [0, 1, 2].map((k) => Math.round(soup.pos[c * 3 + k] * 2000)).join()
      const above = new Map(head.flatMap((t) => [0, 1, 2].map((k) => [place(t * 3 + k), t * 3 + k] as const)))
      const spot = (c: number) => [soup.uv[c * 2], soup.uv[c * 2 + 1]] as [number, number]
      const isSkin = ([u, v]: [number, number]) => like[Math.min(bc.h - 1, Math.floor(v * bc.h)) * bc.w + Math.min(bc.w - 1, Math.floor(u * bc.w))] > 120
      const seam = [...new Set(chest.flatMap((t) => [0, 1, 2].map((k) => t * 3 + k)))].filter((c) => above.has(place(c)) && soup.pos[c * 3 + 2] > mid.z - 0.1 && isSkin(spot(c)))
      const from = seam.length ? sample(bc, seam.map(spot)) : average(bc, (i) => like[i] > 170), to = seam.length ? sample(hc, seam.map((c) => spot(above.get(place(c))!))) : target
      if (from) { const own = skin(bc, { region, from, to }); for (let i = 0; i < limb.length; i++) limb[i] = Math.max(limb[i], own[i]) }
      console.log(`${role.id}: chest ${from?.map(Math.round)} to ${to.map(Math.round)}, ${seam.length} points on the seam`)
    }
    const bodySkin = await blur(limb, bc.w, 1.6)

    const lum = (r: Raster, i: number) => (r.px[i * r.c] * 0.3 + r.px[i * r.c + 1] * 0.59 + r.px[i * r.c + 2] * 0.11) / 255
    const pct = (r: Raster, mask: Uint8Array) => { const v: number[] = []; for (let i = 0; i < r.w * r.h; i += 37) if (mask[i] > 200) v.push(lum(r, i)); v.sort((a, b) => a - b); return [v[Math.floor(v.length * 0.1)] ?? 0, v[Math.floor(v.length * 0.97)] ?? 1] }
    const mask = (spec: Raster, sk: Uint8Array, extra: (i: number, s: number) => [rough: number, b: number]) => {
      const [lo, hi] = pct(spec, sk)
      const out = new Uint8Array(spec.w * spec.h * 3)
      for (let i = 0; i < spec.w * spec.h; i++) {
        const s = lum(spec, i), k = sk[i] / 255
        const [r, b] = extra(i, s)
        const wet = sat((s - lo) / Math.max(0.02, hi - lo))
        out[i * 3] = Math.round((r + (0.56 - 0.2 * wet - r) * k) * 255)
        out[i * 3 + 1] = sk[i]
        out[i * 3 + 2] = Math.round(b * 255)
      }
      return out
    }
    // blue: on the head how much a texel is hair, on the body how much it shines (leather, buckles, watch)
    const headMask = mask(hs, headSkin, (i, s) => {
      if (innerArea[i] > 100) return [0.4 - 0.2 * sat(s * 2), 0]
      const l = lum(hc, i)
      return [0.55, region[i] ? sat(1 - headSkin[i] / 160) * (role.fair ? 1 : step(0.62, 0.3, l)) : 1]
    })
    if (role.hair || (oc && hair.length)) {
      const onSkull = await rasterise(uvs(head.filter((t) => [0, 1, 2].every((k) => scalp(soup.pos[(t * 3 + k) * 3 + 1], soup.pos[(t * 3 + k) * 3 + 2]) > 0.9))), S, 2)
      const was = average(hc, (i) => onSkull[i] > 200 && headMask[i * 3 + 2] > 200)
      if (was) {
        if (role.hair) recolour(hc, (i) => (region[i] ? headMask[i * 3 + 2] / 255 : 0), was, role.hair)
        const loose = oc && hair.length ? average(oc, (i) => oc.px[i * 4 + 3] > 200) : null
        if (loose) { recolour(oc!, () => 1, loose, role.hair ?? was); console.log(`${role.id}: hair on the scalp ${was.map(Math.round)}, loose ${loose.map(Math.round)}`) }
      }
    }
    const bodyMask = mask(bs, bodySkin, (_, s) => { const g = step(0.1, 0.5, s); return [0.93 - 0.55 * g, g] })

    const filled = async (ts: number[], size: number, ...sheets: [Uint8Array, number][]) => {
      const used = (await rasterise(uvs(ts), size, 1)).map((v) => (v > 100 ? 1 : 0)) as Uint8Array
      for (const [px, c] of sheets) fillGaps(px, size, c, used)
    }
    await filled([...head, ...eyes], S, [hc.px, hc.c], [headMask, 3])
    await filled(body, bc.w, [bc.px, bc.c], [bodyMask, 3])

    const out: Record<string, Uint8Array> = {}
    const add = async (name: string, px: Uint8Array, w: number, c: 1 | 3 | 4, sizes: [full: number, light: number], q: number) => {
      out[name] = await webp(px, w, w, c, Math.min(w, sizes[0]), q)
      if (sizes[1]) out[`${name}.light`] = await webp(px, w, w, c, Math.min(w, sizes[1]), q - 4)
    }
    const near = role.hero ? 2048 : 1024
    await add('body', bc.px, bc.w, 3, [1024, 512], 86)
    await add('bodyN', bn.px, bn.w, 3, [1024, 512], 88)
    await add('bodyM', bodyMask, bs.w, 3, [512, 256], 84)
    await add('head', hc.px, hc.w, 3, [near, 512], 88)
    await add('headN', hn.px, hn.w, 3, [near, 512], 90)
    await add('headM', headMask, hs.w, 3, [1024, 256], 86)
    await add('headF', await flow(hc, 512), 512, 3, [512, 0], 84)
    if (oc) {
      bleed(oc)
      await add('hair', oc.px, oc.w, 4, [near, 512], 86)
      await add('hairF', await flow(oc, 512), 512, 3, [512, 0], 84)
    }
    if (has('glasses_opacity_color')) { const g = await tga('glasses_opacity_color'); await add('glasses', g.px, g.w, g.c, [512, 256], 86) }
    return { out, skin: target, cheek, palm }
  })

  mark('maps')
  const eyePx = eye(EYE, irisR, role.iris ?? 'dark', role.age)
  pics.out.eye = await webp(eyePx, EYE, EYE, 3, EYE, 90)
  pics.out['eye.light'] = await webp(eyePx, EYE, EYE, 3, 128, 86)
  if (REPAINT) {
    const live = resolve(import.meta.dirname, '../../public/lib/people'), was = (await Bun.file(join(live, `.${role.id}.json`)).json()) as Built
    const { glb, swapped } = repaint(await Bun.file(join(live, `${role.id}.glb`)).bytes(), pics.out)
    await Bun.write(join(OUT, `${role.id}.glb`), glb)
    console.log(role.id.padEnd(8), `${(was.bytes / 1e6).toFixed(2)} MB, now ${(glb.length / 1e6).toFixed(2)}, new: ${swapped.join(', ')}`)
    return { ...was, bytes: glb.length }
  }

  const doc = new Document()
  doc.createBuffer()
  const lite = new Document()
  lite.createBuffer()

  const crown = eyeC('L').add(eyeC('R')).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.015, -0.075))

  // --- geometry: full is curved once, light keeps the source's own triangles
  const all = Object.keys(SHAPES)
  const put = async (d: Document, light: boolean) => {
    const shapes = light ? LIGHT_SHAPES : all
    // the seam at the collar belongs to both, so both are curved together
    const both = pick(light && !process.env.PLAIN ? gladly(soup) : soup, [...body, ...head], shapes)
    const fine = light ? both : tessellate(both)
    const cut = (light ? 1 : 4) * body.length
    mark('curve')
    const sub = (s: Soup, a: number, b: number, m: string[]) => pick(s, Array.from({ length: b - a }, (_, i) => a + i), m)
    const face = sub(fine, cut, fine.n / 3, shapes)
    const strandy = await sharp(pics.out.headM).resize(256, 256).removeAlpha().raw().toBuffer()
    const at256 = (x: number) => Math.min(255, Math.max(0, Math.floor(x * 256)))
    // hair on the skull counts fully, beards and brows keep more of the face under them
    const hairy = (g: { uv: Float32Array; pos: Float32Array }, c: number) => (strandy[(at256(g.uv[c * 2 + 1]) * 256 + at256(g.uv[c * 2])) * 3 + 2] / 255) * (0.65 + 0.35 * scalp(g.pos[c * 3 + 1], g.pos[c * 3 + 2]))
    bend(face, crown, (c) => hairy(face, c))
    const P: Record<string, Packed> = {
      body: pack(sub(fine, 0, cut, [])),
      head: pack(face),
      eyes: pack(join2(light ? eyeball(soup, eyes.filter((t) => strongest(t * 3) === 'Bip01_LEye'), eyeC('L'), B.indexOf('Bip01_Head'), 10).soup : eL.soup, light ? eyeball(soup, eyes.filter((t) => strongest(t * 3) === 'Bip01_REye'), eyeC('R'), B.indexOf('Bip01_Head'), 10).soup : eR.soup)),
    }
    if (hair.length) { const cards = pick(soup, hair, []); bend(cards, crown, () => 1); P.hair = pack(cards) }
    const grown = !lash.length && !light ? growLashes(soup, head, { L: eyeC('L'), R: eyeC('R') }, eL.r, role.age < 14 ? 0.0065 : 0.0058) : null
    if (lash.length && !light) P.lashes = pack(pick(soup, lash, shapes))
    if (grown) P.lashes = pack(grown)
    if (glasses.length) P.glasses = pack(pick(soup, glasses, []))
    mark('pack')
    // thickness must not see the lining of the mouth, or lips and jaw glow like ears
    const mouth = new Set(inner)
    // against the curved surface itself: in a hollow it lies below the flat triangles it came from, and would call itself buried
    const solids = new Float32Array([...fine.pos, ...soupPart(soup, hair)]), flesh = soupPart(soup, [...body, ...head.filter((t) => !mouth.has(t))])
    const lids = light || !lash.length ? solids : soupPart(soup, [...head, ...lash])
    const shade = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, occlusion(p, k === 'eyes' ? lids : solids, flesh, k === 'eyes' ? 0.022 : k === 'head' || k === 'hair' ? 0.12 : 0.3, light ? 20 : k === 'eyes' ? 72 : 36, k === 'hair' ? () => 0.014 : k === 'head' ? (i) => 0.0012 + 0.013 * step(0.7, 0.95, hairy(p, i)) : undefined)]))
    // light only comes through ears, nostrils and hands; anywhere else a thin reading is two sheets close together
    const ear = (x: number, y: number, z: number) => step(0.056, 0.062, Math.abs(x)) * step(-0.045, -0.055, z - mid.z) * step(-0.15, -0.13, z - mid.z) * step(-0.07, -0.055, y - mid.y) * step(0.05, 0.035, y - mid.y)
    const nose = (x: number, y: number, z: number) => step(0.028, 0.022, Math.abs(x)) * step(0.006, 0.014, z - mid.z) * step(-0.066, -0.058, y - mid.y) * step(-0.018, -0.026, y - mid.y) * 0.7
    const inHand = B.map((n) => /Hand$|Finger/.test(n))
    for (const [k, p] of Object.entries(P)) for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]]
      const may = k === 'head' ? Math.max(ear(x, y, z), nose(x, y, z)) : k === 'body' ? [0, 1, 2, 3].reduce((a, q) => a + (inHand[p.ji[i * 4 + q]] ? p.jw[i * 4 + q] : 0), 0) : 0
      shade[k].thick[i] = 1 - (1 - shade[k].thick[i]) * may
    }
    const root = mid.clone().add(new THREE.Vector3(0, 0.1, -0.085))

    mark('shade')
    const buffer = d.getRoot().listBuffers()[0]
    const scene = d.createScene('person')
    const top = d.createNode(role.id)
    scene.addChild(top)
    const nodes = new Map<THREE.Object3D, Node>()
    const skinned = d.createSkin('rig')
    const ibm = new Float32Array(bones.length * 16)
    const w = new THREE.Matrix4()
    bones.forEach((b, i) => {
      const node = d.createNode(rename(b.name)).setTranslation(b.position.clone().multiplyScalar(0.01).toArray()).setRotation(b.quaternion.toArray() as any)
      if (!(b.parent as THREE.Bone)?.isBone) node.setTranslation([b.position.x * 0.01, b.position.y * 0.01 - src.low, b.position.z * 0.01])
      nodes.set(b, node)
      skinned.addJoint(node)
      w.copy(b.matrixWorld).setPosition(new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).multiplyScalar(0.01).sub(new THREE.Vector3(0, src.low, 0))).invert().toArray(ibm, i * 16)
    })
    for (const b of bones) (b.parent && nodes.has(b.parent) ? nodes.get(b.parent)! : top).addChild(nodes.get(b)!)
    skinned.setInverseBindMatrices(d.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer))

    const tex = (name: string) => d.createTexture(name).setMimeType('image/webp').setImage((light && pics.out[`${name}.light`]) || pics.out[name])
    const mat: Record<string, Material> = {}
    mat.body = d.createMaterial('body').setBaseColorTexture(tex('body')).setNormalTexture(tex('bodyN')).setMetallicRoughnessTexture(tex('bodyM'))
    mat.head = d.createMaterial('head').setBaseColorTexture(tex('head')).setNormalTexture(tex('headN')).setMetallicRoughnessTexture(tex('headM'))
    if (!light) mat.head.setOcclusionTexture(tex('headF'))
    mat.eyes = d.createMaterial('eyes').setBaseColorTexture(tex('eye'))
    if (pics.out.hair && (P.hair || lash.length)) {
      mat.hair = d.createMaterial('hair').setBaseColorTexture(tex('hair'))
      if (!light) mat.hair.setOcclusionTexture(tex('hairF'))
      mat.lashes = mat.hair
    }
    // no picture: the shader draws grown lashes hair by hair
    if (grown) mat.lashes = d.createMaterial('grown')
    if (P.glasses) mat.glasses = d.createMaterial('glasses').setBaseColorTexture(tex('glasses'))

    let tris = 0
    for (const [name, p] of Object.entries(P)) {
      const acc = (type: any, a: any, norm = false) => d.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(buffer)
      const col = new Uint8Array(p.count * 4)
      for (let i = 0; i < p.count; i++) { col[i * 4] = Math.round(shade[name].ao[i] * 255); col[i * 4 + 1] = Math.round(shade[name].thick[i] * 255); col[i * 4 + 2] = col[i * 4 + 3] = 255 }
      if (name === 'hair' || name === 'head') {
        // which way hair grows, along tangent and bitangent: away from the crown
        const n = new THREE.Vector3(), t = new THREE.Vector3(), g = new THREE.Vector3()
        for (let i = 0; i < p.count; i++) {
          n.fromArray(p.nor, i * 3); t.fromArray(p.tan, i * 4); g.fromArray(p.pos, i * 3).sub(root)
          const along = g.dot(t), across = g.dot(n.cross(t).multiplyScalar(p.tan[i * 4 + 3])), l = Math.hypot(along, across) || 1
          col[i * 4 + 2] = Math.round((along / l) * 127 + 128); col[i * 4 + 3] = Math.round((across / l) * 127 + 128)
        }
      }
      const prim = d.createPrimitive().setMaterial(mat[name]).setIndices(acc('SCALAR', p.count < 65536 ? new Uint16Array(p.index) : p.index))
        .setAttribute('POSITION', acc('VEC3', p.pos)).setAttribute('NORMAL', acc('VEC3', p.nor)).setAttribute('TEXCOORD_0', acc('VEC2', p.uv))
        .setAttribute('JOINTS_0', acc('VEC4', p.ji)).setAttribute('WEIGHTS_0', acc('VEC4', p.jw)).setAttribute('COLOR_0', acc('VEC4', col, true))
      if (name !== 'eyes' && name !== 'glasses') prim.setAttribute('TANGENT', acc('VEC4', p.tan))
      const mesh = d.createMesh(`mesh_${name}`).addPrimitive(prim)
      const names = Object.keys(p.morph)
      for (const m of names) prim.addTarget(d.createPrimitiveTarget(m).setAttribute('POSITION', acc('VEC3', p.morph[m].pos)).setAttribute('NORMAL', acc('VEC3', p.morph[m].nor)))
      if (names.length) mesh.setExtras({ targetNames: names }).setWeights(names.map(() => 0))
      top.addChild(d.createNode(`part_${name}`).setMesh(mesh).setSkin(skinned))
      tris += p.index.length / 3
    }
    top.setExtras({ height: src.height, eyeL: eyeC('L').toArray(), eyeR: eyeC('R').toArray(), eyeRadius: eL.r, iris: irisR, gaze: eL.rest, skin: pics.skin })
    await MeshoptEncoder.ready
    await d.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD_0|WEIGHTS_0|JOINTS_0)$/, patternTargets: /^NORMAL$/, quantizeNormal: 10, quantizeTexcoord: 14 }))
    d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
    const bin = await io.writeBinary(d)
    await Bun.write(join(OUT, `${role.id}${light ? '.light' : ''}.glb`), bin)
    return { tris, bytes: bin.byteLength }
  }
  const was = ONLY_LIGHT ? (await Bun.file(join(resolve(import.meta.dirname, '../../public/lib/people'), `.${role.id}.json`)).json()) as Built : null
  const full = was ? { tris: was.tris, bytes: was.bytes } : await put(doc, false)
  mark('write')
  const small = await put(lite, true)
  mark('write')
  if (process.env.TIMES) console.log(marks.join(' | '))
  console.log(role.id.padEnd(8), `${(full.bytes / 1e6).toFixed(2)} MB`, full.tris, 'tris |', `${(small.bytes / 1e3).toFixed(0)} kB`, small.tris, 'tris | head', head.length, 'pieces', parts.map((p) => p.length).join(','), '| lash', lash.length || 'grown', 'hair', hair.length, 'glasses', glasses.length, '| mouth', inner.length, 'iris', irisR.toFixed(2), '| cheek', pics.cheek.map(Math.round).join(), 'palm', pics.palm.map(Math.round).join(), '| eye r', (eL.r * 1000).toFixed(1), eL.rest.map((x) => ((x * 180) / Math.PI).toFixed(1)).join())
  return { id: role.id, height: src.height, eyeHeight: eyeC('L').y, tris: full.tris, light: small.tris, bytes: full.bytes, lightBytes: small.bytes }
}

/** The source draws every card twice, once from each side, in the very same place. We draw both sides of one. */
function oneSided(s: Soup, tris: number[]) {
  const seen = new Set<string>()
  return tris.filter((t) => {
    const key = [0, 1, 2].map((k) => { const o = (t * 3 + k) * 3; return `${Math.round(s.pos[o] * 2e4)},${Math.round(s.pos[o + 1] * 2e4)},${Math.round(s.pos[o + 2] * 2e4)}` }).sort().join('|')
    return seen.has(key) ? false : !!seen.add(key)
  })
}

/**
 * Hair is many loose sheets that face anywhere. Lit by their own normals they break into plates, so they borrow
 * the normal of the whole head of hair: a dome on top, a column below.
 */
function bend(s: Soup, crown: THREE.Vector3, amount: (corner: number) => number) {
  const n = new THREE.Vector3(), r = new THREE.Vector3()
  for (let i = 0; i < s.n; i++) {
    const w = amount(i)
    if (w <= 0.01) continue
    n.fromArray(s.nor, i * 3)
    r.fromArray(s.pos, i * 3).sub(crown)
    r.y = Math.max(0, r.y)
    if (r.lengthSq() < 1e-8) continue
    r.normalize()
    if (n.dot(r) < 0 && w > 0.7) n.negate()
    n.lerp(r, w).normalize().toArray(s.nor, i * 3)
  }
}

function join2(a: Soup, b: Soup): Soup {
  const cat = (x: any, y: any) => { const o = new x.constructor(x.length + y.length); o.set(x); o.set(y, x.length); return o }
  return { n: a.n + b.n, pos: cat(a.pos, b.pos), nor: cat(a.nor, b.nor), uv: cat(a.uv, b.uv), ji: cat(a.ji, b.ji), jw: cat(a.jw, b.jw), morph: {} }
}
const soupPart = (s: Soup, tris: number[]) => pick(s, tris, []).pos

/** carry strand colour outwards under the transparent texels, so edges do not turn black when filtered */
function bleed(r: Raster) {
  const { w, h, px } = r
  const near = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) near[i] = px[i * 4 + 3] > 40 ? 1 : 0
  for (const s of [1, 1, 2, 4, 8]) {
    const was = near.slice()
    for (let y = s; y < h - s; y++) for (let x = s; x < w - s; x++) {
      const i = y * w + x
      if (was[i]) continue
      let c = 0, a = 0, b = 0, d = 0
      for (const j of [i - s, i + s, i - s * w, i + s * w]) if (was[j]) { a += px[j * 4]; b += px[j * 4 + 1]; d += px[j * 4 + 2]; c++ }
      if (c) { px[i * 4] = a / c; px[i * 4 + 1] = b / c; px[i * 4 + 2] = d / c; near[i] = 1 }
    }
  }
}

if (import.meta.main) {
  mkdirSync(OUT, { recursive: true })
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  for (const role of cast) if (!only.length || only.includes(role.id)) await Bun.write(join(OUT, `.${role.id}.json`), JSON.stringify(await build(role)))
}
