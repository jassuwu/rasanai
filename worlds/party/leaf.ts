import * as THREE from 'three/webgpu'
import { lathe, merge, mesh, profile, put, slab } from './geo'
import { color, float, grain, length, metal, mix, normalLocal, normalize, positionLocal, smoothstep, transformNormalToView, vec2, vec3, type N } from './mats'
import { DOOR, ROOM } from './plan'
import type { DoorState } from './door'

const W = DOOR.x1 - DOOR.x0, H = DOOR.h - DOOR.gap, T = DOOR.t
export const HANDLE_Y = 1.0
const HX = -(W - 0.062)

/** The leaf itself: an old four-panel door under forty years of gloss, with a brass lever and a bolt. */
export function leaf() {
  const pivot = new THREE.Group()
  pivot.position.set(DOOR.x1, DOOR.gap, ROOM.z0)
  const x = (a: number) => -W + a // from the free edge

  const boards: THREE.BufferGeometry[] = []
  const stile = 0.105, top = 0.11, lock = 0.17, foot = 0.2, mid = 0.09
  const bits: [number, number, number, number][] = [
    [0, stile, 0, H], [W - stile, W, 0, H], [stile, W - stile, 0, foot], [stile, W - stile, H - top, H],
    [stile, W - stile, 0.82, 0.82 + lock], [W / 2 - mid / 2, W / 2 + mid / 2, foot, 0.82], [W / 2 - mid / 2, W / 2 + mid / 2, 0.82 + lock, H - top],
  ]
  for (const [a, b, c, d] of bits) boards.push(put(slab(b - a, d - c, T, 0.0025), x((a + b) / 2), (c + d) / 2, -T / 2))
  for (const [c, d] of [[foot, 0.82], [0.82 + lock, H - top]] as const) for (const [a, b] of [[stile, W / 2 - mid / 2], [W / 2 + mid / 2, W - stile]] as const) {
    const w = b - a, hh = d - c, cx = x((a + b) / 2), cy = (c + d) / 2
    boards.push(put(slab(w + 0.01, hh + 0.01, 0.012, 0.001), cx, cy, -T / 2))
    boards.push(put(slab(w - 0.075, hh - 0.075, 0.022, 0.008), cx, cy, -T / 2)) // raised field
    for (const s of [1, -1]) {
      const z = -T / 2 + s * 0.012
      boards.push(put(slab(w, 0.012, 0.012, 0.0055), cx, c + 0.006, z), put(slab(w, 0.012, 0.012, 0.0055), cx, d - 0.006, z), put(slab(0.012, hh, 0.012, 0.0055), a - W + 0.006, cy, z), put(slab(0.012, hh, 0.012, 0.0055), b - W - 0.006, cy, z))
    }
  }
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'door'
  const p: N = positionLocal, q: N = p.xy.add(p.z.mul(0.37))
  const big: N = grain(q, 1.7), brush: N = grain(q.mul(vec2(3.4, 0.22)), 0.16), mid2: N = grain(q.add(0.3), 0.33)
  const hand: N = smoothstep(0.24, 0.02, length(p.xy.sub(vec2(HX, HANDLE_Y + 0.02)).mul(vec2(1.25, 0.8)))).mul(mid2.g.mul(0.7).add(0.45))
  const kick: N = smoothstep(0.3, 0, p.y).mul(grain(q, 0.5).g)
  const edge: N = smoothstep(0.0075, 0.0015, p.x.add(W).abs()).mul(smoothstep(0.4, 0.65, mid2.r))
  let c: N = color('#cdbd98').mul(mix(0.95, 1.04, mid2.r))
  c = mix(c, color('#bda376'), smoothstep(0.5, 0.95, big.r).mul(0.5))
  c = c.mul(mix(vec3(1), vec3(0.58, 0.46, 0.33), hand.mul(0.55).add(kick.mul(0.4)).clamp(0, 0.85)))
  c = mix(c, color('#7a5a3a'), edge.mul(0.8))
  m.colorNode = c
  m.roughnessNode = float(0.3).add(mid2.g.sub(0.5).mul(0.18)).add(hand.mul(0.12)).add(brush.b.sub(0.5).mul(0.1))
  m.normalNode = transformNormalToView(normalize(normalLocal.add(vec3(brush.b.sub(0.5), brush.a.sub(0.5), 0).mul(0.055)).add(vec3(big.g.sub(0.5), mid2.g.sub(0.5), 0).mul(0.03))))
  const board = mesh(merge(...boards), m, { name: 'leaf' })
  pivot.add(board)

  // hinges
  const brass = metal('#c39a4a', 0.24, { tarnish: 0.55 })
  const hinge = merge(...[0.22, 1.74].flatMap((y) => [put(lathe(profile([[0, -0.05], [0.0065, -0.05, 0.002], [0.0065, 0.05, 0.002], [0, 0.05]]), 14), 0.003, y, 0.005), put(slab(0.03, 0.09, 0.002, 0.0008), -0.016, y, 0.001)]))
  pivot.add(mesh(hinge, brass))

  // lever on both faces
  const lever = (side: 1 | -1) => {
    const g = new THREE.Group()
    g.position.set(HX, HANDLE_Y, side > 0 ? 0 : -T)
    if (side < 0) g.scale.z = -1
    const plate = mesh(merge(put(slab(0.042, 0.2, 0.004, 0.0018, 3), 0, -0.035, 0.002), put(lathe(profile([[0, 0], [0.017, 0, 0.002], [0.015, 0.008, 0.004], [0.0095, 0.011]]), 28), 0, 0, 0.004, Math.PI / 2)), brass)
    g.add(plate)
    // screw heads
    for (const y of [0.05, -0.12]) g.add(mesh(put(lathe(profile([[0, 0.0022], [0.0035, 0.0018, 0.001], [0.004, 0]]), 12), 0, y, 0.0035, Math.PI / 2), brass))
    const turn = new THREE.Group()
    const neck = lathe(profile([[0.0085, 0], [0.0085, 0.03, 0.006], [0.0075, 0.048, 0.004], [0, 0.05]]), 20)
    // the arm swells toward its end the way cast levers do
    const arm = new THREE.CapsuleGeometry(0.0085, 0.1, 8, 18)
    const ap = arm.attributes.position
    for (let i = 0; i < ap.count; i++) {
      const k = THREE.MathUtils.clamp(ap.getY(i) / 0.1 + 0.5, 0, 1)
      const s = 0.82 + 0.42 * k * k
      ap.setXYZ(i, ap.getX(i) * s, ap.getY(i), ap.getZ(i) * (0.85 + 0.1 * k) - Math.sin(k * Math.PI) * 0.002)
    }
    arm.computeVertexNormals()
    turn.add(mesh(merge(put(neck, 0, 0, 0, Math.PI / 2), put(arm, 0.051, 0, 0.041, 0, 0, -Math.PI / 2)), brass))
    g.add(turn)
    pivot.add(g)
    return turn
  }
  const inner = lever(1), outer = lever(-1)

  // barrel bolt above it
  const bolt = new THREE.Group()
  bolt.position.set(x(0.052), 1.19, 0)
  bolt.add(mesh(merge(put(slab(0.085, 0.034, 0.003, 0.001), 0, 0, 0.0015), ...[-0.03, 0.024].map((bx) => put(slab(0.012, 0.022, 0.014, 0.004, 3), bx, 0, 0.008))), brass))
  const rod = mesh(merge(put(new THREE.CapsuleGeometry(0.0046, 0.062, 6, 14), 0.004, 0, 0.009, 0, 0, Math.PI / 2), put(lathe(profile([[0, 0.017], [0.0055, 0.015, 0.003], [0.0035, 0.004, 0.002], [0.003, 0]]), 16), 0.006, 0, 0.012, Math.PI / 2)), brass)
  bolt.add(rod)
  pivot.add(bolt)
  const keep = new THREE.Group()
  keep.position.set(DOOR.x0 - 0.028, DOOR.gap + 1.19, ROOM.z0 + 0.026)
  keep.add(mesh(merge(put(slab(0.026, 0.036, 0.003, 0.001), 0, 0, 0), put(slab(0.012, 0.024, 0.015, 0.004, 3), 0.004, 0, 0.007)), brass))

  // the tongue
  const tongue = mesh(slab(0.022, 0.022, 0.012, 0.003), brass); tongue.position.set(-W + 0.004, HANDLE_Y, -T / 2)
  pivot.add(tongue)

  const grip = new THREE.Object3D(); grip.position.set(0.055, 0.004, 0.041); inner.add(grip)

  function pose(d: DoorState) {
    pivot.rotation.y = d.angle
    inner.rotation.z = -d.handle * 0.62
    outer.rotation.z = -d.handle * 0.62
    // a bolt has a millimetre of room in its staples
    const j = d.rattle * Math.sin(d.ringing * 118)
    rod.position.set(0.016 - d.bolt * 0.03 + 0.0032 * j, -0.0015 * Math.abs(j), 0.0016 * Math.abs(j)); rod.rotation.x = 0.32 * j
    tongue.position.x = -W + 0.013 - (1 - Math.min(1, d.handle * 1.4)) * 0.016
  }
  return { pivot, board, keep, grip, rod, moving: [inner, outer, rod, tongue] as THREE.Object3D[], pose, width: W, height: H, material: m }
}
