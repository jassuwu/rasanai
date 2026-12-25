import * as THREE from 'three/webgpu'
import { model } from '@core/assets'
import { random, spring } from '@core/feel'
import { chrome, V } from './fixtures'
import { lathe, loft, merge, mesh, oval, profile, put, slab, tube, type Ring } from './geo'
import { abs, attribute, cameraPosition, color, cos, exp, float, grain, mapTo, max, mix, normalize, normalView, noiseAt, plain, pmremTexture, positionLocal, positionViewDirection, positionWorld, pow, printed, reflect, reflectVector, sheet, sin, smoothstep, texture, uniform, uv, vec3, type N } from './mats'
import { ROOM } from './plan'
import { PRINT, type Print } from './print.gen'
import { file } from '@core/files'

/** Fills the printed sheet that the shared material already points at. */
export const loadPrint = async () => {
  sheet.image = await new THREE.ImageLoader().loadAsync(file(`${import.meta.env.BASE_URL}worlds/party/print.webp`))
  sheet.needsUpdate = true
}

// ------------------------------------------------------------------ stickers
export interface Sticker { mesh: THREE.Mesh; name: Print }
export function stickerMaker() {
  const m = new THREE.MeshStandardNodeMaterial({ name: 'sticker', alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const t: N = texture(sheet, uv()), g: N = grain(positionWorld.xy.add(positionWorld.z), 0.16), b: N = grain(positionWorld.xy.add(0.3), 0.5)
  // thumbs, steam, somebody's attempt at peeling
  const worn: N = smoothstep(0.7, 0.82, g.g.mul(0.55).add(b.g.mul(0.5)))
  m.colorNode = mix(t.rgb.mul(mix(vec3(1), vec3(0.86, 0.75, 0.58), b.r.mul(0.6))), vec3(0.62, 0.56, 0.45), worn.mul(0.6))
  m.opacityNode = t.a
  m.roughnessNode = float(0.38).add(worn.mul(0.35)).add(g.b.sub(0.5).mul(0.1))
  const list: Sticker[] = []
  return {
    list,
    /** Local x and y on the surface of `on`; z is the surface. */
    stick(on: THREE.Object3D, name: Print, x: number, y: number, z: number, w: number, turn = 0, peel = 0.004) {
      const [, , cw, ch] = PRINT[name], h = (w * ch) / cw
      const g = new THREE.PlaneGeometry(w, h, 10, 10), p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5; const k = Math.max(0, u + v - 1.62) / 0.38; p.setZ(i, 0.0004 + peel * k * k) }
      g.computeVertexNormals()
      const s = mesh(mapTo(g, name), m, { cast: false, name: 'sticker' })
      s.position.set(x, y, z); s.rotation.z = turn
      s.userData.print = name
      on.add(s); list.push({ mesh: s, name })
      return s
    },
  }
}

// ------------------------------------------------------------------ bottles
interface Bottle { label: Print; w: number; d: number; h: number; k: number; body: string; cap: string; top: 'disc' | 'flip' | 'pump' | 'long'; shoulder: number; rough?: number }
const BOTTLES: Record<string, Bottle> = {
  moss: { label: 'moss', w: 0.034, d: 0.021, h: 0.17, k: 2.6, body: '#cfd1ba', cap: '#3b4a33', top: 'disc', shoulder: 0.03 },
  honcho: { label: 'honcho', w: 0.039, d: 0.024, h: 0.2, k: 3.4, body: '#121a23', cap: '#b5321d', top: 'flip', shoulder: 0.022 },
  coco: { label: 'coco', w: 0.032, d: 0.032, h: 0.15, k: 2, body: '#dcb88c', cap: '#5d331b', top: 'disc', shoulder: 0.02 },
  plain: { label: 'plain', w: 0.036, d: 0.036, h: 0.185, k: 2, body: '#e5e1d6', cap: '#222220', top: 'pump', shoulder: 0.016 },
  mint: { label: 'mint', w: 0.037, d: 0.023, h: 0.21, k: 2.4, body: '#1a5f55', cap: '#e2e6dc', top: 'flip', shoulder: 0.05 },
  baby: { label: 'baby', w: 0.036, d: 0.022, h: 0.155, k: 2.2, body: '#e8c75f', cap: '#e8e2d0', top: 'flip', shoulder: 0.04 },
  soap: { label: 'soapy', w: 0.031, d: 0.031, h: 0.12, k: 2, body: '#bccbd3', cap: '#e9e5da', top: 'pump', shoulder: 0.014 },
  rose: { label: 'rose', w: 0.026, d: 0.026, h: 0.16, k: 2, body: '#b9707f', cap: '#c9a15a', top: 'long', shoulder: 0.045 },
}
export function bottles() {
  const labelMat = printed(0.34)
  return (name: keyof typeof BOTTLES) => {
    const o = BOTTLES[name], g = new THREE.Group()
    const y1 = o.h - o.shoulder, neck = 0.0115
    const R = (y: number, w: number, d: number, k: number): Ring => oval(0, y, 0, w, d, k)
    const rings: Ring[] = [R(0, o.w - 0.006, o.d - 0.005, o.k), R(0.0015, o.w - 0.002, o.d - 0.002, o.k), R(0.006, o.w, o.d, o.k), R(y1 * 0.5, o.w, o.d, o.k), R(y1, o.w, o.d, o.k)]
    for (let i = 1; i <= 7; i++) { const t = i / 7, e = Math.sqrt(1 - Math.pow(t, 2.2)); rings.push(R(y1 + o.shoulder * t, neck + (o.w - neck) * e, neck + (o.d - neck) * e, 2 + (o.k - 2) * e)) }
    rings.push(R(o.h + 0.006, neck, neck, 2))
    const bm = plain(o.body, 0.3); g.add(mesh(loft(rings, 48, { flip: true, capStart: true }), bm))
    // the label wraps the front
    const seg = 26, lh = y1 * 0.82, ly = y1 * 0.09 + 0.006, lg2 = new THREE.PlaneGeometry(1, 1, seg, 1), p = lg2.attributes.position
    const [, , cw, ch] = PRINT[o.label], span = Math.min(0.46, ((lh * cw) / ch) / (Math.PI * (o.w + o.d)))
    const edge = R(0, o.w + 0.0004, o.d + 0.0004, o.k)
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, [x, , z] = edge(((0.25 + (0.5 - u) * span) % 1 + 1) % 1); p.setXYZ(i, x, ly + (p.getY(i) + 0.5) * lh, z) }
    lg2.computeVertexNormals()
    g.add(mesh(mapTo(lg2, o.label), labelMat, { cast: false }))
    const cm = plain(o.cap, 0.34)
    if (o.top === 'disc') g.add(mesh(put(lathe(profile([[0, 0], [0.0165, 0, 0.001], [0.0165, 0.019, 0.003], [0, 0.0195]]), 28), 0, o.h, 0), cm))
    if (o.top === 'flip') g.add(mesh(put(loft([oval(0, 0, 0, 0.0175, 0.0145, 2.4), oval(0, 0.016, 0, 0.0175, 0.0145, 2.4), oval(0, 0.0165, 0, 0.0168, 0.0138, 2.4), oval(0, 0.0172, 0, 0.0175, 0.0145, 2.4), oval(0, 0.024, 0, 0.017, 0.014, 2.4), oval(0, 0.026, 0, 0.013, 0.01, 2.4)], 32, { flip: true, capEnd: true }), 0, o.h, 0), cm))
    if (o.top === 'long') g.add(mesh(put(lathe(profile([[0, 0], [0.014, 0, 0.001], [0.0125, 0.045, 0.002], [0, 0.046]]), 28), 0, o.h, 0), plain(o.cap, 0.25, { metal: 0.9 })))
    if (o.top === 'pump') {
      const head = merge(lathe(profile([[0, 0], [0.0165, 0, 0.001], [0.0165, 0.014, 0.003], [0.006, 0.017], [0.0045, 0.019], [0.0045, 0.042]]), 24), put(lathe(profile([[0, 0], [0.0125, 0, 0.002], [0.0125, 0.009, 0.004], [0, 0.0105]]), 24), 0, 0.041, 0), tube([V(0, 0.046, 0), V(0, 0.047, 0.02), V(0, 0.044, 0.036), V(0, 0.039, 0.039)], 0.0042, 16, 10))
      const pm = mesh(head, cm); pm.position.y = o.h; pm.rotation.y = 0.7; g.add(pm)
    }
    return g
  }
}

// ------------------------------------------------------------------ glass
/** Thin glass: nothing face on, the room in it at the edges. `vessel.x` is how much body it has. */
export function glassware(env: THREE.Texture, u: { bulb: any }) {
  const m = new THREE.MeshBasicNodeMaterial({ name: 'glass', transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const f: N = pow(float(1).sub(abs(normalView.dot(positionViewDirection))), 2.6), body: N = attribute('body', 'float')
  m.colorNode = pmremTexture(env, reflectVector, float(0.12)).rgb.mul(1.7).add(vec3(0.05, 0.04, 0.03).mul(u.bulb))
  m.opacityNode = body.add(f.mul(0.62)).clamp(0, 0.92)
  return (g: THREE.BufferGeometry, body: number) => { g.setAttribute('body', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(body), 1)); return mesh(g, m, { cast: false, receive: false, name: 'glass' }) }
}
export type Glassware = ReturnType<typeof glassware>

/** The tumbler on the shelf. The bass stands in it: rings that hold still while the note holds. */
export function tumbler(blow: Glassware, u: { bulb: any; lampAt: THREE.Vector3 }) {
  const g = new THREE.Group()
  const H = 0.098, r0 = 0.03, r1 = 0.036, wall = 0.0022, water = 0.062
  const at = (y: number) => r0 + (r1 - r0) * (y / H)
  g.add(blow(lathe(profile([[0, 0.0005], [r0 - 0.002, 0, 0.002], [r0, 0.004, 0.003], [r1, H, 0.001], [r1 - wall, H, 0.001], [at(0.012) - wall, 0.012, 0.004], [0, 0.01]]), 48), 0.05))
  const ring = { a: uniform(0), b: uniform(0), kick: uniform(0), age: uniform(9), t: uniform(0) }
  const R = at(water) - wall
  const disc = new THREE.CircleGeometry(R, 72, 0, Math.PI * 2); disc.rotateX(-Math.PI / 2)
  const m = new THREE.MeshBasicNodeMaterial({ name: 'tumbler water', transparent: true, depthWrite: false })
  const p: N = positionLocal.xz, r: N = p.length().max(0.0002), k = r.div(R)
  // two standing patterns, one for each half of the bass, and a travelling one for the kick
  const s1: N = sin(k.mul(21)).mul(ring.a), s2: N = sin(k.mul(33).add(0.6)).mul(ring.b)
  const w: N = k.sub(float(1).sub(ring.age.mul(3.2))), s3: N = sin(w.mul(46)).mul(exp(w.mul(w).mul(-26))).mul(ring.kick)
  const petal: N = float(1).add(cos(p.x.atan(p.y).mul(6)).mul(ring.b).mul(0.5))
  const slope: N = s1.add(s2.mul(petal)).add(s3).mul(smoothstep(1.02, 0.9, k)).mul(0.34)
  const meniscus: N = smoothstep(0.86, 1, k).mul(-0.5)
  const n: N = normalize(vec3(p.x.div(r).mul(slope.add(meniscus)), 1, p.y.div(r).mul(slope.add(meniscus))))
  // the bulb, found in the surface by hand: a rough highlight would smear away exactly what we came to see
  const eye: N = normalize(positionWorld.sub(cameraPosition)), ray: N = reflect(eye, n), lamp: N = vec3(u.lampAt.x, u.lampAt.y, u.lampAt.z).sub(positionWorld)
  const miss: N = lamp.sub(ray.mul(max(lamp.dot(ray), 0))).length()
  const spark: N = smoothstep(0.1, 0.012, miss).mul(u.bulb)
  const sheen: N = smoothstep(0.55, 0.05, miss).mul(0.1).mul(u.bulb)
  const f: N = pow(float(1).sub(abs(n.dot(eye.negate()))), 3)
  m.colorNode = vec3(1, 0.7, 0.4).mul(spark.mul(3.4).add(sheen).add(f.mul(0.12).add(0.006).mul(u.bulb)))
  m.opacityNode = float(0.2).add(f.mul(0.5)).add(spark).clamp(0, 0.96)
  const top = mesh(disc, m, { cast: false }); top.position.y = water; top.renderOrder = 2
  g.add(top)
  g.add(blow(lathe([[0, 0.012], [at(0.012) - wall - 0.0003, 0.013], [R - 0.0003, water]], 40), 0.05))
  return { root: g, ring }
}

// ------------------------------------------------------------------ candle
export function candle(blow: Glassware, u: { bulb: any }) {
  const g = new THREE.Group()
  const lean = uniform(new THREE.Vector2()), size = uniform(1), flick = uniform(1)
  const H = 0.078, R = 0.036
  g.add(blow(lathe(profile([[0, 0.0005], [R - 0.003, 0, 0.003], [R, 0.005, 0.003], [R, H, 0.0012], [R - 0.0025, H, 0.0012], [R - 0.0025, 0.004], [0, 0.004]]), 44), 0.05))
  const wax = new THREE.MeshBasicNodeMaterial({ name: 'wax' })
  const q: N = positionLocal, far: N = q.sub(vec3(0.002, 0.052, 0.001)).length()
  // light soaks down into it
  wax.colorNode = color('#e6d3ae').mul(vec3(1, 0.8, 0.58)).mul(positionLocal.y.mul(7).add(0.12).mul(u.bulb).mul(0.8)).add(vec3(1, 0.42, 0.12).mul(exp(far.mul(-68)).mul(2.6).add(exp(far.mul(-26)).mul(0.22))).mul(flick))
  g.add(mesh(lathe(profile([[0, 0.004], [R - 0.003, 0.004], [R - 0.003, 0.0462, 0.001], [R - 0.008, 0.0445, 0.002], [0.012, 0.043, 0.004], [0, 0.0425]]), 44), wax, { cast: false }))
  g.add(mesh(tube([V(0.001, 0.042, 0), V(0.0018, 0.049, 0.0005), V(0.0036, 0.0545, 0.0008)], 0.0009, 10, 8), plain('#120d0a', 0.9), { cast: false }))
  const lab = new THREE.CylinderGeometry(R + 0.0004, R + 0.0004, 0.034, 30, 1, true, -0.95, 1.9); g.add(mesh(put(mapTo(lab, 'candle'), 0, 0.03, 0), printed(0.6), { cast: false }))
  // flame: a soft solid that always faces you
  const fm = new THREE.MeshBasicNodeMaterial({ name: 'flame', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const f: N = uv(), h: N = f.y, x: N = f.x.sub(0.5).mul(2).sub(lean.x.mul(h.mul(h)).mul(1.5))
  const width: N = smoothstep(0, 0.2, h).mul(pow(float(1).sub(h).max(0), 0.72)).mul(0.72)
  const body2: N = smoothstep(width, width.mul(0.25), abs(x)).mul(smoothstep(1, 0.86, h)).mul(smoothstep(0, 0.06, h))
  const core: N = smoothstep(width.mul(0.62), 0, abs(x)).mul(smoothstep(0.85, 0.3, h)).mul(smoothstep(0.02, 0.3, h))
  const blue: N = smoothstep(0.24, 0.02, h).mul(body2)
  fm.colorNode = mix(vec3(1, 0.36, 0.06), vec3(1, 0.74, 0.34), core).mul(body2).mul(2.4).add(vec3(1, 0.85, 0.55).mul(core).mul(3.4)).add(vec3(0.05, 0.14, 0.7).mul(blue).mul(0.9)).mul(flick)
  const flame = mesh(put(new THREE.PlaneGeometry(0.02, 0.036, 1, 12), 0, 0.016, 0), fm, { cast: false, receive: false })
  flame.position.set(0.0036, 0.0535, 0.0008); flame.renderOrder = 4
  g.add(flame)
  return { root: g, flame, lean, size, flick }
}

// ------------------------------------------------------------------ a plant that has been through a lot
export async function sadPlant() {
  const g = new THREE.Group(), r = random('sad-plant')
  const pot = simple(await model('planter_pot_clay')); pot.scale.setScalar(0.56); g.add(pot)
  const soil = mesh(new THREE.CircleGeometry(0.058, 24), plain('#2a1d13', 0.98)); soil.rotation.x = -Math.PI / 2; soil.position.y = 0.107; g.add(soil)
  const parts: THREE.BufferGeometry[] = [], stems: THREE.BufferGeometry[] = []
  const leaf = (len: number, wide: number, droop: number, turn: number, x: number, y: number, z: number, rise: number, dead: number) => {
    const N1 = 16, N2 = 6, pos: number[] = [], uv2: number[] = [], idx: number[] = [], sick: number[] = []
    let px = 0, py = 0, a = rise
    for (let i = 0; i <= N1; i++) {
      const t = i / N1, w = wide * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.72) * 0.97 + 0.015)), 0.9) * (1 - dead * 0.35)
      for (let j = 0; j <= N2; j++) { const s = (j / N2) * 2 - 1; const fold = Math.abs(s) * w * (0.34 + dead * 0.5), curl = dead * Math.sin(t * 9 + s * 2) * 0.006; pos.push(px + -Math.sin(a) * fold * 0.6, py + Math.cos(a) * fold + curl, s * w); uv2.push(t, j / N2); sick.push(dead) }
      px += (Math.cos(a) * len) / N1; py += (Math.sin(a) * len) / N1; a -= (droop / N1) * (0.5 + t * 1.1)
    }
    for (let i = 0; i < N1; i++) for (let j = 0; j < N2; j++) { const k = i * (N2 + 1) + j; idx.push(k, k + N2 + 1, k + 1, k + 1, k + N2 + 1, k + N2 + 2) }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2)); q.setAttribute('sick', new THREE.Float32BufferAttribute(sick, 1)); q.setIndex(idx); q.computeVertexNormals()
    q.rotateY(turn); q.translate(x, y, z)
    parts.push(q.toNonIndexed())
  }
  for (let i = 0; i < 10; i++) {
    const turn = (i / 10) * 6.28 + r.range(-0.3, 0.3), up = r.range(0.05, 0.13), dead = i % 4 === 1 ? 0.95 : r.range(0, 0.45), out = r.range(0.02, 0.05)
    const c = Math.cos(-turn), s = Math.sin(-turn)
    const tip = V(c * out, 0.108 + up, s * out)
    stems.push(tube([V(c * 0.012, 0.104, s * 0.012), V(c * out * 0.4, 0.108 + up * 0.6, s * out * 0.4), tip], 0.0016, 10, 6))
    leaf(r.range(0.1, 0.16), r.range(0.015, 0.024), 1.6 + dead * 1.5 + r.range(0, 0.5), turn, tip.x, tip.y, tip.z, 0.75 - dead * 0.9, dead)
  }
  leaf(0.09, 0.016, 0.3, 0.6, 0.075, 0.004, 0.05, 0.02, 1); leaf(0.08, 0.014, 0.2, 4.1, -0.09, 0.004, 0.045, 0.02, 1)
  const g2 = new THREE.BufferGeometry()
  for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['sick', 1]] as const) { const all = new Float32Array(parts.reduce((s, p) => s + p.attributes[name].array.length, 0)); let o = 0; for (const p of parts) { all.set(p.attributes[name].array as Float32Array, o); o += p.attributes[name].array.length } g2.setAttribute(name, new THREE.BufferAttribute(all, n)) }
  // green at the stalk, yellow on the way, brown and crisp at the tip, sooner on some than on others
  const T = (g2.attributes.uv.array as Float32Array).slice(), sick = (g2.attributes.sick.array as Float32Array).slice(), P = (g2.attributes.position.array as Float32Array).slice(); g2.deleteAttribute('sick')
  const ease = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
  const green = new THREE.Color('#2f5a2a'), yellow = new THREE.Color('#9b9437'), brown = new THREE.Color('#5a3a1c')
  const each = (i: number, c: THREE.Color) => {
    const along = T[i * 2], side = Math.abs(T[i * 2 + 1] - 0.5), n = noiseAt(P[i * 3] * 11, (P[i * 3 + 1] + P[i * 3 + 2]) * 11)
    c.copy(green).multiplyScalar(0.92 + 0.16 * n).lerp(yellow, ease(0.25, 0.9, along * 0.6 + sick[i] * 0.7 + n * 0.2)).lerp(brown, ease(0.62, 0.95, along + sick[i] * 0.75 + (n - 0.5) * 0.5 + side * 0.3))
    if (side < 0.05) c.multiplyScalar(1.25)
  }
  g.add(mesh(g2, { tint: '#2f5a2a', rough: 0.5, bump: 0.05, both: true, each }, { name: 'leaves' }), mesh(merge(...stems), plain('#5f6b2e', 0.6)))
  return g
}

// ------------------------------------------------------------------ odds and ends on the shelf and basin
export function mug() {
  const g = new THREE.Group()
  g.add(mesh(merge(lathe(profile([[0, 0.0005], [0.035, 0, 0.004], [0.038, 0.012, 0.004], [0.038, 0.088, 0.002], [0.0345, 0.088, 0.002], [0.0345, 0.008, 0.004], [0, 0.006]]), 44), put(new THREE.TorusGeometry(0.023, 0.0047, 12, 28, Math.PI), 0.037, 0.045, 0, 0, 0, -Math.PI / 2)), plain('#7d2f26', 0.2)))
  const brush = (c: string, a: number, b: number, h: number) => {
    const q = new THREE.Group()
    const stick = new THREE.CapsuleGeometry(0.0033, h, 6, 10); const p = stick.attributes.position
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) / h + 0.5; p.setX(i, p.getX(i) * (1 + 0.5 * Math.exp(-Math.pow((k - 0.3) * 5, 2)))); p.setZ(i, p.getZ(i) * 0.8 + 0.004 * k * k) }
    stick.computeVertexNormals()
    q.add(mesh(put(stick, 0, h / 2, 0), plain(c, 0.25)))
    const tufts: THREE.BufferGeometry[] = []; const r = random(c)
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) tufts.push(put(new THREE.CylinderGeometry(0.0014, 0.001, 0.0105, 6), (j - 1) * 0.0027 + r.range(-0.0006, 0.0006), h - 0.002 - i * 0.0046, 0.0092, Math.PI / 2 + r.range(-0.25, 0.25), 0, r.range(-0.3, 0.3)))
    q.add(mesh(merge(...tufts), plain('#ece8dd', 0.8)))
    q.position.set(Math.cos(a) * 0.012, 0.012, Math.sin(a) * 0.012); q.rotation.set(Math.sin(a) * b, a * 2.3, -Math.cos(a) * b)
    g.add(q)
  }
  brush('#c9543c', 0.3, 0.25, 0.158); brush('#2e6f8e', 2.1, 0.3, 0.165); brush('#e5e0d2', 3.6, 0.24, 0.15); brush('#5a9a5f', 5.0, 0.28, 0.162); brush('#d8a63a', 1.2, 0.2, 0.17)
  return g
}
export function paste() {
  const rings: Ring[] = []
  for (let i = 0; i <= 12; i++) { const t = i / 12, y = t * 0.125; rings.push(oval(0, y, 0, 0.0245 - 0.004 * t, 0.0008 + 0.0145 * Math.pow(t, 0.8) * (1 - 0.3 * Math.exp(-Math.pow((t - 0.45) * 7, 2))), 2 + (1 - t) * 3)) }
  rings.push(oval(0, 0.129, 0, 0.012, 0.012, 2), oval(0, 0.13, 0, 0.006, 0.006, 2))
  const g = loft(rings, 40, { flip: true }), a = g.attributes.uv
  for (let i = 0; i < a.count; i++) { const u = a.getX(i), v = a.getY(i); a.setXY(i, Math.min(1, v), Math.abs(((u * 2) % 1) - 0.5) * 2 * 0.98) }
  mapTo(g, 'paste')
  const q = new THREE.Group(); q.add(mesh(g, printed(0.3, true)), mesh(put(lathe(profile([[0, 0], [0.0095, 0, 0.001], [0.0085, 0.017, 0.002], [0, 0.0175]]), 20), 0, 0.128, 0), plain('#e9e6dc', 0.35)))
  return q
}
export function cup(tint: string) {
  const m = plain(tint, 0.32, { both: true })
  return mesh(lathe(profile([[0, 0.003], [0.026, 0.002, 0.002], [0.0285, 0.03], [0.0305, 0.06], [0.0365, 0.112], [0.0385, 0.114, 0.002], [0.0375, 0.117, 0.001], [0.0355, 0.114], [0.0295, 0.06], [0.0255, 0.006], [0, 0.005]]), 44), m)
}
export function roll() {
  const g = new THREE.Group(), paper = plain('#ddd5c4', 0.95)
  g.add(mesh(put(lathe(profile([[0.02, -0.05], [0.047, -0.05, 0.003], [0.047, 0.05, 0.003], [0.02, 0.05], [0.02, -0.05]]), 40), 0, 0, 0, 0, 0, Math.PI / 2), paper))
  const tail = new THREE.PlaneGeometry(0.098, 0.16, 4, 16), p = tail.attributes.position
  for (let i = 0; i < p.count; i++) { const k = 0.5 - p.getY(i) / 0.16; p.setZ(i, 0.047 + 0.012 * Math.sin(k * 3) * k + 0.004 * Math.sin(p.getX(i) * 60) * k); p.setY(i, -k * 0.16) }
  tail.computeVertexNormals(); g.add(mesh(tail, plain('#ddd5c4', 0.95, { both: true })))
  g.add(mesh(merge(tube([V(-0.062, 0, 0), V(0.062, 0, 0)], 0.006, 4, 12), tube([V(-0.062, 0, 0), V(-0.066, 0.02, -0.03), V(-0.066, 0.05, -0.068)], 0.004, 14, 10)), chrome))
  return g
}

// ------------------------------------------------------------------ pull cord
/** String on a ceiling switch, with a turned wooden acorn. Hangs, swings, hums with the bass, and answers a pull. */
export function cord(x: number, z: number, length = 0.98) {
  const g = new THREE.Group()
  const n = 15, seg = length / (n - 1), top = V(x, ROOM.h - 0.03, z)
  const p: THREE.Vector3[] = [], q: THREE.Vector3[] = []
  for (let i = 0; i < n; i++) { p.push(V(x, top.y - i * seg, z)); q.push(p[i].clone()) }
  g.add(mesh(put(lathe(profile([[0, 0], [0.034, 0, 0.004], [0.032, -0.018, 0.006], [0.009, -0.027, 0.004], [0.006, -0.032], [0, -0.032]]), 32), x, ROOM.h, z), plain('#d9d0bb', 0.35)))
  const sides = 6, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * (sides + 1) * 3), nor = new Float32Array(n * (sides + 1) * 3), uvs = new Float32Array(n * (sides + 1) * 2), idx: number[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j <= sides; j++) { uvs[(i * (sides + 1) + j) * 2] = j / sides; uvs[(i * (sides + 1) + j) * 2 + 1] = i * seg }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; idx.push(a, b, a + 1, a + 1, b, b + 1) }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx)
  // greyer towards the end, where the hands are
  const grey = new THREE.Color('#b8ab8c')
  const string = mesh(geo, { tint: '#b8ab8c', rough: 0.9, bump: 0.2, each: (i, c) => { const k = Math.floor(i / (sides + 1)) / (n - 1); c.copy(grey).multiplyScalar(1 - 0.45 * Math.min(1, Math.max(0, (k - 0.6) * 2.5))) } }); string.frustumCulled = false; g.add(string)
  const knob = mesh(lathe(profile([[0, 0.004], [0.0045, 0.002, 0.001], [0.006, -0.006, 0.003], [0.0125, -0.02, 0.006], [0.0135, -0.034, 0.006], [0.008, -0.046, 0.005], [0, -0.049]]), 24), { tint: '#7a4a28', rough: 0.36, bump: 0.05, age: 0.6, streak: 1 })
  g.add(knob)
  const pad = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), new THREE.MeshBasicNodeMaterial({ visible: false })); pad.name = 'cord'; g.add(pad)
  const d = V(0, 0, 0), side = V(0, 0, 0), side2 = V(0, 0, 0)
  const held = { on: false, at: V(0, 0, 0) }
  let clicked = false
  const pull = spring(0, 9, 0.4)
  let acc = 0
  const c = {
    root: g, pad, held, knob, end: p[n - 1], stretch: 0,
    onPull: (() => {}) as () => void, onRelease: (() => {}) as () => void,
    shake(ax: number, az: number) { for (let i = 1; i < n; i++) { q[i].x -= ax * (i / n); q[i].z -= az * (i / n) } },
    step(dt: number, hum: number, t: number) {
      acc += Math.min(dt, 0.05)
      while (acc > 1 / 180) {
        acc -= 1 / 180
        const h = 1 / 180
        for (let i = 1; i < n; i++) {
          const m = i === n - 1 ? 0.9985 : 0.996
          const vx = (p[i].x - q[i].x) * m, vy = (p[i].y - q[i].y) * m, vz = (p[i].z - q[i].z) * m
          q[i].copy(p[i]); p[i].x += vx; p[i].y += vy - 9.8 * h * h; p[i].z += vz
        }
        if (held.on) { const e = p[n - 1]; e.lerp(held.at, 0.35) }
        for (let it = 0; it < 14; it++) {
          p[0].copy(top)
          for (let i = 0; i < n - 1; i++) {
            d.subVectors(p[i + 1], p[i]); const L = d.length() || 1e-6
            const f = (L - seg) / L, wa = i === 0 ? 0 : i + 1 === n - 1 ? 0.8 : 0.5, wb = i === 0 ? 1 : i + 1 === n - 1 ? (held.on ? 0.1 : 0.2) : 0.5
            p[i].addScaledVector(d, f * wa); p[i + 1].addScaledVector(d, -f * wb)
          }
        }
      }
      // how hard the switch is being asked
      c.stretch = held.on ? Math.max(0, top.y - length - held.at.y) : 0
      pull.target = Math.min(0.02, c.stretch * 0.3); pull.step(dt)
      if (!clicked && c.stretch > 0.035) { clicked = true; c.onPull() }
      if (clicked && c.stretch < 0.012) { clicked = false; c.onRelease() }
      const r = 0.0016
      for (let i = 0; i < n; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]
        d.subVectors(b, a).normalize(); side.set(1, 0, 0).addScaledVector(d, -d.x).normalize(); side2.crossVectors(d, side)
        const wob = Math.sin((i / (n - 1)) * Math.PI) * hum * 0.0016 * Math.sin(t * 171)
        const drop = pull.value * (1 - 0 * i)
        for (let j = 0; j <= sides; j++) {
          const w = (j / sides) * Math.PI * 2, cx = Math.cos(w), sx = Math.sin(w), k = (i * (sides + 1) + j) * 3
          nor[k] = side.x * cx + side2.x * sx; nor[k + 1] = side.y * cx + side2.y * sx; nor[k + 2] = side.z * cx + side2.z * sx
          pos[k] = p[i].x + nor[k] * r + wob; pos[k + 1] = p[i].y + nor[k + 1] * r - drop; pos[k + 2] = p[i].z + nor[k + 2] * r
        }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true
      const e = p[n - 1]
      knob.position.set(e.x, e.y - pull.value, e.z); d.subVectors(p[n - 1], p[n - 2]).normalize()
      knob.quaternion.setFromUnitVectors(side.set(0, -1, 0), d)
      pad.position.set(e.x, e.y - 0.03, e.z)
    },
  }
  return c
}

// ------------------------------------------------------------------ things from the library
/** A scanned thing, keeping its colour and its bumps and nothing else, so that all of them are one material to compile. */
export function simple(o: THREE.Object3D, rough = 0.55) {
  o.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const s = [m.material].flat()[0] as THREE.MeshStandardMaterial; const q = new THREE.MeshStandardNodeMaterial({ name: 'scanned', map: s.map, normalMap: s.normalMap, roughness: rough, color: s.color }); m.material = q })
  return o
}
/** Dark green glass is as good as black at one in the morning, apart from the highlight. */
export function wineBottle() {
  const g = new THREE.Group()
  g.add(mesh(lathe(profile([[0, 0.004], [0.03, 0, 0.006], [0.0375, 0.006, 0.006], [0.0375, 0.19, 0.02], [0.0345, 0.21, 0.02], [0.0145, 0.245, 0.03], [0.0138, 0.29], [0.0155, 0.291, 0.001], [0.0155, 0.303, 0.002], [0.0115, 0.304], [0.011, 0.25]]), 40), { tint: '#0d1a10', rough: 0.07 }))
  g.add(mesh(put(new THREE.CylinderGeometry(0.0378, 0.0378, 0.085, 30, 1, true, -1.35, 2.7), 0, 0.105, 0), { tint: '#cdbf9f', rough: 0.7, age: 0.6, bump: 0.03 }))
  return g
}
