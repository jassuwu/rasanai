import * as THREE from 'three/webgpu'
import { clamp, damp, lerp, random, smooth, wander } from '@core/feel'
import type { Stage } from '@core/stage'
import { NOMIRROR } from './mirror'
import { U } from './mood'
import { P } from './place'
import { sculpt, type Limb } from './sculpt'
import { attribute, cameraPosition, dot, float, floor, Fn, hash, max, mix, mx_noise_float, normalize, normalWorldGeometry, positionWorld, sin, smoothstep, step, uniform, vec3 } from './tsl'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const mirror = (f: (s: number, o: number) => Limb[]) => [...f(1, 0), ...f(-1, 1)]

// --- where every joint is when it stands. Bones: trunk 0-3, head 4, tail 5-9, then six legs' worth of three
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, TAIL = 5, FRONT = 10, HIND = 16, EAR = 22, BONES = 24
const SEGMENT = 0.05
const JOINT: number[][] = [[0, 0.222, -0.115], [0, 0.236, -0.045], [0, 0.236, 0.045], [0, 0.246, 0.115], [0, 0.292, 0.158]]
for (let i = 0; i < 5; i++) JOINT.push([0, 0.238 - i * SEGMENT * 0.3, -0.155 - i * SEGMENT * 0.954])
const SHOULDER = [0.036, 0.205, 0.088], ELBOW = [0.041, 0.135, 0.07], WRIST = [0.036, 0.035, 0.087], FINGER = [0.036, 0.013, 0.114]
const HIP = [0.04, 0.2, -0.112], KNEE = [0.05, 0.122, -0.066], HOCK = [0.044, 0.056, -0.142], TOE = [0.043, 0.013, -0.104]
const side = (p: number[], s: number) => [p[0] * s, p[1], p[2]]
for (const s of [1, -1]) JOINT.push(side(SHOULDER, s), side(ELBOW, s), side(WRIST, s))
for (const s of [1, -1]) JOINT.push(side(HIP, s), side(KNEE, s), side(HOCK, s))
for (const s of [1, -1]) JOINT.push([s * 0.026, 0.336, 0.16])

const BODY: Limb[] = [
  { bone: HIPS, a: [0, 0.212, -0.125], b: [0, 0.216, -0.06], ra: 0.05, rb: 0.052, melt: 0.04 },
  { bone: SPINE, a: [0, 0.21, -0.045], b: [0, 0.207, 0.03], ra: 0.054, rb: 0.056, melt: 0.04 },
  { bone: CHEST, a: [0, 0.208, 0.045], b: [0, 0.217, 0.105], ra: 0.056, rb: 0.046, melt: 0.04 },
  { bone: NECK, a: [0, 0.236, 0.108], b: [0, 0.283, 0.148], ra: 0.041, rb: 0.035, melt: 0.035 },
  ...[0, 1, 2, 3, 4].map((i): Limb => ({ bone: TAIL + i, a: JOINT[TAIL + i], b: [0, JOINT[TAIL + i][1] - SEGMENT * 0.3, JOINT[TAIL + i][2] - SEGMENT * 0.954], ra: 0.0135 - i * 0.0008, rb: 0.0127 - i * 0.0008, melt: 0.012 })),
  ...mirror((s, o) => [
    { bone: FRONT + o * 3, a: [s * 0.032, 0.21, 0.085], b: side(ELBOW, s), ra: 0.032, rb: 0.0185, melt: 0.026 },
    { bone: FRONT + o * 3 + 1, a: side(ELBOW, s), b: side(WRIST, s), ra: 0.0185, rb: 0.0125, melt: 0.012 },
    { bone: FRONT + o * 3 + 2, a: [s * 0.036, 0.02, 0.09], b: [s * 0.036, 0.0135, 0.111], ra: 0.0132, rb: 0.0148, melt: 0.01 },
    { bone: HIND + o * 3, a: [s * 0.034, 0.198, -0.112], b: side(KNEE, s), ra: 0.05, rb: 0.026, melt: 0.03 },
    { bone: HIND + o * 3 + 1, a: side(KNEE, s), b: side(HOCK, s), ra: 0.024, rb: 0.0125, melt: 0.014 },
    { bone: HIND + o * 3 + 2, a: side(HOCK, s), b: side(TOE, s), ra: 0.0118, rb: 0.0148, melt: 0.01 },
  ]),
]
const face = (x: number, y: number, z: number) => [x, 0.292 + y, 0.158 + z]
const SKULL: Limb[] = [
  { bone: HEAD, a: face(0, 0.017, 0.004), b: face(0, 0.016, 0.02), ra: 0.0385, rb: 0.0365, melt: 0.016 },
  { bone: HEAD, a: face(0, -0.012, -0.012), b: face(0, -0.004, 0), ra: 0.032, rb: 0.032, melt: 0.02 },
  { bone: HEAD, a: face(0, 0.012, 0.036), b: face(0, 0.004, 0.056), ra: 0.0135, rb: 0.0082, melt: 0.014 },
  { bone: HEAD, a: face(0, -0.013, 0.036), b: face(0, -0.0135, 0.046), ra: 0.0125, rb: 0.009, melt: 0.01 },
  ...mirror((s, o) => [
    { bone: HEAD, a: face(s * 0.0205, 0.001, 0.012), b: face(s * 0.018, -0.002, 0.024), ra: 0.0215, rb: 0.0185, melt: 0.018 },
    { bone: HEAD, a: face(s * 0.0075, -0.0045, 0.046), b: face(s * 0.0085, -0.0055, 0.052), ra: 0.0105, rb: 0.0098, melt: 0.008 },
    { bone: EAR + o, a: face(s * 0.0235, 0.041, 0.002), b: face(s * 0.036, 0.084, -0.001), ra: 0.0225, rb: 0.0064, melt: 0.01, flat: 2.4 },
  ]),
]
const EYE = [0.0182, 0.0195, 0.0432], EYE_R = 0.0108

const SHELLS = 11

/**
 * A cat, about as tall as your knee. Sculpted once out of limbs, dressed in eleven thin layers of hair, and moved by
 * where its paws ought to be. It belongs to nobody on this street and knows which chair stays dry.
 */
export function cat(st: Stage) {
  const root = new THREE.Group()
  root.rotation.order = 'YXZ'
  const lids = uniform(0), pupil = uniform(0.5)

  // --- fur
  const position: number[] = [], normal: number[] = [], from: number[] = [], tone: number[] = [], who: number[] = [], how: number[] = [], index: number[] = []
  const cut: number[] = []
  {
    const parts = [sculpt(BODY, 0.0082, BONES), sculpt(SKULL, 0.0042, BONES)]
    for (let shell = 0; shell < SHELLS; shell++) for (const [which, m] of parts.entries()) {
      if (!which) cut.push(index.length)
      const first = position.length / 3, h = shell / (SHELLS - 1)
      for (let i = 0; i < m.pos.length / 3; i++) {
        const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], nx = m.nor[i * 3], ny = m.nor[i * 3 + 1], nz = m.nor[i * 3 + 2]
        const leg = smooth(y, 0.15, 0.09), tail = smooth(z, -0.165, -0.19), up = which ? smooth(y, 0.33, 0.35) : 0, front = which ? smooth(z, 0.17, 0.205) : 0
        const bib = which ? 0 : smooth(z, 0.07, 0.13) * smooth(Math.abs(x), 0.05, 0.02) * smooth(nz - ny * 0.9, 0.05, 0.6)
        const long = which ? lerp(0.009, 0.0026, Math.max(up, front)) + 0.004 * smooth(Math.abs(x), 0.02, 0.036) * (1 - up) * (1 - front) : lerp(0.0115, 0.0042, leg) + tail * 0.006 * (1 - leg) + bib * 0.008
        // cropped close round the eyes, or they would look out through a hedge
        const bare = which ? smooth(Math.hypot(Math.abs(x) - EYE[0], y - 0.292 - EYE[1], z - 0.158 - EYE[2]), 0.0125, 0.02) : 1
        // hair lies down and back: along the body, down the legs, out along the tail
        let fx = 0, fy = -0.35 - leg * 0.9, fz = -1 + leg * 0.7
        const d = fx * nx + fy * ny + fz * nz
        fx -= d * nx; fy -= d * ny; fz -= d * nz
        const lie = h * h * long * bare * (which ? 0.7 : 1.15), out = h * long * bare
        position.push(x + nx * out + fx * lie, y + ny * out + fy * lie, z + nz * out + fz * lie)
        normal.push(nx, ny, nz); from.push(x, y, z)
        // white: chin, bib, belly and socks. Pink: nose and the inside of the ears.
        const white = which ? Math.max(smooth(Math.hypot(x * 0.85, (y - 0.284) * 1.05, z - 0.208), 0.024, 0.017), smooth(y, 0.282, 0.27) * smooth(z, 0.155, 0.18), (1 - bare) * 0.45) : Math.max(bib, smooth(y, 0.075, 0.045), smooth(y, 0.18, 0.165) * (1 - leg) * smooth(Math.abs(x), 0.04, 0.02))
        const nose = which ? smooth(z, 0.2175, 0.22) * smooth(Math.abs(x), 0.0055, 0.0035) * smooth(y, 0.2925, 0.295) : 0
        const inner = up * smooth(nz, 0.35, 0.7) * smooth(y, 0.375, 0.36)
        tone.push(white, Math.max(nose, inner * 0.6), which, h)
        who.push(...m.who.slice(i * 4, i * 4 + 4)); how.push(...m.how.slice(i * 4, i * 4 + 4))
      }
      for (const i of m.idx) index.push(first + i)
    }
    cut.push(index.length)
    // whiskers, three a side
    const strand = (a: number[], b: number[]) => {
      const o = position.length / 3
      for (const [p, w] of [[a, 0.00035], [b, 0.0001]] as [number[], number][]) for (const s of [-1, 1]) { position.push(p[0], p[1] + s * w, p[2]); normal.push(0, 0.6, 0.8); from.push(9, p[1], p[2]); tone.push(1, 0, 1, 0); who.push(HEAD, 0, 0, 0); how.push(1, 0, 0, 0) }
      index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3)
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) strand(face(s * 0.014, -0.002 - i * 0.003, 0.054), face(s * 0.062, 0.008 - i * 0.011, 0.042 - i * 0.003))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('root', new THREE.Float32BufferAttribute(from, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 4))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(who, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(how, 4))

  const fur = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, side: THREE.DoubleSide })
  fur.name = 'cat'
  {
    const p = attribute('root', 'vec3'), t = attribute('tone', 'vec4'), h = t.w
    // a mackerel tabby: bars down the flanks, rings on legs and tail, an M on the forehead
    const wob = mx_noise_float(p.mul(vec3(16, 9, 26)))
    const flank = smoothstep(0.25, 0.95, sin(p.z.mul(250).add(wob.mul(4.4)).add(p.y.mul(30))).add(mx_noise_float(p.mul(vec3(40, 28, 20))).mul(0.7))), rings = smoothstep(0, 0.6, sin(p.y.mul(170).add(wob.mul(2))))
    const brow = smoothstep(0.1, 0.7, sin(p.x.abs().mul(430).add(wob.mul(1.5)))).mul(smoothstep(0.315, 0.33, p.y)), leg = smoothstep(0.15, 0.11, p.y)
    const spine = smoothstep(0.014, 0.004, p.x.abs()).mul(smoothstep(0.24, 0.255, p.y))
    const dark = mix(mix(flank, rings, leg).max(spine), brow, t.z).mul(t.x.oneMinus())
    const coat = mix(mix(vec3(0.17, 0.148, 0.122), vec3(0.04, 0.034, 0.03), dark.mul(0.86)), vec3(0.66, 0.6, 0.52), t.x).mul(mx_noise_float(p.mul(240)).mul(0.22).add(1))
    const c = mix(coat, vec3(0.26, 0.15, 0.13), t.y)
    fur.colorNode = c.mul(mix(float(0.38), float(1.12), h))
    fur.roughnessNode = float(0.78)
    fur.specularIntensityNode = float(0.35)
    // each hair is a cell of the skin it grew from, thinner the higher you cut it
    const cell = floor(p.mul(740)), grown = hash(dot(cell, vec3(1, 157, 113)).add(4096))
    fur.opacityNode = max(step(h.mul(0.86).add(0.06), grown), step(h, 0.01)).mul(step(h, t.y.oneMinus().add(0.05)))
    fur.alphaTest = 0.5
    // light comes round the edge of an animal through its hair
    fur.emissiveNode = Fn(() => {
      const to = U.lampP.element(0).xyz.sub(positionWorld), d2 = dot(to, to), eye = normalize(positionWorld.sub(cameraPosition)), n = normalWorldGeometry
      const edge = float(1).sub(dot(n, eye).abs()).pow(2), behind = dot(normalize(to), eye).mul(0.5).add(0.5)
      return c.mul(h).mul(edge).mul(U.lampC.element(0).xyz.div(d2).mul(behind).mul(0.55).add(vec3(U.sky).mul(1.3)))
    })()
  }

  // --- the bones, all children of the one group: each is simply put where it should be
  const bones = JOINT.map((j) => { const b = new THREE.Bone(); b.position.fromArray(j); root.add(b); return b })
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  // The skin and the hair apart: only the skin casts a shadow or shows in the road. The tips of the hair are drawn first,
  // so that what they cover is never worked out.
  const tips = index.slice(cut[SHELLS])
  for (let shell = SHELLS - 1; shell > 0; shell--) for (let i = cut[shell]; i < cut[shell + 1]; i++) tips.push(index[i])
  const [, hair] = [index.slice(0, cut[1]), tips].map((some, i) => {
    const part = new THREE.BufferGeometry()
    Object.assign(part.attributes, g.attributes)
    part.setIndex(some)
    const m = new THREE.SkinnedMesh(part, fur)
    m.frustumCulled = false; m.castShadow = !i; m.receiveShadow = true
    if (i) m.layers.set(NOMIRROR)
    root.add(m); m.updateMatrixWorld(true); m.bind(skeleton, m.matrixWorld)
    return m
  })
  const frustum = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 0.5), seen4 = new THREE.Matrix4()

  const eyeM = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.06 })
  eyeM.name = 'cat eyes'
  {
    const p = attribute('position', 'vec3').div(EYE_R), r = p.xy.length()
    const slit = smoothstep(0.03, 0.1, p.x.abs().sub(mix(float(0.1), float(0.5), pupil).mul(float(1).sub(p.y.mul(p.y).mul(1.15)).max(0).sqrt())))
    const iris = mix(vec3(0.5, 0.46, 0.13), vec3(0.24, 0.3, 0.09), smoothstep(0.2, 0.75, r)).mul(mx_noise_float(vec3(p.y.div(p.x.abs().add(0.05)), r.mul(3), 0)).mul(0.25).add(1))
    const open = float(1).sub(lids), almond = p.y.abs().sub(open.mul(float(0.82).sub(p.x.mul(p.x).mul(0.55))))
    const lid = smoothstep(-0.04, 0.04, almond)
    eyeM.colorNode = mix(mix(vec3(0.004), iris, slit), vec3(0.03, 0.022, 0.018), max(lid, smoothstep(0.86, 0.93, r)))
    eyeM.roughnessNode = mix(float(0.05), float(0.8), lid)
    // the back of a cat's eye gives light back
    eyeM.emissiveNode = iris.mul(slit).mul(0.07).add(vec3(0.012, 0.02, 0.009).mul(slit.oneMinus())).mul(lid.oneMinus())
  }
  const eyes = [1, -1].map((s) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(EYE_R, 20, 14), eyeM)
    m.position.set(s * EYE[0], EYE[1], EYE[2]); m.rotation.order = 'YXZ'
    bones[HEAD].add(m)
    return m
  })
  st.scene.add(root)
  root.position.y = -30

  // --- posing
  const r = random('cat')
  const X = V(1, 0, 0), a = V(), b = V(), c = V(), d = V(), e = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), was = V()
  const rest = (i: number, to: number[]) => V(...(to as [number, number, number])).sub(V(...(JOINT[i] as [number, number, number]))).normalize()
  const REST = [rest(0, JOINT[1]), rest(1, JOINT[2]), rest(2, JOINT[3]), rest(3, JOINT[4]), V(0, 0, 1), ...[0, 1, 2, 3, 4].map(() => V(0, -0.3, -0.954).normalize()),
    ...[1, -1].flatMap((s, o) => [rest(FRONT + o * 3, side(ELBOW, s)), rest(FRONT + o * 3 + 1, side(WRIST, s)), rest(FRONT + o * 3 + 2, side(FINGER, s))]),
    ...[1, -1].flatMap((s, o) => [rest(HIND + o * 3, side(KNEE, s)), rest(HIND + o * 3 + 1, side(HOCK, s)), rest(HIND + o * 3 + 2, side(TOE, s))])]
  const LONG = [0, 1, 2, 3].map((i) => V(...(JOINT[i + 1] as [number, number, number])).distanceTo(V(...(JOINT[i] as [number, number, number]))))
  /** Turns bone i from its parent's turn by the least it takes to point along `to`. */
  const aim = (i: number, parent: THREE.Quaternion, to: THREE.Vector3) => { e.copy(REST[i]).applyQuaternion(parent); bones[i].quaternion.copy(q2.setFromUnitVectors(e, to)).multiply(parent) }
  const carried = (i: number, by: number) => bones[i].position.set(JOINT[i][0] - JOINT[by][0], JOINT[i][1] - JOINT[by][1], JOINT[i][2] - JOINT[by][2]).applyQuaternion(bones[by].quaternion).add(bones[by].position)
  const len = (p: number[], w: number[]) => Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2])
  const legs = { front: [len(SHOULDER, ELBOW), len(ELBOW, WRIST)], hind: [len(HIP, KNEE), len(KNEE, HOCK)] }
  /** Two bones reaching for a point, their middle joint leaning toward `pole`. */
  const limb = (i: number, by: number, l: number[], to: THREE.Vector3, pole: THREE.Vector3) => {
    carried(i, by)
    const s = bones[i].position
    a.copy(to).sub(s)
    const far = clamp(a.length(), Math.abs(l[0] - l[1]) + 0.004, l[0] + l[1] - 0.002)
    a.normalize()
    const run = (l[0] * l[0] + far * far - l[1] * l[1]) / (2 * far)
    b.copy(pole).addScaledVector(a, -pole.dot(a)).normalize()
    c.copy(s).addScaledVector(a, run).addScaledVector(b, Math.sqrt(Math.max(0, l[0] * l[0] - run * run)))
    aim(i, bones[by].quaternion, d.copy(c).sub(s).normalize())
    bones[i + 1].position.copy(c)
    d.copy(s).addScaledVector(a, far)
    bones[i + 2].position.copy(d)
    aim(i + 1, bones[i].quaternion, d.sub(c).normalize())
  }
  const pitchOf = (deg: number, yaw: number, out: THREE.Vector3) => { const p = (deg * Math.PI) / 180; return out.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p)) }

  // --- what it is doing
  type Doing = 'away' | 'trot' | 'gather' | 'leap' | 'land' | 'sit' | 'rise' | 'down' | 'off'
  let doing: Doing = 'away', t = 0, phase = 0, speed = 0, sit = 0, crouch = 0, tuck = 0, tilt = 0, yaw = 0, headYaw = 0, headPitch = 0, headRoll = 0, ears = 0, blink = 3, shut = 0, flick = 0, startled = 0, minded = 0, kiss = 0
  const seat = V(), foot = V(), start = V(), gaze = V(0, 1, -4), look = V(), idle = V(0, 0.6, -3)
  let nextIdle = 0, atYou = 0
  const go = (d2: Doing) => { doing = d2; t = 0 }
  const to = V(), pole = V(), feet = [V(), V(), V(), V()]

  const self = {
    root,
    get here() { return doing !== 'away' },
    get sitting() { return doing === 'sit' },
    /** Comes along the wall from the left, looks the chair over and takes it. */
    come(on: THREE.Vector3) {
      if (doing !== 'away') return
      seat.copy(on)
      foot.set(on.x + 0.02, P.walkY, on.z + 0.52)
      root.position.set(on.x - 2.5, P.walkY, on.z + 0.85)
      yaw = Math.PI / 2; sit = crouch = 0; speed = 0.9
      go('trot')
    },
    leave() { if (doing === 'sit') go('rise') },
    /** Something loud: ears flat, and it wants to know what that was. */
    startle(x: number, y: number, z: number, k = 1) { if (doing === 'sit') { startled = Math.max(startled, k); look.set(x, y, z); minded = 1.6 } },
    /** `hand` is where a held-out hand is, or null. `seen` is 0..1 of you looking straight at it. */
    update(dt: number, time: number, you: THREE.Vector3, hand: THREE.Vector3 | null, seen: number, on: { land(at: THREE.Vector3, k: number): void }) {
      if (doing === 'away') { if (root.position.y > -20) root.position.y = -30; root.visible = st.time < 0.4; return }
      root.visible = true
      const eye = st.camera
      ball.center.copy(root.position).y += 0.25
      hair.visible = st.time < 0.4 || frustum.setFromProjectionMatrix(seen4.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse), eye.coordinateSystem, eye.reversedDepth).intersectsSphere(ball)
      t += dt
      const p = root.position
      let wantYaw = yaw, rise = 0
      if (doing === 'trot') {
        // round the chair, then straight at the front of it
        const mark = p.x < foot.x - 0.12 ? a.set(foot.x, 0, foot.z) : a.set(seat.x, 0, seat.z)
        const dx = mark.x - p.x, dz = mark.z - p.z, left = Math.hypot(foot.x - p.x, foot.z - p.z)
        wantYaw = Math.atan2(dx, dz)
        speed = damp(speed, clamp(left * 2.6, 0.12, 0.95), 5, dt)
        p.x += Math.sin(yaw) * speed * dt; p.z += Math.cos(yaw) * speed * dt
        if (left < 0.13 || t > 6) { go('gather'); speed = 0 }
      } else if (doing === 'gather') {
        wantYaw = Math.atan2(seat.x - p.x, seat.z - p.z)
        crouch = damp(crouch, 1, 7, dt)
        if (t > 0.95) { start.copy(p); go('leap') }
      } else if (doing === 'leap' || doing === 'down') {
        const time2 = doing === 'leap' ? 0.44 : 0.4, k = clamp(t / time2), goal = doing === 'leap' ? seat : foot
        p.lerpVectors(start, goal, k)
        rise = 4 * k * (1 - k) * (doing === 'leap' ? 0.2 : 0.08)
        crouch = damp(crouch, 0, 16, dt)
        tuck = Math.sin(k * Math.PI)
        tilt = (doing === 'leap' ? lerp(0.6, -0.15, smooth(k, 0.1, 0.95)) : lerp(-0.5, -0.2, k)) * smooth(k, 0, 0.15)
        if (doing === 'down') wantYaw = Math.PI * 0.05
        if (k >= 1) { on.land(p, doing === 'leap' ? 1 : 0.45); crouch = 0.75; speed = doing === 'leap' ? 0 : 0.2; go(doing === 'leap' ? 'land' : 'off') }
      } else if (doing === 'land') {
        // turns round once to face the rain before it sits
        crouch = damp(crouch, 0.1, 4, dt)
        wantYaw = 0.35 - smooth(t, 0.3, 1.5) * 2.5
        speed = 0.22 * smooth(t, 0.2, 0.5) * smooth(t, 1.7, 1.4)
        if (t > 1.75) go('sit')
      } else if (doing === 'sit') {
        sit = damp(sit, 1, 3.4, dt); crouch = damp(crouch, 0, 3, dt); speed = 0
      } else if (doing === 'rise') {
        sit = damp(sit, 0, 4, dt); wantYaw = 0.1; speed = 0.2 * smooth(t, 0.4, 0.8)
        crouch = smooth(t, 1.1, 1.6)
        if (t > 1.8) { start.copy(p); speed = 0; go('down') }
      } else if (doing === 'off') {
        wantYaw = -Math.PI / 2
        crouch = damp(crouch, 0, 4, dt); speed = damp(speed, 1.05, 2, dt)
        p.x += Math.sin(yaw) * speed * dt; p.z += Math.cos(yaw) * speed * dt
        if (p.x < -4.4) { go('away'); return }
      }
      if (doing !== 'leap' && doing !== 'down') { tuck = damp(tuck, 0, 14, dt); tilt = damp(tilt, 0, 12, dt) }
      const turn = ((((wantYaw - yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
      yaw += clamp(turn, -3.4 * dt, 3.4 * dt)
      root.rotation.set(-tilt, yaw, 0)

      // --- where it looks
      startled = Math.max(0, startled - dt * 0.55); minded -= dt; atYou -= dt
      if ((nextIdle -= dt) < 0) {
        nextIdle = 2 + r() * 4.5
        if (doing === 'sit' && r() < 0.3) atYou = 1.8 + r() * 2
        idle.set(p.x + (r() - 0.35) * 4, r.range(-0.1, 1.6), p.z - 1.6 - r() * 3)
      }
      kiss = doing === 'sit' && seen > 0.6 ? kiss + dt : 0
      if (kiss > 0.7) atYou = Math.max(atYou, 0.4)
      if (doing === 'sit' || doing === 'land') gaze.copy(minded > 0 ? look : hand && hand.distanceTo(p) < 1.5 ? hand : atYou > 0 ? you : idle)
      else if (doing === 'gather' || doing === 'leap') gaze.copy(seat).setY(seat.y + 0.3)
      else gaze.set(p.x + Math.sin(yaw) * 2, 0.3, p.z + Math.cos(yaw) * 2)
      was.copy(gaze).sub(p); was.y -= lerp(0.29, 0.33, sit)
      const gy = ((((Math.atan2(was.x, was.z) - yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
      const rate = minded > 0 ? 13 : 5
      headYaw = damp(headYaw, clamp(gy, -1.75, 1.75) * (Math.abs(gy) > 2.5 ? 0.6 : 1), rate, dt)
      headPitch = damp(headPitch, clamp(Math.atan2(was.y, Math.hypot(was.x, was.z)), -0.7, 0.95), rate, dt)
      headRoll = damp(headRoll, atYou > 0 && hand === null ? 0.12 * Math.sin(time * 0.6) : 0, 3, dt)

      // --- the trunk
      const bob = speed > 0.05 ? Math.sin(phase * Math.PI * 4) * 0.005 * clamp(speed) : 0, breath = Math.sin(time * 2.4) * 0.5 + 0.5
      const hips = bones[HIPS]
      hips.position.set(0, lerp(JOINT[0][1], 0.072, sit) - crouch * 0.075 + bob + rise, lerp(JOINT[0][2], -0.078, sit) - crouch * 0.012)
      const bend = headYaw * 0.13 * sit
      const angles = [lerp(11, 52 + breath, sit) - crouch * 6, lerp(0, 50, sit) - crouch * 8, lerp(8, 44, sit) - crouch * 4, lerp(47, 60, sit) - crouch * 24 + headPitch * 14]
      q.identity()
      for (let i = 0; i < 4; i++) {
        pitchOf(angles[i], bend * i + (i === 3 ? headYaw * 0.18 : 0), to)
        aim(i, i ? bones[i - 1].quaternion : q, to)
        bones[i + 1].position.copy(bones[i].position).addScaledVector(to, LONG[i])
      }
      bones[SPINE].scale.setScalar(1 + breath * 0.018); bones[CHEST].scale.setScalar(1 + breath * 0.012)
      bones[HEAD].quaternion.setFromAxisAngle(X, 0).multiply(q2.setFromAxisAngle(d.set(0, 1, 0), headYaw)).multiply(q2.setFromAxisAngle(X, -headPitch + 0.06)).multiply(q2.setFromAxisAngle(d.set(0, 0, 1), headRoll))
      // listening: each ear goes its own way, both go flat for a bang
      ears = damp(ears, startled > 0.4 ? 1 : 0, 12, dt)
      for (let s = 0; s < 2; s++) {
        carried(EAR + s, HEAD)
        const own = Math.max(0, wander(time * 0.9, 60 + s * 9) - 0.25) * 1.1, sign = s ? -1 : 1
        bones[EAR + s].quaternion.copy(bones[HEAD].quaternion).multiply(q2.setFromAxisAngle(d.set(0, 1, 0), sign * (own + ears * 0.9))).multiply(q2.setFromAxisAngle(d.set(0, 0, 1), -sign * ears * 0.55)).multiply(q2.setFromAxisAngle(X, -ears * 0.35))
      }

      // --- the legs: paws stay where they were put, and the body goes over them
      phase += (speed * dt) / 0.3
      const go4 = smooth(speed, 0.04, 0.3)
      for (let i = 0; i < 4; i++) {
        const front = i < 2, s = i % 2 ? -1 : 1, u = (phase + (i === 0 || i === 3 ? 0 : 0.5)) % 1
        const swing = u < 0.42 ? u / 0.42 : 1, stride = u < 0.42 ? lerp(-0.5, 0.5, swing * swing * (3 - 2 * swing)) : lerp(0.5, -0.5, (u - 0.42) / 0.58)
        const f = feet[i], lift = u < 0.42 ? Math.sin(swing * Math.PI) * 0.034 * go4 : 0
        if (front) f.set(s * lerp(0.034, 0.021, sit), 0.035 + lift, lerp(0.09, 0.066, sit) + stride * 0.17 * go4 + crouch * 0.03)
        else f.set(s * lerp(0.043, 0.06, sit), lerp(0.056, 0.02, sit) + lift - crouch * 0.022, lerp(-0.142, -0.092, sit) + stride * 0.17 * go4 + crouch * 0.03)
        f.y += rise
        if (tuck > 0) { f.y += tuck * (front ? 0.075 : 0.05); f.z += tuck * (front ? 0.07 : -0.09) }
        const root2 = (front ? FRONT : HIND) + (i % 2) * 3
        limb(root2, front ? CHEST : HIPS, front ? legs.front : legs.hind, f, front ? pole.set(0, 0.1, -1) : pole.set(s * lerp(0.15, 0.35, sit), 0.25, 1))
        // the foot itself: flat on what it stands on, hanging when it does not
        const hang = Math.max(lift / 0.034, tuck) * 0.9
        if (front) to.set(0, -0.62 - hang, 1).normalize(); else to.set(s * 0.12 * sit, lerp(-1.1, -0.1, Math.max(sit, crouch * 0.8)) - hang * 0.6, 1).normalize()
        aim(root2 + 2, bones[root2 + 1].quaternion, to)
      }

      // --- the tail says what the rest does not
      flick = damp(flick, startled > 0.2 ? 1 : 0.25 + 0.4 * Math.max(0, wander(time * 0.3, 71)), 3, dt)
      carried(TAIL, HIPS)
      let parent = bones[HIPS].quaternion
      for (let i = 0; i < 5; i++) {
        const w = Math.sin(time * 2.1 - i * 0.8) * 0.16 * flick * (i + 1) * 0.6
        // up and hooked on the move, wrapped round the feet on a chair
        const k = i / 4, wrap = lerp(-0.5, 2.75, k) + w * 0.5
        a.set(Math.sin(w) * 0.6, lerp(-0.2, 1.1, smooth(k, 0, 0.6)) + 0.35, -1 + k * 1.1)
        b.set(Math.sin(wrap + 0.5), i === 0 ? -0.75 : 0.02 + 0.22 * flick * k, -Math.cos(wrap + 0.5))
        to.copy(a.normalize()).lerp(b.normalize(), sit).normalize()
        aim(TAIL + i, parent, to)
        parent = bones[TAIL + i].quaternion
        if (i < 4) bones[TAIL + i + 1].position.copy(bones[TAIL + i].position).addScaledVector(to, SEGMENT)
      }

      // --- eyes. Looked at for a while, it closes them slowly, which among cats is a kind word.
      blink -= dt
      if (blink < 0) blink = 3 + r() * 6
      const slow = kiss > 1.4 ? smooth(kiss, 1.4, 2.2) * smooth(kiss, 4.2, 3.2) : 0
      if (kiss > 7) kiss = 0
      shut = Math.max(blink < 0.16 ? 1 : 0, slow * 0.94, 0.12)
      lids.value = damp(lids.value as number, startled > 0.3 ? 0 : shut, slow > 0 ? 6 : 40, dt)
      pupil.value = damp(pupil.value as number, startled > 0.2 ? 1 : 0.55, 4, dt)
      for (const m of eyes) m.rotation.set(0, clamp(gy - headYaw, -0.35, 0.35), 0)
    },
  }
  return self
}
export type Cat = ReturnType<typeof cat>
