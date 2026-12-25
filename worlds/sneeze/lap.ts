import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { drift, random } from '@core/feel'
import { plain } from './matter.ts'

/** Your own legs, under the table. They are seen once, for a quarter of a second, and by surprise. */
export function lap(scene: THREE.Scene) {
  const tube = (rings: [number, number, number, number, number][], seg: number, uScale: number, seed: number, crease: number) => {
    const at = rings.map(([x, y, z]) => new THREE.Vector3(x, y, z)), path = new THREE.CatmullRomCurve3(at, false, 'centripetal')
    const rows = 44, pos: number[] = [], uvs: number[] = [], idx: number[] = []
    const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3()
    for (let r = 0; r <= rows; r++) {
      const k = r / rows, f = k * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(f)), g = f - i
      path.getPoint(k, p); path.getTangent(k, t)
      side.set(1, 0, 0).addScaledVector(t, -t.x).normalize(); up.crossVectors(t, side).normalize()
      const rx = rings[i][3] * (1 - g) + rings[i + 1][3] * g, ry = rings[i][4] * (1 - g) + rings[i + 1][4] * g
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2
        // cloth pulls tight over the knee and gathers behind it
        const fold = drift(k * 17 + Math.cos(a) * 1.7, seed) * drift(a * 2.0 + k * 5, seed + 3) * crease * (0.5 + Math.abs(Math.sin(k * Math.PI * 2.2)))
        const c = Math.cos(a) * (rx + fold), n = Math.sin(a) * (ry + fold)
        pos.push(p.x + side.x * c + up.x * n, p.y + side.y * c + up.y * n, p.z + side.z * c + up.z * n); uvs.push((s / seg) * uScale, k * 6)
      }
    }
    for (let r = 0; r < rows; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    return g
  }
  const legs = mergeGeometries([-1, 1].map((s) => tube([
    [s * 0.095, 0.56, 0.44, 0.092, 0.08], [s * 0.115, 0.565, 0.24, 0.09, 0.078], [s * 0.135, 0.565, 0.06, 0.08, 0.072], [s * 0.145, 0.55, -0.085, 0.07, 0.066],
    [s * 0.147, 0.47, -0.145, 0.068, 0.064], [s * 0.146, 0.3, -0.11, 0.066, 0.068], [s * 0.144, 0.14, -0.07, 0.07, 0.074], [s * 0.144, 0.07, -0.06, 0.074, 0.08],
  ], 30, 26, s * 9 + 20, 0.013)))!
  const shoes = mergeGeometries([-1, 1].map((s) => tube([
    [s * 0.144, 0.05, 0.03, 0.03, 0.036], [s * 0.145, 0.052, -0.03, 0.04, 0.045], [s * 0.148, 0.045, -0.13, 0.044, 0.04], [s * 0.152, 0.036, -0.2, 0.046, 0.032], [s * 0.153, 0.03, -0.245, 0.026, 0.02],
  ], 18, 1, 4, 0)))!
  // corduroy, worn pale on the ribs
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d')!, rnd = random(8)
  x.fillStyle = '#7e8da3'; x.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 8; i++) { const g = x.createLinearGradient(i * 16, 0, i * 16 + 16, 0); g.addColorStop(0, 'rgba(28,34,48,.7)'); g.addColorStop(0.3, 'rgba(206,214,226,.65)'); g.addColorStop(0.62, 'rgba(164,178,200,.5)'); g.addColorStop(1, 'rgba(28,34,48,.7)'); x.fillStyle = g; x.fillRect(i * 16, 0, 16, 128) }
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${rnd.chance(0.5) ? '214,220,230' : '14,18,28'},.12)`; x.fillRect(rnd.range(0, 128), rnd.range(0, 128), 1.4, rnd.range(2, 6)) }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8; map.repeat.set(1, 3)
  const root = new THREE.Group(); root.position.set(-0.56, 0, 0)
  const cloth = new THREE.Mesh(legs, plain({ map, rough: 0.95, grit: 0.25, fine: 40 })), leather = new THREE.Mesh(shoes, plain({ color: '#2b1a10', rough: 0.5, grit: 0.2, fine: 90 }))
  for (const m of [cloth, leather]) { m.receiveShadow = true; root.add(m) }
  scene.add(root)
  return root
}
