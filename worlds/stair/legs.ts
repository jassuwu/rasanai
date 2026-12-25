// Pyjama legs and grey socks. The same ones on every staircase: you never really left the house.
import * as THREE from 'three/webgpu'
import { float, mix, mx_noise_float, normalMap, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { maps } from '@core/assets'
import type { Body } from './body.ts'

const THIGH = 0.45
const SHIN = 0.425
const ANKLE = 0.072
const KNEE = -THIGH
const LOW = -(THIGH + SHIN)
const SOLE = LOW - ANKLE
const BALL = 0.115
/** Stripes across one unit of uv. */
const STRIPES = 40

function skin(pos: number[], uvs: number[], idx: number[], weigh: (x: number, y: number, z: number) => [number, number, number]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const n = pos.length / 3
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const [a, b, k] = weigh(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
    si[i * 4] = a; si[i * 4 + 1] = b; sw[i * 4] = 1 - k; sw[i * 4 + 1] = k
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  return g
}
const S = THREE.MathUtils.smoothstep

function trousers(seed: number) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const rings = 76, seg = 40
  const hem = LOW + 0.012
  const row = seg + 1
  const top = 0.07
  const wave = (a: number, y: number) => {
    // cloth hangs from the knee and piles up on the foot
    const knee = Math.exp(-(((y - KNEE) / 0.1) ** 2))
    const pile = S(-y, -hem - 0.2, -hem) * 1
    const s = Math.sin
    return knee * 0.006 * s(y * 95 + s(a * 2 + seed) * 1.6) * (0.5 + 0.5 * s(a + seed)) +
      pile * (0.0075 * s(y * 120 + s(a + seed) * 1.9 + s(a * 2 - seed) * 0.8) + 0.004 * s(y * 210 + a * 2)) +
      0.004 * s(a * 3 + y * 9 + seed * 2) + 0.0028 * s(a * 5 - y * 17 + seed)
  }
  for (let j = -5; j <= rings + 3; j++) {
    const cap = Math.max(0, -j) / 5
    const inside = Math.max(0, j - rings)
    const k = Math.max(0, Math.min(j, rings)) / rings
    const y = top + Math.sin(cap * Math.PI / 2) * 0.05 + (hem - top) * k + (inside ? [0, -0.002, 0.004, 0.04][inside] : 0)
    let rx = THREE.MathUtils.lerp(0.098, 0.079, S(k, 0, 0.5)), rz = THREE.MathUtils.lerp(0.105, 0.08, S(k, 0, 0.5))
    rx = THREE.MathUtils.lerp(rx, 0.072, S(k, 0.5, 0.8)); rz = THREE.MathUtils.lerp(rz, 0.079, S(k, 0.5, 0.8))
    rx += 0.004 * S(k, 0.85, 1); rz += 0.009 * S(k, 0.85, 1)
    const thin = [0, 0.0014, 0.004, 0.006][inside]
    const lid = Math.cos(cap * Math.PI / 2)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2
      const w = wave(a, Math.max(hem, y))
      const x = Math.cos(a) * (rx + w - thin) * lid, z = Math.sin(a) * (rz + w - thin) * lid + 0.006 * S(k, 0.6, 1)
      // the back of the hem touches the heel, the front rides up on the instep
      const drop = S(k, 0.8, 1) * Math.sin(a) * -0.016
      pos.push(x, y + drop, z); uvs.push((i / seg) * 0.5, k * 1.0)
      if (j > -5 && i) { const p = (j + 5) * row + i; idx.push(p - row - 1, p - row, p - 1, p - 1, p - row, p) }
    }
  }
  return skin(pos, uvs, idx, (_x, y) => (y > -0.7 ? [0, 1, S(-y, THIGH - 0.075, THIGH + 0.075)] : [1, 2, S(-y, THIGH + SHIN - 0.1, THIGH + SHIN + 0.04) * 0.55]))
}

function sock() {
  // centre y, centre z, tilt from level, half width, half depth
  const R: [number, number, number, number, number][] = [
    [LOW + 0.2, 0.004, 0, 0.046, 0.052], [LOW + 0.13, 0.002, 0, 0.042, 0.047], [LOW + 0.07, 0, 0.05, 0.038, 0.045], [LOW + 0.03, 0.001, 0.2, 0.0375, 0.048], [LOW + 0.002, 0.003, 0.48, 0.039, 0.055],
    [LOW - 0.018, -0.006, 0.8, 0.0395, 0.0575], [LOW - 0.026, -0.026, 1.08, 0.0395, 0.05], [LOW - 0.03, -0.05, 1.28, 0.0405, 0.042], [LOW - 0.036, -0.078, 1.42, 0.0435, 0.0355],
    [LOW - 0.042, -0.105, 1.5, 0.0475, 0.03], [LOW - 0.0455, -0.132, 1.54, 0.0495, 0.0262], [LOW - 0.048, -0.155, 1.56, 0.0475, 0.0235], [LOW - 0.05, -0.174, 1.57, 0.042, 0.0208], [LOW - 0.0515, -0.189, 1.57, 0.032, 0.0165], [LOW - 0.053, -0.198, 1.57, 0.017, 0.009], [LOW - 0.053, -0.2, 1.57, 0.001, 0.001],
  ]
  const curve = [0, 1, 2, 3, 4].map((k) => new THREE.CatmullRomCurve3(R.map((r, i) => new THREE.Vector3(i, r[k], 0)), false, 'catmullrom', 0.4))
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const rings = 60, seg = 34, row = seg + 1
  const P = new THREE.Vector3()
  let run = 0, ly = 0, lz = 0
  for (let j = 0; j <= rings; j++) {
    const v = curve.map((c) => c.getPoint(j / rings, P).y)
    if (j) run += Math.hypot(v[0] - ly, v[1] - lz)
    ly = v[0]; lz = v[1]
    const nx = Math.cos(v[2]), ny = Math.sin(v[2])
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2
      const c = Math.cos(a), s = Math.sin(a)
      const sq = 1 / Math.pow(Math.abs(c) ** 2.5 + Math.abs(s) ** 2.5, 1 / 2.5)
      const x = c * sq * v[3] - (j / rings > 0.6 ? 0.004 * S(j / rings, 0.6, 1) : 0)
      const d = s * sq * v[4]
      const y = Math.max(SOLE + 0.001, v[0] - d * ny)
      pos.push(x, y, v[1] + d * nx); uvs.push((i / seg) * 0.27, run)
      if (j && i) { const p = j * row + i; idx.push(p - row - 1, p - row, p - 1, p - 1, p - row, p) }
    }
  }
  return skin(pos, uvs, idx, (_x, y, z) => (z < -0.09 ? [2, 3, S(-z, 0.1, 0.15)] : [1, 2, S(-y, THIGH + SHIN - 0.05, THIGH + SHIN + 0.01)]))
}

export async function legs(b: Body, place: THREE.Object3D) {
  const [cotton, knit] = await Promise.all([maps('cotton_jersey'), maps('knitted_fleece')])
  // One shader for everything you wear, so every number that tells socks from pyjamas is a uniform.
  const fabric = (m: typeof cotton, o: { light: number[]; dark: number[]; weave: number; gain: number; normal: number }) => {
    const c = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, side: THREE.DoubleSide })
    const colour = (k: number[]) => uniform(new THREE.Color(...(k as [number, number, number]))) as any
    const u: any = uv(), weave = u.mul(uniform(o.weave))
    // a broad stripe and a pin stripe, and thread that was never spun quite even
    const lane = sin(u.x.mul(Math.PI * 2 * STRIPES)), stripe = smoothstep(0.06, 0.2, lane).add(smoothstep(-0.965, -0.985, lane).mul(0.7))
    const slub = mx_noise_float(u.mul(vec2(620, 34))).add(mx_noise_float(u.mul(vec2(30, 560)).add(7)))
    c.colorNode = mix(colour(o.light), colour(o.dark), stripe).mul(texture(m.map, weave).g.mul(uniform(o.gain)).add(0.35)).mul(slub.mul(0.13).add(0.95))
    c.roughnessNode = float(0.95)
    c.normalNode = normalMap(texture(m.normalMap, weave).xyz, uniform(new THREE.Vector2(o.normal, o.normal)) as any)
    c.sheenNode = vec3(0.045, 0.05, 0.06)
    ;(c as any).sheenRoughnessNode = float(0.5)
    return c
  }
  const pj = fabric(cotton, { light: [0.255, 0.24, 0.215], dark: [0.092, 0.096, 0.115], weave: 6, gain: 1, normal: 1.4 })
  const wool = fabric(knit, { light: [0.34, 0.335, 0.33], dark: [0.34, 0.335, 0.33], weave: 7, gain: 3, normal: 1.6 })

  const inverse = [0, KNEE, LOW, LOW - 0.045].map((y, i) => new THREE.Matrix4().makeTranslation(0, -y, i === 3 ? 0.13 : 0))
  const make = (side: -1 | 1) => {
    const bones = [0, 1, 2, 3].map(() => new THREE.Bone())
    const skeleton = new THREE.Skeleton(bones, inverse)
    const g = new THREE.Group()
    const meshes = [new THREE.SkinnedMesh(trousers(side * 1.7), pj), new THREE.SkinnedMesh(sock(), wool)]
    if (side < 0) meshes[1].geometry.scale(-1, 1, 1), flip(meshes[1].geometry)
    for (const m of meshes) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(skeleton, new THREE.Matrix4()); g.add(m) }
    for (const x of bones) { x.matrixAutoUpdate = false; g.add(x) }
    place.add(g)
    return { bones, sway: new THREE.Vector3(), knee: new THREE.Vector3() }
  }
  const pair = [make(-1), make(1)]

  // One sleeve, for the arm that goes to the rail.
  const FORE = 0.27, UPPER = 0.31
  const cuff = (() => {
    const pos: number[] = [], uvs: number[] = [], idx: number[] = []
    const rings = 190, seg = 72, row = seg + 1
    // Folds: how far past the elbow, where round the arm, how far they slant, how wide, how deep. The crook of the
    // arm is up and to the left, so that is where the cloth is squeezed, and from there it is dragged both ways.
    const folds = [
      [-0.058, 2.5, 0.01, 0.0085, 0.0042, 1], [-0.034, 2.7, -0.008, 0.0075, 0.0058, 1.15], [-0.013, 2.55, 0.006, 0.007, 0.0066, 1.2], [0.008, 2.75, -0.007, 0.0068, 0.0064, 1.2], [0.029, 2.45, 0.009, 0.0078, 0.0056, 1.1], [0.054, 2.65, 0.014, 0.009, 0.004, 1],
      [0.084, 1.7, 0.034, 0.011, 0.0034, 1.3], [0.118, 3.1, -0.03, 0.012, 0.0032, 1.2], [0.15, 1.2, 0.026, 0.01, 0.0026, 1.1], [0.185, 2.4, -0.024, 0.0095, 0.0028, 1.3], [0.212, 0.7, 0.012, 0.007, 0.0022, 1.4], [0.224, 3.3, -0.01, 0.0065, 0.0022, 1.3],
      [-0.09, 1.9, -0.036, 0.012, 0.0036, 1.2], [-0.13, 3.2, 0.04, 0.014, 0.0036, 1.2], [-0.175, 1.3, -0.03, 0.014, 0.0032, 1.3], [-0.225, 2.5, 0.03, 0.013, 0.003, 1.3], [0.05, 5.2, 0.05, 0.014, 0.003, 1.2], [-0.05, 5.4, -0.05, 0.014, 0.003, 1.2],
    ]
    const pull = (a: number, past: number) => {
      let w = 0
      for (const [at, round, slant, wide, deep, reach] of folds) {
        const d = Math.atan2(Math.sin(a - round), Math.cos(a - round))
        const t = (past - at - slant * d) / wide
        // a round back, and a tight valley behind it
        if (Math.abs(t) < 4) w += deep * Math.exp(-((d / reach) ** 2)) * (Math.exp(-t * t) - 0.8 * Math.exp(-(((t - 1.35) / 0.7) ** 2)))
      }
      return w
    }
    // one ring twice at the armhole: that is a seam, and past it the stripes are those of the jacket
    for (let j = -5; j <= rings + 2; j++) for (let i = 0; i <= seg; i++) {
      const inside = Math.max(0, j - rings), k = Math.max(0, Math.min(j, rings)) / rings
      // the shoulder is closed: at a turn you can see it
      const cap = j < 0 ? (-1 - j) / 4 : 0
      // from the shoulder (0) to the cuff, laid along -z
      const z = -(k * (UPPER + FORE - 0.012)) + (inside ? [0, 0.004, 0.05][inside] : 0) + Math.sin(cap * Math.PI / 2) * 0.06
      const a = (i / seg) * Math.PI * 2
      const rad = THREE.MathUtils.lerp(0.066, 0.049, S(k, 0, 0.9)) + (k > 0.93 ? 0.002 : 0) - [0, 0.0015, 0.007][inside] - 0.0655 * (1 - Math.cos(cap * Math.PI / 2))
      // it hangs from the top of the arm, and is gathered into the cuff
      const slack = 0.006 * Math.max(0, -Math.sin(a)) * S(k, 0.05, 0.3) * (1 - S(k, 0.8, 0.92))
      const w = (pull(a, -z - UPPER) + 0.0035 * Math.sin(a * 3 + z * 14) + 0.0012 * Math.sin(a * 7 - z * 30) + slack) * S(-z, 0, 0.03) * (1 - S(k, 0.9, 0.93)) + 0.0014 * Math.sin(a * 16 + Math.sin(a * 3) * 2) * S(k, 0.84, 0.915) * (1 - S(k, 0.918, 0.93))
      const x = Math.cos(a) * (rad + w)
      pos.push(x, Math.sin(a) * (rad + w) - 0.004 * S(k, 0.4, 1), z); uvs.push(j < 0 ? x * 0.86 : (i / seg) * 0.35, j < 0 ? z : k * 0.56)
      if (j > -5 && j !== 0 && i) { const p = (j + 5) * row + i; idx.push(p - row - 1, p - 1, p - row, p - 1, p, p - row) }
    }
    return skin(pos, uvs, idx, (_x, _y, z) => [0, 1, S(-z, UPPER - 0.06, UPPER + 0.06)])
  })()
  const armBones = [new THREE.Bone(), new THREE.Bone()]
  const sleeve = new THREE.SkinnedMesh(cuff, pj)
  sleeve.castShadow = sleeve.receiveShadow = true
  sleeve.frustumCulled = false
  sleeve.bind(new THREE.Skeleton([0, 1, 1, 1].map((i) => armBones[i]), [0, UPPER, UPPER, UPPER].map((z) => new THREE.Matrix4().makeTranslation(0, 0, z))), new THREE.Matrix4())
  place.add(sleeve)
  for (const x of armBones) { x.matrixAutoUpdate = false; place.add(x) }
  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3()

  // The jacket: what you see of yourself when a landing throws your chin down.
  const jacket = new THREE.SkinnedMesh((() => {
    const pos: number[] = [], uvs: number[] = [], idx: number[] = []
    const rings = 34, seg = 56, row = seg + 1
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const k = j / rings, a = (i / seg) * Math.PI * 2
      const lid = Math.sqrt(Math.max(0, 1 - S(k, 0.9, 1) ** 2)), q = (Math.abs(Math.cos(a)) ** 2.8 + Math.abs(Math.sin(a)) ** 2.8) ** (-1 / 2.8), c = Math.cos(a) * q, s = Math.sin(a) * q
      const rx = (0.178 - 0.018 * S(k, 0, 0.35) + 0.014 * S(k, 0.4, 0.75)) * lid, rz = (0.118 - 0.012 * S(k, 0, 0.4) - 0.012 * S(k, 0.5, 0.8)) * lid
      const w = (0.006 * Math.sin(a * 7 + Math.sin(k * 5) * 2) * (1 - S(k, 0.1, 0.6)) + 0.004 * Math.sin(k * 34 + Math.sin(a * 2) * 2) * (1 - k)) * lid
      // cut from one straight length, so the stripes hang straight wherever the body curves
      const x = c * (rx + w)
      pos.push(x, -0.085 + k * 0.6 + 0.012 * c * c * (1 - k), s * (rz + w)); uvs.push(x * 0.86, k * 0.6)
      if (j && i) { const p = j * row + i; idx.push(p - row - 1, p - 1, p - row, p - 1, p, p - row) }
    }
    // the front edge in the dark stripe of the same cloth, the buttons in the light one
    const dark = 0.25 / STRIPES, light = 0.62 / STRIPES
    const flat = (x: number, y: number, z: number, u: number, v: number) => { pos.push(x, y, z); uvs.push(u, v); return pos.length / 3 - 1 }
    const front = (k: number) => -(0.118 - 0.012 * S(k, 0, 0.4) - 0.012 * S(k, 0.5, 0.8)) - 0.0065
    for (let j = 0; j < 14; j++) {
      const k0 = (j / 14) * 0.8, k1 = ((j + 1) / 14) * 0.8, y0 = -0.085 + k0 * 0.6, y1 = -0.085 + k1 * 0.6
      const a = flat(-0.016, y0, front(k0), dark, k0), b2 = flat(0.016, y0, front(k0), dark, k0), c = flat(-0.016, y1, front(k1), dark, k1), d = flat(0.016, y1, front(k1), dark, k1)
      idx.push(a, b2, c, b2, d, c)
    }
    for (const k of [0.1, 0.3, 0.5, 0.7]) {
      const y = -0.085 + k * 0.6, z = front(k) - 0.003, mid = flat(0, y, z - 0.001, light, 0.5), rim: number[] = []
      for (let i = 0; i <= 12; i++) rim.push(flat(Math.cos((i / 12) * Math.PI * 2) * 0.0068, y + Math.sin((i / 12) * Math.PI * 2) * 0.0068, z, light, 0.5))
      for (let i = 0; i < 12; i++) idx.push(mid, rim[i], rim[i + 1])
    }
    return skin(pos, uvs, idx, () => [0, 0, 0])
  })(), pj)
  // it has nothing to bend, but skinned like the rest it can share their shader
  const spine = new THREE.Bone()
  jacket.add(spine)
  jacket.bind(new THREE.Skeleton([spine, spine, spine, spine], [0, 1, 2, 3].map(() => new THREE.Matrix4())), new THREE.Matrix4())
  jacket.receiveShadow = true
  jacket.frustumCulled = false
  jacket.rotation.order = 'YXZ'
  place.add(jacket)

  // The rest of you is only a shadow.
  const ghost = new THREE.MeshBasicNodeMaterial()
  ghost.colorWrite = false
  ghost.depthWrite = false
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.36, 6, 16), ghost)
  torso.scale.z = 0.72
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), ghost)
  skull.scale.set(0.88, 1.18, 1)
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.48, 4, 10), ghost)
  const girdle = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.27, 5, 12).rotateZ(Math.PI / 2), ghost)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.16, 12), ghost)
  for (const m of [torso, skull, arm, girdle, neck]) { m.castShadow = true; m.frustumCulled = false; place.add(m) }

  const hip = new THREE.Vector3(), foot = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const dir = new THREE.Vector3(), pole = new THREE.Vector3(), knee = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3()
  const f2 = new THREE.Vector3(), lift = new THREE.Vector3()
  const frame = (bone: THREE.Bone, at: THREE.Vector3, down: THREE.Vector3, forward: THREE.Vector3) => {
    Y.copy(down).negate().normalize()
    Z.copy(forward).negate().addScaledVector(Y, forward.dot(Y)).normalize()
    X.crossVectors(Y, Z)
    bone.matrix.makeBasis(X, Y, Z).setPosition(at)
  }
  const along = (bone: THREE.Bone, at: THREE.Vector3, to: THREE.Vector3, long: number) => {
    Z.copy(at).sub(to).normalize()
    Y.copy(up).addScaledVector(Z, -Z.y).normalize()
    X.crossVectors(Y, Z)
    bone.matrix.makeBasis(X, Y, Z.multiplyScalar(long)).setPosition(at)
    bone.matrixWorldNeedsUpdate = true
  }
  return {
    pair, elbow, sleeve,
    /** The arm between a shoulder and a wrist. Leaves the elbow where the hand should look for it. */
    reach(heading: THREE.Vector3, hand: THREE.Object3D) {
      ahead.copy(heading)
      right.crossVectors(ahead, up).normalize()
      shoulder.set(b.head.x, b.head.y - 0.235, b.head.z).addScaledVector(right, 0.2).addScaledVector(ahead, -0.05)
      hand.getWorldPosition(wrist)
      knee.copy(wrist).sub(shoulder)
      // a long reach starts in the shoulder blade
      const over = Math.min(0.09, Math.max(0, knee.length() - (UPPER + FORE) * 0.95))
      shoulder.addScaledVector(knee.normalize(), over)
      knee.copy(wrist).sub(shoulder)
      const gap = knee.length()
      const stretch = Math.max(1, gap / (UPPER + FORE - 0.012))
      const u = UPPER * stretch, f = FORE * stretch
      knee.normalize()
      const a = Math.acos(THREE.MathUtils.clamp((u * u + gap * gap - f * f) / (2 * u * gap), -1, 1))
      pole.copy(right).multiplyScalar(0.55).addScaledVector(ahead, -0.75).addScaledVector(up, -0.35)
      pole.addScaledVector(knee, -pole.dot(knee)).normalize()
      elbow.copy(shoulder).addScaledVector(knee, Math.cos(a) * u).addScaledVector(pole, Math.sin(a) * u)
      along(armBones[0], shoulder, elbow, stretch)
      along(armBones[1], elbow, wrist, stretch)
    },
    update(heading: THREE.Vector3) {
      ahead.copy(heading)
      right.crossVectors(ahead, up).normalize()
      for (let i = 0; i < 2; i++) {
        const F = b.feet[i]
        const L = pair[i]
        const s = i === 0 ? -1 : 1
        hip.set(b.hip.x, b.hip.y, b.hip.z).addScaledVector(right, s * 0.088).addScaledVector(ahead, -0.02)
        f2.set(-Math.sin(F.yaw), 0, -Math.cos(F.yaw))
        // toes turn out a little, as toes do
        f2.addScaledVector(right, s * 0.12).normalize()
        const cp = Math.cos(F.pitch), sp = Math.sin(F.pitch)
        dir.copy(f2).multiplyScalar(cp).addScaledVector(up, sp)
        lift.copy(up).multiplyScalar(cp).addScaledVector(f2, -sp)
        // the foot turns about its ball going down and about its heel coming in
        const pivot = F.pitch < 0 ? BALL : -0.04
        foot.set(F.x, F.y, F.z).addScaledVector(f2, 0.05).addScaledVector(f2, pivot - BALL).addScaledVector(dir, -pivot).addScaledVector(lift, ANKLE)
        // out of reach: the leg cannot be longer than it is
        knee.copy(foot).sub(hip)
        const most = THIGH + SHIN - 0.004
        const d = Math.min(most, knee.length())
        knee.normalize()
        if (d >= most) foot.copy(hip).addScaledVector(knee, most)
        const a = Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1))
        pole.copy(ahead).lerp(f2, 0.5).addScaledVector(right, s * 0.1)
        pole.addScaledVector(knee, -pole.dot(knee)).normalize()
        const dn = knee.clone()
        L.knee.copy(hip).addScaledVector(dn, Math.cos(a) * THIGH).addScaledVector(pole, Math.sin(a) * THIGH)
        frame(L.bones[0], hip, dn.copy(L.knee).sub(hip), pole)
        frame(L.bones[1], L.knee, dn.copy(foot).sub(L.knee), pole)
        L.bones[2].matrix.makeBasis(X.crossVectors(lift, Z.copy(dir).negate()), lift, Z).setPosition(foot)
        // toes stay flat on the tread while the heel is up
        const bend = F.on ? -F.pitch : F.pitch * -0.35
        const ct = Math.cos(F.pitch + bend), st = Math.sin(F.pitch + bend)
        dn.copy(foot).addScaledVector(dir, 0.13).addScaledVector(lift, -0.045)
        Z.copy(f2).multiplyScalar(ct).addScaledVector(up, st)
        Y.copy(up).multiplyScalar(ct).addScaledVector(f2, -st)
        L.bones[3].matrix.makeBasis(X.crossVectors(Y, Z.negate()), Y, Z).setPosition(dn)
        for (const x of L.bones) x.matrixWorldNeedsUpdate = true
      }
      torso.position.set(b.hip.x, b.hip.y + 0.3, b.hip.z).addScaledVector(ahead, b.lean * 0.3)
      torso.rotation.y = b.yaw
      jacket.position.set(b.hip.x, b.hip.y, b.hip.z).addScaledVector(ahead, -0.05)
      jacket.rotation.set(-b.lean, b.yaw, 0)
      skull.position.set(b.head.x, b.head.y + 0.08, b.head.z)
      girdle.position.set(b.head.x, b.head.y - 0.2, b.head.z).addScaledVector(ahead, -0.02)
      girdle.rotation.y = b.yaw
      neck.position.set(b.head.x, b.head.y - 0.08, b.head.z)
      arm.position.copy(torso.position).addScaledVector(right, -0.21).y -= 0.03
      arm.rotation.set(0, b.yaw, -0.06)
    },
  }
}

function flip(g: THREE.BufferGeometry) {
  const i = g.index!
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a) }
  g.computeVertexNormals()
}
export type Legs = Awaited<ReturnType<typeof legs>>
