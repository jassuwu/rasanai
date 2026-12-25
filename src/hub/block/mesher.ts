import * as THREE from 'three/webgpu'

/** What a surface is made of. The wall shader reads this from each vertex, so the whole block is one draw call. */
export const Skin = { plaster: 0, concrete: 1, paint: 2, metal: 3, rubber: 4, shutter: 5 } as const

const colour = new THREE.Color()
const p = new THREE.Vector3()
const n = new THREE.Vector3()
const nm = new THREE.Matrix3()

export function mesher() {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const skin: number[] = []
  const index: number[] = []

  function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, k: number) {
    pos.push(x, y, z); nor.push(nx, ny, nz); col.push(colour.r, colour.g, colour.b); skin.push(k)
    return pos.length / 3 - 1
  }
  const m = {
    /** Corners go anticlockwise as seen from outside. */
    quad(a: number[], b: number[], c: number[], d: number[], hex: string, k: number) {
      colour.set(hex)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
      const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
      n.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx).normalize()
      const i = vertex(a[0], a[1], a[2], n.x, n.y, n.z, k)
      vertex(b[0], b[1], b[2], n.x, n.y, n.z, k)
      vertex(c[0], c[1], c[2], n.x, n.y, n.z, k)
      vertex(d[0], d[1], d[2], n.x, n.y, n.z, k)
      index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    },
    box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, k: number, back = false) {
      m.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], hex, k)
      m.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], hex, k)
      m.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], hex, k)
      m.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], hex, k)
      m.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], hex, k)
      if (back) m.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], hex, k)
    },
    /** Any geometry, placed. */
    add(g: THREE.BufferGeometry, at: THREE.Matrix4, hex: string, k: number) {
      colour.set(hex)
      nm.getNormalMatrix(at)
      const gp = g.attributes.position
      const gn = g.attributes.normal
      const from = pos.length / 3
      for (let i = 0; i < gp.count; i++) {
        p.fromBufferAttribute(gp, i).applyMatrix4(at)
        n.fromBufferAttribute(gn, i).applyMatrix3(nm).normalize()
        vertex(p.x, p.y, p.z, n.x, n.y, n.z, k)
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(from + g.index.getX(i))
      else for (let i = 0; i < gp.count; i++) index.push(from + i)
    },
    /** A bent rod through some points. */
    tube(points: THREE.Vector3[], r: number, hex: string, k: number, sides = 6, steps = 1) {
      const path = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.1)
      const g = new THREE.TubeGeometry(path as THREE.Curve<THREE.Vector3>, points.length === 2 ? 1 : (points.length - 1) * steps, r, sides, false)
      m.add(g, IDENTITY, hex, k)
      g.dispose()
    },
    rod(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, hex: string, k: number, sides = 5) {
      m.tube([new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)], r, hex, k, sides)
    },
    get size() { return index.length / 3 },
    build() {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3))
      g.setAttribute('skin', new THREE.Float32BufferAttribute(skin, 1))
      g.setIndex(index)
      return g
    },
  }
  return m
}
export type Mesher = ReturnType<typeof mesher>
const IDENTITY = new THREE.Matrix4()

const quat = new THREE.Quaternion()
const eul = new THREE.Euler()
const v0 = new THREE.Vector3()
const v1 = new THREE.Vector3()
export function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(v0.set(x, y, z), quat.setFromEuler(eul.set(rx, ry, rz)), v1.set(sx, sy, sz))
}
