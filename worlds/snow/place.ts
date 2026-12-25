// What people have put here: a log cabin with its lamp lit, a fence going somewhere, a jetty over a frozen pond.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { maps, model } from '@core/assets'
import { random, smooth, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import { Fn, attribute, cameraPosition, dot, exp, float, floor, fract, length, mix, normalWorld, normalize, positionWorld, pow, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4, positionGeometry, cameraViewMatrix, looks } from './tsl.ts'
import { PORCH, POND, solids, surface, walls } from './land.ts'
import type { Light } from './light.ts'

export const HOUSE = { x: 1.15, front: 49.2, back: 53.6, half: 2.75, floor: 0, wall: 2.42, ridge: 9, pitch: 0.5, open: true }
const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))
const noise = (p: any) => { const i = floor(p), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }

/** Snow lying on things. Same light as the field, without the footprints. */
export function snowOn(li: Light) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  m.colorNode = looks(() => {
    const p = positionWorld, u = li.u
    const V = normalize(cameraPosition.sub(p)), d = length(cameraPosition.sub(p))
    const g = float(1).sub(smoothstep(2, 9, d))
    const n0 = normalize(normalWorld)
    const b = vec3(noise(p.xz.mul(9).add(p.y.mul(7))), noise(p.zy.mul(9)), noise(p.xy.mul(9).add(4))).sub(0.5).mul(0.42).add(vec3(noise(p.xz.mul(120).add(p.y.mul(90))), 0.5, noise(p.zx.mul(130).add(p.y.mul(80)))).sub(0.5).mul(g.mul(0.5)))
    const n = normalize(n0.add(b))
    const lit = li.sunlit(p.add(n0.mul(0.03)))
    const wrap = dot(n0, u.sun).add(0.22).div(1.22).max(0)
    const through = pow(dot(V, u.sun.negate()).max(0), 4).mul(0.3)
    const under = n0.y.mul(0.5).add(0.5)
    const sky = li.skyLight(n).mul(mix(vec3(0.6, 0.68, 0.8), vec3(1), under))
    const c = vec3(0.89, 0.93, 0.97).mul(sky.add(u.sunColor.mul(lit).mul(dot(n, u.sun).max(0).mul(0.85).add(wrap.mul(0.22)).add(through)))).toVar()
    const L = u.lamp.sub(p), dl = dot(L, L)
    c.addAssign(vec3(0.89, 0.93, 0.97).mul(u.lampColor).mul(dot(n, normalize(L)).mul(0.8).add(0.2).max(0)).div(dl.add(0.4)))
    const air = li.airNode(p, cameraPosition)
    return vec4(mix(c, air.rgb, air.a), 1)
  })
  return m
}

/** A length of wood with a bent axis and uneven girth, uv along the grain. */
function pole(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seed: number, sides = 10, rings = 8, ends = true) {
  const r = random(seed), dir = b.clone().sub(a), len = dir.length()
  dir.normalize()
  const x = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
  x.addScaledVector(dir, -x.dot(dir)).normalize()
  const y = new THREE.Vector3().crossVectors(dir, x)
  const p: number[] = [], n: number[] = [], t: number[] = [], ix: number[] = [], off = r() * 9
  for (let i = 0; i <= rings; i++) {
    const k = i / rings, rad = r0 + (r1 - r0) * k, wx = Math.sin(k * 5 + off) * 0.006 * len, wy = Math.sin(k * 4 + off * 2) * 0.004 * len
    for (let j = 0; j <= sides; j++) {
      const an = (j / sides) * 6.28319, q = rad * (1 + 0.05 * Math.sin(an * 3 + off + k * 2) + 0.03 * Math.sin(an * 5 + k * 7))
      const c = Math.cos(an), s = Math.sin(an)
      p.push(a.x + dir.x * len * k + x.x * (c * q + wx) + y.x * (s * q + wy), a.y + dir.y * len * k + x.y * (c * q + wx) + y.y * (s * q + wy), a.z + dir.z * len * k + x.z * (c * q + wx) + y.z * (s * q + wy))
      n.push(x.x * c + y.x * s, x.y * c + y.y * s, x.z * c + y.z * s)
      t.push(off + k * len * 0.5, off + (j / sides) * rad * 3.1)
      if (i < rings && j < sides) { const o = i * (sides + 1) + j; ix.push(o, o + 1, o + sides + 1, o + 1, o + sides + 2, o + sides + 1) }
    }
  }
  if (ends) for (const [k, s] of [[0, -1], [1, 1]] as const) {
    const o = p.length / 3, m = k ? b : a, rad = k ? r1 : r0
    p.push(m.x, m.y, m.z); n.push(dir.x * s, dir.y * s, dir.z * s); t.push(off, off)
    for (let j = 0; j <= sides; j++) { const an = (j / sides) * 6.28319; p.push(p[(k ? rings * (sides + 1) + j : j) * 3], p[(k ? rings * (sides + 1) + j : j) * 3 + 1], p[(k ? rings * (sides + 1) + j : j) * 3 + 2]); n.push(dir.x * s, dir.y * s, dir.z * s); t.push(off + Math.cos(an) * rad * 0.6, off + Math.sin(an) * rad * 0.6) }
    for (let j = 0; j < sides; j++) s > 0 ? ix.push(o, o + 1 + j, o + 2 + j) : ix.push(o, o + 2 + j, o + 1 + j)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix)
  return g
}

/** A sawn board: soft arrises, a little cupped, never quite straight. */
function board(w: number, h: number, d: number, seed: number) {
  const r = random(seed), g = new THREE.BoxGeometry(w, h, d, w > 0.5 ? 6 : 2, h > 0.5 ? 6 : 2, 1), p = g.attributes.position as THREE.BufferAttribute, t = g.attributes.uv as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute
  const long = w > h ? 0 : 1, a = r() * 6, off = r() * 7
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = long ? y / h : x / w
    p.setXYZ(i, x + (long ? Math.sin(k * 3 + a) * 0.003 : 0), y + (long ? 0 : Math.sin(k * 3 + a) * 0.003), z + Math.sin(k * 2.2 + a) * 0.003)
    if (Math.abs(n.getZ(i)) > 0.5) t.setXY(i, (long ? y : x) * 0.5 + off, (long ? x : y) * 0.5 + off * 0.7); else t.setXY(i, (long ? y : x) * 0.5 + off, z * 0.5 + off)
  }
  return g
}
const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).applyMatrix4(new THREE.Matrix4().makeTranslation(x, y, z))

/** A ridge of snow along a line: flat below, round above, thinner at the ends. */
function cap(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, seed: number, n = 12, taper = 0.3) {
  const r = random(seed), dir = b.clone().sub(a), len = dir.length(); dir.normalize()
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize()
  const p: number[] = [], ix: number[] = [], m = 7, o1 = r() * 9
  for (let i = 0; i <= n; i++) {
    const k = i / n, end = Math.pow(Math.sin(Math.min(1, Math.max(0, k * 1.02 - 0.01)) * Math.PI), taper), lump = 0.8 + 0.2 * Math.sin(k * len * 3.1 + o1) + 0.14 * Math.sin(k * len * 7.7 + o1 * 2) + (taper > 1 ? 0.26 * Math.sin(k * len * 19 + o1 * 3) * Math.sin(k * len * 31 + o1) : 0)
    for (let j = 0; j <= m; j++) {
      const an = (j / m) * Math.PI, s = Math.cos(an) * w * (0.86 + 0.14 * lump) * (0.6 + 0.4 * end), y = Math.pow(Math.sin(an), 0.62) * h * lump * end - (j === 0 || j === m ? 0.012 : 0)
      p.push(a.x + dir.x * len * k + side.x * s, a.y + dir.y * len * k + y, a.z + dir.z * len * k + side.z * s)
      if (i < n && j < m) { const o = i * (m + 1) + j; ix.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals()
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2))
  return g
}

export type Place = Awaited<ReturnType<typeof place>>

export async function place(st: Stage, li: Light) {
  const { scene } = st
  // All of it is dull and none of it is metal, so one shader does for every plank, log and stone.
  const material = async (id: string, color: string, roughness: number, repeat?: number) => {
    const t = await maps(id, { repeat })
    return new THREE.MeshStandardNodeMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, aoMap: t.aoMap, color, roughness, metalness: 0, side: THREE.DoubleSide })
  }
  const paint = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color, roughness, metalness, side: THREE.DoubleSide })
  const [logs, planks, grey, stone, lantern, broom, bucket] = await Promise.all([
    material('dark_wood', '#5c6164', 1.3), material('dark_wood', '#8d8674', 1.1), material('old_wood_floor', '#a9a29c', 1), material('granite_wall', '#8b8480', 1, 0.8),
    model('wooden_lantern_01'), model('wooden_broom'), model('wooden_bucket_01'),
  ])
  const white2 = snowOn(li)
  const cast = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const add = (list: THREE.BufferGeometry[], m: THREE.Material, shade = true) => {
    const g = mergeGeometries(list.map((x) => (x.index ? x : x)), false)!
    const mesh = new THREE.Mesh(g, m)
    scene.add(mesh)
    if (shade) li.casters.add(new THREE.Mesh(g, cast))
    return mesh
  }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // ---------- the cabin

  const H = HOUSE
  H.floor = PORCH.y = surface(0, 47.6) + 0.16
  const L = H.x - H.half, R = H.x + H.half, base = H.floor - 0.12, rad = 0.115, rows = 13, STEP = 0.2065
  const wood: THREE.BufferGeometry[] = [], ledges: THREE.BufferGeometry[] = []
  const doorL = -0.5, doorR = 0.5, winL = 1.75, winR = 2.85
  const DOORTOP = 2.06
  for (let i = 0; i < rows; i++) {
    const y = base + rad + i * STEP, out = 0.28 + 0.05 * Math.sin(i * 2.7)
    const front: [number, number][] = []
    const holeDoor = y < H.floor + DOORTOP, holeWin = y > H.floor + 0.92 && y < H.floor + 1.84
    front.push([L - out, holeDoor ? doorL - 0.03 : holeWin ? winL : R + out])
    if (holeDoor) front.push([doorR + 0.03, holeWin ? winL : R + out])
    if (holeWin) front.push([winR, R + out])
    for (const [a, b] of front) {
      wood.push(pole(V(a, y, H.front), V(b, y, H.front), rad, rad * 0.97, i * 7 + a, 10, 8))
      if (i % 2 === 0 || b - a < 0.8) continue
      // It only stays where the log has a shoulder to hold it.
      const chance = random(`ledge${i}${a}`)
      for (let x = a + chance.range(0.05, 0.5); x < b - 0.15;) {
        const long = Math.min(b - 0.05 - x, chance.range(0.3, 1.5))
        if (chance() < 0.6) ledges.push(cap(V(x, y + rad * 0.72, H.front - rad * 0.62), V(x + long, y + rad * 0.72, H.front - rad * 0.62), chance.range(0.014, 0.03), chance.range(0.004, 0.017), i + x, 8 + Math.round(long * 30), 1.1))
        x += long + chance.range(0.18, 0.85)
      }
    }
    wood.push(pole(V(L - out, y, H.back), V(R + out, y, H.back), rad, rad, i * 11, 8, 6))
    const y2 = y + rad * 0.96
    wood.push(pole(V(L, y2, H.front - out), V(L, y2, H.back + out), rad, rad * 0.96, i * 13, 9, 6), pole(V(R, y2, H.front - out), V(R, y2, H.back + out), rad, rad * 0.96, i * 17, 9, 6))
  }
  const top = base + rows * STEP + 0.06, mid = (H.front + H.back) / 2, ridge = top + 1.3
  // gables
  for (const x of [L, R]) for (let i = 0; i < 7; i++) { const k = i / 7.4, hz = (mid - H.front + 0.1) * (1 - k); wood.push(pole(V(x, top + rad * 0.6 + i * 0.178, mid - hz), V(x, top + rad * 0.6 + i * 0.178, mid + hz), rad * 0.95, rad * 0.95, i * 5 + x, 8, 3)) }
  // rafters under the eaves, and the roof boards
  const eave = 0.86, slope = Math.atan2(ridge - top, mid - H.front)
  H.ridge = ridge; H.pitch = Math.tan(slope)
  const roofY = (z: number) => ridge - Math.abs(z - mid) * Math.tan(slope)
  for (let x = L - 0.25; x <= R + 0.3; x += 0.62) wood.push(pole(V(x, roofY(H.front - eave) - 0.07, H.front - eave), V(x, ridge - 0.07, mid), 0.052, 0.05, x * 9, 7, 2), pole(V(x, roofY(H.back + 0.6) - 0.07, H.back + 0.6), V(x, ridge - 0.07, mid), 0.052, 0.05, x * 5, 6, 2))
  const lid: THREE.BufferGeometry[] = []
  for (const [z0, sgn] of [[H.front - eave, 1], [H.back + 0.6, -1]] as const) { const n = 11, dz = (mid - z0) / n; for (let i = 0; i < n; i++) { const z = z0 + dz * (i + 0.5); lid.push(moved(board(R - L + 1.05, Math.abs(dz) / Math.cos(slope) + 0.02, 0.026, i * 3 + sgn), H.x, roofY(z), z, Math.PI / 2 - slope * sgn * 1, 0, 0)) } }
  add(wood, logs)
  // Moss and boards between the logs, so that no daylight comes through where two of them bend apart.
  {
    const gaps: THREE.BufferGeometry[] = [], y0 = base, y1 = top + 0.05
    const fill = (x0: number, x1: number, a: number, b: number, z0 = H.front, z1 = H.front) => gaps.push(moved(new THREE.BoxGeometry(Math.max(0.024, x1 - x0), b - a, Math.max(0.024, z1 - z0)), (x0 + x1) / 2, (a + b) / 2, (z0 + z1) / 2))
    fill(L, doorL - 0.02, y0, y1); fill(doorL - 0.02, doorR + 0.02, H.floor + DOORTOP + 0.06, y1); fill(doorR + 0.02, winL, y0, y1)
    fill(winL, winR, y0, H.floor + 0.93); fill(winL, winR, H.floor + 1.83, y1); fill(winR, R, y0, y1)
    fill(L, R, y0, y1, H.back, H.back); fill(L, L, y0, y1, H.front, H.back); fill(R, R, y0, y1, H.front, H.back)
    add(gaps, paint('#1d1814', 1))
  }
  add(lid, planks)

  // A night's worth on the roof, slumped over the eave and rounded at every edge.
  {
    const nx = 56, nz = 52, p: number[] = [], ix: number[] = []
    const x0 = L - 0.6, x1 = R + 0.6, z0 = H.front - eave - 0.1, z1 = H.back + 0.72
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const u = i / nx, v = j / nz, e = Math.min(u, 1 - u) * (x1 - x0), f = Math.min(v, 1 - v) * (z1 - z0), d = Math.min(e, f)
      const round = Math.sqrt(1 - Math.pow(1 - Math.min(1, d / 0.24), 2))
      const x = x0 + u * (x1 - x0), z = z0 + v * (z1 - z0)
      const t = 0.33 * round * (1 + 0.1 * Math.sin(x * 1.7 + z) + 0.05 * Math.sin(x * 4.3)) - (d <= 0 ? 0.03 : 0)
      const droop = Math.exp(-(v * (z1 - z0)) / 0.2) * (0.06 + 0.045 * Math.sin(x * 2.3) + 0.02 * Math.sin(x * 6.1))
      const soft = roofY(z) - Math.exp(-(((z - mid) / 0.3) ** 2)) * 0.09
      const bulge = Math.sin(Math.min(1, d / 0.24) * Math.PI) * 0.045
      p.push(x + (u < 0.5 ? -1 : 1) * (e < f ? bulge : 0), soft + 0.015 + t - droop, z + (v < 0.5 ? -1 : 1) * (f <= e ? bulge : 0))
      if (i < nx && j < nz) { const o = i * (nz + 1) + j; ix.push(o, o + 1, o + nz + 1, o + 1, o + nz + 2, o + nz + 1) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals()
    scene.add(new THREE.Mesh(g, white2)); li.casters.add(new THREE.Mesh(g, cast))
  }

  // porch, door frame, window frame
  const joinery: THREE.BufferGeometry[] = [], bright: THREE.BufferGeometry[] = []
  for (let i = 0; i < 11; i++) joinery.push(moved(board(2.6 + 0.03 * Math.sin(i * 5), 0.135, 0.034, 60 + i), 0.15, H.floor - 0.03, 47.62 + i * 0.146, Math.PI / 2, 0, 0))
  joinery.push(moved(board(2.62, 0.14, 0.05, 80), 0.15, H.floor - 0.1, 47.55))
  for (const s of [-1, 1]) joinery.push(moved(board(0.13, DOORTOP + 0.1, 0.27, 90 + s), s * 0.56, H.floor + DOORTOP / 2 + 0.02, H.front))
  joinery.push(moved(board(1.32, 0.14, 0.29, 93), 0, H.floor + DOORTOP + 0.08, H.front), moved(board(1.0, 0.05, 0.3, 94), 0, H.floor - 0.01, H.front))
  const wy = H.floor + 1.38, wx = (winL + winR) / 2
  for (const s of [-1, 1]) { joinery.push(moved(board(0.09, 0.98, 0.2, 100 + s), wx + s * 0.55, wy, H.front - 0.04), moved(board(1.24, 0.085, 0.21, 103 + s), wx, wy + s * 0.45, H.front - 0.05)) }
  joinery.push(moved(board(0.035, 0.86, 0.035, 107), wx, wy, H.front - 0.05), moved(board(1.04, 0.035, 0.035, 108), wx, wy + 0.02, H.front - 0.05))
  bright.push(cap(V(wx - 0.62, wy - 0.41, H.front - 0.13), V(wx + 0.62, wy - 0.41, H.front - 0.13), 0.075, 0.07, 5), cap(V(-0.68, H.floor + DOORTOP + 0.15, H.front - 0.06), V(0.68, H.floor + DOORTOP + 0.15, H.front - 0.06), 0.09, 0.055, 6))
  // the shovelled edge of the porch
  for (const [x, w] of [[-1.12, 0.17], [1.42, 0.15]]) bright.push(cap(V(x, H.floor - 0.02, 47.55), V(x, H.floor - 0.02, 49.05), w, 0.16, x * 9))
  bright.push(cap(V(-1.2, H.floor - 0.015, 49.0), V(-0.7, H.floor - 0.015, 49.0), 0.12, 0.05, 31), cap(V(0.72, H.floor - 0.015, 49.0), V(1.45, H.floor - 0.015, 49.0), 0.13, 0.07, 32))
  add(joinery, grey)
  const inside = new THREE.MeshBasicNodeMaterial()
  inside.colorNode = looks(() => {
    const q = uv(), curtain = smoothstep(0.24, 0.2, q.x).add(smoothstep(0.76, 0.8, q.x)).clamp(0, 1), folds = sin(q.x.mul(120)).mul(0.13).add(0.7)
    const glow = exp(length(q.sub(vec2(0.62, 0.3)).mul(vec2(1.3, 1))).mul(-2.6))
    const frost = smoothstep(0.24, 0.02, q.y.add(noise(q.mul(22)).mul(0.14))).add(smoothstep(0.4, 0.5, q.x.sub(0.5).abs().add(noise(q.mul(17)).mul(0.08))).mul(0.5)).clamp(0, 1)
    const c = mix(vec3(1.3, 0.38, 0.07).mul(glow.mul(1.25).add(0.12)), vec3(0.75, 0.2, 0.09).mul(folds).mul(glow.mul(0.6).add(0.2)), curtain)
    return vec4(mix(c, vec3(0.85, 0.34, 0.12).mul(glow.add(0.25)), frost.mul(0.55)), 1)
  })
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.86), inside)
  pane.position.set(wx, wy, H.front - 0.025); pane.rotation.y = Math.PI
  scene.add(pane)

  // ---------- the door itself

  const door = new THREE.Group()
  const leaf: THREE.BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const w = 0.164, x = 0.08 + i * 0.162
    if (i > 0 && i < 5) { leaf.push(moved(board(w, 1.16, 0.045, 120 + i), x, 0.58, 0)); leaf.push(moved(board(w, 0.2, 0.045, 130 + i), x, 1.94, 0)) } else leaf.push(moved(board(w, 2.04, 0.045, 120 + i), x, 1.02, 0))
  }
  for (const y of [0.24, 1.05]) leaf.push(moved(board(0.88, 0.12, 0.03, y * 90), 0.485, y, 0.036))
  leaf.push(moved(board(0.94, 0.11, 0.03, 141), 0.485, 0.645, 0.034, 0, 0, 0.76))
  for (const s of [-1, 1]) leaf.push(moved(board(0.05, 0.72, 0.06, 144 + s), 0.485 + s * 0.31, 1.5, 0), moved(board(0.66, 0.05, 0.06, 147 + s), 0.485, 1.5 + s * 0.345, 0))
  leaf.push(moved(board(0.028, 0.68, 0.04, 150), 0.485, 1.5, 0), moved(board(0.6, 0.028, 0.04, 151), 0.485, 1.5, 0))
  door.add(new THREE.Mesh(mergeGeometries(leaf, false)!, planks))
  const iron = paint('#26221f', 0.55, 0.8)
  const latch = new THREE.Mesh(mergeGeometries([moved(new THREE.BoxGeometry(0.035, 0.17, 0.012, 1, 1, 1), 0.89, 1.05, 0.05), moved(new THREE.TorusGeometry(0.045, 0.007, 8, 20, Math.PI), 0.89, 1.05, 0.055, 0, Math.PI / 2, -Math.PI / 2), moved(new THREE.BoxGeometry(0.13, 0.022, 0.012), 0.9, 1.15, 0.052)].map((g) => g.toNonIndexed()), false)!, iron)
  door.add(latch)
  const glassMat = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, forceSinglePass: true })
  const lived = uniform(0) // seen from outside, with the door shut
  // Frost grows from the corners in, and somebody has already rubbed a hole in it.
  glassMat.colorNode = Fn(() => {
    const q = uv(), c = fract(q.mul(2)).sub(0.5).abs(), e = c.x.max(c.y).mul(2)
    const ferns = noise(q.mul(vec2(34, 30))).mul(0.5).add(noise(q.mul(90)).mul(0.3)).add(noise(q.mul(12)).mul(0.4))
    const k = smoothstep(0.3, 0.8, e.mul(0.62).add(ferns.mul(0.62)))
    const ice = li.skyLight(vec3(0, 0.3, -1)).mul(1.6).add(li.u.sunColor.mul(q.y.mul(0.05))).add(li.u.lampColor.mul(0.05))
    return vec4(mix(ice, mix(vec3(1.35, 0.4, 0.07), vec3(0.8, 0.27, 0.07), k).mul(q.y.mul(0.4).add(0.7)), lived), mix(k.mul(0.9).add(0.08), float(0.97), lived))
  })()
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.66), glassMat)
  glass.position.set(0.485, 1.5, 0)
  door.add(glass)
  door.position.set(-0.485, H.floor, H.front + 0.05)
  scene.add(door)
  const swing = spring(0, 0.62, 0.12)

  // ---------- the lamp

  const box = new THREE.Box3().setFromObject(lantern), lampH = box.max.y
  const lamp = new THREE.Group()
  lamp.add(lantern)
  lantern.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.transparent) m.forceSinglePass = true })
  lantern.position.y = -lampH
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10).scale(1, 1.9, 1), new THREE.MeshBasicNodeMaterial())
  const burn = uniform(1)
  ;(flame.material as any).colorNode = vec4(vec3(1, 0.52, 0.17).mul(burn).mul(16), 1)
  flame.position.y = -lampH * 0.62
  lamp.add(flame)
  const hang = V(0.98, H.floor + 1.98, H.front - 0.42)
  lamp.position.copy(hang)
  scene.add(lamp)
  scene.add(new THREE.Mesh(mergeGeometries([pole(V(0.98, H.floor + 2.03, H.front + 0.02), V(0.98, H.floor + 2.03, H.front - 0.5), 0.017, 0.014, 3, 7, 3), pole(V(0.98, H.floor + 1.72, H.front - 0.08), V(0.98, H.floor + 2.02, H.front - 0.36), 0.013, 0.012, 4, 6, 2)], false)!, iron))
  // One light for two lamps, because each is written into every shader: it burns in the room until the door has shut
  // behind you, and in the lantern from then on.
  const bulb = new THREE.PointLight('#ffa352', 44, 8, 2)
  bulb.position.set(-0.75, H.floor + 1.72, 50.35)
  scene.add(bulb)
  li.u.lamp.value.copy(hang).add(V(0, -lampH * 0.62, 0))

  // floor and dark of the room behind, enough for the few seconds anybody spends there
  const room: THREE.BufferGeometry[] = []
  for (let i = 0; i < 22; i++) room.push(moved(board(5.5, 0.19, 0.03, 200 + i), H.x, H.floor - 0.02, H.front + 0.15 + i * 0.196, Math.PI / 2, 0, 0))
  add(room, planks, false)

  // broom and bucket, and firewood stacked under the eave
  broom.rotation.set(0.12, 0.5, 0.05); broom.position.set(-0.86, H.floor, H.front - 0.26)
  bucket.position.set(-1.05, H.floor, 48.35); bucket.rotation.y = 0.8
  scene.add(broom, bucket)
  {
    const g: THREE.BufferGeometry[] = [], r = random('firewood')
    for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) { const q = 0.052 + r() * 0.03, x = L + 0.02 - 0.32 + (i - 9) * 0 - 0.1, z = H.front + 0.35 + i * 0.155 + (j % 2) * 0.07, y = base + 0.09 + j * 0.128; g.push(pole(V(x - 0.36 - r() * 0.05, y, z), V(x + 0.1 + r() * 0.04, y + r() * 0.01, z), q, q * 0.96, i * 31 + j * 7, 7, 1)) }
    add(g, logs)
    bright.push(cap(V(L - 0.62, base + 1.1, H.front + 0.2), V(L - 0.62, base + 1.1, H.front + 1.75), 0.3, 0.15, 77))
  }

  // ---------- smoke: nearly straight up, then it finds the light

  const SMOKE = 44
  const sg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as any)
  sg.setAttribute('k', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SMOKE }, (_, i) => i / SMOKE), 1))
  sg.instanceCount = SMOKE
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const life = fract(attribute('k', 'float').add(st.uTime.mul(0.021)))
  const chimney = vec3(R - 1.1, ridge + 0.62, mid + 0.35)
  const sp = Fn(() => chimney.add(vec3(sin(life.mul(9).add(st.uTime.mul(0.11))).mul(life).mul(1.1).sub(life.mul(life).mul(5)), life.mul(15).mul(life.mul(-0.32).add(1)), life.mul(life).mul(-3))))()
  const right = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), up = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y)
  sm.positionNode = Fn(() => { const s = life.mul(3.6).add(0.46), a = attribute('k', 'float').mul(47), q = positionGeometry.xy; return sp.add(right.mul(q.x.mul(a.cos()).sub(q.y.mul(a.sin())).mul(s))).add(up.mul(q.x.mul(a.sin()).add(q.y.mul(a.cos())).mul(s))) })()
  const vl = varying(life), vs = varying(li.sunlitFast(sp))
  sm.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2), t = noise(uv().mul(3.4).add(vl.mul(9)))
    const c = li.skyLight(vec3(0, 0.8, 0)).mul(0.75).add(li.u.sunColor.mul(vs).mul(0.62))
    return vec4(c, exp(d.mul(d).mul(-3.4)).sub(0.035).max(0).mul(t.mul(0.8).add(0.35)).mul(smoothstep(0, 0.06, vl)).mul(pow(float(1).sub(vl), 1.3)).mul(0.6))
  })()
  const smoke = new THREE.Mesh(sg, sm)
  smoke.frustumCulled = false; smoke.renderOrder = 3
  scene.add(smoke)
  const stack: THREE.BufferGeometry[] = [moved(new THREE.BoxGeometry(0.52, 1.35, 0.52, 3, 5, 3), R - 1.1, ridge - 0.05, mid + 0.35)]
  add(stack, stone)
  bright.push(cap(V(R - 1.4, ridge + 0.62, mid + 0.35), V(R - 0.8, ridge + 0.62, mid + 0.35), 0.29, 0.13, 88))
  for (let i = 0; i <= 12; i++) solids.push({ x: L + (i / 12) * (R - L), z: H.front + 0.15, r: 0.12 })
  for (let i = 1; i <= 8; i++) for (const x of [L, R]) solids.push({ x, z: H.front + (i / 8) * (H.back - H.front), r: 0.35 })
  solids.push({ x: H.x, z: 51.6, r: 1.9 })

  // ---------- a fence going down across the field

  const rails: THREE.BufferGeometry[] = [], r = random('fence')
  const line: [number, number][] = [[6.6, 45.2], [9.4, 38], [11.2, 29.5], [11.6, 20], [10.2, 11.5], [7.6, 4.6]]
  const curve = new THREE.CatmullRomCurve3(line.map(([x, z]) => V(x, 0, z)))
  const count = Math.round(curve.getLength() / 2.55)
  let last: { p: THREE.Vector3; top: number; lean: number } | null = null
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count)
    p.x += r.range(-0.06, 0.06); p.z += r.range(-0.06, 0.06)
    const y = surface(p.x, p.z), h = r.range(0.92, 1.06), lean = r.range(-0.07, 0.07), lz = r.range(-0.05, 0.05)
    if (i === 9) { last = null; continue } // one is missing, and has been for years
    const t = V(p.x + lean, y + h, p.z + lz)
    rails.push(pole(V(p.x, y - 0.3, p.z), t, 0.068, 0.058, i * 19, 9, 5))
    bright.push(cap(V(t.x - 0.075, t.y - 0.008, t.z), V(t.x + 0.075, t.y - 0.008, t.z), 0.072, r.range(0.07, 0.12), i, 8))
    solids.push({ x: p.x, z: p.z, r: 0.1 })
    if (last) for (const [k, q] of [[0.83, 0.038], [0.43, 0.041]] as const) {
      const a = last.p.clone().setY(surface(last.p.x, last.p.z) + k + r.range(-0.04, 0.04)), b = p.clone().setY(y + k + r.range(-0.05, 0.03))
      const over = b.clone().sub(a).normalize().multiplyScalar(0.12)
      a.sub(over); b.add(over)
      const off = V(-over.z, 0, over.x).normalize().multiplyScalar(0.082); a.add(off); b.add(off)
      if (i === 5 && k < 0.5) b.y = y + 0.03 // and one rail has come down at one end
      rails.push(pole(a, b, q, q * 0.88, i * 23 + k * 9, 8, 6))
      const lift = V(0, q * 0.72, 0)
      bright.push(cap(a.clone().add(lift).lerp(b, 0.02), b.clone().add(lift).lerp(a, 0.02), q * 0.92, r.range(0.045, 0.075), i * 3 + k, 14))
      if (k > 0.5) walls.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z })
    }
    last = { p, top: t.y, lean }
  }

  // ---------- the jetty, and last summer's reeds

  const jx = POND.x - 13.2, jz = POND.z + 1.6, jy = POND.level + 0.46
  for (let i = 0; i < 27; i++) rails.push(moved(board(1.12 + r.range(-0.03, 0.03), 0.15, 0.036, 300 + i), jx + i * 0.168, jy + r.range(-0.006, 0.006), jz, Math.PI / 2, 0, Math.PI / 2 + r.range(-0.02, 0.02)))
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = jx + 0.25 + i * 1.4, z = jz + s * 0.56; rails.push(pole(V(x, jy - 1.1, z), V(x + r.range(-0.03, 0.03), jy + (i === 3 ? 0.62 : 0.14), z), 0.062, 0.056, i * 41 + s, 9, 4)); bright.push(cap(V(x - 0.07, jy + (i === 3 ? 0.61 : 0.13), z), V(x + 0.07, jy + (i === 3 ? 0.61 : 0.13), z), 0.066, 0.085, i + s, 8)) }
  bright.push(cap(V(jx - 0.2, jy + 0.012, jz), V(jx + 4.5, jy + 0.012, jz), 0.57, 0.12, 401, 26))
  for (let i = 0; i < 14; i++) for (const s of [-0.5, 0, 0.5]) solids.push({ x: jx + i * 0.34, z: jz + s, r: 0.16 })
  add(rails, grey)

  const reeds: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = []
  for (let i = 0; i < 190; i++) {
    const clump = [2.5, 2.95, 3.4, 4.6, 5.3, 0.25][i % 6], a = clump + r.normal() * r.pick([0.035, 0.06, 0.16]), k = 1.0 + r.normal() * 0.05
    const x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k, y = surface(x, z), h = r.range(0.45, 1.35), bx = r.range(-0.3, 0.3) * h, bz = r.range(-0.25, 0.25) * h
    const tip = V(x + bx, y + h, z + bz)
    reeds.push(pole(V(x, y - 0.1, z), tip, 0.0068, 0.0038, i, 4, 3, false))
    if (r() < 0.22 && h > 0.8) { heads.push(pole(tip, V(tip.x + bx * 0.12, tip.y + 0.15, tip.z + bz * 0.12), 0.0105, 0.009, i, 6, 2)); bright.push(cap(V(tip.x - 0.012, tip.y + 0.145, tip.z), V(tip.x + 0.012, tip.y + 0.145, tip.z), 0.014, 0.022, i, 4)) }
  }
  const straw = paint('#8f7a52', 0.9), seedhead = paint('#3b2719', 1)
  add(reeds, straw); add(heads, seedhead)
  add([...bright, ...ledges], white2, false)

  let opened = false
  const flick = random('flame')
  let want = 1, now = 1, bumpT = 0, out = 0
  return {
    door: swing, lamp,
    /** Radians: 0 shut, negative is open into the room. */
    open(v: number) { swing.target = v },
    /** Nobody goes back in: from here on the front of the house is a wall. */
    seal() { walls.push({ ax: L, az: H.front - 0.35, bx: R, bz: H.front - 0.35 }) },
    update(dt: number, t: number) {
      swing.step(dt)
      if (swing.target === 0 && swing.value <= 0) swing.set(0)
      door.rotation.y = -swing.value
      if (H.open && opened && swing.target === 0 && swing.value === 0) { H.open = false; bulb.position.copy(li.u.lamp.value); bulb.distance = 14 }
      opened ||= swing.value > 0.5
      if (opened && swing.target === 0) lived.value = 1 - smooth(swing.value, 0, 1.2)
      if (t > bumpT) { bumpT = t + flick.range(0.05, 0.4); want = flick.range(0.86, 1.06) }
      now += (want - now) * Math.min(1, dt * 9)
      burn.value = now
      lamp.rotation.z = Math.sin(t * 1.1) * 0.012; lamp.rotation.x = Math.sin(t * 0.83 + 1) * 0.01
      li.u.lampColor.value.setRGB(1.25 * now, 0.55 * now, 0.17 * now)
      if (!H.open) out = Math.min(1, out + dt * 2.5)
      bulb.intensity = H.open ? 44 * (swing.target === 0 && opened ? smooth(swing.value, 0, 1.4) : 1) : 5.5 * now * out
    },
  }
}
