import * as THREE from 'three/webgpu'
import { drift } from './rig.ts'

/** Blendshapes in the files, plus three that move pairs: 'blink' and 'smile', and 'talk', which chatters without words. */
export type Shape =
  | 'blinkL' | 'blinkR' | 'squint' | 'wide' | 'lidsDown' | 'lidsUp' | 'browUp' | 'browInnerUp' | 'browDown' | 'cheekSquint'
  | 'smileL' | 'smileR' | 'frown' | 'jawOpen' | 'mouthClose' | 'mouthPress' | 'pucker' | 'stretch' | 'upperLipUp' | 'lowerLipDown'
  | 'noseSneer' | 'cheekPuff' | 'aa' | 'ee' | 'ih' | 'oh' | 'oo' | 'ff' | 'pp' | 'ss'
export type FaceShape = Shape | 'blink' | 'smile' | 'talk'

const VISEMES: Shape[] = ['aa', 'ee', 'ih', 'oh', 'oo', 'ff', 'pp', 'ss', 'aa', 'ih', 'ee']
const D = Math.PI / 180

/** Gaze, lids, blinks and expression. Angles are in the head's own frame: + yaw to the person's left, + pitch up. */
export class Face {
  readonly want: Partial<Record<Shape, number>> = {}
  readonly posed: Partial<Record<Shape, number>> = {}
  readonly gazeL = new THREE.Vector4(0, 0, 0, 1)
  readonly gazeR = new THREE.Vector4(0, 0, 0, 1)
  talk = 0
  asleep = 0
  private readonly now: Partial<Record<Shape, number>> = {}
  private readonly keys: Shape[]
  private nextBlink: number
  private blinkAt = -1
  private blinkFor = 0.26
  private again = false
  private jx = 0; private jy = 0
  private nextJitter = 0
  private wx = 0; private wy = 0
  private nextWander = 0
  private eL = [0, 0]; private eR = [0, 0]
  private viseme: Shape = 'aa'
  private nextViseme = 0
  private stress = 0

  constructor(private readonly meshes: THREE.Mesh[], private readonly rnd: () => number, private readonly seed: number, private readonly rest: [yaw: number, pitch: number]) {
    this.keys = [...new Set(meshes.flatMap((m) => Object.keys(m.morphTargetDictionary ?? {})))] as Shape[]
    this.nextBlink = rnd() * 3
  }

  set(w: Partial<Record<FaceShape, number>>) {
    for (const k in w) {
      const x = w[k as FaceShape]!
      if (k === 'blink') { this.want.blinkL = x; this.want.blinkR = x }
      // 1 is as glad as a face gets
      // nobody smiles evenly, and a smile without the eyes is a grimace
      else if (k === 'smile') { const s = Math.min(x, 1.1); this.want.smileL = s * (this.seed % 2 > 1 ? 1 : 0.93); this.want.smileR = s * (this.seed % 2 > 1 ? 0.93 : 1); this.want.cheekSquint = s * 0.85; this.want.squint = s * 0.3 }
      else if (k === 'talk') this.talk = x
      else this.want[k as Shape] = x
    }
  }

  blink() { if (this.blinkAt < 0) this.blinkAt = 0 }

  /** `aimL`/`aimR` are yaw, pitch to the target from each eye, or null to let the eyes wander */
  update(dt: number, t: number, aimL: number[] | null, aimR: number[] | null, weight: number) {
    const r = this.rnd
    if (t > this.nextJitter) { this.nextJitter = t + 0.25 + r() * 0.9; this.jx = (r() - 0.5) * 2.6 * D; this.jy = (r() - 0.5) * 1.8 * D }
    if (t > this.nextWander) {
      this.nextWander = t + 0.7 + r() * r() * 5
      const far = Math.hypot(this.wx, this.wy)
      this.wx = (r() - 0.5) * 26 * D; this.wy = (r() - 0.62) * 13 * D
      if (Math.abs(Math.hypot(this.wx, this.wy) - far) > 9 * D && r() < 0.5) this.blink()
    }
    const free = 1 - weight
    const eye = (e: number[], aim: number[] | null) => {
      const x = (aim ? aim[0] * weight : 0) + this.wx * (aim ? free : 1) + this.jx, y = (aim ? aim[1] * weight : 0) + this.wy * (aim ? free : 1) + this.jy
      const k = 1 - Math.exp(-dt * 42)
      if (Math.abs(x - e[0]) > 14 * D && this.blinkAt < 0 && r() < 0.03) this.blink()
      e[0] += (THREE.MathUtils.clamp(x, -34 * D, 34 * D) - e[0]) * k
      e[1] += (THREE.MathUtils.clamp(y, -26 * D, 20 * D) - e[1]) * k
    }
    eye(this.eL, aimL); eye(this.eR, aimR)
    // looking straight ahead, both irises sit a few degrees outwards
    quat(this.gazeL, this.eL[0] + this.rest[0], this.eL[1] + this.rest[1]); quat(this.gazeR, this.eR[0] - this.rest[0], this.eR[1] + this.rest[1])

    // blink: down in 80 ms, up slower
    if (this.blinkAt < 0 && t > this.nextBlink) { this.blinkAt = 0; this.blinkFor = 0.22 + r() * 0.12; this.again = r() < 0.14 }
    let lid = 0
    if (this.blinkAt >= 0) {
      this.blinkAt += dt / this.blinkFor
      const x = this.blinkAt
      lid = x < 0.3 ? smooth(x / 0.3) : x < 0.42 ? 1 : 1 - smooth((x - 0.42) / 0.58)
      if (x >= 1) { this.blinkAt = -1; this.nextBlink = t + (this.again ? 0.12 : 1.4 + r() * 2 + r() * r() * 5); this.again = false }
    }
    if (t > this.nextViseme) { this.nextViseme = t + 0.07 + r() * 0.11; this.viseme = VISEMES[Math.floor(r() * VISEMES.length)]; this.stress = r() < 0.16 ? 0 : 0.35 + r() * 0.55 }

    const pitch = (this.eL[1] + this.eR[1]) / 2 / D
    const awake = 1 - this.asleep
    // The shapes in the files move the corners of the mouth by 4 mm, which nobody takes for a smile. A real one pulls the mouth wide,
    // undoes the droop at its corners and lets the brows go up a little. Glad eyes are open: squeezed further, half of them look in pain.
    const glad = Math.min(1.1, ((this.now.smileL ?? 0) + (this.now.smileR ?? 0)) / 2)
    // up to about half it is a closed mouth, from there on the teeth show
    const teeth = smooth(THREE.MathUtils.clamp((glad - 0.5) / 0.5, 0, 1))
    for (const k of this.keys) {
      let x = Math.max(this.want[k] ?? 0, this.posed[k] ?? 0)
      let speed = 9
      switch (k) {
        case 'lidsDown': x = Math.max(x, THREE.MathUtils.clamp(-pitch / 24, 0, 1)) * awake; speed = 40; break
        case 'lidsUp': x = Math.max(x, THREE.MathUtils.clamp(pitch / 22, 0, 1)) * awake; speed = 40; break
        case 'browInnerUp': x += 0.05 + 0.05 * drift(t * 0.5, this.seed); break
        case 'browUp': x += Math.max(0, pitch / 90) * awake + this.talk * 0.12 * Math.max(0, drift(t * 1.7, this.seed + 3)) + 0.17 * glad * awake; break
        case 'smileL': x += 0.05 + 0.03 * drift(t * 0.3, this.seed + 1); break
        case 'smileR': x += 0.035 + 0.03 * drift(t * 0.3, this.seed + 2); break
        case 'mouthPress': x += 0.06 * Math.max(0, drift(t * 0.4, this.seed + 7)) * (1 - this.talk); break
        case 'squint': x += 0.08; break
      }
      if (this.talk > 0 && k === this.viseme) { x += this.talk * this.stress; speed = 22 }
      else if (this.talk > 0 && VISEMES.includes(k)) speed = 16
      const was = this.now[k] ?? x
      let y = was + (x - was) * (1 - Math.exp(-dt * speed))
      this.now[k] = y
      // nobody holds their eyes fully open: the resting lid covers the top of the iris
      if (k === 'blinkL' || k === 'blinkR') { const rest = (0.13 + 0.07 * ((this.seed * 3.7) % 1) + 0.06 * glad) * (1 - Math.min(1, this.now.wide ?? 0)); y = Math.max(rest + (1 - rest) * Math.max(y, lid * awake), this.asleep) }
      // flattens towards the top: pulled further than 1.45 the corners tear open into a dark hook
      if (k === 'smileL' || k === 'smileR') y *= 1 + 1.1 * glad - 0.65 * glad * glad
      else if (k === 'upperLipUp') y = Math.max(y, 0.28 * teeth)
      else if (k === 'jawOpen') y = Math.max(y, 0.04 * teeth)
      else if (k === 'frown') y -= (0.14 + 0.72 * glad) * awake
      else if (k === 'stretch') y += 0.8 * glad
      // at rest most of these faces look cross
      else if (k === 'browDown') y -= (0.3 + 0.25 * glad) * awake
      for (const m of this.meshes) { const i = m.morphTargetDictionary![k]; if (i !== undefined) m.morphTargetInfluences![i] = y }
    }
  }
}

const smooth = (x: number) => x * x * (3 - 2 * x)
function quat(q: THREE.Vector4, yaw: number, pitch: number) {
  // yaw about y, then pitch about x (looking up is a negative turn about +x)
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cx = Math.cos(-pitch / 2), sx = Math.sin(-pitch / 2)
  q.set(cy * sx, sy * cx, -sy * sx, cy * cx)
}
