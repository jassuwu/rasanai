// The other cot, pushed against the window wall and made up, with nobody in it. It is what tells you this is a bedroom.
import * as THREE from 'three/webgpu'
import { box, join, mesh, moved } from './make.ts'

const X0 = 1.2, X1 = 2.9, Z0 = 0.13, Z1 = 0.95, TOP = 0.5, R = 0.035

/** Cloth lying on a box: past an edge it bends down and hangs. Returns how far out and how far down. */
const over = (e: number) => {
  if (e <= 0) return [0, 0]
  const arc = R * 1.5708
  return e < arc ? [Math.sin(e / R) * R, (1 - Math.cos(e / R)) * R] : [R, R + e - arc]
}
/** Creases: a few directions of soft ridges, none of them straight. */
const creases = (x: number, z: number) => {
  let h = 0
  for (const [a, k, warp, size] of [[0.35, 21, 2.1, 0.0065], [1.25, 33, 1.4, 0.0042], [-0.7, 27, 2.6, 0.0048], [2.2, 58, 1.1, 0.0018]]) {
    const s = Math.sin((x * Math.cos(a) + z * Math.sin(a)) * k + warp * Math.sin(x * 5.1 + z * 3.7 + a * 9) + Math.sin(z * 9 - x * 4 + a) * 0.8)
    h += size * (1 - Math.abs(s)) ** 2.2 * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(x * 3.3 - z * 4.9 + a * 5)))
  }
  return h
}

export function cot(sheet: THREE.Material, check: THREE.Material, wood: THREE.Material) {
  const root = new THREE.Group()
  const HANG = 0.24, NX = 120, NZ = 76
  const g = new THREE.PlaneGeometry(1, 1, NX, NZ), p = g.attributes.position, uv = g.attributes.uv
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const n = j * (NX + 1) + i
    // Denser near the edge that hangs down, where the eye is.
    const u = (i / NX) ** 1.5, a = X0 - HANG + (X1 - X0 + HANG) * u, b = Z0 + (Z1 - Z0 + HANG) * (j / NZ)
    const [ox, dx] = over(X0 - a), [oz, dz] = over(b - Z1)
    const low = Math.min(1, (dx + dz) / HANG)
    const x = Math.max(a, X0) - ox - Math.sin(b * 17 + Math.sin(b * 7)) * 0.012 * low, z = Math.min(b, Z1) + oz + Math.sin(a * 15 + 1) * 0.012 * low
    // Somebody got up from here: a long hollow, and the sheet pulled toward it.
    const hollow = Math.exp(-(((x - 2.2) / 0.5) ** 2 + ((z - 0.56) / 0.17) ** 2))
    p.setXYZ(n, x, TOP - dx - dz + creases(a, b) * (1 - 0.5 * low) * (1 + hollow) - hollow * 0.022, z)
    uv.setXY(n, a * 3.4, b * 3.4)
  }
  // A plane's own winding faces +Z. Laid down this way it has to be turned over.
  const ix = g.index!
  for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, t) }
  g.computeVertexNormals()
  if (g.attributes.normal.getY(Math.floor(p.count / 2)) < 0) { for (let k = 0; k < ix.count; k += 3) { const t = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, t) } g.computeVertexNormals() }
  root.add(mesh(g, sheet))

  // The pillow: a sack that a head has been in, corners first.
  const s = new THREE.SphereGeometry(1, 72, 40), q = s.attributes.position, w = s.attributes.uv
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i), pull = (v: number) => Math.sign(v) * Math.abs(v) ** 0.52
    const flat = Math.hypot(x, z) + 1e-6, k = Math.max(Math.abs(x), Math.abs(z)) / flat
    const px = pull(x) * 0.17, pz = pull(z) * 0.27
    const thick = 0.062 * (1 - 0.35 * Math.exp(-((px * px) / 0.006 + ((pz - 0.03) ** 2) / 0.012)))
    q.setXYZ(i, px * (0.97 + 0.03 * k), pull(y) * thick * (1 - 0.55 * (Math.abs(px / 0.17) * Math.abs(pz / 0.27)) ** 2) + creases(px * 1.3 + 3, pz * 1.3) * 0.9, pz)
    w.setXY(i, px * 2.6, pz * 2.6)
  }
  s.computeVertexNormals()
  const pillow = mesh(s, check)
  pillow.position.set(X0 + 0.24, TOP + 0.052, 0.47); pillow.rotation.set(0.04, 0.13, -0.05)
  root.add(pillow)

  const parts = [moved(box(X1 - X0 - 0.02, 0.07, 0.03, 0.004), (X0 + X1) / 2, 0.29, Z1 - 0.02), moved(box(0.03, 0.07, Z1 - Z0, 0.004), X0 + 0.02, 0.29, (Z0 + Z1) / 2)]
  for (const [x, z] of [[X0 + 0.025, Z0 + 0.03], [X0 + 0.025, Z1 - 0.025], [X1 - 0.03, Z1 - 0.025]]) parts.push(moved(box(0.05, 0.33, 0.05, 0.005), x, 0.165, z))
  root.add(mesh(join(parts), wood))
  root.add(mesh(moved(box(X1 - X0 - 0.03, 0.13, Z1 - Z0 - 0.03, 0.03, 3), (X0 + X1) / 2, TOP - 0.075, (Z0 + Z1) / 2), sheet))
  return root
}
