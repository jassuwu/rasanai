// Everything in the room that no scanner has: a cake with a slice gone, paper chains, clocks, curtains, bedclothes.
import * as THREE from 'three/webgpu'
import { surface } from '@core/assets'
import { clamp, random, smooth } from '@core/feel'
import { at, board, boxUV, draw, join, mesh, V } from './kit'

const r = random('nobody has been here')
const phys = (color: string, roughness = 0.8, o: any = {}) => new THREE.MeshPhysicalNodeMaterial({ color, roughness, metalness: 0, ...o })
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g }

/** Cheap value noise for shaping geometry once, at load. */
function hash(x: number, y: number, z: number) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }
export function noise(x: number, y: number, z = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z)
  const f = (v: number) => v * v * (3 - 2 * v)
  const u = f(x - X), v = f(y - Y), w = f(z - Z)
  const l = (a: number, b: number, k: number) => a + (b - a) * k
  return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), u), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}
const fbm = (x: number, y: number, z = 0) => noise(x, y, z) * 0.6 + noise(x * 2.1, y * 2.1, z + 5) * 0.28 + noise(x * 4.3, y * 4.3, z + 9) * 0.12

function shape(g: THREE.BufferGeometry, f: (v: THREE.Vector3, i: number) => void) {
  const p = g.attributes.position, v = V()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v, i); p.setXYZ(i, v.x, v.y, v.z) }
  g.computeVertexNormals()
  return g
}

// ------------------------------------------------------------------ the birthday

const CAKE = { r: 0.122, h: 0.088 }
export interface Cake { root: THREE.Group; wicks: THREE.Vector3[] }
/** Two layers of sponge under icing that has gone the colour of old teeth, one slice short, seven candles. */
export function cake(): Cake {
  const root = new THREE.Group()
  const icing = phys('#e2cdbd', 0.55, { clearcoat: 0.15, clearcoatRoughness: 0.6 })
  icing.userData.seeps = true
  const pink = phys('#c58f8f', 0.5)
  const crumb = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, metalness: 0 })
  crumb.map = draw(256, 128, (c, w, h) => {
    c.fillStyle = '#8b6a3c'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 3000; i++) { c.fillStyle = r.chance(0.5) ? `rgba(60,38,16,${r.range(0.1, 0.5)})` : `rgba(196,160,100,${r.range(0.1, 0.4)})`; c.beginPath(); c.arc(r() * w, r() * h, r.range(0.5, 2.4), 0, 7); c.fill() }
    c.fillStyle = '#d9c3b0'; c.fillRect(0, h * 0.46, w, h * 0.055)
    c.fillStyle = '#6e2320'; c.fillRect(0, h * 0.515, w, h * 0.045)
    c.fillStyle = '#ddc9b8'; c.fillRect(0, 0, w, h * 0.07)
  })
  const open = 0.78
  const profile: THREE.Vector2[] = []
  for (let i = 0; i <= 5; i++) profile.push(new THREE.Vector2(CAKE.r * 0.995, (i / 5) * (CAKE.h - 0.012)))
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI * 0.5; profile.push(new THREE.Vector2(CAKE.r - 0.012 + Math.cos(a) * 0.012, CAKE.h - 0.012 + Math.sin(a) * 0.012)) }
  for (let i = 1; i <= 8; i++) profile.push(new THREE.Vector2((CAKE.r - 0.012) * (1 - i / 8), CAKE.h))
  const body = shape(new THREE.LatheGeometry(profile, 72, open / 2, Math.PI * 2 - open), (v) => {
    const a = Math.atan2(v.x, v.z), d = Math.hypot(v.x, v.z)
    const wall = smooth(d, 0.09, 0.118)
    const k = 1 + (fbm(a * 5, v.y * 40) * 0.022 + Math.sin(v.y * 420 + a * 2) * 0.004) * wall
    v.x *= k; v.z *= k
    v.y += (fbm(v.x * 34, v.z * 34, 3) * 0.0036 - smooth(d, 0.1, 0) * 0.004) * smooth(v.y, 0.05, CAKE.h)
  })
  root.add(mesh(body, icing))
  for (const s of [-1, 1]) {
    const cut = new THREE.PlaneGeometry(CAKE.r * 0.99, CAKE.h * 0.985, 14, 8)
    shape(cut, (v) => { v.z += fbm(v.x * 90, v.y * 90, s * 7) * 0.0022 })
    const m = mesh(cut.translate(CAKE.r * 0.495, CAKE.h * 0.49, 0), crumb)
    ;(crumb as any).side = THREE.DoubleSide
    m.rotation.y = Math.PI / 2 * -1 + (s * open) / 2
    root.add(m)
  }
  const dots: THREE.BufferGeometry[] = []
  for (let i = 0; i < 30; i++) {
    const a = open / 2 + 0.07 + (i / 29.4) * (Math.PI * 2 - open - 0.12)
    const g = new THREE.SphereGeometry(0.0082, 10, 8)
    shape(g, (v) => { const k = 1 - smooth(v.y, 0, 0.009) * 0.55; v.x *= k; v.z *= k; v.y *= 1.05 })
    dots.push(at(g, Math.sin(a) * (CAKE.r - 0.014), CAKE.h + 0.0035 + r.range(-0.0012, 0.0008), Math.cos(a) * (CAKE.r - 0.014), 0, a, r.range(-0.2, 0.2)))
  }
  root.add(mesh(join(...dots), pink))
  // candles: blown out long ago, all at different heights, one leaning
  const wicks: THREE.Vector3[] = []
  const wax = [phys('#b9c7cf', 0.42), phys('#d3a9a0', 0.42), phys('#d8c88e', 0.42)]
  const black = phys('#0b0908', 0.95)
  for (let i = 0; i < 7; i++) {
    const a = open / 2 + 0.45 + (i / 6) * (Math.PI * 2 - open - 0.9)
    const h = [0.034, 0.041, 0.022, 0.038, 0.046, 0.029, 0.036][i]
    const g = shape(new THREE.CylinderGeometry(0.0029, 0.003, h, 12, 8).translate(0, h / 2, 0), (v) => {
      const t = Math.atan2(v.z, v.x)
      const k = 1 + Math.sin(t * 5 + v.y * 420) * 0.09 + (v.y > h * 0.9 ? 0.18 * noise(t, i) : 0)
      v.x *= k; v.z *= k
    })
    const c = group(mesh(g, wax[i % 3]))
    const run = shape(new THREE.SphereGeometry(0.0016, 8, 6), (v) => { v.y *= 3.2 })
    c.add(mesh(at(run, 0.0028, h * 0.72, 0.0004), wax[i % 3]))
    const wick = mesh(at(new THREE.CylinderGeometry(0.00035, 0.00045, 0.0062, 5), 0.0004, h + 0.0026, 0, 0, 0, 0.3), black)
    c.add(wick)
    c.position.set(Math.sin(a) * 0.074, CAKE.h - 0.003, Math.cos(a) * 0.074)
    c.rotation.set(i === 4 ? 0.24 : r.range(-0.07, 0.07), 0, i === 2 ? -0.3 : r.range(-0.06, 0.06))
    c.updateMatrix()
    wicks.push(V(0.0012, h + 0.0055, 0).applyMatrix4(c.matrix))
    root.add(c)
  }
  // the board it stands on
  const stand = new THREE.LatheGeometry([[0.0001, 0], [0.06, 0], [0.062, 0.004], [0.03, 0.012], [0.014, 0.03], [0.013, 0.05], [0.03, 0.064], [0.13, 0.071], [0.152, 0.076], [0.154, 0.08], [0.15, 0.081], [0.12, 0.076], [0.0001, 0.076]].map(([a, b]) => new THREE.Vector2(a, b)), 64)
  const china = mesh(stand, phys('#d9d4c6', 0.22, { clearcoat: 0.6, clearcoatRoughness: 0.2 }))
  china.position.y = -0.0765
  root.add(china)
  for (const w of wicks) w.y += 0.0765
  for (const c of root.children) c.position.y += 0.0765
  return { root, wicks }
}

/** The missing slice, on somebody's plate, with one bite out of it. */
export function slice() {
  const crumb = phys('#8a6838', 0.95), icing = phys('#dcc6b5', 0.6)
  const s = new THREE.Shape()
  s.moveTo(0.012, 0); s.lineTo(0.108, -0.034); s.quadraticCurveTo(0.121, 0, 0.108, 0.034); s.lineTo(0.03, 0.0095); s.quadraticCurveTo(0.018, 0.012, 0.012, 0)
  const body = new THREE.ExtrudeGeometry(s, { depth: 0.074, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 1, curveSegments: 8 })
  const top = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, 0.074)
  const g = group(mesh(body, crumb), mesh(top, icing))
  g.rotation.set(-0.02, 0, Math.PI / 2 - 0.12)
  g.children.forEach((c) => { c.position.set(0.034, 0, -0.03) })
  return group(g)
}

export function hat(tall: number, stripe: string, paper: string) {
  const m = phys('#ffffff', 0.72)
  m.map = draw(512, 256, (c, w, h) => {
    c.fillStyle = paper; c.fillRect(0, 0, w, h)
    c.fillStyle = stripe
    for (let i = -4; i < 14; i++) { c.beginPath(); c.moveTo(i * 51, h); c.lineTo(i * 51 + 25, h); c.lineTo(i * 51 + 145, 0); c.lineTo(i * 51 + 120, 0); c.fill() }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(90,70,40,${r.range(0.02, 0.12)})`; c.beginPath(); c.arc(r() * w, r() * h, r.range(1, 12), 0, 7); c.fill() }
  })
  m.side = THREE.DoubleSide
  const cone = shape(new THREE.ConeGeometry(0.056, tall, 40, 8, true).translate(0, tall / 2, 0), (v) => {
    const k = 1 + (1 - v.y / tall) * 0.09 * Math.sin(Math.atan2(v.z, v.x) * 2 + 1)
    v.x *= k; v.z /= k
  })
  const fluff: THREE.BufferGeometry[] = []
  for (let i = 0; i < 26; i++) { const d = V(r.normal(), r.normal(), r.normal()).normalize(); fluff.push(at(new THREE.PlaneGeometry(0.004, 0.02), 0, 0.01, 0).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d))).translate(0, tall, 0)) }
  const tuft = phys(stripe, 0.9); tuft.side = THREE.DoubleSide
  return group(mesh(cone, m), mesh(join(...fluff), tuft))
}

/** Air has been leaving these for years. */
export function balloon(color: string, size: number, tired: number) {
  const m = phys(color, 0.34, { clearcoat: 0.25, clearcoatRoughness: 0.45 })
  const seed = r.range(0, 50)
  const g = shape(new THREE.SphereGeometry(size, 44, 32), (v) => {
    const k = (v.y / size + 1) / 2
    const pear = 0.5 + 0.5 * smooth(k, -0.05, 0.62)
    const a = Math.atan2(v.z, v.x)
    const pucker = Math.sin(a * 11 + seed) * 0.05 * smooth(k, 0.55, 0.05) * tired + Math.sin(a * 23 + seed * 2) * 0.02 * smooth(k, 0.4, 0) * tired
    const w = pear * (1 + pucker) * (1 + fbm(a * 1.4 + seed, k * 4) * 0.12 * tired)
    v.x *= w; v.z *= w
    v.y *= 1.12
    v.y += fbm(v.x * 14 + seed, v.z * 14) * size * 0.12 * tired
  })
  const knot = mesh(at(new THREE.ConeGeometry(0.007, 0.013, 12, 2, false), 0, -size * 1.12 - 0.003, 0), m)
  const b = group(mesh(g, m), knot)
  // what has gone soft lies down
  b.rotation.set(Math.PI / 2 + r.range(-0.2, 0.2), r() * 6, r.range(-0.3, 0.3), 'YXZ')
  const o = group(b)
  b.position.y = size * (0.80 - tired * 0.1)
  b.scale.set(1, 1, 1 - tired * 0.2)
  return o
}

const PAPERS = ['#8f3d34', '#b58a3f', '#48685d', '#a59a80']
let papers: THREE.Material[] | null = null
/** Paper chain hanging between points; `slack` metres below the straight line. */
export function chain(points: THREE.Vector3[], slack: number[]) {
  papers ??= PAPERS.map((c) => { const m = phys(c, 0.92); m.side = THREE.DoubleSide; m.userData.thin = true; return m })
  const parts: THREE.BufferGeometry[][] = papers.map(() => [])
  let n = 0
  const p = V(), q = V(), d = V(), m = new THREE.Matrix4(), x = V(), y = V()
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s], b = points[s + 1]
    const f = (k: number, o: THREE.Vector3) => { o.copy(a).lerp(b, k); o.y -= slack[s] * 4 * k * (1 - k) + Math.abs(noise(k * 9, s * 3)) * 0.012; return o }
    let length = 0
    for (let i = 0; i < 60; i++) length += f(i / 60, p).distanceTo(f((i + 1) / 60, q))
    const count = Math.round(length / 0.043)
    for (let i = 0; i < count; i++) {
      f(i / count, p); f((i + 1) / count, q)
      d.copy(q).sub(p).normalize()
      const g = new THREE.CylinderGeometry(0.0265, 0.0265, 0.017, 16, 1, true)
      const sq = r.range(0.72, 0.98)
      g.scale(1, 1, sq)
      // the ring's plane holds the run of the chain; every other one turns a quarter
      const t = (n % 2) * (Math.PI / 2) + r.range(-0.3, 0.3)
      y.set(0, 1, 0).addScaledVector(d, -d.y).normalize()
      if (y.lengthSq() < 0.5) y.set(1, 0, 0)
      y.applyAxisAngle(d, t)
      x.crossVectors(y, d)
      m.makeBasis(d, y, x)
      g.applyMatrix4(m).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2)
      parts[n % 4].push(g)
      n++
    }
  }
  return group(...parts.filter((l) => l.length).map((l, i) => mesh(join(...l), papers![i])))
}

export function present(w: number, h: number, d: number, paper: string, ribbon: string) {
  const m = phys('#ffffff', 0.5)
  m.map = draw(512, 512, (c, W, H) => {
    c.fillStyle = paper; c.fillRect(0, 0, W, H)
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { c.save(); c.translate(x * 57 + (y % 2) * 28, y * 57 + 14); c.rotate(r() * 6); c.fillStyle = 'rgba(236,222,180,.75)'; for (let i = 0; i < 5; i++) { c.rotate(1.2566); c.fillRect(-2, -12, 4, 12) } c.restore() }
    for (let i = 0; i < 130; i++) { c.strokeStyle = `rgba(40,25,10,${r.range(0.03, 0.13)})`; c.beginPath(); const x = r() * W, y = r() * H; c.moveTo(x, y); c.lineTo(x + r.normal() * 60, y + r.normal() * 60); c.stroke() }
  })
  const band = phys(ribbon, 0.35, { sheen: 0.6 })
  band.side = THREE.DoubleSide
  const g = group(mesh(boxUV(board(w, h, d, 0.003).translate(0, h / 2, 0), 0.22), m))
  g.add(mesh(join(at(board(w + 0.002, h + 0.002, 0.018, 0.0008), 0, h / 2, 0), at(board(0.018, h + 0.002, d + 0.002, 0.0008), 0, h / 2, 0)), band))
  const loops: THREE.BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const loop = new THREE.CylinderGeometry(0.024, 0.024, 0.016, 18, 1, true, 0.5, 5.2)
    loop.rotateX(Math.PI / 2); loop.scale(1.35, 0.75 + r() * 0.3, 1); loop.translate(0.027, 0.012, 0)
    loops.push(at(loop, 0, h, 0, 0, a, 0))
  }
  for (const s of [-1, 1]) loops.push(shape(new THREE.PlaneGeometry(0.075, 0.015, 12, 1).rotateX(-Math.PI / 2).translate(s * 0.045, 0, 0.012 * s), (v) => { v.y = h + 0.004 + Math.abs(Math.sin(v.x * 90)) * 0.006 }))
  g.add(mesh(join(...loops), band))
  return g
}

/** Letters on string, some of them still up. */
export function banner(text: string, from: THREE.Vector3, to: THREE.Vector3, slack: number, fallen: number[], rest: number) {
  const out = new THREE.Group()
  const n = text.length
  const cord: THREE.Vector3[] = []
  const f = (k: number) => { const v = from.clone().lerp(to, k); v.y -= slack * 4 * k * (1 - k); return v }
  for (let i = 0; i <= 40; i++) cord.push(f(i / 40))
  out.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord), 60, 0.0012, 5), phys('#8a7c60', 0.95)))
  const across = to.clone().sub(from).setY(0).normalize()
  const face = Math.atan2(-across.z, across.x)
  for (let i = 0; i < n; i++) {
    if (text[i] === ' ') continue
    const m = phys('#ffffff', 0.9)
    m.side = THREE.DoubleSide
    m.map = draw(192, 256, (c, w, h) => {
      c.fillStyle = PAPERS[(i * 3 + 1) % 4]; c.fillRect(0, 0, w, h)
      c.fillStyle = '#e4d6b2'; c.font = '700 178px Georgia, Palatino, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'
      c.save(); c.translate(w / 2, h / 2 + 12); c.rotate(r.range(-0.07, 0.07)); c.fillText(text[i], 0, 0); c.restore()
      for (let k = 0; k < 90; k++) { c.fillStyle = `rgba(60,40,20,${r.range(0.02, 0.12)})`; c.beginPath(); c.arc(r() * w, r() * h, r.range(1, 14), 0, 7); c.fill() }
      c.fillStyle = 'rgba(225,212,180,.5)'; c.fillRect(0, 0, w, 3); c.fillRect(0, h - 3, w, 3)
    })
    const curl = r.range(0.25, 0.9)
    const g = shape(new THREE.PlaneGeometry(0.105, 0.14, 6, 8), (v) => { const k = (0.07 - v.y) / 0.14; v.z += k * k * 0.03 * curl + v.x * v.x * 2.2 * curl * k })
    const o = mesh(g, m)
    const k = (i + 0.5) / n
    const p = f(k)
    if (fallen.includes(i)) { o.position.set(p.x + r.range(-0.1, 0.1), rest, p.z + 0.09); o.rotation.set(-Math.PI / 2, 0, r() * 6) } else { o.position.set(p.x, p.y - 0.068, p.z); o.rotation.set(0, face, (f(k + 0.01).y - p.y) * 6 + r.range(-0.05, 0.05), 'YXZ'); if (i === 9) { o.rotation.z += 1.0; o.position.y -= 0.03 } }
    out.add(o)
  }
  return out
}

// ------------------------------------------------------------------ clocks

function dial(style: number, name: string) {
  return draw(512, 512, (c) => {
    c.translate(256, 256)
    c.fillStyle = ['#d8ccae', '#e0d8c4', '#cfc4a4', '#d9d2bd'][style % 4]; c.beginPath(); c.arc(0, 0, 256, 0, 7); c.fill()
    const g = c.createRadialGradient(40, -30, 60, 0, 0, 262); g.addColorStop(0, 'rgba(120,80,30,0)'); g.addColorStop(1, 'rgba(96,60,22,.55)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 256, 0, 7); c.fill()
    c.strokeStyle = c.fillStyle = '#1a1410'
    c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 236, 0, 7); c.stroke(); c.beginPath(); c.arc(0, 0, 222, 0, 7); c.stroke()
    for (let i = 0; i < 60; i++) { c.save(); c.rotate((i / 60) * Math.PI * 2); c.fillRect(i % 5 ? -1.2 : -3.5, -236, i % 5 ? 2.4 : 7, 14); c.restore() }
    const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
    c.textAlign = 'center'; c.textBaseline = 'middle'
    c.font = style % 2 ? '600 58px Georgia, serif' : '600 56px Palatino, Georgia, serif'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      if (style % 2) c.fillText(String(i || 12), Math.sin(a) * 178, -Math.cos(a) * 178 + 3)
      else { c.save(); c.rotate(a); c.translate(0, -182); if (i > 3 && i < 9) c.rotate(Math.PI); c.fillText(roman[i], 0, 0); c.restore() }
    }
    c.font = 'italic 23px Georgia, serif'; c.fillText(name, 0, 76)
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(80,50,20,${r.range(0.03, 0.2)})`; c.beginPath(); c.arc(r.range(-240, 240), r.range(-240, 240), r.range(0.8, 5), 0, 7); c.fill() }
  })
}
const iron = phys('#0d0b0a', 0.5)
function needle(length: number, width: number, spade: boolean) {
  const s = new THREE.Shape()
  const w = width / 2
  s.moveTo(-w, -length * 0.2); s.lineTo(w, -length * 0.2); s.lineTo(w * 0.8, length * 0.6)
  if (spade) { s.quadraticCurveTo(w * 4.4, length * 0.7, 0, length); s.quadraticCurveTo(-w * 4.4, length * 0.7, -w * 0.8, length * 0.6) } else { s.lineTo(w * 0.35, length); s.lineTo(-w * 0.35, length); s.lineTo(-w * 0.8, length * 0.6) }
  return new THREE.ExtrudeGeometry(s, { depth: 0.0009, bevelEnabled: false })
}
/** A wall clock facing +z, stopped. */
export function clock(kind: 'round' | 'drop' | 'square' | 'sun', size: number, hour: number, minute: number, wood: THREE.Material, brass: THREE.Material, name = 'west end') {
  const g = new THREE.Group()
  const R = size
  const face = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.6, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.09 })
  face.map = dial(kind === 'square' || kind === 'sun' ? 1 : 0, name)
  const disc = mesh(new THREE.CircleGeometry(R * 0.86, 64), face, false)
  disc.position.z = 0.034
  g.add(disc)
  const ring = (r0: number, r1: number, z: number, h: number) => new THREE.LatheGeometry([[r0, 0], [r0, h * 0.5], [r0 + (r1 - r0) * 0.2, h * 0.86], [r0 + (r1 - r0) * 0.5, h], [r0 + (r1 - r0) * 0.8, h * 0.8], [r1, h * 0.4], [r1, 0]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 72).rotateX(Math.PI / 2).translate(0, 0, z)
  if (kind === 'round') g.add(mesh(boxUV(join(ring(R * 0.84, R * 1.12, 0, 0.056)), 0.3), wood), mesh(ring(R * 0.82, R * 0.88, 0.034, 0.014), brass))
  if (kind === 'sun') {
    g.add(mesh(ring(R * 0.82, R * 0.96, 0.01, 0.036), brass))
    const rays: THREE.BufferGeometry[] = []
    for (let i = 0; i < 24; i++) rays.push(at(new THREE.ConeGeometry(0.008, i % 2 ? R * 0.9 : R * 0.6, 4), 0, R * 0.92 + (i % 2 ? R * 0.45 : R * 0.3), 0.02).applyMatrix4(new THREE.Matrix4().makeRotationZ((i / 24) * Math.PI * 2)))
    g.add(mesh(join(...rays), brass))
  }
  if (kind === 'square') {
    const s = R * 2.1
    g.add(mesh(boxUV(join(at(board(s, 0.03, 0.05, 0.006), 0, s / 2 - 0.012, 0.025), at(board(s, 0.03, 0.05, 0.006), 0, -s / 2 + 0.012, 0.025), at(board(0.03, s, 0.05, 0.006), s / 2 - 0.012, 0, 0.025), at(board(0.03, s, 0.05, 0.006), -s / 2 + 0.012, 0, 0.025), at(board(s, s, 0.02, 0.003), 0, 0, 0.018)), 0.3), wood))
  }
  if (kind === 'drop') {
    const oct = (rad: number, z: number, h: number) => { const c = new THREE.CylinderGeometry(rad * 0.97, rad, h, 8, 1).rotateY(Math.PI / 8).rotateX(Math.PI / 2); return c.translate(0, 0, z + h / 2) }
    g.add(mesh(boxUV(join(oct(R * 1.26, 0, 0.032), at(board(R * 1.35, R * 1.5, 0.07, 0.008), 0, -R * 1.5, 0.036), at(board(R * 1.5, 0.028, 0.085, 0.01), 0, -R * 2.26, 0.042), at(board(R * 1.15, 0.03, 0.07, 0.012), 0, -R * 2.36, 0.036)), 0.3), wood))
    g.add(mesh(ring(R * 0.83, R * 0.93, 0.03, 0.018), brass))
    // a little window, and the pendulum hanging straight down behind it
    const dark = mesh(new THREE.PlaneGeometry(R * 0.8, R * 0.95), phys('#090706', 0.9), false)
    dark.position.set(0, -R * 1.58, 0.0715)
    const bob = mesh(join(at(new THREE.CylinderGeometry(R * 0.2, R * 0.2, 0.006, 32), 0, -R * 1.76, 0.076, Math.PI / 2), at(board(0.004, R * 0.62, 0.003, 0.001), 0, -R * 1.4, 0.076)), brass)
    const frame = mesh(boxUV(join(at(board(R * 0.95, 0.014, 0.014, 0.004), 0, -R * 1.09, 0.076), at(board(R * 0.95, 0.014, 0.014, 0.004), 0, -R * 2.07, 0.076), at(board(0.014, R, 0.014, 0.004), -R * 0.44, -R * 1.58, 0.076), at(board(0.014, R, 0.014, 0.004), R * 0.44, -R * 1.58, 0.076)), 0.3), wood)
    g.add(dark, bob, frame)
  }
  const mm = (minute / 60) * Math.PI * 2, hh = ((hour % 12) + minute / 60) / 12 * Math.PI * 2
  const spade = kind !== 'square'
  const h1 = mesh(needle(R * 0.46, 0.0065, spade), iron); h1.position.z = 0.037; h1.rotation.z = -hh
  const h2 = mesh(needle(R * 0.7, 0.0045, spade), iron); h2.position.z = 0.0395; h2.rotation.z = -mm
  const cap = mesh(at(new THREE.CylinderGeometry(0.005, 0.006, 0.006, 16), 0, 0, 0.041, Math.PI / 2), brass)
  g.add(h1, h2, cap)
  return g
}

// ------------------------------------------------------------------ doors

/** One picture for the whole door, 1.2 m by 2.4 m, brushed top to bottom. */
function doorUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) / 1.2 + 0.5; uv[i * 2 + 1] = p.getY(i) / 2.4 }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}
let hairs: THREE.Texture | null = null
/** What a wide brush leaves in thick paint. It runs along the door, so it is drawn coarse that way. */
function brushed() {
  if (hairs) return hairs
  hairs = draw(1024, 256, (c, w, h) => {
    const d = c.createImageData(w, h)
    const z = new Float32Array((w + 1) * (h + 1))
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) z[y * (w + 1) + x] = noise(x * 0.21, y * 0.024) * 0.6 + noise(x * 0.55, y * 0.048, 4) * 0.5 + noise(x * 0.03, y * 0.03, 9) * 1.3
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * (w + 1) + x
      const i = (y * w + x) * 4
      d.data[i] = 128 - clamp((z[k + 1] - z[k]) * 1.3, -1, 1) * 127; d.data[i + 1] = 128 - clamp((z[k + w + 1] - z[k]) * 0.4, -1, 1) * 127; d.data[i + 2] = 240; d.data[i + 3] = 255
    }
    c.putImageData(d, 0, 0)
  }, false)
  hairs.wrapS = hairs.wrapT = THREE.MirroredRepeatWrapping
  hairs.repeat.set(1.6, 1.3)
  return hairs
}
/** Household gloss on a panelled door: dirt in every corner of the panels, worn to the wood where hands and shoes go. */
export function paintwork(color: string, worn: number, o: any = {}) {
  const m = phys(color, 0.34, { clearcoat: 0.3, clearcoatRoughness: 0.3, ...o })
  m.normalMap = brushed()
  m.map = draw(768, 1536, (c, w, h) => {
    const X = (x: number) => (x / 1.2 + 0.5) * w, Y = (y: number) => h - (y / 2.4) * h, S = w / 1.2
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 420; i++) { c.strokeStyle = `rgba(${r.chance(0.6) ? '96,78,44' : '255,255,245'},${r.range(0.03, 0.12)})`; c.lineWidth = r.range(1, 7); const x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + r.normal() * 4, y + r.range(60, 320)); c.stroke() }
    c.save()
    c.filter = 'blur(5px)'
    for (const x of [-0.185, 0.185]) for (const [y, ph] of [[0.54, 0.62], [1.465, 0.84]]) {
      const l = X(x - 0.137), t = Y(y + ph / 2 + 0.004), W = 0.274 * S, H = (ph + 0.008) * S
      c.strokeStyle = 'rgba(38,28,14,.62)'; c.lineWidth = 11; c.strokeRect(l, t, W, H)
      c.strokeStyle = 'rgba(38,28,14,.4)'; c.lineWidth = 7; c.strokeRect(l + 0.034 * S, t + 0.042 * S, W - 0.068 * S, H - 0.084 * S)
      // what falls collects along the bottom
      c.fillStyle = 'rgba(38,28,14,.4)'; c.fillRect(l, t + H - 0.03 * S, W, 0.03 * S)
    }
    c.restore()
    const smear = (x: number, y: number, n: number, sx: number, sy: number, tone: string, a: number) => { for (let i = 0; i < n; i++) { const px = X(x + r.normal() * sx), py = Y(y + r.normal() * sy), R = r.range(6, 40); const g = c.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(${tone},${a * r()})`); g.addColorStop(1, `rgba(${tone},0)`); c.fillStyle = g; c.fillRect(px - R, py - R, R * 2, R * 2) } }
    smear(0.33, 1.0, 90 * worn, 0.05, 0.11, '46,32,16', 0.3)
    smear(0, 0.06, 160 * worn, 0.3, 0.06, '30,22,12', 0.34)
    // chips down to an older green, and to the wood
    for (let i = 0; i < 190 * worn; i++) {
      const low = r.chance(0.55), x = low ? r.range(-0.42, 0.42) : 0.418 - Math.abs(r.normal()) * 0.02, y = low ? Math.abs(r.normal()) * 0.07 : 1.0 + r.normal() * 0.16
      const R = 0.7 + 7 * r() ** 4, long = r.range(1, 2.6)
      for (const [k, tone] of [[1.5, '#5e6c52'], [1, '#3d2a18']] as const) { c.fillStyle = tone; c.beginPath(); for (let a = 0; a < 13; a++) { const q = (a / 13) * 6.283, d = R * k * (0.45 + 0.9 * hash(i, a, 1)); c.lineTo(X(x) + Math.cos(q) * d, Y(y) + Math.sin(q) * d * long) } c.fill() }
    }
  })
  return m
}
/** Four panels and an architrave, facing +z, standing on the floor. */
export function door(leaf: THREE.Material, frame: THREE.Material, metal: THREE.Material, ajar = 0): THREE.Group {
  const w = 0.84, h = 2.02, t = 0.045
  const parts = [
    at(board(0.115, h, t, 0.003), -w / 2 + 0.0575, h / 2, 0), at(board(0.115, h, t, 0.003), w / 2 - 0.0575, h / 2, 0),
    at(board(w - 0.2, 0.115, t, 0.003), 0, h - 0.0575, 0), at(board(w - 0.2, 0.22, t, 0.003), 0, 0.11, 0), at(board(w - 0.2, 0.17, t, 0.003), 0, 0.94, 0),
    at(board(0.1, h - 0.1, t, 0.003), 0, h / 2, 0),
  ]
  for (const x of [-0.185, 0.185]) for (const [y, ph] of [[0.54, 0.62], [1.465, 0.84]] as const) {
    parts.push(at(board(0.28, ph + 0.03, 0.014, 0.002), x, y, 0), at(board(0.2, ph - 0.09, 0.026, 0.01), x, y, 0))
    // the bead round each panel
    parts.push(at(board(0.27, 0.014, 0.03, 0.006), x, y + ph / 2 - 0.004, 0.004), at(board(0.27, 0.014, 0.03, 0.006), x, y - ph / 2 + 0.004, 0.004), at(board(0.014, ph, 0.03, 0.006), x - 0.13, y, 0.004), at(board(0.014, ph, 0.03, 0.006), x + 0.13, y, 0.004))
  }
  const g = new THREE.Group()
  const l = mesh(doorUV(join(...parts)), leaf)
  l.position.set(0, 0.006, 0.026)
  l.rotation.y = ajar
  g.add(l)
  const arch = (x: number) => [at(board(0.1, h + 0.05, 0.03, 0.006), x, (h + 0.05) / 2, 0.02), at(board(0.03, h + 0.05, 0.045, 0.01), x + Math.sign(x) * 0.036, (h + 0.05) / 2, 0.026), at(board(0.115, 0.17, 0.05, 0.006), x, 0.085, 0.028)]
  g.add(mesh(doorUV(join(...arch(-w / 2 - 0.052), ...arch(w / 2 + 0.052), at(board(w + 0.24, 0.1, 0.03, 0.006), 0, h + 0.06, 0.02), at(board(w + 0.27, 0.03, 0.05, 0.01), 0, h + 0.1, 0.028))), frame))
  const knob = new THREE.LatheGeometry([[0.0001, 0.058], [0.016, 0.056], [0.026, 0.044], [0.025, 0.034], [0.012, 0.024], [0.009, 0.012], [0.022, 0.006], [0.024, 0]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 32).rotateX(Math.PI / 2)
  const plate = board(0.05, 0.15, 0.004, 0.0018)
  const brassy = mesh(join(at(knob, w / 2 - 0.058, 1.0, 0.049), at(plate, w / 2 - 0.058, 0.965, 0.05), ...[0.28, 1.72].map((y) => at(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 12), -w / 2 - 0.002, y, 0.05))), metal)
  g.add(brassy)
  return g
}

/** Somebody painted this one shut: over the gap, the hinges, the knob and the first inch of wallpaper. Somebody else tried a knife. */
export async function paintedShut() {
  const gloss = paintwork('#a3a78e', 0, { roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.28 })
  const g = door(gloss, gloss, gloss)
  // the gap is a dent in the paint, not a gap
  const seal: THREE.BufferGeometry[] = []
  for (const x of [-0.421, 0.421]) seal.push(at(board(0.012, 2.03, 0.02, 0.005), x, 1.015, 0.036))
  seal.push(at(board(0.85, 0.012, 0.02, 0.005), 0, 2.03, 0.036))
  g.add(mesh(doorUV(join(...seal)), gloss))
  // ragged overspill on the wall
  const spill = new THREE.MeshPhysicalNodeMaterial({ color: '#a3a78e', roughness: 0.34, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.3, alphaTest: 0.5 })
  spill.map = draw(1024, 2048, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.fillStyle = c.strokeStyle = '#ffffff'
    // the brush wandered: mostly along the frame, now and then a swipe across it
    const edge = (y: number, s: number) => 52 + fbm(y * 0.004, s * 7) * 34 + fbm(y * 0.03, s * 3) * 9
    c.beginPath(); c.moveTo(edge(h, 0), h)
    for (let y = h; y > 84; y -= 6) c.lineTo(edge(y, 0), y)
    for (let x = 60; x < w - 60; x += 6) c.lineTo(x, 74 + fbm(x * 0.006, 5) * 34 + fbm(x * 0.05, 8) * 8)
    for (let y = 84; y < h; y += 6) c.lineTo(w - edge(y, 1), y)
    c.lineTo(w, h); c.fill()
    for (let i = 0; i < 26; i++) {
      const s = r.chance(0.5) ? 1 : 0, y = r.range(140, h - 120), l = r.range(120, 420), x0 = s ? w - r.range(26, 62) : r.range(26, 62), wide = r.range(10, 24)
      // a dry brush leaves threads
      for (let k = 0; k < wide; k += 2.2) { c.lineWidth = r.range(0.8, 2.4); const a = r() * l * 0.3, b = l - r() * l * 0.45; c.beginPath(); c.moveTo(x0 + (s ? k : -k), y + a); c.lineTo(x0 + (s ? k : -k) + r.normal() * 2, y + b); c.stroke() }
    }
    for (let i = 0; i < 9; i++) {
      const s = i % 2, y = r.range(200, h - 200), wide = r.range(20, 44), l = r.range(40, 58), tilt = r.range(-0.5, 0.5)
      for (let k = 0; k < wide; k += 2) { c.lineWidth = r.range(0.8, 2.4); c.beginPath(); const x = s ? w - 70 : 70; c.moveTo(x, y + k); c.lineTo(x + (s ? 1 : -1) * l * r.range(0.6, 1), y + k + tilt * l); c.stroke() }
    }
  })
  const sp = mesh(new THREE.PlaneGeometry(1.24, 2.3).translate(0, 1.13, 0.0085), spill, false)
  g.add(sp)
  // the knife: a line cut down the lock side from the top, given up at the height of a hand
  const cut = phys('#17110c', 0.95)
  const line: THREE.BufferGeometry[] = []
  for (let i = 0; i < 34; i++) { const y = 2.0 - i * 0.027; line.push(at(new THREE.BoxGeometry(0.003 + r() * 0.0022, 0.0285, 0.0016), 0.4205 + noise(i * 0.7, 2) * 0.0022, y, 0.0472, 0, 0, noise(i * 0.9, 7) * 0.09)) }
  const chips = phys('#6b5338', 0.9)
  const bits: THREE.BufferGeometry[] = []
  for (let i = 0; i < 26; i++) { const y = r.range(1.02, 1.98); bits.push(at(new THREE.CircleGeometry(r.range(0.003, 0.012), 6), 0.4205 + r.normal() * 0.006, y, 0.0469 + r() * 0.0004, 0, 0, r() * 6).scale(1, 1, 1)) }
  g.add(mesh(join(...line), cut, false), mesh(join(...bits), chips, false))
  return g
}

/** Pencil on the door frame: a child's height, year after year, and then once more much later. */
export function heights() {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.9, metalness: 0, transparent: true, depthWrite: false })
  m.map = draw(256, 2048, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.strokeStyle = 'rgba(24,20,18,.86)'; c.fillStyle = 'rgba(24,20,18,.86)'; c.font = '44px "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive'
    const top = 1.9, k = h / 1.9
    for (const [y, s] of [[0.86, '2'], [0.95, '3'], [1.03, '4'], [1.1, '5'], [1.165, '6'], [1.225, '7'], [1.78, '31']] as [number, string][]) {
      const py = h - (y / top) * 1.9 * k
      c.lineWidth = 4; c.beginPath(); c.moveTo(22, py + r.range(-3, 3)); c.lineTo(136, py + r.range(-3, 3)); c.stroke()
      c.fillText(s, 150, py + 15)
    }
  })
  return mesh(new THREE.PlaneGeometry(0.095, 1.9).translate(0, 0.95, 0), m, false)
}

// ------------------------------------------------------------------ cloth

/** Bedclothes over a mattress: falls over the edges, rucks up where somebody got out. */
export function blanket(w: number, d: number, top: number, drop: number, material: THREE.Material, rumple = 1) {
  const W = w + drop * 2, D = d + drop
  const g = new THREE.PlaneGeometry(W, D, 110, 120).rotateX(-Math.PI / 2)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W / 0.34, uv.getY(i) * D / 0.42)
  shape(g, (v) => {
    const x = v.x, z = v.z + drop / 2 * -1
    const ox = Math.max(0, Math.abs(x) - w / 2), oz = Math.max(0, z - d / 2 + 0.0)
    const ridge = 1 - Math.abs(fbm(x * 3.6 + z * 1.2, z * 2.9, 2))
    const ruck = smooth(z, d * 0.05, -d * 0.42)
    let y = top + (Math.pow(ridge, 3) * 0.05 * (0.35 + ruck) + fbm(x * 7, z * 7, 4) * 0.014) * rumple + ruck * 0.045 * rumple
    const e = Math.max(ox, oz)
    const bend = Math.min(e, 0.05)
    y -= e > 0 ? e - bend * 0.35 : 0
    const wave = Math.sin((ox > oz ? z : x) * 21 + fbm(x * 3, z * 3) * 4) * 0.022 * smooth(e, 0.02, drop)
    v.set(Math.sign(x) * (Math.min(Math.abs(x), w / 2) + (ox > 0 ? bend * 0.5 + wave : 0)), Math.max(0.015, y), Math.min(z, d / 2) + (oz > 0 ? bend * 0.5 + wave : 0))
  })
  ;(material as any).side = THREE.DoubleSide
  return mesh(g, material)
}

export function pillow(w: number, d: number, h: number, material: THREE.Material) {
  const g = new THREE.SphereGeometry(1, 56, 36)
  const seed = r() * 40
  shape(g, (v) => {
    const s = (a: number, p: number) => Math.sign(a) * Math.pow(Math.abs(a), p)
    const x = s(v.x, 0.52), z = s(v.z, 0.52)
    const edge = Math.max(Math.abs(x), Math.abs(z))
    const dent = Math.exp(-(x * x * 3 + z * z * 3)) * 0.4
    v.set(x * w / 2, (v.y * (1 - Math.pow(edge, 7) * 0.7) * (1 - dent * (v.y > 0 ? 1 : 0)) + fbm(x * 2.4 + seed, z * 2.4) * 0.16) * h / 2, z * d / 2)
  })
  const n = g.attributes.uv
  for (let i = 0; i < n.count; i++) n.setXY(i, n.getX(i) * w * 7, n.getY(i) * d * 4)
  return mesh(g, material)
}

/** Curtains drawn tight, and a hand's width of rail showing where one ring let go. */
export function curtains(w: number, h: number, material: THREE.Material, rail: THREE.Material) {
  const g = new THREE.Group()
  ;(material as any).side = THREE.DoubleSide
  for (const s of [-1, 1]) {
    const c = new THREE.PlaneGeometry(1, 1, 170, 30)
    const uv = c.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 1.6, uv.getY(i) * h * 1.2)
    shape(c, (v) => {
      const k = v.x + 0.5, y = v.y + 0.5
      const low = 1 - y
      const pleat = Math.sin(k * 74 + fbm(k * 6, 1) * 2.4) * (0.024 + low * 0.014) + Math.sin(k * 31 + low * 0.9) * 0.02 * low
      const sag = s > 0 && k > 0.82 ? (k - 0.82) * 0.45 * smooth(y, 0.6, 1) : 0
      v.set(s * (k * w * 0.5 * (1 + low * 0.02)) + fbm(k * 7, y * 2, s) * 0.01, y * h - sag, 0.1 + pleat + fbm(k * 4, y * 3) * 0.012)
    })
    g.add(mesh(c, material))
  }
  g.add(mesh(join(at(new THREE.CylinderGeometry(0.014, 0.014, w + 0.24, 16), 0, h + 0.012, 0.1, 0, 0, Math.PI / 2), ...[-1, 1].map((s) => at(new THREE.SphereGeometry(0.028, 20, 14), s * (w / 2 + 0.13), h + 0.012, 0.1))), rail))
  return g
}

// ------------------------------------------------------------------ paper, chalk, rug

export function drawing(kind: 'house' | 'ship' | 'us') {
  const m = phys('#ffffff', 0.92)
  m.side = THREE.DoubleSide
  m.map = draw(420, 300, (c, w, h) => {
    c.fillStyle = '#cfc4a6'; c.fillRect(0, 0, w, h)
    c.lineCap = 'round'; c.lineJoin = 'round'
    const wax = (color: string, width: number, pts: number[][]) => { for (let k = 0; k < 3; k++) { c.strokeStyle = color; c.globalAlpha = 0.5; c.lineWidth = width * r.range(0.6, 1.1); c.beginPath(); pts.forEach(([x, y], i) => { const X = x + r.range(-2, 2), Y = y + r.range(-2, 2); i ? c.lineTo(X, Y) : c.moveTo(X, Y) }); c.stroke() } c.globalAlpha = 1 }
    const scribble = (color: string, x: number, y: number, W: number, H: number) => { const p: number[][] = []; for (let i = 0; i < W / 5; i++) p.push([x + i * 5, y + (i % 2 ? H : 0) + r.range(-4, 4)]); wax(color, 6, p) }
    if (kind === 'house') {
      scribble('#4f6d3c', 10, 242, 400, 40); wax('#7a2f22', 7, [[120, 240], [120, 140], [280, 140], [280, 240], [120, 240]]); wax('#7a2f22', 7, [[104, 144], [200, 70], [296, 144]])
      wax('#31547a', 5, [[146, 168], [178, 168], [178, 196], [146, 196], [146, 168]]); wax('#31547a', 5, [[226, 240], [226, 184], [256, 184], [256, 240]]); wax('#c9982f', 7, [[352, 40], [372, 52], [366, 74], [342, 74], [336, 52], [352, 40]])
      for (let i = 0; i < 7; i++) { const a = i * 0.9; wax('#c9982f', 4, [[354 + Math.cos(a) * 30, 58 + Math.sin(a) * 30], [354 + Math.cos(a) * 48, 58 + Math.sin(a) * 48]]) }
    } else if (kind === 'ship') {
      for (let y = 0; y < 3; y++) { const p: number[][] = []; for (let i = 0; i < 27; i++) p.push([8 + i * 15.5, 232 + y * 18 + (i % 2) * 11]); wax('#31547a', 6, p) }
      wax('#5a3b1e', 8, [[96, 190], [320, 190], [288, 232], [130, 232], [96, 190]]); wax('#5a3b1e', 6, [[206, 190], [206, 44]]); wax('#7a2f22', 6, [[212, 54], [292, 160], [212, 160], [212, 54]]); wax('#7a2f22', 6, [[200, 74], [142, 160], [200, 160], [200, 74]])
    } else {
      const man = (x: number, s: number, color: string) => { const p: number[][] = []; for (let i = 0; i <= 14; i++) p.push([x + Math.cos(i * 0.45) * 17 * s, 250 - 122 * s + Math.sin(i * 0.45) * 17 * s]); wax('#2b2320', 4, p); wax(color, 6, [[x, 250 - 104 * s], [x, 250 - 46 * s]]); wax(color, 5, [[x - 27 * s, 250 - 74 * s], [x + 27 * s, 250 - 80 * s]]); wax('#2b2320', 5, [[x - 15 * s, 250], [x, 250 - 46 * s], [x + 15 * s, 250]]) }
      man(120, 1.5, '#31547a'); man(208, 1.35, '#7a2f22'); man(286, 0.8, '#c9982f'); scribble('#4f6d3c', 40, 254, 340, 20)
    }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(90,60,20,${r.range(0.02, 0.1)})`; c.beginPath(); c.arc(r() * w, r() * h, r.range(2, 26), 0, 7); c.fill() }
    c.strokeStyle = 'rgba(70,50,25,.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2 + 2, h); c.stroke()
  })
  const g = shape(new THREE.PlaneGeometry(0.29, 0.207, 10, 8), (v) => { const k = Math.max(0, -v.y / 0.1) * Math.max(0, v.x / 0.145); v.z += 0.002 + k * k * 0.034 + Math.abs(v.x) * 0.012 })
  return mesh(g, m)
}

/** The card that was on the table before anybody sat down. It says who the cake is waiting for. */
export function card() {
  const r = random('for papa')
  const front = phys('#ffffff', 0.9), back = phys('#9c8a66', 0.92)
  front.side = back.side = THREE.DoubleSide
  front.map = draw(600, 760, (c, w, h) => {
    c.fillStyle = '#b3a078'; c.fillRect(0, 0, w, h)
    c.lineCap = 'round'; c.lineJoin = 'round'; c.textAlign = 'center'
    const wax = (color: string, width: number, pts: number[][]) => { for (let k = 0; k < 3; k++) { c.strokeStyle = color; c.globalAlpha = 0.62; c.lineWidth = width * r.range(0.65, 1.1); c.beginPath(); pts.forEach(([x, y], i) => { const X = x + r.range(-2.4, 2.4), Y = y + r.range(-2.4, 2.4); i ? c.lineTo(X, Y) : c.moveTo(X, Y) }); c.stroke() } c.globalAlpha = 1 }
    const fill = (color: string, x0: number, y0: number, x1: number, y1: number) => { const p: number[][] = []; for (let x = x0, i = 0; x <= x1; x += 9, i++) p.push([x + (i % 2 ? 7 : 0), i % 2 ? y1 : y0]); wax(color, 8, p) }
    // the same cake, with every candle burning
    fill('#b4645f', 128, 352, 466, 470); wax('#7a2f2a', 9, [[122, 346], [474, 346], [470, 474], [128, 474], [122, 346]]); wax('#7a2f2a', 7, [[126, 408], [166, 394], [206, 412], [250, 394], [296, 412], [340, 394], [386, 412], [430, 394], [470, 410]])
    wax('#5a4a34', 9, [[86, 484], [514, 484]])
    for (let i = 0; i < 7; i++) {
      const x = 152 + i * 49, y = 344, t = 262 - (i % 3) * 9
      wax(['#31547a', '#7a2f22', '#4f6d3c'][i % 3], 9, [[x, y], [x, t]])
      wax('#d08a1c', 9, [[x, t - 10], [x - 11, t - 34], [x, t - 66], [x + 11, t - 34], [x, t - 10]]); wax('#e0b23a', 8, [[x, t - 18], [x, t - 44]])
      for (const a of [-0.9, 0, 0.9]) wax('#e0b23a', 4, [[x + Math.sin(a) * 26, t - 40 - Math.cos(a) * 44], [x + Math.sin(a) * 37, t - 40 - Math.cos(a) * 62]])
    }
    const hand = '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive'
    const write = (text: string, size: number, y: number, tilt: number, color: string) => { c.save(); c.translate(w / 2, y); c.rotate(tilt); c.font = `700 ${size}px ${hand}`; c.fillStyle = color; c.fillText(text, 0, 0); c.globalAlpha = 0.5; c.fillText(text, 1.6, 1); c.restore() }
    write('for papa', 118, 128, -0.03, '#16294a')
    write('we light them again', 62, 584, 0.02, '#1c1512'); write('when you are home', 62, 668, -0.012, '#1c1512')
    for (let i = 0; i < 80; i++) { c.fillStyle = `rgba(90,60,20,${r.range(0.02, 0.09)})`; c.beginPath(); c.arc(r() * w, r() * h, r.range(2, 30), 0, 7); c.fill() }
  })
  const w = 0.14, h = 0.177
  const leaf = (s: number) => shape(new THREE.PlaneGeometry(w, h, 8, 8).translate((s * w) / 2, h / 2, 0), (v) => { const k = Math.abs(v.x) / w; v.z += k * k * 0.006 + (v.y / h) * k * 0.004 })
  const face = mesh(leaf(1), front), other = mesh(leaf(-1), back)
  // folded down the left side and stood up half open
  face.position.x = -w / 2
  other.position.x = -w / 2; other.rotation.y = 1.15
  return group(face, other)
}

export function chalk(w: number, h: number) {
  const m = phys('#ffffff', 0.95)
  m.transparent = true
  m.depthWrite = false
  m.map = draw(640, 860, (c, W, H) => {
    c.clearRect(0, 0, W, H)
    c.lineCap = 'round'
    c.fillStyle = 'rgba(205,205,192,.07)'
    for (let i = 0; i < 40; i++) { c.save(); c.translate(r() * W, r() * H); c.rotate(r.range(-0.6, 0.6)); c.fillRect(-120, -22, 240, 44); c.restore() }
    c.fillStyle = 'rgba(228,226,210,.86)'; c.textAlign = 'center'
    const hand = '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive'
    c.font = `92px ${hand}`
    ;[5, 4, 3, 2].forEach((n, i) => { const x = 130 + i * 126; c.fillText(String(n), x, 205); c.strokeStyle = 'rgba(228,226,210,.8)'; c.lineWidth = 7; c.beginPath(); c.moveTo(x - 38, 212); c.lineTo(x + 36, 136); c.stroke() })
    c.font = `250px ${hand}`; c.fillText('1', W / 2 - 6, 480)
    c.font = `84px ${hand}`; c.fillText('more sleep', W / 2, 610)
    // chalk skips over the grain of the board
    c.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(0,0,0,${r.range(0.15, 0.7)})`; c.fillRect(r() * W, r() * H, r.range(1, 3), r.range(1, 3)) }
    c.globalCompositeOperation = 'source-over'
  })
  return mesh(new THREE.PlaneGeometry(w, h), m, false)
}

export async function rug(w: number, d: number) {
  const m = await surface('dirty_carpet')
  const base = (m as any).normalMap as THREE.Texture
  const n = base.clone(); n.repeat.set(w / 0.6, d / 0.6); n.needsUpdate = true
  const out = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, metalness: 0, sheen: 0.3, sheenRoughness: 0.8 })
  out.normalMap = n
  out.normalScale.set(1.4, 1.4)
  out.map = draw(1024, Math.round((1024 * d) / w), (c, W, H) => {
    c.fillStyle = '#4a1d1a'; c.fillRect(0, 0, W, H)
    const band = (i: number, t: number, color: string) => { c.strokeStyle = color; c.lineWidth = t; c.strokeRect(i, i, W - i * 2, H - i * 2) }
    band(14, 20, '#1d2630'); band(34, 5, '#9c8252'); band(66, 54, '#2a3440'); band(98, 5, '#9c8252')
    const flower = (x: number, y: number, s: number, a: string, b: string) => { c.save(); c.translate(x, y); for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillStyle = i % 2 ? a : b; c.beginPath(); c.ellipse(0, -s * 0.6, s * 0.2, s * 0.45, 0, 0, 7); c.fill() } c.fillStyle = '#9c8252'; c.beginPath(); c.arc(0, 0, s * 0.18, 0, 7); c.fill(); c.restore() }
    for (let x = 66; x < W - 40; x += 74) { flower(x, 66, 25, '#8a5a3c', '#b39763'); flower(x, H - 66, 25, '#8a5a3c', '#b39763') }
    for (let y = 140; y < H - 100; y += 74) { flower(66, y, 25, '#8a5a3c', '#b39763'); flower(W - 66, y, 25, '#8a5a3c', '#b39763') }
    c.save(); c.translate(W / 2, H / 2)
    for (let i = 6; i > 0; i--) { c.fillStyle = ['#9c8252', '#1d2630', '#7a3a2a', '#b39763', '#2a3440', '#5a2220'][i - 1]; c.beginPath(); for (let k = 0; k <= 48; k++) { const a = (k / 48) * Math.PI * 2, R = i * 44 * (1 + 0.13 * Math.cos(a * 8)); c.lineTo(Math.cos(a) * R * 1.45, Math.sin(a) * R * 0.86) } c.fill() }
    flower(0, 0, 46, '#4a1d1a', '#b39763')
    c.restore()
    for (let i = 0; i < 90; i++) { const x = r.range(140, W - 140), y = r.range(130, H - 130); if (Math.hypot((x - W / 2) / 400, (y - H / 2) / 240) > 1) flower(x, y, r.range(9, 17), '#7f6a45', '#6b2f26') }
    // walked thin in the middle, and moth
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r.chance(0.5) ? '150,130,95' : '20,14,10'},${r.range(0.03, 0.13)})`; c.fillRect(r() * W, r() * H, r.range(1, 9), r.range(1, 3)) }
  })
  const g = boxless(w, d)
  return mesh(g, out, false)
}
/** A rug that has crept: flat, but for one long ruck and a corner turned up. */
function boxless(w: number, d: number) {
  const g = new THREE.PlaneGeometry(w, d, 120, 90).rotateX(-Math.PI / 2)
  return shape(g, (v) => {
    const ruck = Math.exp(-(((v.x * 0.9 + v.z * 0.35 - w * 0.31) / 0.035) ** 2)) * 0.022 * smooth(v.z, -d * 0.1, d * 0.45)
    const lift = Math.max(0, v.x / w + v.z / d - 0.82)
    v.y = 0.008 + ruck + lift * lift * 2.4 + fbm(v.x * 3, v.z * 3) * 0.0025
    v.x -= lift * lift * 1.2
  })
}

/** Years of spiders. */
export function web(size: number) {
  const m = new THREE.MeshPhysicalNodeMaterial({ color: '#b8b2a4', roughness: 0.8, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  m.map = draw(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512)
    c.lineCap = 'round'
    const n = 9, ends: number[] = []
    for (let i = 0; i < n; i++) ends.push((i / (n - 1)) * Math.PI / 2)
    const at2 = (a: number, d: number): [number, number] => [Math.cos(a) * d, Math.sin(a) * d]
    for (const a of ends) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); const [x, y] = at2(a, r.range(410, 505)); c.quadraticCurveTo(x * 0.5 + 6, y * 0.5 + 10, x, y); c.stroke() }
    for (let k = 1; k < 17; k++) for (let i = 0; i < n - 1; i++) { if (r.chance(0.15 + k * 0.012)) continue; const d = k * 26 + r.range(-6, 6); const [x, y] = at2(ends[i], d), [X, Y] = at2(ends[i + 1], d + r.range(-8, 8)); c.strokeStyle = `rgba(255,255,255,${r.range(0.18, 0.5)})`; c.lineWidth = r.range(0.7, 1.7); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + X) * 0.44, (y + Y) * 0.44, X, Y); c.stroke() }
    for (let i = 0; i < 120; i++) { const a = r() * 1.57, d = r.range(10, 440); const [x, y] = at2(a, d); c.fillStyle = `rgba(230,225,210,${r.range(0.1, 0.5)})`; c.beginPath(); c.arc(x, y, r.range(0.8, 3.4), 0, 7); c.fill() }
  })
  const g = shape(new THREE.PlaneGeometry(size, size, 8, 8).translate(size / 2, -size / 2, 0), (v) => { const k = (v.x / size) * (-v.y / size); v.z += k * size * 0.24; v.y -= k * size * 0.1 })
  return mesh(g, m, false)
}

/** A spent match for the floor: black at one end, bent, light as nothing. */
export function husk(front: number) {
  const g = new THREE.CylinderGeometry(0.0010, 0.0010, 0.044, 6, 24).rotateZ(Math.PI / 2)
  const c = new Float32Array(g.attributes.position.count * 3)
  shape(g, (v, i) => {
    const s = v.x + 0.022, d = Math.max(0, front - s), k = smooth(s, front + 0.001, front - 0.004)
    v.y *= 1 - k * 0.42; v.z *= 1 - k * 0.42
    v.y += d * d * 8; v.z += d * d * 3
    const b = smooth(s, front + 0.006, front)
    c[i * 3] = (0.5 * (1 - b) + 0.05 * b) * (1 - k) + 0.008 * k
    c[i * 3 + 1] = (0.35 * (1 - b) + 0.022 * b) * (1 - k) + 0.008 * k
    c[i * 3 + 2] = (0.19 * (1 - b) + 0.01 * b) * (1 - k) + 0.008 * k
  })
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.8, metalness: 0, vertexColors: true })
  return mesh(g, m)
}
