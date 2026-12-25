import * as THREE from 'three/webgpu'
import { attribute, color, float, Fn, mix, mx_noise_float, positionGeometry, positionLocal, positionPrevious, sin, smoothstep, vec3, instanceIndex, hash } from './tsl.ts'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { BladeMaterial, type Wind } from './grass.ts'
import { ground } from './plan.ts'

type N = any
type Rand = ReturnType<typeof random>

function trunk(points: THREE.Vector3[], r0: number, r1: number, sides = 8) {
  const curve = new THREE.CatmullRomCurve3(points)
  const g = new THREE.TubeGeometry(curve, points.length * 4, 1, sides, false)
  const p = g.attributes.position
  const rings = points.length * 4 + 1
  const c = new THREE.Vector3(), v = new THREE.Vector3()
  for (let i = 0; i < rings; i++) {
    curve.getPointAt(i / (rings - 1), c)
    const k = r0 + (r1 - r0) * (i / (rings - 1))
    for (let j = 0; j <= sides; j++) { const n = i * (sides + 1) + j; v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k).add(c); p.setXYZ(n, v.x, v.y, v.z) }
  }
  return g
}

/** Palmyra: a straight black trunk with a ball of stiff fans. The skyline of the whole south. */
function palmyra(r: Rand, wood: THREE.Matrix4[], hearts: THREE.Vector3[], fans: number[], at: THREE.Vector3, tall: number) {
  const m = new THREE.Matrix4()
  const lean = new THREE.Vector3(r.range(-0.05, 0.05), 1, r.range(-0.05, 0.05)).normalize()
  m.compose(at, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean), new THREE.Vector3(1, tall, 1))
  wood.push(m.clone())
  const top = at.clone().addScaledVector(lean, tall)
  hearts.push(top.clone())
  const count = r.int(17, 25)
  const d = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + r.range(-0.2, 0.2)
    // Living fans stand up and out; the oldest hang against the trunk.
    const up = 1.05 - (i / count) * 1.95
    d.set(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up))
    const stalk = r.range(1.05, 1.75)
    fans.push(top.x + d.x * stalk * 0.8, top.y + d.y * stalk * 0.8, top.z + d.z * stalk * 0.8, r.range(0.85, 1.2) * (up < -0.5 ? 0.8 : 1), d.x, d.y, d.z, i / count)
  }
}

export function trees(st: Stage, w: Wind) {
  const r = random('trees')
  const { scene } = st

  // --- palmyras: a row on a bund, some alone, two near enough to have bark
  const wood: THREE.Matrix4[] = [], hearts: THREE.Vector3[] = [], fans: number[] = []
  const place = (x: number, z: number, h: number) => palmyra(r, wood, hearts, fans, new THREE.Vector3(x, ground(x, z) - 0.2, z), h)
  place(-29, -47, 13.5); place(-33.5, -50, 11); place(-25.8, -55, 15)
  place(17.5, -64, 14); place(21, -61, 10.5)
  for (let i = 0; i < 30; i++) { const c = r.pick([-186, -150, -141, -96, -88, -52, -14, 6, 44, 52, 90]); const x = c + r.normal() * 5.5; if (Math.abs(x + 21) > 7) place(x, -122 - Math.abs(r.normal()) * 26, r.range(6.5, 17)) }
  for (let i = 0; i < 22; i++) place(r.range(-420, 260), r.range(-330, -190), r.range(9, 16))
  const stem = new THREE.CylinderGeometry(0.17, 0.25, 1, 9, 14).translate(0, 0.5, 0)
  const bark = new THREE.MeshLambertNodeMaterial()
  bark.colorNode = mix(color('#2a231c'), color('#574a3b'), mx_noise_float(positionGeometry.mul(vec3(6, 90, 6))).add(0.4))
  const stems = new THREE.InstancedMesh(stem, bark, wood.length)
  wood.forEach((m, i) => stems.setMatrixAt(i, m))
  stems.castShadow = true
  stems.frustumCulled = false
  scene.add(stems)

  // Under the fans: old leaf bases, dead fronds and nests, a dark lump that the light does not get through.
  const boot = new THREE.IcosahedronGeometry(0.44, 2)
  { const b = boot.attributes.position; for (let i = 0; i < b.count; i++) { const x = b.getX(i), y = b.getY(i), z = b.getZ(i); const k = 0.8 + 0.35 * Math.sin(x * 19 + y * 7) * Math.sin(z * 17 - y * 11); b.setXYZ(i, x * k, y * k * 1.25, z * k) } boot.computeVertexNormals() }
  const boots = new THREE.InstancedMesh(boot, new THREE.MeshLambertNodeMaterial({ color: '#241c14' }), hearts.length)
  const lump = new THREE.Matrix4()
  hearts.forEach((h, i) => boots.setMatrixAt(i, lump.makeTranslation(h.x, h.y - 0.1, h.z)))
  boots.castShadow = true
  boots.frustumCulled = false
  scene.add(boots)

  // One fan: a stalk, a pleated palm of a leaf, and two dozen stiff fingers that part halfway and nod at the tips.
  const fan = new THREE.BufferGeometry()
  {
    const pos: number[] = [], nor: number[] = [], idx: number[] = []
    const n = 23
    const put = (ang: number, rad: number, side: number, z: number) => {
      pos.push(Math.sin(ang) * rad + Math.cos(ang) * side, Math.cos(ang) * rad - Math.sin(ang) * side, z)
      nor.push(Math.sin(ang) * 0.35 + Math.cos(ang) * Math.sign(side) * 0.5, 0.1, 1)
      return pos.length / 3 - 1
    }
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1)
      const a = -2.25 + q * 4.5 + r.range(-0.03, 0.03)
      const len = (1 - 0.22 * Math.pow(Math.abs(q - 0.5) * 2, 2)) * r.range(0.9, 1.05)
      const split = r.range(0.42, 0.54), w = split * 0.098
      const base = put(a, 0.03, 0, 0)
      const l = put(a, split, -w, 0.05), c = put(a, split, 0, -0.02), e = put(a, split, w, 0.05)
      const l2 = put(a, split + (len - split) * 0.55, -0.021, 0.06), e2 = put(a, split + (len - split) * 0.55, 0.021, 0.06)
      const t = put(a, len, 0, r.range(0.1, 0.24))
      idx.push(base, l, c, base, c, e, l, l2, c, c, l2, e2, c, e2, e, l2, t, e2)
    }
    const s0 = pos.length / 3
    for (const [x, y] of [[-0.035, -1.5], [0.035, -1.5], [-0.02, 0.1], [0.02, 0.1]]) { pos.push(x, y, 0); nor.push(0, 0.3, 1) }
    idx.push(s0, s0 + 1, s0 + 2, s0 + 2, s0 + 1, s0 + 3)
    fan.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    fan.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    fan.setIndex(idx)
  }
  const nFans = fans.length / 8
  const leaf = new BladeMaterial({ side: THREE.DoubleSide })
  leaf.colorNode = mix(vec3(0.02, 0.034, 0.011), vec3(0.066, 0.046, 0.022), smoothstep(0.62, 0.95, (attribute as any)('age', 'float'))).mul(hash(instanceIndex).mul(0.5).add(0.7))
  leaf.through = float(0.6)
  leaf.sheen = float(1.4)
  leaf.positionNode = Fn(() => {
    const p: N = positionLocal.toVar()
    const t = st.uTime
    const s = hash(instanceIndex.add(5)).mul(6.28)
    const k = positionGeometry.y.max(0)
    p.addAssign(vec3(sin(t.mul(1.7).add(s)), sin(t.mul(2.3).add(s.mul(2))).mul(0.4), sin(t.mul(1.3).add(s.mul(3)))).mul(k).mul(w.speed.mul(0.05)))
    ;(positionPrevious as N).assign(p)
    return p
  })()
  // Only what stands between the sun and this field can throw a shadow here. The rest is drawn without going into the shadow map.
  const near = (x: number, z: number) => z > -80 && x > -60 && x < 45
  /** The same thing in two halves: those near enough to cast a shadow on the field, and those that are not. */
  const halves = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], own?: { name: string; data: Float32Array }) => {
    for (const casts of [true, false]) {
      const which = list.map((_, i) => i).filter((i) => near(list[i].elements[12], list[i].elements[14]) === casts)
      if (!which.length) continue
      const h = g.clone()
      if (own) h.setAttribute(own.name, new THREE.InstancedBufferAttribute(Float32Array.from(which, (i) => own.data[i]), 1))
      const mesh = new THREE.InstancedMesh(h, m, which.length)
      which.forEach((i, k) => mesh.setMatrixAt(k, list[i]))
      mesh.castShadow = casts
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
  }
  const crowns: THREE.Matrix4[] = []
  {
    const o = new THREE.Object3D(), d = new THREE.Vector3(), q2 = new THREE.Quaternion()
    const age = new Float32Array(nFans)
    for (let i = 0; i < nFans; i++) {
      const b = i * 8
      o.position.set(fans[b], fans[b + 1], fans[b + 2])
      d.set(fans[b + 4], fans[b + 5], fans[b + 6])
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d).multiply(q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28))
      o.scale.setScalar(fans[b + 3])
      o.updateMatrix()
      crowns.push(o.matrix.clone())
      age[i] = fans[b + 7]
    }
    halves(fan, leaf, crowns, { name: 'age', data: age })
  }

  // --- broad trees: neem and rain tree, crowns built from leafy sprays hung on real branches
  const sprays: number[] = []
  const branches: THREE.BufferGeometry[] = []
  const broad = (x: number, z: number, h: number, wide: number, many: number) => {
    const base = new THREE.Vector3(x, ground(x, z) - 0.2, z)
    const fork = base.clone().add(new THREE.Vector3(r.range(-0.3, 0.3), h * 0.3, r.range(-0.3, 0.3)))
    branches.push(trunk([base, base.clone().lerp(fork, 0.5).add(new THREE.Vector3(r.range(-0.2, 0.2), 0, 0)), fork], h * 0.045, h * 0.032, 7))
    const arms = r.int(5, 7)
    for (let a = 0; a < arms; a++) {
      const t = (a / arms) * 6.28 + r.range(-0.4, 0.4)
      const reach = wide * r.range(0.5, 0.95), high = h * r.range(0.55, 0.92)
      const tip = base.clone().add(new THREE.Vector3(Math.cos(t) * reach, high, Math.sin(t) * reach))
      const knee = fork.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, h * 0.06, 0))
      branches.push(trunk([fork, knee, tip], h * 0.022, h * 0.006, 5))
      for (let b = 0; b < 4; b++) {
        const c = fork.clone().lerp(tip, 0.55 + b * 0.16).add(new THREE.Vector3(r.normal() * wide * 0.13, r.normal() * h * 0.05, r.normal() * wide * 0.13))
        const rad = wide * r.range(0.2, 0.34)
        for (let i = 0; i < many; i++) {
          // On the shell of each clump, so the sun can get between them.
          const v = new THREE.Vector3(r.normal(), r.normal() * 0.62, r.normal()).normalize().multiplyScalar(rad * Math.pow(r(), 0.33))
          sprays.push(c.x + v.x, c.y + v.y, c.z + v.z, r.range(0.5, 0.95) * (h / 9), v.x / rad, v.y / rad + 0.35, v.z / rad, r())
        }
      }
    }
  }
  broad(-47, -58, 9.5, 6.2, 34); broad(31, -72, 11, 7.5, 34); broad(-9.5, -96, 8, 5.4, 30); broad(-74, -84, 11, 7, 30)
  for (let i = 0; i < 15; i++) broad(r.range(-260, 170), r.range(-260, -140), r.range(7, 12), r.range(5, 8), 13)
  const nLeaf = sprays.length / 8
  const spray = new THREE.BufferGeometry()
  {
    // A twig of nine leaves. Real gaps, no alpha.
    const pos: number[] = [], nor: number[] = [], idx: number[] = []
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = 0.12 + (i / 9) * 0.42
      const cx = Math.cos(a) * d, cy = Math.sin(a) * d, cz = Math.sin(i * 5.1) * 0.12
      const t = a + 0.6, l = 0.17, h = 0.062
      const b = pos.length / 3
      pos.push(cx - Math.cos(t) * l, cy - Math.sin(t) * l, cz, cx - Math.sin(t) * h, cy + Math.cos(t) * h, cz + 0.03, cx + Math.cos(t) * l, cy + Math.sin(t) * l, cz, cx + Math.sin(t) * h, cy - Math.cos(t) * h, cz + 0.03)
      for (let q = 0; q < 4; q++) nor.push(0, 0, 1)
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    spray.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    spray.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    spray.setIndex(idx)
  }
  const foliage = new BladeMaterial({ side: THREE.DoubleSide })
  foliage.colorNode = mix(vec3(0.03, 0.045, 0.01), vec3(0.085, 0.1, 0.02), hash(instanceIndex))
  foliage.through = float(0.5)
  foliage.sheen = float(0.8)
  foliage.positionNode = Fn(() => {
    const p: N = positionLocal.toVar()
    const s = hash(instanceIndex.add(5)).mul(6.28)
    p.addAssign(vec3(sin(st.uTime.mul(1.9).add(s)), sin(st.uTime.mul(2.7).add(s)), 0).mul(0.035).mul(w.speed))
    ;(positionPrevious as N).assign(p)
    return p
  })()
  const crownsB: THREE.Matrix4[] = []
  const o = new THREE.Object3D(), d = new THREE.Vector3()
  for (let i = 0; i < nLeaf; i++) {
    const b = i * 8
    o.position.set(sprays[b], sprays[b + 1], sprays[b + 2])
    d.set(sprays[b + 4] + r.normal() * 0.6, sprays[b + 5] + r.normal() * 0.5, sprays[b + 6] + r.normal() * 0.6).normalize()
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)
    o.scale.setScalar(sprays[b + 3] * 1.5)
    o.updateMatrix()
    crownsB.push(o.matrix.clone())
  }
  halves(spray, foliage, crownsB)
  const woodMat = new THREE.MeshLambertNodeMaterial({ color: '#33291f' })
  for (const g of branches) { const m = new THREE.Mesh(g, woodMat); m.castShadow = true; scene.add(m) }

}
