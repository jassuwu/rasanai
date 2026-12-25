// Walls, floor and ceiling: flat panels with holes, each owning a rectangle of the light atlas.
import * as THREE from 'three/webgpu'
import { ATLAS, fix } from './light.ts'
import { BALCONY as B, DOOR, KITCHEN as K, PASS, ROOM as R } from './plan.ts'

type Hole = [x: number, y: number, w: number, h: number]
type Want = [mat: THREE.Material, o: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, w: number, h: number, holes?: Hole[], scale?: number]

/** Tallest first, each as low as it will go. */
function pack(list: Want[]) {
  const sky = new Uint16Array(ATLAS)
  const size = list.map(([, , , , w, h, , scale = 36]) => [Math.ceil(w * scale) + 2, Math.ceil(h * scale) + 2])
  const spot: [number, number][] = []
  for (const i of size.map((_, k) => k).sort((a, b) => size[b][1] - size[a][1] || size[b][0] - size[a][0])) {
    const [w, h] = size[i]
    let best = Infinity, x = 0
    for (let c = 0; c + w <= ATLAS; c++) { let top = 0; for (let k = c; k < c + w; k++) top = Math.max(top, sky[k]); if (top < best) { best = top; x = c } }
    if (best + h > ATLAS) throw new Error('the light atlas is full')
    sky.fill(best + h, x, x + w)
    spot[i] = [x + 1, best + 1]
  }
  return spot
}

/** `o` is a corner, `u` and `v` run along the edges; the face looks along u x v. */
function panel([mat, o, u, v, w, h, holes = [], scale = 36]: Want, [x, y]: [number, number]) {
  const pw = Math.ceil(w * scale), ph = Math.ceil(h * scale)
  // a doorway reaches the bottom edge, so it is a notch in the outline and not a hole
  const line = [new THREE.Vector2(0, 0)]
  for (const [hx, hy, hw, hh] of holes) if (hy <= 0) line.push(new THREE.Vector2(hx, 0), new THREE.Vector2(hx, hy + hh), new THREE.Vector2(hx + hw, hy + hh), new THREE.Vector2(hx + hw, 0))
  const shape = new THREE.Shape([...line, new THREE.Vector2(w, 0), new THREE.Vector2(w, h), new THREE.Vector2(0, h)])
  for (const [hx, hy, hw, hh] of holes) if (hy > 0) shape.holes.push(new THREE.Path([new THREE.Vector2(hx, hy), new THREE.Vector2(hx, hy + hh), new THREE.Vector2(hx + hw, hy + hh), new THREE.Vector2(hx + hw, hy)]))
  const g = new THREE.ShapeGeometry(shape)
  const n = new THREE.Vector3().crossVectors(u, v).normalize()
  const pos = g.attributes.position, nor = g.attributes.normal
  const uv0 = new Float32Array(pos.count * 2), uv1 = new Float32Array(pos.count * 2)
  const p = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i), b = pos.getY(i)
    uv0.set([a, b], i * 2)
    uv1.set([(x + a * scale) / ATLAS, (y + b * scale) / ATLAS], i * 2)
    p.copy(o).addScaledVector(u, a).addScaledVector(v, b)
    pos.setXYZ(i, p.x, p.y, p.z)
    nor.setXYZ(i, n.x, n.y, n.z)
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv0, 2))
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2))
  const m = new THREE.Mesh(g, mat)
  m.receiveShadow = m.castShadow = true
  m.name = 'shell'
  m.userData.chart = { x, y, w: pw, h: ph, scale, o, u, v, n, holes }
  return m
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const nX = X.clone().negate(), nZ = Z.clone().negate()
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export interface ShellLooks { wall: THREE.Material; ceiling: THREE.Material; floor: THREE.Material; outside: THREE.Material; tiles: THREE.Material; kitchen: THREE.Material }

export function shell(m: ShellLooks) {
  const g = new THREE.Group()
  const w = R.x1 - R.x0, d = R.z1 - R.z0
  const door: Hole = [DOOR.x0 - R.x0, 0, DOOR.x1 - DOOR.x0, DOOR.h]
  const list: Want[] = []
  const add = (...a: Want) => list.push(a)
  add(m.floor, at(R.x0, 0, R.z1), X, nZ, w, d)
  add(m.ceiling, at(R.x0, R.h, R.z0), X, Z, w, d)
  add(m.wall, at(R.x0, 0, R.z1), nZ, Y, d, R.h)
  add(m.wall, at(R.x1, 0, R.z0), Z, Y, d, R.h, [[PASS.z0 - R.z0, 0, PASS.z1 - PASS.z0, PASS.h]])
  add(m.wall, at(R.x0, 0, R.z0), X, Y, w, R.h, [door])
  add(m.wall, at(R.x1, 0, R.z1), nX, Y, w, R.h)
  // outer face of the balcony wall
  add(m.outside, at(B.x1, B.y, B.z0), nX, Y, B.x1 - B.x0, B.top - B.y, [[B.x1 - DOOR.x1, 0, DOOR.x1 - DOOR.x0, DOOR.h - B.y]])
  add(m.tiles, at(B.x0, B.y, B.z0), X, nZ, B.x1 - B.x0, B.z0 - B.z1)
  add(m.ceiling, at(B.x0, B.top, B.z1), X, Z, B.x1 - B.x0, B.z0 - B.z1)
  // the thickness of the walls, seen inside the openings
  add(m.wall, at(DOOR.x0, B.y, R.z0), nZ, Y, DOOR.wall, DOOR.h - B.y)
  add(m.wall, at(DOOR.x1, B.y, R.z0 - DOOR.wall), Z, Y, DOOR.wall, DOOR.h - B.y)
  add(m.wall, at(DOOR.x0, DOOR.h, B.z0), X, Z, DOOR.x1 - DOOR.x0, DOOR.wall)
  add(m.wall, at(R.x1, 0, PASS.z0), X, Y, PASS.wall, PASS.h)
  add(m.wall, at(R.x1 + PASS.wall, 0, PASS.z1), nX, Y, PASS.wall, PASS.h)
  add(m.wall, at(R.x1, PASS.h, PASS.z0), X, Z, PASS.wall, PASS.z1 - PASS.z0)
  // kitchen
  const kx = R.x1 + PASS.wall, kw = K.x1 - kx, kd = K.z1 - K.z0
  add(m.floor, at(R.x1, 0, PASS.z1), X, nZ, PASS.wall, PASS.z1 - PASS.z0, [], 20)
  add(m.floor, at(kx, 0, K.z1), X, nZ, kw, kd, [], 20)
  add(m.ceiling, at(kx, R.h, K.z0), X, Z, kw, kd, [], 14)
  add(m.kitchen, at(kx, 0, K.z0), X, Y, kw, R.h, [], 20)
  add(m.kitchen, at(K.x1, 0, K.z1), nX, Y, kw, R.h, [], 14)
  add(m.kitchen, at(K.x1, 0, K.z0), Z, Y, kd, R.h, [], 20)
  add(m.kitchen, at(kx, 0, K.z1), nZ, Y, kd, R.h, [[K.z1 - PASS.z1, 0, PASS.z1 - PASS.z0, PASS.h]], 14)
  const spots = pack(list)
  list.forEach((l, i) => g.add(panel(l, spots[i])))
  return fix(g, { shell: true })
}
