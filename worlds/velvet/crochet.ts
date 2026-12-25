import * as THREE from 'three/webgpu'
import { damp, random, smooth, spring } from '@core/feel'
import { stuff, twist } from './stuff'

/** A granny-square cushion, stitch by stitch: every treble is its own bit of wool, because lace drawn on a pillow looks like lace drawn on a pillow. */
const SIDE = 0.4
const SQUARES = 3
const ROUNDS = 5
const WOOL = ['#b9a478', '#7c2a1b', '#a86f17', '#2f5556', '#a04f46', '#55642c', '#c2ad7c', '#66293a']

function belly(u: number, v: number, out: THREE.Vector3) {
  // u, v in -1..1. Corners pull into ears, sides pull in, the middle is fat.
  const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.55) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 2.4)), 0.55)
  const pu = u * (1 - 0.075 * (1 - v * v)), pv = v * (1 - 0.075 * (1 - u * u))
  const slump = -0.02 * Math.exp(-((u - 0.1) ** 2 + (v + 0.05) ** 2) * 3)
  return out.set((pu * SIDE) / 2, (pv * SIDE) / 2, 0.077 * k + slump + 0.003 * Math.sin(u * 5 + v * 3))
}

export type Pillow = ReturnType<typeof crochet>

export function crochet() {
  const group = new THREE.Group()
  group.position.set(-0.665, 0.655, -0.205)
  group.rotation.set(-0.42, 0.5, 0.16, 'YXZ')
  const r = random('nani')
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3()
  const m = new THREE.Matrix4(), col = new THREE.Color()

  const inner = new THREE.PlaneGeometry(2, 2, 40, 40)
  const back = inner.clone()
  for (const [g, s] of [[inner, 1], [back, -1]] as const) {
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { belly(p.getX(i), p.getY(i), a); p.setXYZ(i, a.x * 0.985, a.y * 0.985, (a.z - 0.004) * s) }
    g.computeVertexNormals()
  }
  const lining = stuff({ color: '#4a3a2a' })
  const felt = stuff({ color: '#7b2f2c' })
  for (const [g, mat] of [[inner, lining], [back, felt]] as const) { const x = new THREE.Mesh(g, mat); x.castShadow = x.receiveShadow = true; group.add(x) }

  // ---------- stitches
  const list: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const place = (u: number, v: number, du: number, dv: number, l: number, w: number, lift: number, hue: THREE.Color) => {
    belly(u, v, a); belly(u + 0.012, v, b); belly(u, v + 0.012, c)
    n.crossVectors(b.sub(a), c.sub(a)).normalize()
    belly(u + du * 0.02, v + dv * 0.02, up).sub(a).normalize()
    side.crossVectors(up, n).normalize()
    n.crossVectors(side, up).normalize()
    m.makeBasis(side.clone().multiplyScalar(w), up.clone().multiplyScalar(l), n.clone().multiplyScalar(w))
    m.setPosition(a.x + n.x * lift, a.y + n.y * lift, a.z + n.z * lift)
    list.push({ m: m.clone(), c: hue.clone() })
  }
  const cell = 2 / SQUARES
  for (let sy = 0; sy < SQUARES; sy++) for (let sx = 0; sx < SQUARES; sx++) {
    const cx = -1 + cell * (sx + 0.5), cy = -1 + cell * (sy + 0.5)
    const tones = Array.from({ length: ROUNDS }, (_, i) => WOOL[i === ROUNDS - 1 ? 0 : 1 + ((sx * 3 + sy * 5 + i * 2 + (i > 1 ? 1 : 0)) % (WOOL.length - 1))])
    for (let k = 1; k <= ROUNDS; k++) {
      const h = (cell / 2) * (k / ROUNDS), pitch = cell / 2 / ROUNDS, half = h - pitch * 0.5
      col.set(tones[k - 1])
      for (let q = 0; q < 4; q++) {
        const ox = [0, 1, 0, -1][q], oy = [1, 0, -1, 0][q], tx = oy, ty = -ox
        for (let i = 0; i < k; i++) {
          const s = k === 1 ? 0 : ((i + 0.5) / k) * 2 - 1
          for (let j = -1; j <= 1; j++) {
            const along = s * h * 0.97 + j * pitch * 0.4, fan = j * 0.22 + (r() - 0.5) * 0.12
            const u = cx + ox * half + tx * along, v = cy + oy * half + ty * along
            const shade = 0.84 + r() * 0.26
            place(u, v, ox + tx * fan, oy + ty * fan, pitch * SIDE * 0.31 * (0.95 + r() * 0.12), 0.00165, 0.0016 + r() * 0.0006, col.clone().multiplyScalar(shade))
          }
          // the chain that ties the tops together
          for (let j = 0; j < 4; j++) {
            const along = s * h * 0.97 + (j - 1.5) * pitch * 0.46
            place(cx + ox * h * 0.985 + tx * along, cy + oy * h * 0.985 + ty * along, tx + ox * 0.35, ty + oy * 0.35, 0.0021, 0.0013, 0.0032, col)
          }
        }
      }
    }
  }
  const edge = 150
  col.set('#b9a478')
  for (let q = 0; q < 4; q++) for (let i = 0; i < edge / 2; i++) {
    const s = (i / (edge / 2)) * 2 - 1, ox = [0, 1, 0, -1][q], oy = [1, 0, -1, 0][q]
    const wave = Math.sin(i * 0.9) * 0.012
    place(ox * (0.995 + wave) + oy * s, oy * (0.995 + wave) - ox * s, oy + ox * 0.6, -ox + oy * 0.6, 0.0044, 0.0023, 0.001, col.clone().multiplyScalar(0.86 + r() * 0.2))
  }

  const bead = new THREE.CapsuleGeometry(1, 1.1, 2, 6)
  bead.scale(1, 1 / 1.55, 1)
  const wool = new THREE.InstancedMesh(bead, undefined as any, list.length)
  list.forEach((s, i) => { wool.setMatrixAt(i, s.m); wool.setColorAt(i, s.c) })
  // four plies, twisted
  const mat = stuff({ ...twist(3, 2.7, [255, 255, 255], [212, 212, 212], 0, 0.42, 1.2), roughness: 0.95 })
  wool.material = mat
  // four thousand stitches; the pillow under them casts the same shadow
  wool.receiveShadow = true
  wool.frustumCulled = false
  group.add(wool)

  // ---------- being touched
  // What the finger finds is the cushion at rest: if it gave way under the pointer too, the hand would chase it.
  const skin = new THREE.Mesh(inner)
  group.updateMatrixWorld(true)
  skin.matrixWorld.copy(group.matrixWorld)
  const rest = { p: group.position.clone(), q: group.quaternion.clone(), back: skin.matrixWorld.clone().invert(), out: new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion) }
  const hits: THREE.Intersection[] = [], local = new THREE.Vector3(), tilt = new THREE.Quaternion(), axis = new THREE.Vector3()
  const soft = spring(0, 3.1, 0.42)
  let lx = 0, ly = 0
  return {
    group,
    /** Where a ray meets the wool, and which way it faces there. */
    pick(ray: THREE.Raycaster, point: THREE.Vector3, normal: THREE.Vector3) {
      hits.length = 0
      ray.intersectObject(skin, false, hits)
      const hit = hits[0]
      if (!hit) return Infinity
      point.copy(hit.point); normal.copy(hit.face!.normal).transformDirection(skin.matrixWorld)
      if (normal.dot(ray.ray.direction) > 0) return Infinity
      return hit.distance
    },
    /** Leans away from what pushes it, gives a centimetre, and comes back. */
    step(dt: number, push: number, at: THREE.Vector3) {
      if (push > 0) {
        local.copy(at).applyMatrix4(rest.back)
        const quick = soft.value < 0.05 ? 90 : 14
        lx = damp(lx, local.x, quick, dt); ly = damp(ly, local.y, quick, dt)
      }
      soft.target = push
      const g = soft.step(dt)
      if (Math.abs(g) < 1e-4 && !push) return
      group.position.copy(rest.p).addScaledVector(rest.out, -0.009 * g)
      const far = Math.hypot(lx, ly)
      group.quaternion.copy(rest.q).multiply(tilt.setFromAxisAngle(axis.set(-ly, lx, 0).divideScalar(far || 1), 0.34 * far * g))
      group.scale.setScalar(1).setZ(1 - 0.06 * smooth(g, 0, 1.5))
    },
  }
}
