import * as THREE from 'three/webgpu'

/** The few shapes everything beside the road is made of. Colour lives in the corners, uv is in metres. */
export function paintGeo(g: THREE.BufferGeometry, c: string, k = 1) {
  const col = new THREE.Color(c).multiplyScalar(k)
  const n = g.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g.index ? g.toNonIndexed() : g
}
export function box(w: number, h: number, d: number, x: number, y: number, z: number, c = '#ffffff', k = 1) {
  const g = new THREE.BoxGeometry(w, h, d)
  // uv in metres
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv
  for (let i = 0; i < p.count; i++) { if (Math.abs(n.getX(i)) > 0.5) u.setXY(i, p.getZ(i) + z, p.getY(i) + y); else if (Math.abs(n.getY(i)) > 0.5) u.setXY(i, p.getX(i) + x, p.getZ(i) + z); else u.setXY(i, p.getX(i) + x, p.getY(i) + y) }
  g.translate(x, y, z)
  return paintGeo(g, c, k)
}
export function tube(pts: number[][], r: number, sides = 6, c = '#ffffff', k = 1) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
  return paintGeo(new THREE.TubeGeometry(curve, Math.max(2, (pts.length - 1) * 4), r, sides), c, k)
}
export function wire(a: number[], b: number[], sag: number, r = 0.011) {
  const pts: number[][] = []
  for (let i = 0; i <= 6; i++) { const k = i / 6; pts.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k]) }
  return tube(pts, r, 3, '#0b0b0d')
}
export function pane(w: number, h: number, x: number, y: number, z: number, ry: number, cell: number, c: string, k: number) {
  const g = new THREE.PlaneGeometry(w, h)
  const u = g.attributes.uv
  for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) + (cell % 4)) / 4, (u.getY(i) + Math.floor(cell / 4)) / 4)
  g.rotateY(ry); g.translate(x, y, z)
  return paintGeo(g, c, k)
}
/** A picture, painted here. */
export function canvas(w: number, h: number, f: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  f(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping
  return t
}
