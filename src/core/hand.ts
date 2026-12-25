// A first-person hand. See docs/HANDS.md.
import * as THREE from 'three/webgpu'
import { loadAsset, type Asset } from './hand/asset'
import { hairMesh } from './hand/hair'
import { skinMaterials } from './hand/material'
import { palmPatch } from './hand/palm'
import { DOF, FIST, POSES, complete, flatten, slot } from './hand/poses'
import { makeRig } from './hand/rig'
import { sleeveMesh } from './hand/sleeve'
import { Springs, springQ, springV, wobble } from './hand/spring'
import type {
  Capsule, Finger, HandPose, PalmPatch, PoseName, ReachOptions, Side, SkinTone, SkinUniforms, Sleeve, Tip,
} from './hand/types'
import { FINGERS } from './hand/types'

export type { Capsule, Finger, FingerPose, HandPose, PalmPatch, PoseName, ReachOptions, SkinTone, SkinUniforms, Sleeve, ThumbPose, Tip } from './hand/types'
export { FINGERS } from './hand/types'
export { POSES } from './hand/poses'
export const POSE_NAMES = Object.keys(POSES) as PoseName[]

export interface HandOptions {
  side?: Side
  skin?: SkinTone
  sleeve?: Sleeve
  /** cloth colour, when the sleeve's own will not do */
  sleeveColor?: THREE.ColorRepresentation
  /** Metres of cloth from the wrist up. 0.285 by default; 0.36 covers the elbow of a long reach. */
  sleeveLength?: number
  /** start in this pose, default 'rest' */
  pose?: PoseName | HandPose
  /**
   * Another hand of the same skin, as bare as this one. The two then share one material, and with it everything in `skin`:
   * a second, third or fourth hand costs no shaders.
   */
  like?: Hand
}

export interface Hand {
  /** origin at the wrist, fingers along -Z, palm down (-Y) */
  root: THREE.Group
  mesh: THREE.SkinnedMesh
  material: THREE.MeshPhysicalNodeMaterial
  nails: THREE.MeshPhysicalNodeMaterial
  side: Side
  skin: SkinUniforms
  joint(name: XRHandJoint): THREE.Object3D
  /** eased blend, default 0.45 s */
  pose(p: PoseName | HandPose, seconds?: number): void
  /** 0 straight .. 1 closed, layered over the pose. Pass null to give the finger back to the pose. */
  curl(finger: Finger, amount: number | null): void
  /** put a fingertip pad (or the palm) on a point in world space; the wrist and forearm follow with weight */
  reach(target: THREE.Vector3, normal?: THREE.Vector3, o?: ReachOptions): void
  /** stop reaching: root stays where it is and belongs to you again */
  release(): void
  /** drive the wrist itself through the same springs */
  place(position: THREE.Vector3, quaternion?: THREE.Quaternion, lag?: number): void
  /** drop all lag: jump to the current target and pose */
  snap(): void
  /**
   * Hang a prop here. It sits between the thumb and index pads with -Z running out past the fingertips (a match, a
   * pinched thread), leans back into the web of the thumb for 'holdPen', and lies through the fist with -Z out on
   * the thumb side for 'holdHandle'.
   */
  held: THREE.Object3D
  /** where the elbow is, in world space. The forearm points here. Null follows the pose's own wrist angle. */
  elbow: THREE.Vector3 | null
  /** world position of a fingertip pad or the middle of the palm */
  tip(which: Tip, out?: THREE.Vector3): THREE.Vector3
  /** world velocity of the pad last used by reach (index by default), m/s */
  tipVelocity: THREE.Vector3
  /** 0..1 scale on tremor, breathing and finger trailing */
  life: number
  capsules(): Capsule[]
  palmPatch(): PalmPatch
  /** springs, tremor, breathing sway */
  update(dt: number): void
  dispose(): void
}

const RAD = Math.PI / 180
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

export async function hand(o: HandOptions = {}): Promise<Hand> {
  const side = o.side ?? 'right'
  const asset = await loadAsset(side)
  const look = (o.like && worn.get(o.like)?.look) ?? await skinMaterials(o.skin ?? 'brown', side, asset)
  return build(asset, look, side, o)
}

const worn = new WeakMap<Hand, { look: Awaited<ReturnType<typeof skinMaterials>>; hair: THREE.Material }>()

function build(asset: Asset, look: Awaited<ReturnType<typeof skinMaterials>>, side: Side, o: HandOptions): Hand {
  const s = side === 'left' ? -1 : 1
  const root = new THREE.Group(); root.name = `hand-${side}`
  const rig = makeRig(asset, side, root)
  const mesh = new THREE.SkinnedMesh(asset.geometry, look.materials)
  mesh.name = 'skin'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = asset.geometry.boundingSphere!.clone()
  mesh.boundingBox = asset.geometry.boundingBox!.clone()
  root.add(mesh)
  mesh.bind(rig.skeleton, new THREE.Matrix4())
  const first = o.like && worn.get(o.like), occlude = first ? look.lend(mesh, asset) : look.occlude
  const hair = hairMesh(asset, side, o.skin ?? 'brown', look.uniforms, look.covered, rig.skeleton, first?.hair), sleeve = o.sleeve && o.sleeve !== 'none' ? sleeveMesh(asset, o.sleeve, rig.skeleton, o.sleeveColor, o.sleeveLength) : null
  root.add(hair); if (sleeve) { root.add(sleeve.mesh); look.covered.value = sleeve.edge }

  const held = new THREE.Group(); held.name = 'held'; root.add(held)
  let holding: 'tips' | 'pen' | 'fist' = 'tips'

  // --- pose layer: every degree of freedom eases toward the pose, then hangs on its own soft spring
  const from = new Float32Array(DOF), to = new Float32Array(DOF), eased = new Float32Array(DOF), dof = new Float32Array(DOF)
  const fist = flatten(FIST), dofs = new Springs(DOF), trail = new Springs(10)
  const curls: Record<Finger, number> = { thumb: -1, index: -1, middle: -1, ring: -1, pinky: -1 }
  const curlAmt = new Springs(5), curlMix = new Springs(5)
  let poseT = 1, poseD = 0
  const wanted = (p: PoseName | HandPose) => (typeof p === 'string' ? POSES[p] : complete(p))
  flatten(wanted(o.pose ?? 'rest'), to); from.set(to); eased.set(to); dofs.x.set(to)

  // --- wrist
  const goal = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0), heading = new THREE.Vector3()
  const soft = new THREE.Vector3(), softV = new THREE.Vector3(), softN = new THREE.Vector3(0, 1, 0), softNV = new THREE.Vector3()
  const R = new THREE.Quaternion(), RS = new THREE.Quaternion(), RV = new THREE.Vector3(), Rgoal = new THREE.Quaternion(), wristP = new THREE.Vector3()
  const placeQ = new THREE.Quaternion(), armQ = new THREE.Quaternion(), armV = new THREE.Vector3(), armGoal = new THREE.Quaternion()
  let mode: 'free' | 'reach' | 'place' = 'free', tip: Tip = 'index', lag = 0.07, press = 0, pitch = 0, hasHeading = false, fresh = true
  const prev = new THREE.Vector3(), vel = new THREE.Vector3(), lastTip = new THREE.Vector3()
  const parentInv = new THREE.Matrix4(), parentQ = new THREE.Quaternion()
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4()
  let time = Math.random() * 40, primed = false

  const padRoot = (which: Tip, out: THREE.Vector3) => {
    const p = asset.pads[which]
    return out.fromArray(p.p).applyQuaternion(rig.Q[p.joint]).add(rig.P[p.joint])
  }
  const J = (n: string) => rig.P[rig.index.get(n)!], hy = new THREE.Vector3(), hz = new THREE.Vector3(), hx = new THREE.Vector3(), hp = new THREE.Vector3(), hm = new THREE.Matrix4(), hq = new THREE.Quaternion()
  const bones4 = (f: Finger, out: THREE.Vector3) => { out.set(0, 0, 0); for (const n of ['proximal', 'intermediate', 'distal']) out.add(J(`${f}-finger-phalanx-${n}`)); return out.add(J(`${f}-finger-tip`)).multiplyScalar(0.25) }
  const carry = (dt: number) => {
    padRoot('thumb', hx); padRoot('index', hp); hy.subVectors(hp, hx); hp.add(hx).multiplyScalar(0.5)
    if (holding === 'fist') { bones4('index', hz).sub(bones4('pinky', hx)); bones4('middle', hp); hy.set(0, 1, 0) }
    else if (holding === 'pen') hz.copy(hp).sub(J('index-finger-phalanx-proximal')).add(hx.set(s * 0.012, -0.002, -0.004))
    else hz.subVectors(J('index-finger-tip'), J('index-finger-phalanx-distal')).normalize().add(hx.subVectors(J('thumb-tip'), J('thumb-phalanx-distal')).normalize())
    hz.normalize().negate(); hx.crossVectors(hy, hz).normalize(); hy.crossVectors(hz, hx)
    hq.setFromRotationMatrix(hm.makeBasis(hx, hy, hz))
    const k = primed ? 1 - Math.exp(-dt * 26) : 1; held.position.lerp(hp, k); held.quaternion.slerp(hq, k)
  }
  const padNormal = (which: Tip, out: THREE.Vector3) => out.fromArray(asset.pads[which].n).applyQuaternion(rig.Q[asset.pads[which].joint])

  const worldOf = () => {
    root.updateWorldMatrix(true, false)
    if (root.parent) { parentInv.copy(root.parent.matrixWorld).invert(); root.parent.getWorldQuaternion(parentQ).invert() } else { parentInv.identity(); parentQ.identity() }
    root.getWorldPosition(wristP); root.getWorldQuaternion(R)
  }
  const setWorld = () => {
    root.position.copy(wristP).applyMatrix4(parentInv)
    root.quaternion.copy(parentQ).multiply(R)
  }

  /** Where the chosen finger touches a surface with this (root space, inward) direction: the pad when flat, the very tip when steep. */
  const contact = (which: Tip, inward: THREE.Vector3, out: THREE.Vector3) => {
    const p = asset.pads[which]
    out.fromArray(p.n).multiplyScalar(-p.r).add(v3.fromArray(p.p)).applyQuaternion(rig.Q[p.joint]).add(rig.P[p.joint])
    return out.addScaledVector(inward, p.r)
  }

  /** Orientation that brings the chosen pad to the surface with the wrist lying the way the forearm comes in. */
  const aim = () => {
    if (hasHeading) v2.copy(heading)
    else if (hand.elbow) v2.copy(soft).sub(hand.elbow)
    else v2.set(-0.12 * s, -0.35, -1)
    v2.normalize()
    const steep = Math.asin(clamp(-v2.dot(softN), -1, 1))
    // the skin drags, so the hand leads and the finger trails behind the stroke
    v2.addScaledVector(softV, -0.45 * hand.life)
    v2.addScaledVector(softN, -v2.dot(softN))
    if (v2.lengthSq() < 0.01) { v1.set(0, 1, -0.2).addScaledVector(softN, -v1.dot(softN)); v2.addScaledVector(v1, 0.3) }
    v2.normalize()
    // surface frame: y = normal, z = back toward the arm
    m1.makeBasis(v3.crossVectors(softN, v2).negate(), softN, v2.negate()); q1.setFromRotationMatrix(m1)
    let down = 0, roll = 0, yaw = 0
    if (tip !== 'palm') {
      padNormal(tip, v1)
      roll = Math.atan2(v1.x, Math.max(-v1.y, tip === 'thumb' ? 0.35 : 0.8)) * (tip === 'thumb' ? 1 : 0.7)
      q2.setFromAxisAngle(v3.set(0, 0, 1), -roll)
      // direction of the last bone once the hand is rolled: how far it already points down, and how far aside
      v1.set(0, 0, -1).applyQuaternion(rig.Q[asset.pads[tip].joint]).applyQuaternion(q2)
      const bent = Math.atan2(-v1.y, Math.hypot(v1.x, v1.z) * Math.sign(-v1.z || 1))
      yaw = Math.atan2(-v1.x, Math.max(Math.abs(v1.z), 0.5)) * 0.6
      down = clamp(steep * 0.9 + 0.06, 0.26 - bent, 1.95 - bent)
      down = Math.max(down, -0.12)
    }
    down -= pitch * RAD
    Rgoal.copy(q1).multiply(q2.setFromAxisAngle(v3.set(1, 0, 0), -down)).multiply(q1.setFromAxisAngle(v3.set(0, 1, 0), -yaw)).multiply(q1.setFromAxisAngle(v3.set(0, 0, 1), -roll))
  }

  const tilt = (p: Tip) => (p === 'palm' ? -1 : FINGERS.indexOf(p))

  const stepPose = (dt: number) => {
    if (poseT < 1) poseT = poseD <= 0 ? 1 : Math.min(1, poseT + dt / poseD)
    const T = poseT * 1.25
    for (let i = 0; i < DOF; i++) {
      // fingers never move as one: the little finger leads by a breath
      const f = i < 5 ? 0 : i < 21 ? 1 + ((i - 5) >> 2) : 2
      const u = clamp(T - (4 - f) * 0.06, 0, 1), e = u * u * u * (u * (u * 6 - 15) + 10)
      eased[i] = from[i] + (to[i] - from[i]) * e
    }
    for (let f = 0; f < 5; f++) {
      const on = curls[FINGERS[f]] >= 0
      const k = curlMix.step(f, on ? 1 : 0, 14, 1, dt), a = curlAmt.step(f, on ? curls[FINGERS[f]] : curlAmt.x[f], 20, 0.9, dt)
      if (k < 1e-3) continue
      const b = f === 0 ? 0 : 5 + (f - 1) * 4, n = f === 0 ? 5 : 3
      for (let i = b; i < b + n; i++) {
        const straight = f === 0 ? (i < 3 ? to[i] : 0) : 0
        eased[i] += (straight + (fist[i] - straight) * a - eased[i]) * k
      }
    }
    for (let i = 0; i < DOF; i++) dof[i] = dofs.step(i, eased[i], 26 - (i % 4), 0.82, dt)
  }

  const secondary = (dt: number) => {
    const L = hand.life
    v1.copy(vel).applyQuaternion(q1.copy(R).invert())
    const touching = mode === 'reach' ? tilt(tip) : -2
    for (let f = 0; f < 5; f++) {
      const loose = f === touching ? 0.25 : 1, w = 17 - f * 0.9
      const bend = clamp(v1.y * 30 + v1.z * 5, -15, 17) * loose, fan = clamp(v1.x * s * 16, -7, 7) * loose
      const a = trail.step(f, bend, w, 0.55, dt), b = trail.step(5 + f, fan, w, 0.6, dt)
      // slow drift, then the faint 9 Hz shiver every held-out hand has
      const drift = wobble(time * 0.33, f + 1) * 1.5, shiver = wobble(time * 17, f + 11) * 0.11
      const live = (drift + shiver) * loose
      if (f === 0) { dof[1] += (a * 0.35 + live * 0.6) * L; dof[0] += b * 0.5 * L; dof[3] += live * L; dof[4] += (a * 0.4 + live) * L } else {
        const k = 5 + (f - 1) * 4
        dof[k] += (a + live) * L; dof[k + 1] += (a * 0.7 + live * 1.1) * L; dof[k + 2] += (a * 0.4 + live * 0.5) * L; dof[k + 3] += b * L
      }
    }
  }

  const caps: Capsule[] = asset.capsules.map((c) => ({ joint: asset.joints[c.joint].name, finger: c.finger as Capsule['finger'], a: new THREE.Vector3(), b: new THREE.Vector3(), r: c.r }))
  let patch: PalmPatch | null = null

  const hand: Hand = {
    root, mesh, held, material: look.skin, nails: look.nails, side, skin: look.uniforms,
    elbow: null, life: 1, tipVelocity: new THREE.Vector3(),
    joint: (name) => rig.bones[rig.index.get(name)!],
    pose(p, seconds = 0.45) {
      from.set(eased); flatten(wanted(p), to); poseT = 0; poseD = seconds
      holding = p === 'holdPen' ? 'pen' : p === 'holdHandle' || p === 'grip' ? 'fist' : 'tips'
    },
    curl(finger, amount) {
      if (amount === null) { curls[finger] = -1; return }
      const f = FINGERS.indexOf(finger)
      if (curls[finger] < 0) curlAmt.x[f] = amount
      curls[finger] = clamp(amount, 0, 1.05)
    },
    reach(target, n, r) {
      goal.copy(target); normal.copy(n ?? THREE.Object3D.DEFAULT_UP).normalize()
      const next = r?.tip ?? 'index'
      if (mode !== 'reach' || next !== tip) fresh = true
      mode = 'reach'; tip = next; lag = r?.lag ?? 0.07; press = r?.press ?? 0; pitch = r?.pitch ?? 0
      hasHeading = !!r?.forward; if (r?.forward) heading.copy(r.forward)
    },
    release() { mode = 'free' },
    place(position, quaternion, l = 0.09) {
      if (mode !== 'place') fresh = true
      mode = 'place'; goal.copy(position); lag = l
      if (quaternion) placeQ.copy(quaternion); else root.getWorldQuaternion(placeQ)
    },
    snap() {
      poseT = 1; from.set(to); eased.set(to); dofs.x.set(to); dofs.v.fill(0); trail.x.fill(0); trail.v.fill(0)
      for (let f = 0; f < 5; f++) { curlMix.x[f] = curls[FINGERS[f]] >= 0 ? 1 : 0; curlMix.v[f] = 0; if (curls[FINGERS[f]] >= 0) curlAmt.x[f] = curls[FINGERS[f]]; curlAmt.v[f] = 0 }
      primed = false; hand.update(0)
    },
    tip: (which, out = new THREE.Vector3()) => padRoot(which, out).applyMatrix4(root.matrixWorld),
    capsules() {
      asset.capsules.forEach((c, i) => {
        caps[i].a.fromArray(c.a).applyQuaternion(rig.Q[c.joint]).add(rig.P[c.joint]).applyMatrix4(root.matrixWorld)
        caps[i].b.fromArray(c.b).applyQuaternion(rig.Q[c.to]).add(rig.P[c.to]).applyMatrix4(root.matrixWorld)
      })
      return caps
    },
    palmPatch: () => (patch ??= palmPatch(asset, rig, mesh, root)),
    update(raw) {
      const dt = clamp(raw, 0, 0.05)
      time += dt
      stepPose(dt)
      worldOf()
      secondary(dt)
      if (!primed) { armQ.setFromAxisAngle(v3.set(1, 0, 0), dof[slot.wrist] * RAD).premultiply(R); armV.set(0, 0, 0) }
      rig.arm.copy(q1.copy(R).invert()).multiply(armQ)
      rig.solve(dof)

      const L = hand.life
      const breath = Math.sin(time * 1.55) * 0.6 + Math.sin(time * 0.71 + 1) * 0.4
      if (mode === 'reach') {
        if (fresh || !primed) {
          padRoot(tip, soft).applyQuaternion(R).add(wristP); softV.set(0, 0, 0)
          if (!primed) { soft.copy(goal); softN.copy(normal); softNV.set(0, 0, 0) } else if (fresh) softN.copy(padNormal(tip, v1).negate().applyQuaternion(R)).lerp(normal, 0.5).normalize()
          RS.copy(R); fresh = false
        }
        springV(soft, softV, goal, 2 / Math.max(lag, 1e-3), dt)
        springV(softN, softNV, normal, 15, dt); softN.normalize()
        aim()
        if (!primed) { RS.copy(Rgoal); RV.set(0, 0, 0) } else springQ(RS, RV, Rgoal, 13, dt)
        // sway turns the hand about the contact, so the pad itself never slides
        q1.setFromAxisAngle(v3.set(1, 0, 0), (breath * 0.5 + wobble(time * 0.4, 31) * 0.7) * RAD * L); q2.copy(RS).multiply(q1)
        q1.setFromAxisAngle(v3.set(0, 0, 1), wobble(time * 0.31, 32) * 0.9 * RAD * L); q2.multiply(q1)
        contact(tip, v2.copy(softN).negate().applyQuaternion(q1.copy(q2).invert()), v1).applyQuaternion(q2)
        wristP.copy(soft).addScaledVector(softN, -press).sub(v1); R.copy(q2)
        setWorld()
      } else if (mode === 'place') {
        if (fresh || !primed) { soft.copy(primed ? wristP : goal); softV.set(0, 0, 0); RS.copy(primed ? R : placeQ); RV.set(0, 0, 0); fresh = false }
        springV(soft, softV, goal, 2 / Math.max(lag, 1e-3), dt)
        springQ(RS, RV, placeQ, 1.7 / Math.max(lag, 1e-3), dt); R.copy(RS)
        wristP.copy(soft)
        wristP.y += breath * 0.0011 * L; wristP.x += wobble(time * 0.4, 21) * 0.0009 * L
        setWorld()
      }

      // forearm: heavier than the hand, always pointing home to the elbow
      if (hand.elbow) {
        v1.copy(hand.elbow).sub(wristP).normalize()
        v2.set(0, 0, 1).applyQuaternion(R)
        const bend = v2.angleTo(v1), most = 1.15
        q1.setFromUnitVectors(v2, v1); if (bend > most) q1.slerp(q2.identity(), 1 - most / bend)
        armGoal.copy(q1).multiply(R)
      } else armGoal.setFromAxisAngle(v3.set(1, 0, 0), dof[slot.wrist] * RAD).premultiply(R)
      if (!primed) armQ.copy(armGoal); else springQ(armQ, armV, armGoal, 16, dt)
      rig.arm.copy(q1.copy(R).invert()).multiply(armQ)
      rig.solve(dof)
      rig.apply()
      occlude(rig.Q, rig.P)
      asset.drives.forEach((d, i) => { const t = clamp((dof[d.slot] - d.from) / (d.to - d.from), 0, 1.15); mesh.morphTargetInfluences![i] = t * t * (1.5 - 0.5 * t) * 0.6 + t * 0.4 })
      carry(dt); sleeve?.update(root, rig.arm, vel, dt, !primed)
      root.updateMatrixWorld(true)

      padRoot(tip, v1).applyMatrix4(root.matrixWorld)
      if (primed && dt > 0) {
        v2.copy(v1).sub(lastTip).divideScalar(dt); hand.tipVelocity.lerp(v2, 1 - Math.exp(-dt * 40))
        v2.copy(wristP).sub(prev).divideScalar(dt); vel.lerp(v2, 1 - Math.exp(-dt * 22))
      } else { vel.set(0, 0, 0); hand.tipVelocity.set(0, 0, 0) }
      lastTip.copy(v1); prev.copy(wristP); primed = true
    },
    dispose() { root.removeFromParent(); rig.skeleton.dispose(); if (!first) { look.dispose(); (hair.material as THREE.Material).dispose() } hair.geometry.dispose(); sleeve?.dispose() },
  }
  rig.solve(to); rig.apply()
  worn.set(hand, { look, hair: hair.material as THREE.Material })
  return hand
}
