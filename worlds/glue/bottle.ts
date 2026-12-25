// The squeezy bottle: soft white plastic, orange twist cap, a paper label that has been picked at, glue dried on the tip.
import * as THREE from 'three/webgpu'
import { attribute, float, mix, normalView, normalWorld, positionLocal, positionViewDirection, pow, smoothstep, texture, uniform, vec3 } from 'three/tsl'
import { random } from '@core/feel'

export const TALL = 0.118
/** Tip of the nozzle, in the bottle's own space. */
export const TIP = new THREE.Vector3(0, 0.1545, 0)

export function makeBottle() {
  const r = random('bottle')
  const group = new THREE.Group()
  const squeeze = uniform(0), level = uniform(0.62)

  const prof: [number, number][] = [[0, 0.003], [0.018, 0.0015], [0.0232, 0.0008], [0.0258, 0.0022], [0.0268, 0.006], [0.0268, 0.03], [0.0268, 0.06], [0.0266, 0.082], [0.0252, 0.094], [0.0215, 0.1035], [0.0158, 0.109], [0.0118, 0.1115], [0.0112, 0.114], [0.0112, TALL]]
  const body = new THREE.LatheGeometry(new THREE.CatmullRomCurve3(prof.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal').getPoints(90).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 72)
  body.scale(1.06, 1, 0.68)
  body.computeVertexNormals()
  const mat = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.36, ior: 1.5 }) as any
  {
    // Soft plastic with glue in it: what is full is a little warmer and denser, light bleeds round the edges.
    const y = positionLocal.y
    const full = smoothstep(level.mul(0.1).add(0.0012), level.mul(0.1).sub(0.0012), y)
    const edge = pow(normalView.dot(positionViewDirection).oneMinus().clamp(0, 1), 2)
    mat.colorNode = mix(vec3(0.83, 0.83, 0.8), vec3(0.93, 0.915, 0.87), full).mul(edge.mul(0.12).oneMinus())
    mat.emissiveNode = vec3(1, 0.82, 0.58).mul(normalWorld.z.negate().mul(0.5).add(0.5).mul(0.05)).mul(full.mul(-0.35).add(1))
    // Squeezed flat between finger and thumb.
    const dent = squeeze.mul(smoothstep(0.045, 0, y.sub(0.052).abs())).mul(0.006)
    mat.positionNode = positionLocal.sub(vec3(0, 0, 1).mul(positionLocal.z.sign()).mul(dent).mul(smoothstep(0.004, 0.012, positionLocal.z.abs())))
  }
  const shell = new THREE.Mesh(body, mat)
  shell.castShadow = shell.receiveShadow = true
  group.add(shell)

  // Label: wraps the front, printed for a school shop.
  const c = document.createElement('canvas'); c.width = 1400; c.height = 620
  const g = c.getContext('2d')!
  g.fillStyle = '#f4efe2'; g.fillRect(0, 0, 1400, 620)
  g.fillStyle = '#1f4f9a'; g.fillRect(0, 0, 1400, 92); g.fillRect(0, 528, 1400, 92)
  g.fillStyle = '#e8622c'; g.beginPath(); g.ellipse(700, 312, 330, 178, -0.06, 0, 7); g.fill()
  g.fillStyle = '#fff6e2'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.save(); g.translate(700, 292); g.rotate(-0.06); g.font = '900 190px "Arial Rounded MT Bold", "Helvetica Neue", sans-serif'; g.fillText('gluey', 0, 0); g.font = '600 48px "Helvetica Neue", sans-serif'; g.fillText('SCHOOL GLUE', 6, 108); g.restore()
  g.font = '600 40px "Helvetica Neue", sans-serif'; g.fillStyle = '#f4efe2'; g.fillText('washes out  .  dries clear', 700, 574); g.fillText('no. 4', 700, 48)
  g.font = '26px "Helvetica Neue", sans-serif'; g.fillStyle = '#34507e'
  for (let i = 0; i < 7; i++) { g.fillText('paper card cloth wood', 190, 180 + i * 44); g.fillText('keep the cap on tight', 1210, 180 + i * 44) }
  g.globalCompositeOperation = 'multiply'
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(150,120,80,${r.range(0.02, 0.09)})`; g.beginPath(); g.ellipse(r() * 1400, r() * 620, r.range(6, 110), r.range(4, 50), r() * 3, 0, 7); g.fill() }
  g.globalCompositeOperation = 'source-over'
  // A corner somebody has been peeling.
  g.fillStyle = '#d9d2c1'; g.beginPath(); g.moveTo(1400, 620); g.lineTo(1400, 470)
  for (let i = 0; i <= 12; i++) g.lineTo(1400 - i * 11 - r.range(0, 14), 470 + i * 12.5 + r.range(-7, 7)); g.fill()
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  const band = new THREE.CylinderGeometry(0.02695, 0.02695, 0.05, 72, 1, true, -1.5, 3.0)
  band.scale(1.06, 1, 0.684)
  band.computeVertexNormals()
  const label = new THREE.Mesh(band, new THREE.MeshPhysicalNodeMaterial({ map, roughness: 0.55 }))
  ;(label.material as any).positionNode = (positionLocal as any).sub(vec3(0, 0, 1).mul(squeeze.mul(smoothstep(0.045, 0, (positionLocal as any).y.sub(-0.002).abs())).mul(0.006)))
  label.position.y = 0.054
  label.receiveShadow = true
  group.add(label)

  // Cap: ribbed collar, cone, twist tip.
  const orange = new THREE.MeshPhysicalNodeMaterial({ color: '#e2601c', roughness: 0.34, ior: 1.5 })
  const ribs = new THREE.CylinderGeometry(0.0142, 0.0148, 0.0125, 144, 6)
  { const p = ribs.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), l = Math.hypot(x, z); if (l < 0.012) continue; const a = Math.atan2(z, x), k = 1 + Math.max(0, Math.cos(a * 26)) * 0.035 - (Math.abs(p.getY(i)) > 0.0055 ? 0.03 : 0); p.setX(i, x * k); p.setZ(i, z * k) } ribs.computeVertexNormals() }
  const collar = new THREE.Mesh(ribs, orange); collar.position.y = TALL + 0.003
  const cone = new THREE.Mesh(new THREE.LatheGeometry([[0.0134, 0.0092], [0.0128, 0.0102], [0.0084, 0.0125], [0.0064, 0.0165], [0.0053, 0.024], [0.0050, 0.0262], [0.0058, 0.0268], [0.006, 0.0285], [0.0056, 0.0302], [0.0036, 0.0318], [0.0026, 0.0352], [0.0022, 0.0365], [0.0013, 0.0367], [0.0011, 0.034]].map(([x, y]) => new THREE.Vector2(x, y)), 48), orange)
  cone.position.y = TALL
  // Glue that dried on the way out, last week and the week before.
  const crust = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 24, 18), new THREE.MeshPhysicalNodeMaterial({ color: '#efe9d8', roughness: 0.3 }))
  { const p = crust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const n = 0.8 + 0.35 * Math.sin(p.getX(i) * 2300 + p.getY(i) * 1700) * Math.cos(p.getZ(i) * 1900); p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.62, p.getZ(i) * n) } crust.geometry.computeVertexNormals() }
  crust.position.set(0.0012, TALL + 0.0335, 0.0009)
  for (const q of [collar, cone, crust]) { q.castShadow = q.receiveShadow = true; group.add(q) }
  void attribute; void float; void texture
  return { group, squeeze, level }
}
