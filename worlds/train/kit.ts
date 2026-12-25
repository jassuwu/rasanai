import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Collects small pieces into one mesh per material. Colour and wear travel in the vertices. */
export interface Kit {
  add(bucket: string, g: THREE.BufferGeometry, color?: string, o?: { at?: [number, number, number]; turn?: [number, number, number]; size?: [number, number, number]; tag?: number }): void
  box(bucket: string, w: number, h: number, d: number, x: number, y: number, z: number, color?: string, o?: { turn?: [number, number, number]; tag?: number }): void
  rod(bucket: string, a: [number, number, number], b: [number, number, number], r: number, color?: string, sides?: number): void
  both(f: (s: 1 | -1) => void): void
  done(): Record<string, THREE.BufferGeometry>
}

export function kit(): Kit {
  const buckets = new Map<string, THREE.BufferGeometry[]>()
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color()
  const up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3()
  const put = (bucket: string, g: THREE.BufferGeometry, color: string, tag: number) => {
    if (g.index) g = g.toNonIndexed()
    const n = g.attributes.position.count
    c.set(color)
    const col = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b, tag], i * 4)
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', g.attributes.position)
    out.setAttribute('normal', g.attributes.normal)
    out.setAttribute('uv', g.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2))
    out.setAttribute('paint', new THREE.BufferAttribute(col, 4))
    if (!buckets.has(bucket)) buckets.set(bucket, [])
    buckets.get(bucket)!.push(out)
  }
  const k: Kit = {
    add(bucket, g, color = '#ffffff', o = {}) {
      g = g.clone()
      p.set(...(o.at ?? [0, 0, 0])); q.setFromEuler(e.set(...(o.turn ?? [0, 0, 0]))); s.set(...(o.size ?? [1, 1, 1]))
      g.applyMatrix4(m.compose(p, q, s))
      put(bucket, g, color, o.tag ?? 0)
    },
    box(bucket, w, h, d, x, y, z, color = '#ffffff', o = {}) { k.add(bucket, new THREE.BoxGeometry(w, h, d), color, { at: [x, y, z], turn: o.turn, tag: o.tag }) },
    rod(bucket, a, b, r, color = '#888888', sides = 6) {
      va.set(...a); vb.set(...b)
      const len = va.distanceTo(vb)
      const g = new THREE.CylinderGeometry(r, r, len, sides, 1, true)
      q.setFromUnitVectors(up, vb.clone().sub(va).normalize())
      g.applyMatrix4(m.compose(va.clone().add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)))
      put(bucket, g, color, 0)
    },
    both(f) { f(1); f(-1) },
    done() { return Object.fromEntries([...buckets].map(([name, list]) => [name, mergeGeometries(list, false)!])) },
  }
  return k
}

/** A rectangle with round corners, as a hole or an outline. */
export function rounded(x0: number, y0: number, x1: number, y1: number, r: number, path: THREE.Path = new THREE.Path()) {
  path.moveTo(x0 + r, y0)
  path.lineTo(x1 - r, y0); path.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false)
  path.lineTo(x1, y1 - r); path.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false)
  path.lineTo(x0 + r, y1); path.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false)
  path.lineTo(x0, y0 + r); path.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false)
  return path
}

/** Pulls a closed profile (z, y) along x. */
export function pulled(profile: [number, number][], x0: number, x1: number, closed = true) {
  const n = profile.length
  const pos: number[] = [], uv: number[] = []
  const last = closed ? n : n - 1
  let run = 0
  for (let i = 0; i < last; i++) {
    const a = profile[i], b = profile[(i + 1) % n]
    const d = Math.hypot(a[0] - b[0], a[1] - b[1])
    pos.push(x0, a[1], a[0], x1, a[1], a[0], x0, b[1], b[0], x0, b[1], b[0], x1, a[1], a[0], x1, b[1], b[0])
    uv.push(x0, run, x1, run, x0, run + d, x0, run + d, x1, run, x1, run + d)
    run += d
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}
