import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, color, float, mix, mx_noise_float, positionLocal, smoothstep, vec3 } from 'three/tsl'

/** Things people have lost in sacks of rice. Metres. Each lies flat with +y up, about its own middle. */
const v2 = (list: number[][]) => list.map(([x, y]) => new THREE.Vector2(x / 1000, y / 1000))
const plain = (g: THREE.BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k); return o }
const join = (...g: THREE.BufferGeometry[]) => mergeGeometries(g.map(plain))!
const rounded = (shape: THREE.Shape, deep: number, bevel = 0.0004) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth: deep - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20 })
  g.translate(0, 0, -deep / 2 + bevel)
  return g
}

function key() {
  const bow = new THREE.TorusGeometry(0.0085, 0.0021, 14, 44); bow.scale(1.18, 1, 1); bow.translate(-0.021, 0, 0)
  const neck = new THREE.LatheGeometry(v2([[0, -0.4], [2.6, -0.2], [3.2, 0.8], [2.6, 1.8], [2.1, 2.4], [2.9, 3.2], [2.1, 4], [1.8, 5], [1.8, 30], [2.3, 30.6], [2.3, 32], [1.6, 32.8], [0, 33]]), 24)
  neck.rotateZ(-Math.PI / 2); neck.translate(-0.0125, 0, 0)
  const s = new THREE.Shape()
  s.moveTo(0, 0); for (const [x, y] of [[0, -9], [2.2, -9], [2.2, -6.5], [3.8, -6.5], [3.8, -9.4], [6, -9.4], [6, -4.6], [7.4, -4.6], [7.4, -8.6], [9, -8.6], [9, 0]]) s.lineTo(x / 1000, y / 1000)
  const bit = rounded(s, 0.0022); bit.translate(0.0085, 0, 0)
  const g = join(bow, neck, bit); g.rotateX(-Math.PI / 2)
  return g
}
function bell() {
  const ball = new THREE.SphereGeometry(0.0115, 48, 32), p = ball.attributes.position
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const slot = Math.exp(-((z / 0.0011) ** 2)) * smoothN(-y, 0.001, 0.005)
    const seam = Math.exp(-((y / 0.0005) ** 2)) * 0.0006
    const k = 1 - slot * 0.3 + seam / 0.0115
    x *= k; y *= k; z *= k
    p.setXYZ(i, x, y, z)
  }
  ball.computeVertexNormals()
  const loop = new THREE.TorusGeometry(0.0032, 0.0009, 10, 24); loop.translate(0, 0.0138, 0)
  return join(ball, loop)
}
function weight() {
  const g = new THREE.LatheGeometry(v2([[0, -10], [11.4, -10], [12, -9.4], [12, 3.6], [11.2, 4.6], [6, 5.4], [3.6, 6.4], [3.1, 8], [4.4, 10], [5.4, 12.2], [4.6, 14.2], [2.4, 15.2], [0, 15.4]]), 56)
  const ring = new THREE.TorusGeometry(0.01205, 0.00035, 6, 56); ring.rotateX(Math.PI / 2); ring.translate(0, -0.004, 0)
  const ring2 = ring.clone(); ring2.translate(0, 0.0052, 0)
  const out = join(g, ring, ring2); out.translate(0, -0.002, 0)
  return out
}
function coin() {
  const R = 0.0118, g = new THREE.CylinderGeometry(R, R, 0.0019, 96, 1), faces: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(R, R, 0.0014, 96, 1, true)]
  for (const side of [1, -1]) {
    const f = new THREE.RingGeometry(0.00002, R, 128, 48), p = f.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y) / R, a = Math.atan2(y, x)
      let h = smoothN(r, 0.9, 0.93) * 0.00034 - smoothN(r, 0.985, 1) * 0.00025
      if (side > 0) {
        // a lotus, as on the old twenty paise
        for (const [n, near, far, o] of [[8, 0.16, 0.66, 0], [8, 0.1, 0.48, Math.PI / 8]] as const) {
          const w = Math.abs(((((a + o) / (Math.PI * 2)) * n) % 1 + 1) % 1 - 0.5) * 2, t = (r - near) / (far - near)
          if (t > 0 && t < 1) { const e = Math.sin(Math.PI * t ** 0.7) * 0.95 - (1 - w); if (e > 0) h = Math.max(h, 0.0003 * Math.min(1, e * 5) * (1 - 0.35 * Math.min(1, e))) }
        }
        h = Math.max(h, 0.0003 * smoothN(r, 0.13, 0.09))
      } else {
        for (let q = 0; q < 3; q++) h = Math.max(h, 0.00026 * Math.exp(-(((r - 0.3 - q * 0.13) / 0.022) ** 2)))
      }
      const dots = r > 0.8 && r < 0.87 ? Math.max(0, Math.cos(a * 60)) * 0.0002 : 0
      p.setXYZ(i, x, side * y, side * (0.0007 + Math.max(h, dots)))
    }
    f.computeVertexNormals(); f.rotateX(-Math.PI / 2)
    faces.push(f)
  }
  void g
  return join(...faces)
}
function top() {
  const g = new THREE.LatheGeometry(v2([[0, -17], [0.9, -16.4], [1.1, -13], [2.4, -12.4], [4, -10], [10, -3.4], [12.6, 0.6], [13, 2.6], [12.2, 4], [7.4, 6], [4, 7.6], [3, 9.6], [3.4, 13], [3.8, 14.6], [2.8, 15.8], [0, 16]]), 56)
  const rings = [-6, -4.4, -2.8].map((y) => { const t = new THREE.TorusGeometry((10 + (y + 3.4) * 1.05) / 1000, 0.0003, 6, 56); t.rotateX(Math.PI / 2); t.translate(0, y / 1000, 0); return t })
  const out = join(g, ...rings); out.rotateZ(1.18)
  return out
}
function thimble() {
  const g = new THREE.LatheGeometry(v2([[7.6, -9.6], [8.6, -9.9], [9.1, -9.2], [8.5, -8.4], [8.1, -7.4], [7.9, -5], [7.2, 4], [6.6, 7.4], [5, 9.2], [2.6, 10], [0, 10.2]]), 72, 0, Math.PI * 2)
  const inner = new THREE.LatheGeometry(v2([[0, 9.2], [4.6, 8.2], [6.2, 6.6], [6.8, 3], [7.5, -5], [7.6, -9.6]]), 48)
  const pits: THREE.BufferGeometry[] = []
  for (let r = 0; r < 7; r++) for (let i = 0; i < 26; i++) {
    const t = r / 6, R = 0.0079 - t * 0.0011, a = ((i + (r & 1) * 0.5) / 26) * Math.PI * 2, d = new THREE.TorusGeometry(0.00052, 0.00016, 4, 8)
    d.rotateY(Math.PI / 2 - a); d.translate(Math.cos(a) * R, -0.004 + t * 0.0096, Math.sin(a) * R); pits.push(d)
  }
  const out = join(g, inner, ...pits); out.rotateZ(1.42)
  return out
}
function lock() {
  const s = new THREE.Shape(), w = 0.0098, h = 0.0086
  s.moveTo(-w, -h + 0.003); s.quadraticCurveTo(-w, -h, -w + 0.003, -h); s.lineTo(w - 0.003, -h); s.quadraticCurveTo(w, -h, w, -h + 0.003); s.lineTo(w, h - 0.002); s.quadraticCurveTo(w, h, w - 0.002, h); s.lineTo(-w + 0.002, h); s.quadraticCurveTo(-w, h, -w, h - 0.002)
  const hole = new THREE.Path(); hole.absarc(0, -0.0008, 0.0014, 0, Math.PI * 2, true); s.holes.push(hole)
  const slit = new THREE.Path(); slit.moveTo(-0.0005, -0.0024); slit.lineTo(-0.0005, -0.0052); slit.lineTo(0.0005, -0.0052); slit.lineTo(0.0005, -0.0024); s.holes.push(slit)
  const body = rounded(s, 0.0068, 0.0009)
  const arc = new THREE.TorusGeometry(0.0062, 0.0015, 14, 36, Math.PI); arc.translate(0, h + 0.004, 0)
  const legs = [-1, 1].map((k) => { const c = new THREE.CylinderGeometry(0.0015, 0.0015, 0.0052, 14); c.translate(k * 0.0062, h + 0.0018, 0); return c })
  const back = new THREE.BoxGeometry(0.013, 0.013, 0.0012); back.translate(0, -0.001, -0.0018)
  const rivets = [[-7.4, -6], [7.4, -6], [-7.4, 6], [7.4, 6]].map(([x, y]) => { const b = new THREE.SphereGeometry(0.0009, 10, 8); b.translate(x / 1000, y / 1000, 0.0034); return b })
  const g = join(body, arc, ...legs, back, ...rivets); g.rotateX(-Math.PI / 2); g.translate(0, 0, 0.003)
  return g
}
const smoothN = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

const makers = [key, bell, weight, coin, top, thimble, lock]
export const lost = ['key', 'bell', 'weight', 'coin', 'top', 'thimble', 'lock'] as const

/** One of them a day, the same for everybody who comes that day. */
export const today = (d = new Date()) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % makers.length)

export function brassThing(which: number) {
  const g = makers[which % makers.length]()
  // Years of thumbs polish what sticks out, and leave the hollows brown.
  const p = g.attributes.position, n = g.attributes.normal, worn = new Float32Array(p.count)
  g.computeBoundingSphere()
  const c = g.boundingSphere!.center, r = g.boundingSphere!.radius
  for (let i = 0; i < p.count; i++) worn[i] = Math.min(1, Math.max(0, Math.hypot(p.getX(i) - c.x, p.getY(i) - c.y, p.getZ(i) - c.z) / r * 1.1 + n.getY(i) * 0.12 - 0.1))
  g.setAttribute('worn', new THREE.BufferAttribute(worn, 1))
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, side: THREE.DoubleSide })
  const w = attribute('worn', 'float') as any
  const blot = mx_noise_float(positionLocal.mul(420)).mul(0.5).add(0.5), fine = mx_noise_float(positionLocal.mul(vec3(2600, 900, 1700))).mul(0.5).add(0.5)
  const old = smoothstep(0.35, 0.95, blot.mul(0.8).add(float(1).sub(w).mul(0.55)))
  m.colorNode = mix(color('#c08c36'), color('#45290f'), old.mul(0.85))
  m.roughnessNode = mix(float(0.2), float(0.55), old).add(fine.mul(0.12))
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = lost[which % lost.length]
  return { mesh, radius: r }
}
