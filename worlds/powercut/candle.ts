// A steel plate, a stub of candle stuck to it in its own wax, a box of matches. The plate is what gets carried.
import * as THREE from 'three/webgpu'
import { color, exp, mix, positionLocal, smoothstep, uniform } from 'three/tsl'
import { block, canvas, hose, lathe, Pile } from './kit.ts'
import { plain } from './materials.ts'

/**
 * Something that chars: from one colour to another as `burnt` passes `lo` to `hi`, glowing by `heat` above a height.
 * Wick, match and match head are one program this way.
 */
function burning(from: string, to: string, rough: number, burnt: { y: number; k: number; lo: number; hi: number }, char: any, heat: any, above: [number, number]) {
  const m = plain(from, rough)
  const at = positionLocal.y.mul(uniform(burnt.y)).add(char.mul(uniform(burnt.k)))
  m.colorNode = mix(uniform(new THREE.Color(from)), uniform(new THREE.Color(to)), smoothstep(uniform(burnt.lo), uniform(burnt.hi), at)) as any
  m.emissiveNode = color('#ff5a1a').mul(smoothstep(uniform(above[0]), uniform(above[1]), positionLocal.y)).mul(heat)
  return m
}

export const TALL = 0.092
/** Wick tip above the plate's underside. */
export const WICK = new THREE.Vector3(-0.012, TALL + 0.012 + 0.0065, -0.006)
export const BOX = { w: 0.052, h: 0.015, d: 0.036 }
export const STICK = 0.044

export interface Candle {
  plate: THREE.Group; box: THREE.Group; match: THREE.Group
  /** Sits on the plate until a hand takes it. */
  boxHome: THREE.Vector3
  glow: { value: number }; ember: { value: number }; char: { value: number }; matchEmber: { value: number }
  /** Leaves a burnt match on the plate. */
  spend(): void
  materials: THREE.Material[]
}

export function candle(): Candle {
  const steel = plain('#c9cbca', 0.26, { metalness: 1 })
  const wax = plain('#e9e2cf', 0.5, { clearcoat: 0.25, clearcoatRoughness: 0.35 })
  const glow = uniform(0), ember = uniform(0), char = uniform(0), matchEmber = uniform(0)
  const down = positionLocal.y.sub(TALL + 0.012).negate().max(0)
  wax.emissiveNode = (mix(color('#ff8a35'), color('#ffc784'), exp(down.mul(-70))) as any).mul(exp(down.mul(-38))).mul(glow)
  const soot = burning('#17130f', '#17130f', 0.9, { y: 0, k: 0, lo: 1, hi: 2 }, char, ember, [TALL + 0.0155, TALL + 0.0185])

  const plate = new THREE.Group()
  const body = new Pile('plate')
  body.add(steel, lathe([[0, 0.0008], [0.058, 0.0008], [0.064, 0.002], [0.07, 0.0075], [0.0755, 0.0125], [0.0775, 0.0132], [0.0778, 0.0122], [0.072, 0.0065], [0.065, 0.0], [0.05, -0.0004], [0, -0.0004]], 72))
  // the stub: never quite straight, wax run down one side and set in a puddle
  const stub = lathe([[0, 0], [0.0108, 0], [0.0106, 0.03], [0.0103, TALL * 0.8], [0.0098, TALL - 0.002], [0.0088, TALL], [0.0074, TALL - 0.0008], [0.0045, TALL - 0.003], [0, TALL - 0.0036]], 40)
  const p = stub.attributes.position
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i)
    const k = 1 + 0.035 * Math.sin(a * 3 + y * 40) + 0.03 * Math.sin(a * 7 - y * 90)
    p.setX(i, p.getX(i) * k + 0.0016 * Math.sin(y * 26)); p.setZ(i, p.getZ(i) * k)
    if (y > TALL - 0.012) p.setY(i, y - 0.0022 * Math.max(0, Math.cos(a - 0.7)))
  }
  stub.computeVertexNormals()
  body.add(wax, stub, WICK.x, 0.012 - 0.0112, WICK.z)
  const V = (a: number, r: number, y: number) => new THREE.Vector3(WICK.x + Math.cos(a) * r, y, WICK.z + Math.sin(a) * r)
  for (const [a, len, w] of [[0.7, 0.07, 0.0026], [1.15, 0.045, 0.002], [2.9, 0.058, 0.0023], [4.4, 0.03, 0.0019]]) {
    const top = TALL + 0.0005
    body.add(wax, hose([V(a, 0.0088, top), V(a, 0.0104, top - len * 0.35), V(a + 0.05, 0.0112, top - len * 0.75), V(a + 0.03, 0.0106, top - len)], w, 12, 8))
    const drop = new THREE.SphereGeometry(w * 1.45, 12, 8); drop.scale(1, 1.4, 1)
    const e = V(a + 0.03, 0.0112, top - len); body.add(wax, drop, e.x, e.y, e.z)
  }
  body.add(wax, lathe([[0, 0.0028], [0.012, 0.0026], [0.019, 0.0018], [0.024, 0.0006], [0.0245, 0]], 32), WICK.x + 0.002, 0.0009, WICK.z + 0.001)
  body.add(soot, hose([new THREE.Vector3(WICK.x, TALL - 0.004, WICK.z), new THREE.Vector3(WICK.x + 0.0003, TALL + 0.004, WICK.z), new THREE.Vector3(WICK.x + 0.001, WICK.y - 0.0045, WICK.z + 0.0004), new THREE.Vector3(WICK.x + 0.0022, WICK.y, WICK.z + 0.0008)], 0.00075, 12, 6))
  const made = body.done()
  plate.add(...made.children)

  // --- matchbox
  const box = new THREE.Group()
  const card = plain('#ffffff', 0.72)
  card.map = canvas(384, 256, drawLabel)
  const edge = plain('#6a4a2c', 0.8)
  const strip = plain('#ffffff', 0.92)
  strip.map = canvas(256, 64, (x, w, h) => { x.fillStyle = '#4a2a22'; x.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '20,10,8' : '150,100,84'},.5)`; x.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5) } })
  const bp = new Pile('matchbox')
  bp.add(edge, block(BOX.w - 0.0008, BOX.h - 0.0014, BOX.d - 0.0012, 0.0004, 0.03))
  for (const s of [-1, 1]) {
    const f = new THREE.PlaneGeometry(BOX.w, BOX.d); f.rotateX(-s * Math.PI / 2); bp.add(card, f, 0, (s * BOX.h) / 2, 0)
    const q = new THREE.PlaneGeometry(BOX.w, BOX.h, 4, 1); if (s < 0) q.rotateY(Math.PI); bp.add(strip, q, 0, 0, (s * BOX.d) / 2)
  }
  box.add(...bp.done().children)

  // --- one match; +Y is the head
  const match = new THREE.Group()
  const wood = burning('#cfa873', '#14100d', 0.75, { y: 1, k: STICK * 1.1, lo: STICK * 0.99, hi: STICK * 1.02 }, char, matchEmber, [1, 2])
  const head = burning('#5a1410', '#0f0c0a', 0.8, { y: 0, k: 1, lo: 0, hi: 0.05 }, char, matchEmber, [-2, -1])
  const mp = new Pile('match')
  mp.add(wood, block(0.0021, STICK, 0.0021, 0.0002, 0.006), 0, STICK / 2, 0)
  const tip = new THREE.SphereGeometry(0.00185, 12, 10); tip.scale(1, 1.6, 1); mp.add(head, tip, 0, STICK, 0)
  match.add(...mp.done().children)

  const dead = plain('#14100d', 0.9), deadWood = plain('#a8885c', 0.8)
  const spent: THREE.Group[] = []
  for (let i = 0; i < 7; i++) {
    const s = new Pile('spent')
    const l = STICK * (0.72 + 0.04 * (i % 4))
    s.add(deadWood, block(0.0021, l * 0.45, 0.0021, 0.0002, 0.02), 0, l * 0.22, 0)
    s.add(dead, hose([new THREE.Vector3(0, l * 0.42, 0), new THREE.Vector3(0.0004, l * 0.7, 0), new THREE.Vector3(0.0022, l * 0.92, 0.001), new THREE.Vector3(0.0058, l, 0.0016)], 0.0009, 8, 5))
    const o = s.done()
    const a = 0.5 + i * 0.63
    o.position.set(0.022 + 0.016 * Math.cos(a * 2.1), 0.0022 + 0.0012 * (i % 3), 0.006 + 0.022 * Math.sin(a * 1.7))
    o.rotation.set(Math.PI / 2, 0, a + i * 1.9)
    o.visible = false
    plate.add(o)
    spent.push(o)
  }
  // two from some other evening, and every one struck here since
  let burnt = 0
  try { burnt = Math.min(5, Number(localStorage.getItem('powercut:burnt')) || 0) } catch {}
  const order = [0, 3, 1, 5, 2, 6, 4]
  for (let i = 0; i < 2 + burnt; i++) spent[order[i]].visible = true
  const boxHome = new THREE.Vector3(0.036, 0.0095, -0.022)
  return {
    plate, box, match, boxHome, glow, ember, char, matchEmber,
    spend() { if (burnt < 5) { spent[order[2 + burnt]].visible = true; burnt++ } try { localStorage.setItem('powercut:burnt', String(burnt)) } catch {} },
    materials: [steel, wax, soot, card, edge, strip, wood, head, dead, deadWood],
  }
}

function drawLabel(x: CanvasRenderingContext2D, w: number, h: number) {
  x.fillStyle = '#c9391f'; x.fillRect(0, 0, w, h)
  x.fillStyle = '#f2d9a0'; x.fillRect(14, 14, w - 28, h - 28)
  x.fillStyle = '#1f3d63'; x.fillRect(24, 24, w - 48, h - 48)
  x.fillStyle = '#f2d9a0'
  for (const [cx, s] of [[w * 0.5, 34], [w * 0.27, 22], [w * 0.73, 22]]) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? s * 0.42 : s; x.lineTo(cx + Math.cos(a) * r, 104 + Math.sin(a) * r) } x.fill() }
  x.textAlign = 'center'; x.font = '700 34px Georgia, serif'; x.fillText('THREE STARS', w / 2, 178)
  x.font = '600 17px Helvetica, Arial'; x.fillText('SAFETY MATCHES  40 STICKS', w / 2, 208)
}
