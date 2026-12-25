// Outside the door: railing, washing, and the rest of our own building going up, down and sideways.
import * as THREE from 'three/webgpu'
import { positionLocal, sin, uniform, vec3 } from 'three/tsl'
import { block, canvas, hose, Pile, rod } from './kit.ts'
import { plain } from './materials.ts'
import { BALCONY as B, DOOR, STREET } from './plan.ts'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function railing(paint: THREE.Material) {
  const p = new Pile('railing')
  const z = B.z1 + 0.05, y0 = B.y + 0.07, y1 = B.y + B.rail
  const run = (x0: number, z0: number, x1: number, z1: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0)
    const a = Math.atan2(-(z1 - z0), x1 - x0)
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    p.add(paint, block(l, 0.03, 0.05, 0.006, 0.1), cx, y1, cz, a)
    p.add(paint, block(l, 0.012, 0.03, 0.003, 0.12), cx, y1 - 0.13, cz, a).add(paint, block(l, 0.012, 0.03, 0.003, 0.12), cx, y0, cz, a)
    const n = Math.round(l / 0.115)
    for (let i = 0; i <= n; i++) {
      const k = i / n
      p.add(paint, rod(V(x0 + (x1 - x0) * k, y0, z0 + (z1 - z0) * k), V(x0 + (x1 - x0) * k, y1 - 0.13, z0 + (z1 - z0) * k), 0.0062, 6, 0.2))
    }
    // the row of rings every railing of that decade had
    const m = Math.round(l / 0.115)
    for (let i = 0; i < m; i++) {
      const k = (i + 0.5) / m
      const g = new THREE.TorusGeometry(0.046, 0.0048, 5, 18)
      p.add(paint, g, x0 + (x1 - x0) * k, y1 - 0.071, z0 + (z1 - z0) * k, a)
    }
  }
  run(B.x0 + 0.03, z, B.x1 - 0.03, z)
  run(B.x0 + 0.03, B.z0, B.x0 + 0.03, z)
  run(B.x1 - 0.03, z, B.x1 - 0.03, B.z0)
  for (const x of [B.x0 + 0.03, B.x1 - 0.03]) p.add(paint, block(0.045, B.rail + 0.02, 0.045, 0.006, 0.1), x, B.y + B.rail / 2, z)
  return p.done()
}

/** Our own building: the slab edges, the flats beside, above and below. */
export function ourBuilding(wall: THREE.Material, paint: THREE.Material, glass: THREE.Material, slab: THREE.Material) {
  const p = new Pile('ours')
  const w = B.x1 - B.x0
  p.add(slab, block(w + 0.06, 0.14, 1.16, 0.01, 0.14), (B.x0 + B.x1) / 2, B.y - 0.072, B.z0 - 0.52)
  p.add(slab, block(w + 0.06, 0.14, 1.16, 0.01, 0.14), (B.x0 + B.x1) / 2, B.top + 0.072, B.z0 - 0.52)
  for (let f = -3; f <= 2; f++) for (let c = -3; c <= 3; c++) {
    if (!f && !c) continue
    const cx = 0.7 + c * 4.9, y = f * 3.05
    // a hand thinner on our own floor, or it comes through into the living room
    p.add(wall, block(4.9, 3.05, f ? 0.2 : 0.12, 0, 0.5), cx, y + 1.45, B.z0 + (f ? 0.1 : 0.06))
    if (f === 1 && c === 0) continue
    p.add(slab, block(3.3, 0.14, 1.12, 0.01, 0.4), cx, y - 0.1, B.z0 - 0.52)
    for (const [x0, z0, x1, z1] of [[-1.62, -1.05, 1.62, -1.05], [-1.62, 0, -1.62, -1.05], [1.62, 0, 1.62, -1.05]]) {
      p.add(paint, rod(V(cx + x0, y + 0.98, B.z0 + z0), V(cx + x1, y + 0.98, B.z0 + z1), 0.022, 6, 0.4))
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.14)
      for (let i = 0; i <= n; i++) { const k = i / n; const x = cx + x0 + (x1 - x0) * k, z = B.z0 + z0 + (z1 - z0) * k; p.add(paint, new THREE.BoxGeometry(0.014, 0.94, 0.014), x, y + 0.49, z) }
    }
    p.add(glass, block(1.1, 2.1, 0.02, 0), cx + 0.3, y + 1.03, B.z0 - 0.012)
    p.add(glass, block(0.9, 1.1, 0.02, 0), cx - 1.0, y + 1.45, B.z0 - 0.012)
  }
  p.add(slab, block(4.9 * 7, 0.2, 0.5, 0, 0.6), 0.7, 3 * 3.05 + 0.1, B.z0 - 0.1)
  // the wall of our own flat on either side of the balcony
  p.add(wall, block(0.85, 3.05, 0.1, 0, 0.2), B.x0 - 0.4, 1.45, B.z0 + 0.05).add(wall, block(0.85, 3.05, 0.1, 0, 0.2), B.x1 + 0.4, 1.45, B.z0 + 0.05)
  p.add(slab, hose([V(B.x1 + 0.3, 11, B.z0 - 0.08), V(B.x1 + 0.3, 4, B.z0 - 0.08), V(B.x1 + 0.3, STREET.y, B.z0 - 0.08)], 0.055, 30, 8))
  return p.done()
}

export interface Cloth { mesh: THREE.Mesh; top: number }
/** Washing on a nylon rope. Pinned at the top edge; the wind does the rest in the vertex shader. */
export function washing() {
  const rope = new Pile('rope')
  const y = 2.24, z = -3.36
  const cord = plain('#3f6fa0', 0.6)
  rope.add(cord, hose([V(B.x0 - 0.02, y + 0.06, z), V(-0.3, y, z), V(0.7, y - 0.035, z), V(1.7, y, z), V(B.x1 + 0.02, y + 0.06, z)], 0.0028, 40, 5))
  const cloths: Cloth[] = []
  const pegs = plain('#c9a21c', 0.5)
  const hang = (shape: THREE.BufferGeometry, mat: THREE.MeshPhysicalNodeMaterial, x: number, sag: number, w: number) => {
    const m = new THREE.Mesh(shape, mat)
    mat.side = THREE.DoubleSide
    m.position.set(x, y - sag, z)
    m.name = 'washing'
    m.castShadow = m.receiveShadow = true
    cloths.push({ mesh: m, top: 0 })
    for (const s of [-1, 1]) rope.add(pegs, block(0.011, 0.06, 0.013, 0.003), x + s * w * 0.42, y - sag - 0.004, z)
  }
  const towel = plain('#ffffff', 0.98)
  towel.map = canvas(256, 512, (x, w, h) => {
    x.fillStyle = '#c8553d'; x.fillRect(0, 0, w, h)
    x.fillStyle = '#e9dcc0'; for (const [a, b] of [[24, 10], [44, 26], [80, 10], [h - 40, 10], [h - 76, 26], [h - 92, 10]]) x.fillRect(0, a, w, b)
    for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(233,220,192,.5)'; x.fillRect(16 + i * 44, 0, 3, h) }
  })
  towel.userData.mean = '#c97a5c'
  hang(new THREE.PlaneGeometry(0.52, 0.98, 14, 22).translate(0, -0.49, 0), towel, -0.52, 0.015, 0.52)
  const s = new THREE.Shape()
  s.moveTo(-0.07, 0); s.lineTo(-0.19, -0.035); s.lineTo(-0.36, -0.2); s.lineTo(-0.27, -0.29); s.lineTo(-0.2, -0.21); s.lineTo(-0.21, -0.68); s.quadraticCurveTo(0, -0.73, 0.21, -0.68)
  s.lineTo(0.2, -0.21); s.lineTo(0.27, -0.29); s.lineTo(0.36, -0.2); s.lineTo(0.19, -0.035); s.lineTo(0.07, 0); s.quadraticCurveTo(0, -0.05, -0.07, 0)
  hang(fine(s), plain('#8fa9b8', 0.95), 0.14, 0.03, 0.34)
  const f = new THREE.Shape()
  f.moveTo(-0.06, 0); f.lineTo(-0.13, 0); f.lineTo(-0.15, -0.12); f.lineTo(-0.12, -0.2); f.lineTo(-0.25, -0.56); f.quadraticCurveTo(0, -0.62, 0.25, -0.56); f.lineTo(0.12, -0.2); f.lineTo(0.15, -0.12); f.lineTo(0.13, 0); f.lineTo(0.06, 0); f.quadraticCurveTo(0, -0.1, -0.06, 0)
  hang(fine(f), plain('#d9b23f', 0.95), 1.86, 0.01, 0.2)
  return { rope: rope.done(), cloths }
}

/** Hangs from its top edge and moves with the air. `stiff` cloth moves as one. */
export function blown(m: any, o: { long: number; reach: number; stiff: number; seed: number }, uTime: any, uWind: any) {
  const p: any = positionLocal
  // as uniforms, so that everything that hangs is one program
  const [long, reach, stiff, seed] = [o.long, o.reach, o.stiff, o.seed].map((x) => uniform(x)) as any[]
  const k = p.y.negate().div(long).clamp(0, 1)
  const slow = sin(uTime.mul(1.35).add(seed)).mul(0.5).add(sin(uTime.mul(2.3).add(seed.mul(2.1))).mul(0.3)).add(0.55)
  const ripple = sin(p.x.mul(stiff).add(uTime.mul(4.1)).add(p.y.mul(3.0)).add(seed)).mul(0.28)
  const off = k.mul(k).mul(0.7).add(k.mul(0.3)).mul(uWind).mul(slow.add(ripple.mul(uWind.mul(0.6).add(0.2)))).mul(reach)
  m.positionNode = p.add(vec3(off.mul(0.18), off.abs().mul(0.22), off))
}

/** A shape cut into small pieces, so that it can drape. */
function fine(s: THREE.Shape) {
  const flat = new THREE.ShapeGeometry(s, 8)
  let g: THREE.BufferGeometry = flat.index ? flat.toNonIndexed() : flat
  for (let k = 0; k < 4; k++) g = split(g, 0.07)
  g.computeVertexNormals()
  const p = g.attributes.position
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: p.count * 2 }, (_, i) => (i % 2 ? p.getY(i >> 1) : p.getX(i >> 1))), 2))
  return g
}
function split(g: THREE.BufferGeometry, max: number) {
  const p = g.attributes.position
  const out: number[] = []
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0)
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2)
    const t = [a.clone(), b.clone(), c.clone()]
    const l = [t[0].distanceTo(t[1]), t[1].distanceTo(t[2]), t[2].distanceTo(t[0])]
    const k = l.indexOf(Math.max(...l))
    if (l[k] < max) { out.push(...t.flatMap((v) => v.toArray())); continue }
    const [A, B2, C] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]]
    const m = A.clone().add(B2).multiplyScalar(0.5)
    out.push(...[A, m, C, m, B2, C].flatMap((v) => v.toArray()))
  }
  const r = new THREE.BufferGeometry()
  r.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return r
}

/** One printed cotton curtain, pushed to the hinge side of the door. */
export function curtain() {
  const w = 0.42, h = DOOR.h + 0.02
  const g = new THREE.PlaneGeometry(w, h, 60, 36)
  g.translate(0, -h / 2, 0)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) / w + 0.5, d = -p.getY(i) / h
    const open = 0.8 + 0.28 * d
    p.setX(i, (k - 0.5) * w * open + 0.02 * Math.sin(d * 3) * d)
    p.setZ(i, Math.sin(k * Math.PI * 13 + Math.sin(d * 2.2) * 0.8) * (0.028 + 0.012 * d) + 0.01 * Math.sin(k * 40 + d * 5))
    uv.setXY(i, k * 2.4, d * 4.4)
  }
  g.computeVertexNormals()
  const mat = plain('#ffffff', 0.95, { side: THREE.DoubleSide, sheen: 0.3, sheenRoughness: 0.6 })
  mat.map = canvas(256, 256, (x, W, H) => {
    x.fillStyle = '#c67a24'; x.fillRect(0, 0, W, H)
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const cx = (i + (j % 2) * 0.5) * 64 + 16, cy = j * 64 + 32
      x.save(); x.translate(cx, cy)
      x.fillStyle = '#7c241a'; for (let k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.ellipse(0, 11, 5, 9, 0, 0, 7); x.fill() }
      x.fillStyle = '#f0d9a0'; x.beginPath(); x.arc(0, 0, 4.5, 0, 7); x.fill(); x.restore()
    }
  })
  mat.userData.mean = '#a5601f'
  const m = new THREE.Mesh(g, mat)
  // clear of the shutter, which opens past it
  m.position.set(DOOR.x1 - 0.14, DOOR.h + 0.06, -2.5 + 0.075)
  m.name = 'curtain'
  m.castShadow = m.receiveShadow = true
  const pole = new Pile('pole')
  const brown = plain('#5a3a24', 0.4)
  pole.add(brown, rod(V(DOOR.x0 - 0.12, DOOR.h + 0.07, -2.425), V(DOOR.x1 + 0.34, DOOR.h + 0.07, -2.425), 0.012, 12))
  for (const x of [DOOR.x0 - 0.12, DOOR.x1 + 0.34]) pole.add(brown, new THREE.SphereGeometry(0.02, 16, 12), x, DOOR.h + 0.07, -2.425)
  for (let i = 0; i < 8; i++) pole.add(brown, new THREE.TorusGeometry(0.017, 0.0025, 6, 16), DOOR.x1 - 0.295 + i * 0.045, DOOR.h + 0.066, -2.425, Math.PI / 2)
  return { mesh: m, pole: pole.done() }
}
