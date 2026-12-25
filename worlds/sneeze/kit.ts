import * as THREE from 'three/webgpu'
import { random } from '@core/feel'

/** Collects bevelled boards and turned parts into one mesh per material. Grain always runs along a board. */
export interface Kit {
  board(w: number, h: number, d: number, x: number, y: number, z: number, o?: { bevel?: number; turn?: THREE.Euler; tone?: number; grain?: 0 | 1 | 2 }): void
  add(g: THREE.BufferGeometry, at?: THREE.Matrix4, tone?: number): void
  mesh(material: THREE.Material, shadow?: boolean): THREE.Mesh
  /** Everything added until `pop` is moved by this. */
  push(m: THREE.Matrix4): void
  pop(): void
}

const FACES: [number, number][] = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]

/** Seeds of the grain: metres of texture before it repeats. */
export function kit(seed: number, metres: number): Kit {
  const rnd = random(seed)
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = []
  const stack: THREE.Matrix4[] = [new THREE.Matrix4()]
  const p = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3()
  const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
  const top = () => stack[stack.length - 1]

  function board(w: number, h: number, d: number, x: number, y: number, z: number, o: { bevel?: number; turn?: THREE.Euler; tone?: number; grain?: 0 | 1 | 2 } = {}) {
    const half = [w / 2, h / 2, d / 2]
    const r = Math.min(o.bevel ?? 0.004, half[0] * 0.45, half[1] * 0.45, half[2] * 0.45)
    const g = o.grain ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2)
    const base = pos.length / 3
    m.compose(p.set(x, y, z), o.turn ? q.setFromEuler(o.turn) : q.identity(), one).premultiply(top())
    nm.getNormalMatrix(m)
    const ou = rnd() * 7, ov = rnd() * 7
    const tone = (o.tone ?? 1) * (0.9 + rnd() * 0.2)
    const id = (c: number, a: number) => base + c * 3 + a
    for (let c = 0; c < 8; c++) {
      const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]
      for (let a = 0; a < 3; a++) {
        const v = [0, 1, 2].map((k) => s[k] * (half[k] - (k === a ? 0 : r)))
        p.set(v[0], v[1], v[2]).applyMatrix4(m)
        n.set(a === 0 ? s[0] : 0, a === 1 ? s[1] : 0, a === 2 ? s[2] : 0).applyMatrix3(nm).normalize()
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z)
        const along = a === g ? (g + 1) % 3 : g
        const across = [0, 1, 2].find((k) => k !== a && k !== along)!
        uv.push(v[across] / metres + ou, v[along] / metres + ov)
        col.push(tone, tone, tone)
      }
    }
    const corner = (s: number[]) => (s[0] > 0 ? 1 : 0) | (s[1] > 0 ? 2 : 0) | (s[2] > 0 ? 4 : 0)
    const tri = (a: number, b: number, c: number, out: THREE.Vector3) => {
      const A = new THREE.Vector3().fromArray(pos, a * 3), B = new THREE.Vector3().fromArray(pos, b * 3), C = new THREE.Vector3().fromArray(pos, c * 3)
      if (B.sub(A).cross(C.sub(A)).dot(out) < 0) index.push(a, c, b); else index.push(a, b, c)
    }
    const dir = new THREE.Vector3()
    for (const [a, s] of FACES) {
      const b = (a + 1) % 3, c = (a + 2) % 3
      const at = (sb: number, sc: number) => { const k = [0, 0, 0]; k[a] = s; k[b] = sb; k[c] = sc; return id(corner(k), a) }
      dir.set(a === 0 ? s : 0, a === 1 ? s : 0, a === 2 ? s : 0).transformDirection(m)
      tri(at(-1, -1), at(1, -1), at(1, 1), dir); tri(at(-1, -1), at(1, 1), at(-1, 1), dir)
    }
    for (let c = 0; c < 3; c++) {
      const a = (c + 1) % 3, b = (c + 2) % 3
      for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
        const at = (sc: number, axis: number) => { const k = [0, 0, 0]; k[a] = sa; k[b] = sb; k[c] = sc; return id(corner(k), axis) }
        const v = [0, 0, 0]; v[a] = sa; v[b] = sb
        dir.set(v[0], v[1], v[2]).transformDirection(m)
        tri(at(-1, a), at(1, a), at(1, b), dir); tri(at(-1, a), at(1, b), at(-1, b), dir)
      }
    }
    for (let c = 0; c < 8; c++) {
      dir.set(c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1).transformDirection(m)
      tri(id(c, 0), id(c, 1), id(c, 2), dir)
    }
  }

  function add(g: THREE.BufferGeometry, at?: THREE.Matrix4, tone = 1) {
    const base = pos.length / 3
    if (at) m.copy(at).premultiply(top()); else m.copy(top())
    nm.getNormalMatrix(m)
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize()
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); col.push(tone, tone, tone)
    }
    const flip = m.determinant() < 0
    const n3 = g.index ? g.index.count : P.count
    for (let i = 0; i < n3; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => base + (g.index ? g.index.getX(i + k) : i + k))
      if (flip) index.push(a, c, b); else index.push(a, b, c)
    }
  }

  return {
    board, add,
    push(x) { stack.push(top().clone().multiply(x)) },
    pop() { stack.pop() },
    mesh(material, shadow = true) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(index)
      material.vertexColors = true
      const mesh = new THREE.Mesh(g, material)
      mesh.castShadow = mesh.receiveShadow = shadow
      return mesh
    },
  }
}

export const at = (x: number, y: number, z: number, ry = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s))

/** A turned profile: pairs of radius and height, with enough points that a curve reads as one. */
export function turned(profile: [number, number][], segments = 28, smooth = 3) {
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal')
  const pts = curve.getPoints(profile.length * smooth).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y))
  return new THREE.LatheGeometry(pts, segments)
}

/** World-sized texture coordinates for plaster and other surfaces without grain. */
export function worldUV(g: THREE.BufferGeometry, metres: number) {
  const P = g.attributes.position, N = g.attributes.normal
  const out = new Float32Array(P.count * 2)
  for (let i = 0; i < P.count; i++) {
    const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i))
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
    const [u, v] = ay > ax && ay > az ? [x, z] : ax > az ? [z, y] : [x, y]
    out[i * 2] = u / metres; out[i * 2 + 1] = v / metres
  }
  g.setAttribute('uv', new THREE.BufferAttribute(out, 2))
  return g
}
