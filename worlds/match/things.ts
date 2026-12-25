// One box, one match. Real sizes: the box is 56 x 38 x 16 mm, the match 52 mm.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { clamp, random } from '@core/feel'
import { touched } from './age'
import { NEAR } from './light'
import { at, board, boxUV, draw, join, mesh } from './kit'

// The graph types cannot follow a shader this loose, so they are left out of it.
const { attribute, float, Fn, mix, mx_noise_float, positionLocal, smoothstep, texture, uniform, uv, vec3, vec4 } = TSL as any

export const BOX = { w: 0.056, h: 0.0165, d: 0.038 }
export const MATCH = { long: 0.052, hold: 0.0455, last: 0.0395 }

// ---------------------------------------------------------------- the match

export interface Match {
  root: THREE.Group
  mesh: THREE.Mesh
  /** Metres of stick already burnt, from the head. */
  front: { value: number }
  curl: { value: number }
  ember: { value: number }
  /** Which way is up for the stick, in its own space, so that char curls away from the ground. */
  up: { value: THREE.Vector3 }
  /** A point on the (curled) stick, `along` metres from the head, in the stick's own space. */
  point(along: number, out: THREE.Vector3): THREE.Vector3
}

/** The stick lies along -z with its head at z = -hold and the fingers at the origin. */
export function match(): Match {
  const g = new THREE.CylinderGeometry(1, 1, 1, 16, 72, false)
  g.rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const along = new Float32Array(p.count)
  const n = g.attributes.normal
  for (let i = 0; i < p.count; i++) {
    const a = clamp(p.getZ(i) + 0.5)
    const s = a * MATCH.long
    along[i] = s
    // square stick, softened; at the head it swells into a dipped bulb
    const bulb = s < 0.0052 ? Math.sqrt(Math.max(0, 1 - ((s - 0.0026) / 0.0026) ** 2)) : 0
    const c = Math.hypot(p.getX(i), p.getY(i))
    const ang = Math.atan2(p.getY(i), p.getX(i))
    const square = 0.00102 / Math.pow(Math.abs(Math.cos(ang)) ** 5 + Math.abs(Math.sin(ang)) ** 5, 1 / 5)
    const round = 0.00172 * bulb
    let r = Math.max(s < 0.0012 ? 0 : square, round)
    if (s < 0.0012) r = round
    if (c < 0.5) r = 0
    p.setXY(i, Math.cos(ang) * r, Math.sin(ang) * r)
    p.setZ(i, s - MATCH.hold)
  }
  g.computeVertexNormals()
  void n
  g.setAttribute('along', new THREE.BufferAttribute(along, 1))

  const front = uniform(0)
  const curl = uniform(0)
  const ember = uniform(0)
  const up = uniform(new THREE.Vector3(0, 1, 0))
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const a: any = attribute('along', 'float')
  const past = front.sub(a)
  const gone = smoothstep(-0.0006, 0.0035, past)
  m.positionNode = Fn(() => {
    const q = positionLocal.toVar()
    const d = past.max(0)
    const knot = mx_noise_float(vec3(a.mul(520), 1.3, 4.1))
    q.xy.mulAssign(mix(float(1), knot.mul(0.16).add(0.62), gone))
    q.addAssign(up.mul(d.mul(d).mul(curl)))
    q.x.addAssign(knot.mul(0.0007).mul(gone).add(d.mul(d).mul(curl).mul(0.22)))
    q.z.addAssign(d.mul(d).mul(curl).mul(0.35))
    return q
  })()
  const grain = mx_noise_float(vec3(positionLocal.x.mul(2600), positionLocal.y.mul(2600), a.mul(130))).mul(0.5).add(0.5)
  const wood = mix(vec3(0.50, 0.33, 0.165), vec3(0.70, 0.52, 0.31), grain)
  const head = mix(vec3(0.20, 0.022, 0.014), vec3(0.34, 0.05, 0.03), grain)
  const struck = smoothstep(0.0002, 0.004, front)
  const tip = smoothstep(0.0058, 0.0048, a)
  // the wood browns a few millimetres ahead of the fire
  const scorch = smoothstep(-0.0065, 0.0, past).mul(struck)
  const ash = smoothstep(0.2, 0.75, mx_noise_float(vec3(positionLocal.xy.mul(900), a.mul(420))))
  const char = mix(vec3(0.006, 0.0055, 0.005), vec3(0.06, 0.057, 0.055), ash.mul(0.7))
  const albedo = mix(mix(mix(wood, head, tip), vec3(0.075, 0.03, 0.012), scorch), char, gone.mul(struck))
  // smoked wood under the flame: clean, it would be the brightest thing in the picture after the fire itself
  const smoked = smoothstep(-0.021, -0.002, past).mul(struck).mul(-0.78).add(1)
  m.colorNode = vec4(albedo.mul(smoked), 1)
  m.roughnessNode = mix(float(0.62), float(0.9), gone)
  const crawl = mx_noise_float(vec3(positionLocal.xy.mul(700), a.mul(300))).mul(0.5).add(0.6)
  const near = smoothstep(0.0052, 0.0, past.sub(0.0018).abs())
  m.emissiveNode = vec3(1.0, 0.105, 0.008).mul(near.mul(near)).mul(crawl.mul(crawl)).mul(ember)
  touched(m, albedo.mul(1.6).add(0.05))
  const o = mesh(g, m)
  const root = new THREE.Group()
  root.add(o)
  own(root)
  return {
    root, mesh: o, front, curl, ember, up,
    point(s, out) {
      const d = Math.max(0, front.value - s)
      const c = d * d * curl.value
      return out.set(up.value.x * c + c * 0.22, up.value.y * c, up.value.z * c + c * 0.35 + s - MATCH.hold)
    },
  }
}

// ---------------------------------------------------------------- the box

export interface Matchbox {
  root: THREE.Group
  tray: THREE.Group
  /** Adds a scratch across the striker, both ends 0..1 along it. */
  scratch(a: number, b: number, y: number, strength: number): void
}

const own = (o: THREE.Object3D) => o.traverse((c) => { c.layers.set(NEAR); (c as THREE.Mesh).frustumCulled = true })

export function matchbox(): Matchbox {
  const root = new THREE.Group()
  const { w, h, d } = BOX
  const r = random('moth')
  const label = draw(1120, 760, (c, W, H) => {
    c.fillStyle = '#8f2b1c'
    c.fillRect(0, 0, W, H)
    // ink that never quite covered the paper
    for (let i = 0; i < 5200; i++) { c.fillStyle = `rgba(${r.chance(0.5) ? '60,12,8' : '214,150,110'},${r.range(0.02, 0.09)})`; c.fillRect(r() * W, r() * H, r.range(1, 5), r.range(1, 3)) }
    c.strokeStyle = '#ead9ac'; c.lineWidth = 9; c.strokeRect(44, 44, W - 88, H - 88)
    c.lineWidth = 3; c.strokeRect(60, 60, W - 120, H - 120)
    c.save(); c.translate(W / 2, H / 2 + 6)
    // sunburst
    c.fillStyle = '#d9a441'
    c.beginPath(); c.arc(0, -8, 196, 0, 7); c.fill()
    c.fillStyle = '#c2652b'
    for (let i = 0; i < 28; i++) { c.save(); c.translate(0, -8); c.rotate((i / 28) * Math.PI * 2); c.beginPath(); c.moveTo(-7, -60); c.lineTo(7, -60); c.lineTo(13, -196); c.lineTo(-13, -196); c.fill(); c.restore() }
    // the moth
    const ink = '#241512', cream = '#efe0b8'
    for (const s of [-1, 1]) {
      c.save(); c.scale(s, 1)
      c.fillStyle = cream; c.strokeStyle = ink; c.lineWidth = 7
      c.beginPath(); c.moveTo(10, -44); c.bezierCurveTo(70, -150, 208, -168, 246, -118); c.bezierCurveTo(238, -52, 150, 6, 16, 14); c.closePath(); c.fill(); c.stroke()
      c.beginPath(); c.moveTo(12, 6); c.bezierCurveTo(98, 6, 160, 44, 142, 104); c.bezierCurveTo(104, 128, 40, 92, 10, 52); c.closePath(); c.fill(); c.stroke()
      c.fillStyle = '#8f2b1c'; c.beginPath(); c.arc(150, -88, 25, 0, 7); c.fill(); c.stroke()
      c.fillStyle = ink; c.beginPath(); c.arc(150, -88, 10, 0, 7); c.fill()
      c.beginPath(); c.arc(92, 62, 13, 0, 7); c.fill()
      c.lineWidth = 3.5
      for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(18, -34 + i * 5); c.quadraticCurveTo(100, -100 + i * 15, 226 - i * 13, -126 + i * 15); c.globalAlpha = 0.5; c.stroke(); c.globalAlpha = 1 }
      c.lineWidth = 5; c.beginPath(); c.moveTo(5, -62); c.bezierCurveTo(20, -118, 48, -134, 74, -146); c.stroke()
      for (let i = 0; i < 7; i++) { const k = i / 7; c.lineWidth = 3; c.beginPath(); c.moveTo(12 + k * 50, -90 - k * 48); c.lineTo(26 + k * 50, -78 - k * 48); c.stroke() }
      c.restore()
    }
    c.fillStyle = ink
    c.beginPath(); c.ellipse(0, 6, 17, 66, 0, 0, 7); c.fill()
    c.fillStyle = cream; for (let i = 0; i < 5; i++) c.fillRect(-13, 2 + i * 12, 26, 3.5)
    c.restore()
    c.fillStyle = '#ead9ac'; c.textAlign = 'center'
    c.font = '700 74px Palatino, Georgia, serif'; c.fillText('THE  MOTH', W / 2, 132)
    c.font = '600 35px Palatino, Georgia, serif'; c.fillText('SAFETY  MATCHES', W / 2, H - 112)
    c.font = 'italic 27px Palatino, Georgia, serif'; c.fillText('average contents 1', W / 2, H - 76)
    c.font = '600 21px Palatino, Georgia, serif'
    c.save(); c.translate(98, H / 2); c.rotate(-Math.PI / 2); c.fillText('KEEP DRY', 0, 0); c.restore()
    c.save(); c.translate(W - 98, H / 2); c.rotate(Math.PI / 2); c.fillText('MADE IN SIVAKASI', 0, 0); c.restore()
    // years in a pocket: rubbed edges, a crease, a thumb-worn corner
    for (let i = 0; i < 900; i++) {
      const edge = r.int(0, 3), k = r(), q = Math.abs(r.normal()) * 9
      const x = edge < 2 ? k * W : edge === 2 ? q : W - q, y = edge < 2 ? (edge ? H - q : q) : k * H
      c.fillStyle = `rgba(212,196,164,${r.range(0.2, 0.8)})`; c.beginPath(); c.arc(x, y, r.range(1, 7), 0, 7); c.fill()
    }
    c.strokeStyle = 'rgba(226,212,182,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(W * 0.74, 0); c.lineTo(W * 0.80, H * 0.36); c.lineTo(W, H * 0.47); c.stroke()
    const g = c.createRadialGradient(W * 0.2, H, 10, W * 0.2, H, 330); g.addColorStop(0, 'rgba(210,190,150,.5)'); g.addColorStop(1, 'rgba(210,190,150,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H)
  })

  // --- striker: phosphorus printed in dots, already used by somebody
  const strip = document.createElement('canvas')
  strip.width = 1024
  strip.height = 280
  const s = strip.getContext('2d')!
  s.fillStyle = '#3c1b15'
  s.fillRect(0, 0, 1024, 280)
  for (let y = 0; y < 26; y++) for (let x = 0; x < 88; x++) { s.fillStyle = `rgba(${r.chance(0.5) ? '96,44,34' : '20,8,8'},${r.range(0.35, 0.8)})`; s.beginPath(); s.arc(x * 11.8 + (y % 2) * 5.9, y * 11 + 4, r.range(3, 4.4), 0, 7); s.fill() }
  const stripMap = new THREE.CanvasTexture(strip)
  stripMap.colorSpace = THREE.SRGBColorSpace
  stripMap.anisotropy = 8
  const scratch = (a: number, b: number, y: number, k: number) => {
    const n = 5 + Math.floor(k * 10)
    for (let i = 0; i < n; i++) {
      s.strokeStyle = `rgba(${r.chance(0.4) ? '188,158,132' : '122,72,56'},${r.range(0.08, 0.34) * k})`
      s.lineWidth = r.range(0.8, 3.4)
      const o = (y - 0.5) * 60 + r.normal() * 13
      s.beginPath(); s.moveTo(a * 1024 + r.range(-3, 3), 140 + o); s.lineTo(b * 1024 + r.range(-3, 3), 140 + o + r.range(-3, 3)); s.stroke()
    }
    stripMap.needsUpdate = true
  }
  for (let i = 0; i < 11; i++) { const a = r.range(0.05, 0.4); scratch(a, a + r.range(0.3, 0.55), r.range(0.1, 0.9), r.range(0.3, 0.8)) }

  const mat = (albedo: any, rough: any) => {
    const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
    m.colorNode = vec4(albedo, 1)
    m.roughnessNode = float(rough)
    return touched(m)
  }
  const fibre = mx_noise_float(vec3(positionLocal.x.mul(900), positionLocal.y.mul(2600), positionLocal.z.mul(2600))).mul(0.5).add(0.5)
  const card = mat(mix(vec3(0.36, 0.27, 0.17), vec3(0.50, 0.40, 0.27), fibre), 0.9)
  const inner = mat(mix(vec3(0.52, 0.47, 0.38), vec3(0.66, 0.61, 0.50), fibre), 0.92)
  const printed = mat((texture(label, uv()) as any).rgb, 0.62)
  const rough = mat((texture(stripMap, uv()) as any).rgb, 0.88)

  const k = 0.0007
  const sleeve = mesh(boxUV(join(
    at(board(w, k, d, 0.0003), 0, h / 2 - k / 2, 0), at(board(w, k, d, 0.0003), 0, -h / 2 + k / 2, 0),
    at(board(w, h - k, k, 0.0003), 0, 0, d / 2 - k / 2), at(board(w, h - k, k, 0.0003), 0, 0, -d / 2 + k / 2),
  ), 0.05), card)
  const face = mesh(new THREE.PlaneGeometry(w - 0.0008, d - 0.0008).rotateX(-Math.PI / 2), printed, false)
  face.position.y = h / 2 + 0.00006
  root.add(sleeve, face)
  for (const side of [1, -1]) {
    const f = mesh(new THREE.PlaneGeometry(w - 0.001, h - 0.0024), rough, false)
    f.position.z = side * (d / 2 + 0.00006)
    if (side < 0) f.rotation.y = Math.PI
    root.add(f)
  }
  const tray = new THREE.Group()
  const tw = w - 0.001, th = h - 0.0022, td = d - 0.0022
  tray.add(mesh(boxUV(join(
    at(board(tw, k, td, 0.0003), 0, -th / 2 + k / 2, 0), at(board(k, th, td, 0.0003), tw / 2 - k / 2, 0, 0), at(board(k, th, td, 0.0003), -tw / 2 + k / 2, 0, 0),
    at(board(tw, th, k, 0.0003), 0, 0, td / 2 - k / 2), at(board(tw, th, k, 0.0003), 0, 0, -td / 2 + k / 2),
  ), 0.05), inner))
  root.add(tray)
  own(root)
  return { root, tray, scratch }
}
