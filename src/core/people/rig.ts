import * as THREE from 'three/webgpu'

/** Bones we solve ourselves, parents first. The rest (fingers, face) only take what clips and poses give them. */
const CHAIN = [
  'root', 'hips', 'spine', 'spine1', 'chest', 'neck', 'head',
  'shoulderL', 'armL', 'forearmL', 'handL', 'shoulderR', 'armR', 'forearmR', 'handR',
  'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR',
] as const
export type Chain = (typeof CHAIN)[number]
type Finger = `${'thumb' | 'index' | 'middle' | 'ring' | 'little'}${1 | 2 | 3}${'L' | 'R'}`
export type BoneName = Chain | Finger | 'jaw' | 'eyeL' | 'eyeR' | 'tongue'
export type Side = 'L' | 'R'

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'little'] as const
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), v7 = new THREE.Vector3()
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion()
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4()

export interface Body {
  /** hip to sole */
  leg: number
  arm: number
  /** rest pose in body space */
  restQ: Record<string, THREE.Quaternion>
  restP: Record<string, THREE.Vector3>
  restLocal: Record<string, THREE.Quaternion>
}

/** Works in body space: metres, +Z ahead, +X the person's own left, feet on y = 0. */
export class Rig {
  readonly q: Record<Chain, THREE.Quaternion>
  readonly p: Record<Chain, THREE.Vector3>
  readonly body: Body
  private readonly up: Record<Chain, Chain | null>

  constructor(readonly bones: Record<string, THREE.Bone>, body?: Body) {
    this.q = Object.fromEntries(CHAIN.map((n) => [n, new THREE.Quaternion()])) as any
    this.p = Object.fromEntries(CHAIN.map((n) => [n, new THREE.Vector3()])) as any
    this.up = Object.fromEntries(CHAIN.map((n) => [n, CHAIN.includes(bones[n].parent!.name as Chain) ? (bones[n].parent!.name as Chain) : null])) as any
    this.fk()
    this.body = body ?? this.measure()
  }

  fk() {
    for (const n of CHAIN) {
      const b = this.bones[n], u = this.up[n]
      if (u) { this.q[n].multiplyQuaternions(this.q[u], b.quaternion); this.p[n].copy(b.position).applyQuaternion(this.q[u]).add(this.p[u]) }
      else { this.q[n].copy(b.quaternion); this.p[n].copy(b.position) }
    }
  }

  private measure(): Body {
    const len = (n: string) => this.bones[n].position.length()
    const restQ: Body['restQ'] = {}, restP: Body['restP'] = {}, restLocal: Body['restLocal'] = {}
    for (const n in this.bones) {
      restLocal[n] = this.bones[n].quaternion.clone()
      const q = new THREE.Quaternion(), p = new THREE.Vector3()
      for (let b: THREE.Object3D | null = this.bones[n]; b && (b as THREE.Bone).isBone; b = b.parent) { q.premultiply(b.quaternion); p.applyQuaternion(b.quaternion).add(b.position) }
      restQ[n] = q; restP[n] = p
    }
    return { leg: len('calfL') + len('footL') + restP.footL.y, arm: len('forearmL') + len('handL'), restQ, restP, restLocal }
  }

  /** turn a bone about an axis given in body space; call fk() before reading its children */
  turn(n: Chain, axis: THREE.Vector3, angle: number) {
    if (Math.abs(angle) < 1e-5) return
    this.q[n].premultiply(q1.setFromAxisAngle(axis, angle))
    this.settle(n)
  }
  /** write a body space rotation back into the bone */
  settle(n: Chain) {
    const u = this.up[n]
    // invert() is only right for a rotation of length one, and any error would grow at every joint up the spine
    this.q[n].normalize()
    if (u) this.bones[n].quaternion.copy(q2.copy(this.q[u]).invert()).multiply(this.q[n]).normalize()
    else this.bones[n].quaternion.copy(this.q[n])
  }

  /** Two-bone reach. `pole` is where knee or elbow should point; the end keeps the rotation it has in `q`. */
  reach(a: Chain, b: Chain, c: Chain, target: THREE.Vector3, pole: THREE.Vector3 | null, amount = 1) {
    if (amount <= 0) return
    const A = this.p[a], B = this.p[b], C = this.p[c]
    const T = v1.copy(C).lerp(target, amount)
    const l1 = A.distanceTo(B), l2 = B.distanceTo(C)
    const dir = v2.subVectors(T, A)
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9992)
    dir.normalize()
    const bend = v3.subVectors(B, A).addScaledVector(dir, -v3.dot(dir))
    const now = bend.length()
    if (now > 1e-5) bend.divideScalar(now)
    if (pole) {
      v4.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize()
      // a nearly straight limb has no opinion of its own
      bend.lerp(v4, Math.max(amount * 0.85, now < 0.02 ? 1 : 0)).addScaledVector(dir, -bend.dot(dir)).normalize()
    }
    const cos = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
    const knee = v4.copy(A).addScaledVector(dir, l1 * cos).addScaledVector(bend, l1 * Math.sqrt(1 - cos * cos))
    const end = v5.copy(A).addScaledVector(dir, d)
    // the crease of an elbow has a side: remember which way it folded, and roll the upper arm to fold that way again
    const crease = v6.subVectors(B, A).cross(v7.subVectors(C, B)).divideScalar(l1 * l2)
    const folded = crease.length()
    q1.setFromUnitVectors(v3.subVectors(B, A).normalize(), v2.subVectors(knee, A).normalize())
    if (pole && folded > 0.03) {
      crease.applyQuaternion(q1).divideScalar(folded)
      v7.crossVectors(v2, v3.subVectors(end, knee))
      if (v7.lengthSq() > 1e-6) {
        v7.normalize()
        const roll = Math.atan2(v3.crossVectors(crease, v7).dot(v2), crease.dot(v7)) * THREE.MathUtils.smoothstep(folded, 0.03, 0.12)
        q1.premultiply(q2.setFromAxisAngle(v2, roll))
      }
    }
    this.q[a].premultiply(q1)
    const fore = v3.subVectors(C, B).applyQuaternion(q1).normalize()
    this.q[b].premultiply(q1).premultiply(q2.setFromUnitVectors(fore, v2.subVectors(end, knee).normalize()))
    B.copy(knee); C.copy(end)
    this.settle(a); this.settle(b); this.settle(c)
  }

  /** where a point of the resting body is now that bone `n` has moved */
  carried(n: Chain, at: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(at).sub(this.body.restP[n]).applyQuaternion(q1.copy(this.body.restQ[n]).invert()).applyQuaternion(this.q[n]).add(this.p[n])
  }

  /** A wrist cannot turn far by itself, the forearm turns with it. Gives the forearm its share of the hand's twist. */
  shareTwist(s: Side, share = 0.55) {
    const b: Chain = `forearm${s}`, c: Chain = `hand${s}`
    const { restQ, restP } = this.body
    q1.copy(restQ[b]).invert()
    const axis = v1.subVectors(restP[c], restP[b]).normalize().applyQuaternion(q1)
    // how the hand sits on the forearm now, against how it sits at rest
    q3.copy(q1).multiply(restQ[c]).invert()
    q2.copy(this.q[b]).invert().multiply(this.q[c]).multiply(q3)
    const twist = 2 * Math.atan2(q2.x * axis.x + q2.y * axis.y + q2.z * axis.z, q2.w)
    const near = Math.atan2(Math.sin(twist), Math.cos(twist))
    this.q[b].premultiply(q1.setFromAxisAngle(axis.applyQuaternion(this.q[b]), near * share))
    this.settle(b); this.settle(c)
  }

  /** body space rotation for a hand whose fingers run along `along` and whose palm faces `palm` */
  handFacing(side: Side, along: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion) {
    const { f, n } = this.palm(side)
    basis(m1, along, palm); basis(m2, f, n)
    return out.setFromRotationMatrix(m1.multiply(m2.transpose())).multiply(this.body.restQ[`hand${side}`])
  }
  private palm(side: Side) {
    const P = this.body.restP
    const f = new THREE.Vector3().subVectors(P[`middle1${side}`], P[`hand${side}`]).normalize()
    const across = new THREE.Vector3().subVectors(P[`little1${side}`], P[`index1${side}`])
    const n = new THREE.Vector3().crossVectors(across, f).normalize()
    if (side === 'R') n.negate()
    return { f, n }
  }

  /** local finger rotations for a curl of 0 (flat) to 1 (fist), thumb first */
  curl(side: Side, c: [number, number, number, number, number], spread = 0): Record<string, THREE.Quaternion> {
    const { f, n } = this.palm(side)
    const across = new THREE.Vector3().crossVectors(f, n).normalize()
    const out: Record<string, THREE.Quaternion> = {}
    FINGERS.forEach((name, i) => {
      for (const j of [1, 2, 3]) {
        const b = `${name}${j}${side}`
        const back = this.body.restQ[b].clone().invert()
        const ang = i === 0 ? c[0] * [0.35, 0.6, 0.7][j - 1] : c[i] * [1.25, 1.5, 0.95][j - 1]
        const axis = i === 0 ? n.clone().multiplyScalar(side === 'L' ? -1 : 1).addScaledVector(across, 0.8).normalize() : across.clone()
        const q = this.body.restLocal[b].clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis.applyQuaternion(back), ang))
        if (j === 1 && i) q.multiply(new THREE.Quaternion().setFromAxisAngle(n.clone().applyQuaternion(back), spread * (i - 2.5) * 0.12))
        out[b] = q
      }
    })
    return out
  }
}

function basis(m: THREE.Matrix4, x: THREE.Vector3, hint: THREE.Vector3) {
  const a = v3.copy(x).normalize()
  const b = v4.copy(hint).addScaledVector(a, -hint.dot(a)).normalize()
  return m.makeBasis(a, b, v5.crossVectors(a, b))
}

/** smooth random walk in -1..1 */
export function drift(t: number, seed: number): number {
  return (Math.sin(t * 0.61 + seed) + Math.sin(t * 1.13 + seed * 2.7) * 0.6 + Math.sin(t * 0.27 + seed * 5.1) * 0.9) / 2.5
}

export function random(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
