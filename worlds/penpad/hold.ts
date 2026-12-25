// A hand with a pen in it. The point is always exactly where the pointer is; everything behind it has weight and
// comes along a little later. The hand hangs from the pen, never the other way round.
import * as THREE from 'three/webgpu'
import { hand, type Hand, type HandPose } from '@core/hand'
import { clamp, damp, drift } from '@core/feel'

// Solved against the skin, from where the visitor's eyes are: forefinger along the barrel, thumb across from it, the
// middle finger under it, little finger, ring finger and the side of the hand down on the paper, nothing to see
// through between them, and the last two letters in the open. Change one number and the pen floats.
const GRIP: HandPose = {
  thumb: { out: 50, drop: 57, roll: 82, mcp: 35, ip: 40 },
  index: { mcp: 75, pip: 24, dip: 17, spread: 10 }, middle: { mcp: 82, pip: 31, dip: 8, spread: -8 },
  ring: { mcp: 68, pip: 56, dip: 39, spread: 1 }, pinky: { mcp: 54, pip: 82, dip: 38, spread: 0 }, cup: 0.55, wrist: 34,
}
/** The same for a highlighter, twice as thick. */
const FAT: HandPose = {
  thumb: { out: 49, drop: 62, roll: 93, mcp: 32, ip: 40 },
  index: { mcp: 73, pip: 18, dip: 18, spread: 9 }, middle: { mcp: 71, pip: 49, dip: 8, spread: -7 },
  ring: { mcp: 63, pip: 70, dip: 23, spread: 1 }, pinky: { mcp: 52, pip: 98, dip: 42, spread: 0 }, cup: 0.55, wrist: 34,
}
/** The pencil laid over for shading: the fingers slide out along it and the hand settles lower. */
const SHADE: HandPose = {
  thumb: { out: 48, drop: 65, roll: 91, mcp: 33, ip: 40 },
  index: { mcp: 78, pip: 24, dip: 10, spread: 10 }, middle: { mcp: 83, pip: 30, dip: 8, spread: -9 },
  ring: { mcp: 67, pip: 62, dip: 32, spread: 1 }, pinky: { mcp: 42, pip: 88, dip: 42, spread: 0 }, cup: 0.55, wrist: 30,
}
const LOOSE: HandPose = {
  thumb: { out: 56, drop: 52, roll: 80, mcp: 22, ip: 18 },
  index: { mcp: 60, pip: 18, dip: 10, spread: 9 }, middle: { mcp: 66, pip: 28, dip: 8, spread: -5 },
  ring: { mcp: 56, pip: 46, dip: 30, spread: 1 }, pinky: { mcp: 44, pip: 62, dip: 34, spread: -2 }, cup: 0.42, wrist: 34,
}
/**
 * In the hand's own space: where the fingers meet on the barrel, which way it runs, and which way the ceiling is. `from`
 * is where the barrel leans, radians round from straight at the visitor: a pen that leans at your eyes hides its own point.
 */
interface Fit { meet: THREE.Vector3; runs: THREE.Vector3; ceiling: THREE.Vector3; from: number }
const THIN: Fit = { meet: new THREE.Vector3(-0.0196, -0.0776, -0.0781), runs: new THREE.Vector3(-0.3471, 0.9317, -0.1068).normalize(), ceiling: new THREE.Vector3(-0.8460, 0.4421, -0.2981).normalize(), from: 1.318 }
const THICK: Fit = { meet: new THREE.Vector3(-0.0211, -0.0765, -0.0816), runs: new THREE.Vector3(-0.3366, 0.9416, -0.0045).normalize(), ceiling: new THREE.Vector3(-0.8512, 0.4709, -0.2319).normalize(), from: 1.343 }
const LAID: Fit = { meet: new THREE.Vector3(-0.0185, -0.0815, -0.0770), runs: new THREE.Vector3(-0.2488, 0.9686, 0.0037).normalize(), ceiling: new THREE.Vector3(-0.8435, 0.4521, -0.2901).normalize(), from: 1.145 }
/** How the hand stands on the paper when the pen leans its own way. */
function stand(f: Fit) {
  const flat = new THREE.Vector3().copy(f.runs).addScaledVector(f.ceiling, -f.runs.dot(f.ceiling)).normalize()
  const from = new THREE.Vector3(Math.sin(f.from), 0, Math.cos(f.from)), sky = new THREE.Vector3(0, 1, 0)
  const own = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(f.ceiling, flat), f.ceiling, flat)
  const world = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(sky, from), sky, from)
  return new THREE.Quaternion().setFromRotationMatrix(world.multiply(own.transpose()))
}

export interface Hold {
  hand: Hand
  /** World point of the pen, exact. */
  tip: THREE.Vector3
  /** Which way the barrel points when nothing pulls on it. */
  axis: THREE.Vector3
  /** Metres from the point to the fingers, eased. */
  reach: number
  /** 1 grips, 0 lets go. */
  grip: number
  /** 0 on its point .. 1 laid over, for shading. */
  lay: number
  heft: number
  /** 1 when the hand is off to the left: the elbow goes that way too, round the sheet and not over it. */
  across: number
  /** Little knocks from the paper. */
  rattle: number
  /** Barrel direction right now. */
  dir: THREE.Vector3
  attach(pen: THREE.Object3D | null, radius?: number): void
  /** The way the pen lay when the fingers closed on it. They keep their own angle and turn the pen into it. */
  lay0: THREE.Vector3
  /** 0 the pen still points the way it lay .. 1 it sits in the hand to write. */
  own: number
  readonly pen: THREE.Object3D | null
  visible: boolean
  /** Forget all lag, once, before showing it. */
  snap(): void
  update(dt: number): void
}

export async function hold(scene: THREE.Scene): Promise<Hold> {
  const h = await hand({ side: 'right', skin: 'brown', sleeve: 'shirt', sleeveLength: 0.36, pose: GRIP })
  h.life = 0
  h.root.position.set(0, 0, 0)
  h.root.quaternion.identity()
  h.elbow = null
  h.snap()
  h.life = 0.35
  scene.add(h.root)

  const G = THIN.meet.clone(), thin = stand(THIN), thick = stand(THICK), base = thin.clone()
  const natural = THIN.runs.clone().applyQuaternion(thin), leans = natural.clone(), leansFat = THICK.runs.clone().applyQuaternion(thick)

  const lagP = new THREE.Vector3(), lagV = new THREE.Vector3(), lastTip = new THREE.Vector3()
  const swing = new THREE.Vector3(), swingV = new THREE.Vector3()
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), g = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const twist = new THREE.Quaternion()
  const shade = stand(LAID), laid = LAID.runs.clone().applyQuaternion(shade)
  const want = new THREE.Vector3()
  let pen: THREE.Object3D | null = null
  let fat = 0, girth = 0, grip = 1, posed: HandPose = GRIP, time = 0, fresh = true, reachNow = 0.0445, layNow = 0
  h.elbow = new THREE.Vector3(0.3, 0.03, 0.42)
  const elbowHome = h.elbow.clone(), round = new THREE.Vector3()
  let acrossNow = 0

  const shape = () => grip <= 0.5 ? LOOSE : fat > 0.5 ? FAT : s.lay > 0.5 ? SHADE : GRIP

  const s: Hold = {
    hand: h, tip: new THREE.Vector3(0, 0.1, 0.3), axis: natural.clone(), reach: 0.0445, grip: 1, lay: 0, lay0: new THREE.Vector3(0, 1, 0), own: 1, across: 0, heft: 0.6, rattle: 0, dir: natural.clone(),
    visible: true,
    get pen() { return pen },
    attach(p, radius = 0.0044) {
      pen = p
      fat = clamp((radius - 0.0044) / 0.0038, 0, 1)
      if (p) scene.add(p)
    },
    snap() { fresh = true; reachNow = s.reach; grip = s.grip; posed = shape(); h.pose(posed, 0); h.snap() },
    update(dt) {
      time += dt
      h.root.visible = s.visible
      if (fresh) { lastTip.copy(s.tip); lagP.set(0, 0, 0); lagV.set(0, 0, 0); swing.set(0, 0, 0); swingV.set(0, 0, 0); fresh = false; s.dir.copy(s.axis) }
      grip = s.grip
      const next = shape()
      if (next !== posed) h.pose(posed = next, next === SHADE || posed === SHADE ? 0.34 : next === LOOSE ? 0.2 : 0.16)
      girth = damp(girth, fat, 12, dt)
      G.lerpVectors(THIN.meet, THICK.meet, girth)
      base.slerpQuaternions(thin, thick, girth)
      leans.lerpVectors(natural, leansFat, girth).normalize()
      reachNow = damp(reachNow, s.reach, 11, dt)
      layNow = damp(layNow, s.lay, 7, dt)
      if (layNow > 0.001) {
        G.lerp(LAID.meet, layNow)
        base.slerp(shade, layNow)
        leans.lerp(laid, layNow).normalize()
      }

      // the wrist: where the fingers would like to be, minus the distance they have not covered yet
      v.subVectors(s.tip, lastTip)
      lastTip.copy(s.tip)
      lagP.sub(v)
      const w = 58 - s.heft * 20
      spring(lagP, lagV, w, 0.82, dt)
      if (lagP.length() > 0.013) lagP.setLength(0.013)
      // the far end of the barrel swings later still
      swing.addScaledVector(v, -0.55)
      spring(swing, swingV, 30 - s.heft * 9, 0.5, dt)
      if (swing.length() > 0.02) swing.setLength(0.02)

      want.copy(s.axis)
      if (layNow > 0.001) want.lerp(laid, layNow).normalize()
      g.copy(want).multiplyScalar(reachNow).add(lagP)
      s.dir.copy(g).addScaledVector(want, 0.05).addScaledVector(swing, 0.8).normalize()
      const shake = s.rattle * 0.012
      s.dir.x += drift(time * 41, 3) * shake + drift(time * 0.5, 7) * 0.006
      s.dir.z += drift(time * 37, 5) * shake + drift(time * 0.43, 8) * 0.006
      s.dir.normalize()

      // turn the natural hold so that its pen line lies along this one
      q.setFromUnitVectors(leans, s.dir).multiply(q2.copy(base))
      h.elbow!.copy(elbowHome)
      h.elbow!.x += clamp((s.tip.x - 0.02) * 0.55, -0.12, 0.14)
      h.elbow!.z += clamp(s.tip.z * 0.35, -0.12, 0.06)
      h.elbow!.y += Math.max(0, s.tip.y - 0.02) * 0.12
      acrossNow = damp(acrossNow, s.across, 20, dt)
      if (acrossNow > 0.001) h.elbow!.lerp(round.set(s.tip.x + 0.025, 0.05, s.tip.z + 0.29), acrossNow)
      h.root.quaternion.copy(q)
      v.copy(G).applyQuaternion(q)
      h.root.position.copy(s.tip).addScaledVector(s.dir, reachNow).sub(v)
      if (s.visible) h.update(dt)

      if (pen) {
        // turned about the place where the fingers have it
        v.copy(s.dir)
        if (s.own < 1) v.lerp(s.lay0, 1 - s.own).normalize()
        pen.position.copy(s.tip).addScaledVector(s.dir, reachNow).addScaledVector(v, -reachNow)
        pen.quaternion.setFromUnitVectors(up, v)
        // the clip and the nib keep facing the same way in the fingers
        twist.setFromAxisAngle(up, pen.userData.twist ?? 0)
        pen.quaternion.multiply(twist)
      }
    },
  }
  return s
}

function spring(x: THREE.Vector3, vel: THREE.Vector3, w: number, damping: number, dt: number) {
  const n = Math.max(1, Math.ceil(dt * w * 0.6)), k = dt / n
  for (let i = 0; i < n; i++) {
    vel.addScaledVector(x, -w * w * k).multiplyScalar(Math.max(0, 1 - 2 * damping * w * k))
    x.addScaledVector(vel, k)
  }
}
