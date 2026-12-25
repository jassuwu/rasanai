// What is within reach: half a coconut shell of rice flour, a thread on the wrist, and in Margazhi a pumpkin flower.
import * as THREE from 'three/webgpu'
import { Fn, float, mix, normalLocal, positionLocal, smoothstep, vec2, vec3 } from 'three/tsl'
import { random } from '@core/feel'
import { vnoise } from './flour'
import { solid, tube, turned } from './make'

export function makeShell() {
  const g = new THREE.Group()
  const rnd = random('shell')
  const cup = turned([[0, 0], [16, 0.5], [32, 5], [47, 14], [57, 26], [62, 40], [63.5, 51], [62.4, 52.4], [60.6, 51.6], [59, 40], [54, 28], [44, 17.5], [30, 9], [14, 5], [0, 4.4]], 64)
  const p = cup.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = y / 0.052
    // cracked by hand with the back of a sickle, so the rim is not level
    const rim = k > 0.9 ? Math.sin(a * 3 + 1) * 0.0022 + Math.sin(a * 11) * 0.0009 + Math.sin(a * 23 + 2) * 0.0005 : 0
    p.setXYZ(i, x * (1 + Math.sin(a * 2) * 0.03), y + rim, z * (1 - Math.sin(a * 2) * 0.03))
  }
  cup.computeVertexNormals()
  const l: any = positionLocal
  const husk = new THREE.MeshPhysicalNodeMaterial()
  husk.colorNode = Fn(() => {
    const a = l.z.atan(l.x)
    const fibre = vnoise(vec2(a.mul(60), l.y.mul(130))).mul(0.6).add(vnoise(vec2(a.mul(150), l.y.mul(300))).mul(0.4))
    const inside = smoothstep(0.1, -0.3, (normalLocal as any).xz.dot(l.xz.normalize()))
    const c = mix(vec3(0.085, 0.042, 0.022), vec3(0.27, 0.17, 0.095), fibre.mul(fibre))
    return mix(c, vec3(0.13, 0.075, 0.045).mul(vnoise(l.xz.mul(200)).mul(0.5).add(0.7)), inside)
  })()
  husk.roughnessNode = float(0.62)
  const shell = solid(cup, husk)
  // the heap, with the hollow that fingers have dug
  const heap = new THREE.CircleGeometry(0.0585, 72, 0, Math.PI * 2)
  const rings: number[] = [], idx: number[] = []
  const R = 26, S = 72
  for (let j = 0; j <= R; j++) for (let i = 0; i < S; i++) {
    const r = (j / R) * 0.0586, a = (i / S) * 6.28318, x = Math.cos(a) * r, z = Math.sin(a) * r
    const dent = Math.exp(-((x - 0.016) ** 2 + (z - 0.006) ** 2) / 0.00028) * 0.014 + Math.exp(-((x - 0.004) ** 2 + (z - 0.021) ** 2) / 0.0001) * 0.007
    const y = 0.043 + 0.013 * (1 - (r / 0.0586) ** 2) - dent + Math.sin(x * 190 + 1) * Math.sin(z * 230) * 0.0005 + (rnd() - 0.5) * 0.0005
    rings.push(x * (1 + Math.sin(a * 2) * 0.03), y, z * (1 - Math.sin(a * 2) * 0.03))
    if (j < R) { const o = j * S + i, n = j * S + ((i + 1) % S); idx.push(o, n, o + S, n, n + S, o + S) }
  }
  heap.dispose()
  const mound = new THREE.BufferGeometry()
  mound.setAttribute('position', new THREE.Float32BufferAttribute(rings, 3))
  mound.setIndex(idx)
  mound.computeVertexNormals()
  const flour = new THREE.MeshPhysicalNodeMaterial({ roughness: 1, side: THREE.DoubleSide })
  flour.colorNode = vec3(0.86, 0.83, 0.77).mul(vnoise(l.xz.mul(1500)).mul(0.16).add(0.88)).mul(vnoise(l.xz.mul(260)).mul(0.1).add(0.93))
  g.add(shell, solid(mound, flour))
  return g
}

/** Red and yellow cotton, tied at the temple and worn until it falls off by itself. `wrist` is the outline of this wrist
 * and no other: how far the skin is from the middle, all the way round. */
export function makeThread(wrist: number[]) {
  const g = new THREE.Group(), n = wrist.length
  const far = (a: number) => { const f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(f), k = f - i; return wrist[i % n] * (1 - k) + wrist[(i + 1) % n] * k }
  const spot = (a: number, off: number, y: number): [number, number, number] => [Math.cos(a) * (far(a) + off), Math.sin(a) * (far(a) + off), y]
  const turn = (y: number, wob: number, r: number) => {
    const pts: [number, number, number][] = []
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; pts.push(spot(a, r * 0.6, y + Math.sin(a * 2 + wob) * 0.0016 + Math.sin(a * 5 + wob) * 0.0005)) }
    return tube(pts, r, { closed: true, along: 90, round: 7 })
  }
  const K = 0.75 // where the knot sits, radians
  const red = new THREE.MeshPhysicalNodeMaterial({ color: '#8c1610', roughness: 0.9, sheen: 0.5 })
  const gold = new THREE.MeshPhysicalNodeMaterial({ color: '#c98a1c', roughness: 0.9, sheen: 0.5 })
  g.add(solid([turn(0, 0, 0.0013), turn(0.0023, 1.2, 0.0012), turn(0.0064, 2.8, 0.0012),
    tube([spot(K, 0.001, 0.003), spot(K - 0.08, 0.004, 0.007), spot(K - 0.2, 0.0016, 0.0135)], 0.0009, { round: 5 }), tube([spot(K, 0.001, 0.003), spot(K + 0.06, 0.0042, 0), spot(K - 0.04, 0.0018, -0.0065)], 0.0009, { round: 5 }),
    new THREE.SphereGeometry(0.0026, 10, 8).translate(...spot(K, 0.0014, 0.003))], red), solid(turn(0.0044, 0.6, 0.0012), gold))
  return g
}

/** Poosani poo on a ball of cow dung: what a Margazhi kolam wears when it is done. */
export function makeFlower() {
  const g = new THREE.Group()
  const rnd = random('poo')
  const ball = new THREE.SphereGeometry(0.02, 24, 16)
  const b = ball.attributes.position
  for (let i = 0; i < b.count; i++) { const x = b.getX(i), y = b.getY(i), z = b.getZ(i), k = 1 + Math.sin(x * 310 + y * 200) * 0.05 + Math.sin(z * 420 + x * 90) * 0.05; b.setXYZ(i, x * k * 1.15, y * k * 0.72 + 0.0085, z * k * 1.1) }
  ball.computeVertexNormals()
  const l: any = positionLocal
  const dung = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95 })
  dung.colorNode = mix(vec3(0.085, 0.05, 0.02), vec3(0.2, 0.135, 0.055), vnoise(l.xy.mul(700)).mul(vnoise(l.zy.mul(320))).mul(1.6))
  g.add(solid(ball, dung))
  const pos: number[] = [], uv: number[] = [], ix: number[] = []
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * 6.283 + rnd() * 0.12, open = rnd.range(0.62, 0.86), len = rnd.range(0.048, 0.058), o = pos.length / 3
    for (let j = 0; j <= 14; j++) for (let i = -5; i <= 5; i++) {
      const u = j / 14, v = i / 5, w = 0.0165 * Math.sin(Math.min(1, u * 1.18) * 2.5 + 0.35) * (1 - u ** 7)
      const lift = open * u * u * 1.2, r = 0.004 + Math.sin(lift) * len * u + u * 0.006, y = 0.022 + Math.cos(lift) * len * u * 0.8 - (u > 0.75 ? (u - 0.75) * 0.03 : 0)
      const side = v * w, cup = (1 - v * v) * -0.004 + Math.sin(v * 9 + u * 14) * 0.0009 * u
      pos.push(Math.cos(a) * (r - cup) - Math.sin(a) * side, y + v * v * 0.005 * u, Math.sin(a) * (r - cup) + Math.cos(a) * side); uv.push(u, v)
      if (j < 14 && i < 5) { const q = o + j * 11 + i + 5; ix.push(q, q + 1, q + 11, q + 1, q + 12, q + 11) }
    }
  }
  const petals = new THREE.BufferGeometry()
  petals.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); petals.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); petals.setIndex(ix); petals.computeVertexNormals()
  const yellow = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide, sheen: 0.4 })
  yellow.colorNode = mix(vec3(0.72, 0.2, 0.008), vec3(0.88, 0.42, 0.02), vnoise(l.xz.mul(240)).mul(0.6).add(0.2))
  g.add(solid(petals, yellow), solid(new THREE.CapsuleGeometry(0.0034, 0.014, 4, 10).translate(0, 0.036, 0), new THREE.MeshPhysicalNodeMaterial({ color: '#d99a1e', roughness: 0.9 })))
  return g
}
