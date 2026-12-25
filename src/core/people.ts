// Rigged people from Microsoft Rocketbox (MIT). Looks, clips and examples: docs/PEOPLE.md
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { people } from './people/cast.gen.ts'
import { ANCHORS, clips, type ClipName } from './people/clips.ts'
import { Face, type FaceShape } from './people/face.ts'
import { materials, type Maps, type PersonMaterials } from './people/materials.ts'
import { pose as makePose, type Pose, type PoseName } from './people/poses.ts'
import { Rig, drift, random, type Body, type BoneName, type Chain, type Side } from './people/rig.ts'
import { file } from './files.ts'

export { people }
export { CLIPS } from './people/clips.gen.ts'
export type { BoneName, ClipName, FaceShape, PoseName }
export type PersonId = keyof typeof people

export interface PersonOptions {
  /** For crowds and distance: 8k triangles, 512 px maps, six face shapes. */
  light?: boolean
  /** Same seed, same habits. Left out, every person gets their own. */
  seed?: number
}
export interface PlayOptions { fade?: number; loop?: boolean; speed?: number; at?: number }

export interface Person {
  id: PersonId
  root: THREE.Group
  /** The clothed body. Face, eyes and hair are siblings under `root`; switch `root.visible` to hide someone. */
  mesh: THREE.SkinnedMesh
  parts: { body: THREE.SkinnedMesh; head: THREE.SkinnedMesh; eyes: THREE.SkinnedMesh; hair?: THREE.SkinnedMesh; lashes?: THREE.SkinnedMesh; glasses?: THREE.SkinnedMesh }
  height: number
  bone(name: BoneName): THREE.Bone
  /** Loops by default. With `loop: false` it plays once and settles back into the last loop. */
  play(clip: ClipName, o?: PlayOptions): THREE.AnimationAction
  /** Metres per second to move `root` at, so planted feet do not slide. Multiply by the `speed` you play the clip at. */
  pace(clip: keyof typeof PACE): number
  /** Eased in over about half a second; set before the first update it is there at once. */
  pose(name: PoseName, amount?: number): void
  face(weights: Partial<Record<FaceShape, number>>): void
  /** World space. Pass the same vector every time and move it, or call again. */
  lookAt(target: THREE.Vector3 | null, weight?: number): void
  /** Puts a hand on a world space point and keeps it there while the body moves. */
  reach(side: Side, target: THREE.Vector3 | null, weight?: number): void
  update(dt: number): void
  dispose(): void
}

const base = `${import.meta.env?.BASE_URL ?? '/'}lib/people/`
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

interface Extras { height: number; eyeL: number[]; eyeR: number[]; eyeRadius: number; iris: number; gaze: [number, number] }
interface Template { root: THREE.Object3D; parts: Record<string, THREE.SkinnedMesh>; extras: Extras; materials: PersonMaterials; body?: Body }

const templates = new Map<string, Promise<Template>>()
function template(id: PersonId, light: boolean): Promise<Template> {
  const key = id + (light ? '.light' : '')
  let hit = templates.get(key)
  if (!hit) {
    hit = open(key, light)
    templates.set(key, hit)
    hit.catch(() => templates.delete(key))
  }
  return hit
}

async function open(key: string, light: boolean): Promise<Template> {
  const url = file(`${base}${key}.glb`)
  // one dropped connection should not cost a room its people
  const read = await gltf.loadAsync(url).catch(async () => { await new Promise((ok) => setTimeout(ok, 700)); return gltf.loadAsync(url) }).catch((cause) => { throw new Error(`@core/people: cannot load "${key}"`, { cause }) })
  const parts: Record<string, THREE.SkinnedMesh> = {}
  const maps: Record<string, Maps> = {}
  read.scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const name = m.name.replace('part_', '')
    parts[name] = m
    unpack(m.geometry)
    even(m.geometry)
    const s = m.material as THREE.MeshStandardMaterial
    maps[name] = { color: s.map as THREE.Texture, normal: s.normalMap ?? undefined, mask: s.roughnessMap ?? undefined, flow: s.aoMap ?? undefined }
  })
  const grown = maps.lashes && !maps.lashes.color
  if (!maps.hair && maps.lashes && !grown) maps.hair = maps.lashes
  const root = read.scene.children[0]
  const extras = root.userData as Extras
  return { root, parts, extras, materials: materials(maps, extras, light, grown) }
}

/** WebGPU has no three-component short formats, and the files store shorts. */
function unpack(g: THREE.BufferGeometry) {
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    if (name === 'skinIndex' || name === 'color') { if ((a as any).isInterleavedBufferAttribute) g.setAttribute(name, a.clone() as any); continue }
    if (a.array instanceof Float32Array && !(a as any).isInterleavedBufferAttribute) continue
    const out = new Float32Array(a.count * a.itemSize)
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k)
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize))
  }
}

/**
 * three writes the width of a face's table of shapes into its shader, so every small head was a shader of its own.
 * Spare points that no triangle uses make the widths equal: from 2048 points on three stops at one width by itself.
 * They lie on the first point, so that nobody who measures the face finds one at the feet.
 */
function even(g: THREE.BufferGeometry) {
  const have = g.attributes.position.count
  if (!g.morphAttributes.position || !g.index || have >= 2048) return
  const n = have > 128 ? 2048 : 128
  const longer = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const k = a.itemSize, own = !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    const out = new (own ? a.array.constructor as Float32ArrayConstructor : Float32Array)(n * k)
    if (own) out.set(a.array as Float32Array)
    else for (let i = 0; i < have * k; i++) out[i] = a.getComponent(Math.floor(i / k), i % k)
    for (let i = have * k; i < n * k; i++) out[i] = out[i % k]
    return new THREE.BufferAttribute(out, k, own && a.normalized)
  }
  for (const [name, a] of Object.entries(g.attributes)) g.setAttribute(name, longer(a))
  for (const list of Object.values(g.morphAttributes)) for (let i = 0; i < list!.length; i++) list![i] = longer(list![i]) as THREE.BufferAttribute
}

let born = 0
const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0), AHEAD = new THREE.Vector3(0, 0, 1)
const D = Math.PI / 180
const a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), a3 = new THREE.Vector3(), a4 = new THREE.Vector3()
const r1 = new THREE.Quaternion(), r2 = new THREE.Quaternion()
const inv = new THREE.Matrix4()
const { clamp } = THREE.MathUtils

/** ground speed of the walks in leg lengths per second, measured off their planted feet */
const PACE = { walk: 1.11, walkB: 1.25, stroll: 0.77, strollB: 0.99 }
const IDLE: Record<string, ClipName[]> = { f: ['standB', 'standD', 'standF'], m: ['stand', 'standC', 'standE'] }
const still = new Map<string, { q: Record<string, THREE.Quaternion>; hips: THREE.Vector3; footL: THREE.Vector3; footR: THREE.Vector3; footQ: Record<Side, THREE.Quaternion | null> }>()

class Someone implements Person {
  readonly root = new THREE.Group()
  readonly parts: Person['parts']
  readonly mesh: THREE.SkinnedMesh
  readonly height: number
  private readonly bones: Record<string, THREE.Bone> = {}
  private readonly rig: Rig
  private readonly mixer: THREE.AnimationMixer
  private readonly anchors: THREE.Object3D[]
  private readonly joints: THREE.Bone[]
  /** each joint's rotation as the mixer last left it, before anything here bent it */
  private readonly clean: Float64Array
  private readonly faceRig: Face
  private readonly rnd: () => number
  private readonly seed: number
  private readonly frame = new THREE.Vector4(0, 0, 0, 1)
  private readonly headRestInv: THREE.Quaternion
  private readonly eyeOffset: { L: THREE.Vector3; R: THREE.Vector3 }
  private action: THREE.AnimationAction | null = null
  private lastLoop: THREE.AnimationAction | null = null
  private poses = new Map<PoseName, { pose: Pose; want: number; now: number }>()
  private t = 0
  private fresh = true
  private breath: number
  private target: THREE.Vector3 | null = null
  private lookWeight = 0
  private gazeWeight = 0
  /** yaw and pitch added to the head, and yaw added to the chest: value, speed */
  private yaw = [0, 0]; private pitch = [0, 0]; private twist = [0, 0]
  private readonly reaching: Record<Side, { at: THREE.Vector3 | null; want: number; now: number }> = { L: { at: null, want: 0, now: 0 }, R: { at: null, want: 0, now: 0 } }
  private readonly foot = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private readonly palm = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private readonly palmQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
  private readonly lifted = { L: 0, R: 0 }
  private readonly pole = new THREE.Vector3()
  private readonly footQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }

  constructor(readonly id: PersonId, private readonly tpl: Template, private readonly lib: Map<ClipName, THREE.AnimationClip>, seed: number) {
    this.rnd = random(seed * 7919 + 17)
    this.seed = this.rnd() * 100
    this.t = this.rnd() * 50
    this.breath = this.rnd() * 6
    this.height = tpl.extras.height
    this.root.name = id
    const copy = new Map<THREE.Object3D, THREE.Object3D>()
    const grow = (from: THREE.Object3D, to: THREE.Object3D) => {
      for (const c of from.children) {
        if (!(c as THREE.Bone).isBone) continue
        const b = new THREE.Bone()
        b.name = c.name
        b.position.copy(c.position); b.quaternion.copy(c.quaternion); b.scale.copy(c.scale)
        to.add(b); copy.set(c, b); this.bones[b.name] = b
        grow(c, b)
      }
    }
    grow(tpl.root, this.root)
    const src = tpl.parts.body.skeleton
    const skeleton = new THREE.Skeleton(src.bones.map((b) => copy.get(b) as THREE.Bone), src.boneInverses)
    const parts: Record<string, THREE.SkinnedMesh> = {}
    for (const [name, p] of Object.entries(tpl.parts)) {
      const m = new THREE.SkinnedMesh(p.geometry, (tpl.materials as any)[name])
      m.name = `${id}:${name}`
      if (p.morphTargetDictionary) { m.morphTargetDictionary = p.morphTargetDictionary; m.morphTargetInfluences = p.morphTargetInfluences!.map(() => 0) }
      this.root.add(m)
      m.bind(skeleton, p.bindMatrix)
      m.castShadow = name !== 'eyes' && name !== 'lashes'
      m.receiveShadow = true
      // roomy enough for any clip; three would otherwise skin the whole mesh on the CPU to find out
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.height * 0.5, 0), this.height * 0.85)
      parts[name] = m
    }
    this.parts = parts as any
    this.mesh = parts.body
    this.rig = new Rig(this.bones, tpl.body)
    tpl.body ??= this.rig.body
    this.headRestInv = this.rig.body.restQ.head.clone().invert()
    const off = (e: number[]) => new THREE.Vector3().fromArray(e).sub(this.rig.body.restP.head)
    this.eyeOffset = { L: off(tpl.extras.eyeL), R: off(tpl.extras.eyeR) }
    this.anchors = ANCHORS.map((n) => { const o = new THREE.Object3D(); o.name = n; o.visible = false; this.root.add(o); return o })
    this.faceRig = new Face(Object.values(parts).filter((m) => m.morphTargetDictionary), this.rnd, this.seed, tpl.extras.gaze ?? [0, 0])
    Object.assign(parts.eyes.userData, { gazeL: this.faceRig.gazeL, gazeR: this.faceRig.gazeR, eyeFrame: this.frame })
    this.joints = Object.values(this.bones)
    this.clean = new Float64Array(this.joints.length * 4)
    this.joints.forEach((b, i) => b.quaternion.toArray(this.clean, i * 4))
    this.mixer = new THREE.AnimationMixer(this.root)
    this.mixer.addEventListener('finished', () => { if (this.lastLoop && this.action !== this.lastLoop) this.swap(this.lastLoop, 0.6) })
    const idle = IDLE[people[id].sex]
    this.play(idle[Math.floor(this.rnd() * idle.length)], { fade: 0 })
    this.update(0)
    this.fresh = true
  }

  bone(name: BoneName) {
    const b = this.bones[name]
    if (!b) throw new Error(`@core/people: no bone "${name}"`)
    return b
  }

  play(name: ClipName, o: PlayOptions = {}) {
    const clip = this.lib.get(name)
    if (!clip) throw new Error(`@core/people: no clip "${name}"`)
    const loop = o.loop ?? true
    // the same clip on two people must not move them together
    const action = this.mixer.clipAction(clip)
    if (action === this.action && loop && o.at === undefined) { if (o.speed) action.timeScale = o.speed; return action }
    action.reset()
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1)
    action.clampWhenFinished = true
    action.timeScale = (o.speed ?? 1) * (loop && !(name in PACE) ? 0.95 + this.rnd() * 0.1 : 1)
    action.time = o.at ?? (loop ? this.rnd() * clip.duration : 0)
    action.play()
    this.swap(action, this.action && !this.fresh ? (o.fade ?? 0.5) : 0)
    if (loop) this.lastLoop = action
    return action
  }
  private swap(to: THREE.AnimationAction, fade: number) {
    const from = this.action
    this.action = to
    to.enabled = true
    to.paused = false
    if (!to.isRunning()) to.play()
    if (from && from !== to) { if (fade > 0) { from.fadeOut(fade); to.fadeIn(fade) } else { from.stop(); to.setEffectiveWeight(1) } }
    else to.setEffectiveWeight(1)
  }

  pace(clip: keyof typeof PACE) { return PACE[clip] * this.rig.body.leg }

  pose(name: PoseName, amount = 1) {
    let p = this.poses.get(name)
    if (!p) { if (amount === 0) return; this.poses.set(name, (p = { pose: makePose(name, this.rig), want: 0, now: 0 })) }
    p.want = clamp(amount, 0, 1)
    if (this.fresh) p.now = p.want
  }
  face(w: Partial<Record<FaceShape, number>>) { this.faceRig.set(w) }
  lookAt(target: THREE.Vector3 | null, weight = 1) { if (target) this.target = target; this.lookWeight = target ? clamp(weight, 0, 1) : 0 }
  reach(side: Side, target: THREE.Vector3 | null, weight = 1) { const r = this.reaching[side]; if (target) r.at = target; r.want = target ? clamp(weight, 0, 1) : 0 }

  update(dt: number) {
    dt = Math.min(dt, 0.1)
    this.t += dt
    const { rig, t, bones, seed } = this
    const { leg } = rig.body
    // the mixer only writes what its clip has moved. A joint the clip holds still, or all of them when time stands
    // still, would otherwise start from last frame's bent result and be bent again
    const { joints, clean } = this
    for (let i = 0, o = 0; i < joints.length; i++, o += 4) {
      const q = joints[i].quaternion
      if (q.x !== clean[o] || q.y !== clean[o + 1] || q.z !== clean[o + 2] || q.w !== clean[o + 3]) q.fromArray(clean, o)
    }
    this.mixer.update(dt)
    for (let i = 0; i < joints.length; i++) joints[i].quaternion.toArray(clean, i * 4)

    const [hips, fl, fr] = this.anchors
    bones.root.position.copy(hips.position).multiplyScalar(leg)
    this.foot.L.copy(fl.position).multiplyScalar(leg)
    this.foot.R.copy(fr.position).multiplyScalar(leg)

    // an arm the clip lifts keeps its gesture over a seated pose; one that only hangs goes to the lap
    rig.fk()
    for (const s of ['L', 'R'] as const) this.lifted[s] = THREE.MathUtils.smoothstep((rig.p[`hand${s}`].y - rig.p.hips.y) / leg, 0.02, 0.22)

    // still poses first: they replace what the clip said
    let asleep = 0, planted = 1
    const face = this.faceRig.posed
    for (const k in face) face[k as keyof typeof face] = 0
    for (const p of this.poses.values()) {
      p.now += (p.want - p.now) * (1 - Math.exp(-dt * 5))
      if (Math.abs(p.want - p.now) < 0.002) p.now = p.want
      if (p.now <= 0) continue
      const w = p.now * p.now * (3 - 2 * p.now)
      if (p.pose.asleep) asleep = Math.max(asleep, w)
      for (const k in p.pose.face) (face as any)[k] = Math.max((face as any)[k] ?? 0, (p.pose.face as any)[k] * w)
      if (p.pose.still) this.stillPose(p.pose.still, w)
      for (const k in p.pose.fingers) bones[k].quaternion.slerp(p.pose.fingers[k], w)
      const s = p.pose.shift
      if (s) { bones.root.position.x += s.at[0] * w; bones.root.position.y += s.at[1] * w; bones.root.position.z += s.at[2] * w }
    }
    rig.fk()
    this.footQ.L.copy(rig.q.footL); this.footQ.R.copy(rig.q.footR)
    for (const s of ['L', 'R'] as const) { this.palm[s].copy(rig.p[`hand${s}`]); this.palmQ[s].copy(rig.q[`hand${s}`]) }

    // weight never rests: the hips drift a few millimetres over planted feet
    const calm = 1 - asleep * 0.7
    const seated = 1 - THREE.MathUtils.smoothstep(bones.root.position.y / leg, 0.7, 0.9)
    const sway = calm * (1 - seated * 0.8)
    bones.root.position.x += drift(t * 0.55, seed) * 0.009 * sway
    bones.root.position.z += drift(t * 0.47, seed + 9) * 0.006 * sway
    rig.fk()
    rig.turn('root', AHEAD, drift(t * 0.55, seed) * 0.6 * D * sway); rig.fk()

    // breath: slow and deep asleep
    const pace = 1.45 + (seed % 1) * 0.35 - asleep * 0.35
    this.breath += dt * pace
    const x = (Math.sin(this.breath) + 0.22 * Math.sin(this.breath * 2 - 0.9)) * (0.85 + 0.15 * drift(t * 0.2, seed + 4))
    const deep = (1 + asleep * 0.7) * D
    rig.turn('spine1', SIDE, -x * 0.45 * deep); rig.fk()
    rig.turn('chest', SIDE, -x * 0.65 * deep); rig.fk()
    rig.turn('neck', SIDE, x * 0.75 * deep); rig.fk()
    rig.turn('shoulderL', AHEAD, x * 0.75 * deep)
    rig.turn('shoulderR', AHEAD, -x * 0.75 * deep)

    for (const p of this.poses.values()) {
      if (p.now <= 0) continue
      const w = p.now * p.now * (3 - 2 * p.now)
      if (p.pose.shift) { rig.turn('root', SIDE, p.pose.shift.forward * D * w); rig.fk() }
      for (const [b, forward, left, tip] of p.pose.turn) {
        rig.turn(b, SIDE, forward * D * w); rig.turn(b, UP, left * D * w); rig.turn(b, AHEAD, -tip * D * w)
        rig.fk()
      }
    }
    const nod = calm * (1 - this.gazeWeight * 0.5)
    rig.turn('neck', UP, drift(t * 0.7, seed + 21) * 1.1 * D * nod); rig.fk()
    rig.turn('head', SIDE, drift(t * 0.6, seed + 33) * 0.9 * D * nod); rig.turn('head', AHEAD, drift(t * 0.5, seed + 41) * 0.8 * D * nod); rig.fk()
    this.look(dt, asleep)

    // hands resting on a lap stay there when the body above them tips over or breathes
    const rest = Math.max(asleep, seated * 0.9)
    if (rest > 0.01) for (const s of ['L', 'R'] as const) {
      const waving = THREE.MathUtils.smoothstep((this.palm[s].y - rig.p.hips.y) / leg, 0.16, 0.34)
      if (waving < 1) this.grip(s, this.palm[s], this.palmQ[s], this.pole.set(s === 'L' ? 1 : -1, -0.6, -0.5), rest * (1 - waving))
    }
    // hands that hold something stay on it while the body breathes
    for (const p of this.poses.values()) {
      if (p.now <= 0 || !p.pose.hold) continue
      const w = p.now * p.now * (3 - 2 * p.now)
      for (const s of ['L', 'R'] as const) { const h = p.pose.hold[s]; if (h) this.grip(s, h.on ? rig.carried(h.on, h.at, a2) : h.at, h.turn, h.pole, w) }
    }
    for (const s of ['L', 'R'] as const) {
      const r = this.reaching[s]
      r.now += (r.want - r.now) * (1 - Math.exp(-dt * 6))
      if (r.now < 0.002 || !r.at) continue
      if (s === 'L' || this.reaching.L.now < 0.002) { this.root.updateWorldMatrix(true, false); inv.copy(this.root.matrixWorld).invert() }
      a1.copy(r.at).applyMatrix4(inv)
      this.grip(s, a1, null, a2.set(s === 'L' ? 0.5 : -0.5, -1, -0.4), r.now * r.now * (3 - 2 * r.now))
    }
    // feet last: whatever the hips did, the soles stay where the clip put them
    for (const s of ['L', 'R'] as const) {
      rig.q[`foot${s}`].copy(this.footQ[s])
      rig.reach(`thigh${s}`, `calf${s}`, `foot${s}`, this.foot[s], null, planted)
    }

    r1.copy(rig.q.head).multiply(this.headRestInv)
    this.frame.set(r1.x, r1.y, r1.z, r1.w)
    this.fresh = false
  }

  private grip(s: Side, at: THREE.Vector3, turn: THREE.Quaternion | null, pole: THREE.Vector3, w: number) {
    const { rig } = this
    const fore = rig.q[`forearm${s}`], hand = rig.q[`hand${s}`]
    if (turn) hand.slerp(turn, w)
    r2.copy(fore).invert()
    rig.reach(`arm${s}`, `forearm${s}`, `hand${s}`, at, pole, w)
    // nobody said how the hand should face, so it goes where the forearm takes it
    if (!turn) { hand.premultiply(r2.premultiply(fore)); rig.settle(`hand${s}`) } else rig.shareTwist(s)
  }

  /** one frame of a clip, kept once for everyone: rotations only depend on the clip */
  private stillPose(s: NonNullable<Pose['still']>, w: number) {
    const key = `${s.clip}@${s.time}`
    let f = still.get(key)
    if (!f) {
      f = { q: {}, hips: new THREE.Vector3(), footL: new THREE.Vector3(), footR: new THREE.Vector3(), footQ: { L: null, R: null } }
      for (const track of this.lib.get(s.clip)!.tracks) {
        const [node] = track.name.split('.')
        const v = (track as any).createInterpolant().evaluate(s.time)
        if (node === 'atHips') f.hips.fromArray(v)
        else if (node === 'atFootL') f.footL.fromArray(v)
        else if (node === 'atFootR') f.footR.fromArray(v)
        else f.q[node] = new THREE.Quaternion().fromArray(v)
      }
      still.set(key, f)
    }
    const { leg } = this.rig.body
    for (const k in f.q) {
      const legs = /thigh|calf|foot|toe|root|hips/.test(k), arm = /shoulder|arm|hand|\d[LR]$/.test(k)
      const a = legs ? (s.legs ? 1 : 0) : arm ? (s.arms ? 1 - this.lifted[k.at(-1) as Side] : 0) : s.trunk
      if (a > 0) this.bones[k].quaternion.slerp(f.q[k], a * w)
    }
    if (s.legs) {
      this.bones.root.position.lerp(a1.copy(f.hips).multiplyScalar(leg), w)
      this.foot.L.lerp(a1.copy(f.footL).multiplyScalar(leg), w)
      this.foot.R.lerp(a1.copy(f.footR).multiplyScalar(leg), w)
    }
  }

  /** eyes jump first, the head follows, the chest only for things far to the side */
  private look(dt: number, asleep: number) {
    const { rig } = this
    const want = this.lookWeight * (1 - asleep)
    this.gazeWeight += (want - this.gazeWeight) * (1 - Math.exp(-dt * 6))
    let yaw = 0, pitch = 0, twist = 0
    const seen = this.target !== null && this.gazeWeight > 0.002
    if (seen) {
      this.root.updateWorldMatrix(true, false)
      a4.copy(this.target!).applyMatrix4(inv.copy(this.root.matrixWorld).invert())
      // where the clip already points the head, and where the target is, both from the head
      r1.copy(rig.q.head).multiply(this.headRestInv)
      a1.copy(AHEAD).applyQuaternion(r1)
      a2.copy(a4).sub(a3.copy(this.eyeOffset.L).add(this.eyeOffset.R).multiplyScalar(0.5).applyQuaternion(r1).add(rig.p.head))
      const chest = r2.copy(rig.q.chest).multiply(a5.copy(rig.body.restQ.chest).invert())
      const facing = Math.atan2(a3.copy(AHEAD).applyQuaternion(chest).x, a3.z)
      const headYaw = Math.atan2(a1.x, a1.z), headPitch = Math.asin(clamp(a1.y, -1, 1))
      const aimYaw = wrap(Math.atan2(a2.x, a2.z) - facing), aimPitch = Math.atan2(a2.y, Math.hypot(a2.x, a2.z))
      // nobody looks through the back of their own head
      const reachable = 1 - THREE.MathUtils.smoothstep(Math.abs(aimYaw) / D, 115, 155)
      const w = this.gazeWeight * reachable
      const lazy = (v: number, free: number) => Math.sign(v) * Math.max(0, Math.abs(v) - free)
      twist = clamp(lazy(aimYaw, 38 * D) * 0.45, -20 * D, 20 * D) * w
      yaw = (clamp(lazy(aimYaw, 6 * D), -62 * D, 62 * D) - wrap(headYaw - facing)) * w - twist * 0.6
      pitch = (clamp(lazy(aimPitch, 5 * D), -36 * D, 30 * D) - headPitch) * w
    }
    spring(this.twist, twist, 0.75, dt); spring(this.yaw, yaw, 0.42, dt); spring(this.pitch, pitch, 0.42, dt)
    rig.turn('spine1', UP, this.twist[0] * 0.45); rig.fk()
    rig.turn('chest', UP, this.twist[0] * 0.55); rig.fk()
    const share = (b: Chain, k: number) => {
      rig.turn(b, UP, this.yaw[0] * k)
      // nod about the ears, wherever the face points now
      a1.copy(SIDE).applyAxisAngle(UP, this.yaw[0] * 0.8)
      rig.turn(b, a1, -this.pitch[0] * k)
      rig.fk()
    }
    share('neck', 0.42); share('head', 0.58)

    const f = this.faceRig
    f.asleep = asleep
    if (seen) { this.aim('L', this.aimL); this.aim('R', this.aimR) }
    f.update(dt, this.t, seen ? this.aimL : null, seen ? this.aimR : null, seen ? this.gazeWeight : 0)
  }
  private readonly aimL = [0, 0]; private readonly aimR = [0, 0]
  /** yaw and pitch from one eye to the target, in the head's frame */
  private aim(s: Side, out: number[]) {
    r1.copy(this.rig.q.head).multiply(this.headRestInv)
    a1.copy(this.eyeOffset[s]).applyQuaternion(r1).add(this.rig.p.head)
    a1.subVectors(a4, a1).applyQuaternion(r1.invert())
    const yaw = Math.atan2(a1.x, a1.z)
    // out of sight: let the eyes come home instead of pinning them in the corner
    const lost = THREE.MathUtils.smoothstep(Math.abs(yaw) / D, 60, 100)
    out[0] = yaw * (1 - lost)
    out[1] = Math.atan2(a1.y, Math.hypot(a1.x, a1.z)) * (1 - lost)
  }

  dispose() {
    this.root.removeFromParent()
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.root)
    this.mesh.skeleton.dispose()
  }
}
const a5 = new THREE.Quaternion()
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
/** critically damped, frame rate independent */
function spring(s: number[], to: number, time: number, dt: number) {
  const w = 4.6 / time, e = Math.exp(-w * dt), d = s[0] - to, k = (s[1] + w * d) * dt
  s[1] = (s[1] - w * k) * e
  s[0] = to + (d + k) * e
}

export async function person(id: PersonId, o: PersonOptions = {}): Promise<Person> {
  if (!(id in people)) throw new Error(`@core/people: nobody called "${id}"`)
  const [tpl, lib] = await Promise.all([template(id, !!o.light), clips(file(`${base}clips.bin`))])
  return new Someone(id, tpl, lib, o.seed ?? ++born)
}
