// Somebody across the street who has come out with a phone, because there is nothing else to look at.
import * as THREE from 'three/webgpu'
import { mix, normalWorld, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { clamp, damp, drift, smooth } from '@core/feel'
import { person, type Person } from '@core/people'
import { litBy, power } from './light.ts'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const UP = V(0, 1, 0), SIDE = V(1, 0, 0), AHEAD = V(0, 0, 1), D = Math.PI / 180

/** Where the feet are, how the body hangs over the rail, and where the phone and the idle hand go. Metres in the street, degrees. */
interface Lean { at: THREE.Vector3; turn: number; bend: number; twist: number; phone: THREE.Vector3; idle: THREE.Vector3; elbow: THREE.Vector3 }
const lean = (at: THREE.Vector3, turn: number, bend: number, twist: number, phone: THREE.Vector3, idle: THREE.Vector3, elbow: THREE.Vector3): Lean => ({ at, turn, bend, twist, phone, idle, elbow })
// the rail is 0.97 above a floor at 3.25; its long side runs at z = -14.19, its short one at x = 1.01
const DOWN = lean(V(0.45, 3.25, -14.55), 6, 50, 6, V(0.68, 4.33, -13.86), V(0.2, 4.0, -14.02), V(0.35, -1, 0))
const LANE = lean(V(0.6, 3.25, -14.6), 58, 27, 16, V(1.12, 4.5, -14.36), V(0.56, 4.0, -14.02), V(0, -1, -0.2))
const READ = lean(V(0.45, 3.25, -14.57), 2, 40, 0, V(0.5, 4.42, -14.05), V(0.2, 4.0, -14.02), V(0.6, -1, 0))
const HERE = lean(V(0.45, 3.25, -14.57), 2, 26, -4, V(0.72, 4.74, -14.0), V(0.2, 4.0, -14.02), V(0.6, -1, 0.1))

/** Colours of the light out there, by the way a surface faces, as `borrowed` gives them. */
export type Around = Float32Array
const u = {
  phone: uniform(V()), out: uniform(V(0, 1, 0)), screen: uniform(0),
  wall: uniform(V(0, 0, 1)), bounce: uniform(0),
}

export interface Leaner {
  /** The phone, from the first frame on, whether anybody has come out yet or not. */
  readonly phone: THREE.Vector3
  root: THREE.Group
  /** Where the lamp in its back is. */
  lamp(o: THREE.Vector3): THREE.Vector3
  /** Comes out once the page is open. Nobody waits for it. */
  come(st: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.Camera }, sample: THREE.Object3D): Promise<void>
  /** `aim` is where the torch points; `read` and `show` 0..1: at the phone, at us. */
  step(dt: number, time: number, o: { aim: THREE.Vector3; read: number; show: number; screen: number; bounce: number; glow: number; around: Around; camera: THREE.Camera }): void
}

export function leaner(): Leaner {
  const root = new THREE.Group()
  root.name = 'leaner'
  const face = Array.from({ length: 6 }, () => uniform(new THREE.Color(0, 0, 0)))
  const case_ = new THREE.MeshBasicNodeMaterial({ color: '#000000' }), glass = new THREE.MeshBasicNodeMaterial()
  const shown = uniform(new THREE.Color(0, 0, 0)); glass.colorNode = shown
  const phone = new THREE.Group(), slab = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.155, 0.009), case_), pane = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.142), glass)
  pane.position.z = 0.0055; phone.add(slab, pane)

  /** What reaches somebody out there: the evening, the screen, and what the wall sends back of the torch. */
  function lit() {
    const n: any = normalWorld, s = n.mul(n), pick = (v: any, a: any, b: any) => v.greaterThan(0).select(a, b)
    const base = pick(n.x, face[0], face[1]).mul(s.x).add(pick(n.y, face[2], face[3]).mul(s.y)).add(pick(n.z, face[4], face[5]).mul(s.z))
    const to: any = (u.phone as any).sub(positionWorld), d2 = to.dot(to), l = to.normalize()
    // a screen shines on what it faces, and that is mostly a chin
    const near = n.dot(l).mul(0.85).add(0.15).max(0).mul(smoothstep(0.1, 0.75, l.negate().dot(u.out))).div(d2.add(0.012))
    const far = n.dot(u.wall).mul(0.6).add(0.4).max(0)
    return base.mul(1.7).add(vec3(0.2, 0.62, 1.3).mul(near).mul(u.screen)).add(vec3(0.28, 0.72, 1.3).mul(far).mul(u.bounce))
  }

  let who: Person | null = null
  let rig: any, headRest: THREE.Quaternion, gripL: Record<string, THREE.Quaternion>, gripR: Record<string, THREE.Quaternion>
  const K = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), a = V(), b = V(), c = V(), d = V()
  /** A frame from the way the fingers run and the way the palm looks. */
  const frame = (o: THREE.Quaternion, along: THREE.Vector3, palm: THREE.Vector3) => { a.copy(along).normalize(); b.copy(palm).addScaledVector(a, -palm.dot(a)).normalize(); return o.setFromRotationMatrix(m.makeBasis(a, b, c.crossVectors(a, b))) }

  const now: Lean = lean(V(), 0, 0, 0, V(), V(), V())
  const lane = [0, 0], poses = [DOWN, LANE, READ, HERE], w = [1, 0, 0, 0]
  const at = V(), way = V(), along = V(), palm = V(), wrist = V(), idle = V(), seen = V()
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(V(0.6, 4.1, -14.4), 1.1)
  const gaze = [0, 0]
  let known = false

  /** From the street's metres to the body's own, feet at the origin. */
  const own = (o: THREE.Vector3, v: THREE.Vector3) => o.copy(v).sub(now.at).applyAxisAngle(UP, -now.turn * D)
  const turned = (o: THREE.Vector3, v: THREE.Vector3) => o.copy(v).applyAxisAngle(UP, -now.turn * D)

  function hang(p: Person, dt: number, time: number, aim: THREE.Vector3, read: number) {
    p.root.position.copy(now.at); p.root.rotation.y = now.turn * D
    p.update(dt)
    const bones = rig.bones, bend = now.bend + 1.5 * drift(time * 0.3, 71)
    // the weight goes from one foot to the other every so often
    const over = smooth(drift(time * 0.16, 5), -0.35, 0.35) * 2 - 1
    bones.root.position.x += over * 0.045; bones.root.position.z -= 0.2 * Math.sin(bend * D) + 0.01
    rig.fk()
    rig.turn('hips', SIDE, bend * 0.6 * D); rig.turn('hips', AHEAD, -over * 3.5 * D); rig.fk()
    rig.turn('spine1', SIDE, bend * 0.4 * D); rig.turn('spine1', UP, now.twist * 0.5 * D); rig.turn('spine1', AHEAD, over * 2.5 * D); rig.fk()
    rig.turn('chest', UP, now.twist * 0.5 * D); rig.fk()
    // the head: at the screen, or along the beam
    q.copy(rig.q.head).multiply(headRest)
    a.copy(AHEAD).applyQuaternion(q)
    own(b, seen.lerpVectors(aim, u.phone.value, read)).sub(rig.p.head)
    const turnTo = clamp(Math.atan2(b.x, b.z) / D, -95, 100), up = clamp(Math.atan2(b.y, Math.hypot(b.x, b.z)) / D, -52, 30)
    gaze[0] = dt > 0 ? damp(gaze[0], turnTo, 4, dt) : turnTo; gaze[1] = dt > 0 ? damp(gaze[1], up, 4, dt) : up
    const yaw = clamp(gaze[0] * D - Math.atan2(a.x, a.z), -1.25, 1.25), pitch = gaze[1] * D - Math.asin(clamp(a.y, -1, 1))
    for (const [n, k] of [NECK, HEAD]) { rig.turn(n, UP, yaw * k); a.set(Math.cos(gaze[0] * D * k), 0, -Math.sin(gaze[0] * D * k)); rig.turn(n, a, -pitch * k); rig.fk() }
    // the phone lies in the left palm, its back and its lamp to the street
    frame(rig.q.handL, turned(d, along), turned(at, palm)).multiply(K.L)
    rig.reach('armL', 'forearmL', 'handL', own(d, wrist), turned(at, now.elbow), 1); rig.shareTwist('L')
    // the other hand hangs over the rail and does nothing
    d.set(0.1, -1, 0.35 + 0.06 * Math.sin(time * 0.8)); at.set(0.9, 0.1, -0.3)
    frame(rig.q.handR, d, at).multiply(K.R)
    rig.reach('armR', 'forearmR', 'handR', own(d, idle), at.set(-0.5, 0.1, 0.9), 1); rig.shareTwist('R')
    for (const n in gripL) bones[n].quaternion.copy(gripL[n])
    for (const n in gripR) bones[n].quaternion.copy(gripR[n])
    rig.fk()
    for (const s of ['L', 'R']) rig.reach(`thigh${s}`, `calf${s}`, `foot${s}`, (p as any).foot[s], null, 1)
  }

  return {
    phone: u.phone.value, root,
    lamp: (o) => o.set(0.018, 0.058, -0.012).applyQuaternion(phone.quaternion).add(phone.position),
    async come(st, sample) {
      const p = await person('imran', { light: true, seed: 11 })
      p.play('standC', { at: 4, fade: 0 })
      rig = (p as any).rig; headRest = (p as any).headRestInv
      gripL = rig.curl('L', [0.75, 0.5, 0.55, 0.6, 0.65]); gripR = rig.curl('R', [0.25, 0.3, 0.36, 0.4, 0.46])
      for (const s of ['L', 'R'] as const) { rig.handFacing(s, AHEAD, UP, K[s]); K[s].premultiply(frame(q, AHEAD, UP).invert()) }
      const worn = new Set<any>()
      for (const x of Object.values(p.parts) as THREE.SkinnedMesh[]) {
        x.castShadow = x.receiveShadow = false
        const o = x.material as any
        if (worn.has(o)) continue
        worn.add(o)
        // One dark set of clothes. Black stripes and a black cap cut somebody this far away into pieces.
        if (o.parts?.skin && x === p.parts.body) { const c: any = o.colorNode.rgb; o.colorNode = vec4(mix(c.max(0).pow(vec3(0.45)).mul(vec3(0.17, 0.18, 0.2)), c, o.parts.skin) as any, 1) }
        litBy(o, lit(), [], null, true)
      }
      const all = new THREE.Group()
      all.add(p.root, phone)
      await ready(st, all, sample)
      who = p
      known = false
      root.add(all)
    },
    step(dt, time, o) {
      const to = smooth(-o.aim.z, 14.5, 18) * (1 - o.read) * (1 - o.show)
      lane[0] = known ? damp(lane[0], to, 1.6, dt) : to
      lane[1] = known ? damp(lane[1], lane[0], 5, dt) : to
      w[3] = o.show; w[2] = o.read * (1 - o.show); w[1] = lane[1] * (1 - w[3]) * (1 - w[2]); w[0] = 1 - w[1] - w[2] - w[3]
      now.at.setScalar(0); now.phone.setScalar(0); now.idle.setScalar(0); now.elbow.setScalar(0); now.turn = now.bend = now.twist = 0
      for (let i = 0; i < 4; i++) { const l = poses[i], k = w[i]; now.at.addScaledVector(l.at, k); now.phone.addScaledVector(l.phone, k); now.idle.addScaledVector(l.idle, k); now.elbow.addScaledVector(l.elbow, k); now.turn += l.turn * k; now.bend += l.bend * k; now.twist += l.twist * k }
      // nobody holds an arm still
      now.phone.x += 0.018 * drift(time * 0.5, 31); now.phone.y += 0.014 * drift(time * 0.6, 32) + 0.02 * o.read * smooth(Math.sin(time * 1.7), 0.7, 1); now.idle.x += 0.02 * drift(time * 0.35, 33)
      u.phone.value.copy(now.phone)
      way.subVectors(o.aim, now.phone).normalize()
      // to read it, it is tipped towards the face
      way.lerp(a.set(0.05, -0.45, 0.9).normalize(), o.read).normalize()
      u.out.value.copy(way).negate()
      along.copy(UP).addScaledVector(way, -way.y)
      if (along.lengthSq() < 0.05) along.set(0, 0, 1).addScaledVector(way, -way.z)
      along.normalize(); palm.copy(way).negate()
      wrist.copy(now.phone).addScaledVector(along, -0.095).addScaledVector(way, 0.028)
      idle.copy(now.idle)
      phone.position.copy(now.phone); phone.quaternion.setFromRotationMatrix(m.makeBasis(a.crossVectors(along, palm), along, palm))
      const gone = o.around
      for (let f = 0; f < 6; f++) {
        const i = f * 9, v = face[f].value, s = power.street.value as THREE.Color, k = power.sky.value as THREE.Color, t = power.outside.value as THREE.Color
        v.setRGB(s.r * gone[i + 4] + k.r * gone[i + 5] + t.r * gone[i + 7], s.g * gone[i + 4] + k.g * gone[i + 5] + t.g * gone[i + 7], s.b * gone[i + 4] + k.b * gone[i + 5] + t.b * gone[i + 7])
      }
      u.screen.value = o.screen; u.bounce.value = o.bounce
      shown.value.setRGB(o.glow * 0.55, o.glow * 0.8, o.glow * 1.2)
      u.wall.value.subVectors(o.aim, now.at).setY(o.aim.y - 4.4).normalize()
      known = true
      if (!who) return
      frustum.setFromProjectionMatrix(view.multiplyMatrices(o.camera.projectionMatrix, o.camera.matrixWorldInverse))
      const near = frustum.intersectsSphere(ball)
      root.visible = near
      if (near) hang(who, dt, time, o.aim, o.read)
    },
  }
}
const NECK: [string, number] = ['neck', 0.42], HEAD: [string, number] = ['head', 0.58]

/** Has the shaders made for every picture `sample` is drawn into, off to the side, so that nobody sees a frame hang. */
async function ready(st: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.Camera }, what: THREE.Object3D, sample: THREE.Object3D) {
  const r = st.renderer as any, into = new Map<string, [any, any, any]>()
  const old = sample.onBeforeRender
  sample.onBeforeRender = () => { const t = r.getRenderTarget(); if (t) into.set(t.uuid, [t, r.getMRT(), r.contextNode]) }
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  sample.onBeforeRender = old
  const culled: THREE.Object3D[] = []
  what.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) } })
  for (const [t, mrt, context] of into.values()) {
    const was = [r.getRenderTarget(), r.getMRT(), r.contextNode]
    r.setRenderTarget(t); r.setMRT(mrt); r.contextNode = context
    const made = r.compileAsync(what, st.camera, st.scene)
    r.setRenderTarget(was[0]); r.setMRT(was[1]); r.contextNode = was[2]
    await made
  }
  for (const o of culled) o.frustumCulled = true
}
