import * as THREE from 'three/webgpu'
import type { HandPose } from '@core/hand'
import { clamp, damp, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Friend, Friends } from './friends'
import type { Hands } from './hands'
import type { Sound } from './sound'
import type { Walker } from './walk'

/** Four fingers round a paper cup from one side, and the thumb from the other. */
const ROUND: HandPose = {
  thumb: { out: 52, drop: 70, roll: 62, mcp: 14, ip: 34 }, index: { mcp: 34, pip: 46, dip: 24, spread: 3 }, middle: { mcp: 38, pip: 48, dip: 26, spread: 0 },
  ring: { mcp: 42, pip: 50, dip: 27, spread: -3 }, pinky: { mcp: 46, pip: 50, dip: 26, spread: -8 }, cup: 0.7, wrist: 4,
}
/** Up the side of the cup to where a hand goes round it, how thick it is there, and how wide the rim is. */
const GRIP = 0.054, THICK = 0.0308, RIM = 0.0385

/**
 * The end of the evening in the bathroom: a cup that was always yours. You take it, two cups touch, and you are at a party.
 * Seconds are counted from the moment it changes hands.
 */
export function toast(st: Stage, walk: Walker, hands: Hands, snd: Sound, pad: (g: THREE.BufferGeometry) => THREE.Mesh, cheer: () => void) {
  const cam = st.camera, R = hands.right, h = R.hand
  const small = pad(new THREE.SphereGeometry(0.13, 10, 8)), body = pad(new THREE.CylinderGeometry(0.27, 0.22, 1.1, 10))
  const up = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(), right = new THREE.Vector3(), to = new THREE.Vector3(), him = new THREE.Vector3(), aim = new THREE.Vector3(), side = new THREE.Vector3()
  const grip = new THREE.Vector3(), from = new THREE.Vector3(), meet = new THREE.Vector3(), rest = new THREE.Vector3(), n = new THREE.Vector3(), f = new THREE.Vector3(), v = new THREE.Vector3()
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), was = { at: new THREE.Vector3(), q: new THREE.Quaternion() }
  let who: Friend | null = null, june: Friend | null = null, phase: 'none' | 'reach' | 'have' = 'none', since = 0, touched = false, tried = 0, led = false
  const t = {
    pads: [small, body] as THREE.Object3D[],
    /** Metres you lean in. */
    lean: 0,
    /** From the reach until the cups are apart again. Nobody walks off in the middle of it. */
    get busy() { return phase === 'reach' || (phase === 'have' && since < 2.4) },
    get can() { return !!who && !t.busy },
    get mine() { return phase === 'have' },
    get since() { return phase === 'have' ? since : -1 },
    /** Whether that is roughly what you are pointing at. */
    near(ray: THREE.Ray) { return t.can && v.copy(small.position).sub(ray.origin).normalize().dot(ray.direction) > 0.965 },
    ask() {
      if (!t.can || !who?.cups) return
      touched = false; tried = 0
      if (phase === 'have') { since = 0.45; led = true; who.cheer(); return }
      phase = 'reach'; who.cups.asked = true
    },
    step(dt: number, pals: Friends | null, out: boolean) {
      if (!who && pals?.here) { who = pals.two.find((o) => o.f.cups)?.f ?? null; june = pals.two.find((o) => !o.f.cups)?.f ?? null }
      if (!who?.cups) return
      const c = who.cups, e = cam.matrixWorld.elements, p = cam.position
      ahead.set(-e[8], 0, -e[10]).normalize(); right.set(-ahead.z, 0, ahead.x)
      him.copy(who.p.root.position); to.copy(him).sub(p).setY(0); const far = to.length(); to.divideScalar(far || 1)
      // both of them, if the picture is wide enough
      aim.copy(him); if (june) aim.lerp(june.p.root.position, 0.57 * smooth(innerWidth / innerHeight, 1, 1.5))
      small.position.copy(phase === 'none' || phase === 'reach' ? c.yours.position : c.own.position); small.position.y += 0.06; body.position.set(him.x, 1.25, him.z); small.updateMatrixWorld(); body.updateMatrixWorld()
      if (!out) { c.near = damp(c.near, 0, 8, dt); if (led) { led = false; walk.toward = null } t.lean = 0; if (phase === 'reach') { phase = 'none'; c.asked = false } if (!R.up) c.yours.visible = phase !== 'have'; return }
      c.yours.visible = true

      if (phase === 'reach') {
        tried += dt; led = true; walk.face(aim.x, aim.z, 0.05, 1.5); t.lean = 0.16
        if (far > 1.5) walk.drift(to.x * Math.min(0.9 * dt, far - 1.48), to.z * Math.min(0.9 * dt, far - 1.48))
        grip.copy(c.yours.position).addScaledVector(up, GRIP)
        if (far < 1.75) hold(grip)
        if ((R.near > 0.98 && h.tip('palm', v).distanceTo(n.copy(grip).addScaledVector(right, THICK)) < 0.022) || tried > 2.6) {
          phase = 'have'; since = 0; c.given = true; from.copy(grip); was.at.copy(c.yours.position); was.q.copy(c.yours.quaternion); snd.some('plastic', 4, { gain: 0.16, at: from, near: 0.6, room: 0 }); who.cheer()
        }
      } else if (phase === 'have') {
        since += dt
        // half way between the two of you, a little under the chin
        meet.copy(p).addScaledVector(to, far * 0.5).setY(1.3); if (since < 2.2) walk.face(aim.x, aim.z, 0.03, 1.5); else if (led) { led = false; walk.toward = null }
        t.lean = damp(t.lean, since < 1.7 ? 0.14 : 0, 5, dt)
        rest.copy(p).addScaledVector(ahead, 0.43).addScaledVector(right, 0.075 + 0.085 * smooth(innerWidth / innerHeight, 0.55, 1.1)); rest.y -= 0.185 - 0.25 * clamp(-e[9], -0.5, 0.3)
        const pull = smooth(since, 0, 0.55), go = smooth(since, 0.5, 1.02), home = smooth(since, 1.2, 2.1)
        c.near = smooth(since, 0.3, 1.0) * (1 - smooth(since, 1.25, 2.2))
        // theirs a little behind and to the right of yours, so that you see them touch, and then a finger apart
        side.copy(to).multiplyScalar(0.45).addScaledVector(right, 0.9).multiplyScalar(RIM * (1.02 + 0.5 * smooth(since, 1.08, 1.35)))
        c.meet.copy(meet).add(side).addScaledVector(up, -0.068)
        grip.copy(from).lerp(rest, pull * (1 - go * 0.999)).lerp(v.copy(meet).sub(side).addScaledVector(up, GRIP - 0.09), go * (1 - home)); if (home > 0) grip.lerp(rest, home)
        hold(grip)
        if (!touched && since > 1.02) { touched = true; snd.some('plastic', 4, { gain: 0.5, at: meet, near: 0.8, room: 0.05 }); snd.some('touch', 3, { gain: 0.12, at: meet, near: 0.8, room: 0 }); cheer() }
      }
    },
    /** After both hands have moved: the cup is wherever the hand holding it is. */
    place() {
      if (phase !== 'have' || !who?.cups) return
      const o = who.cups.yours; if (!R.up) { o.visible = false; return }
      const k = h.root.matrixWorld.elements
      y.set(-k[0], -k[1], -k[2]).normalize(); z.set(-k[4], -k[5], -k[6]).normalize(); x.crossVectors(y, z)
      h.tip('palm', v).addScaledVector(z, THICK).addScaledVector(y, -GRIP); q.setFromRotationMatrix(m.makeBasis(x, y, z))
      const w = smooth(since, 0, 0.16); o.position.copy(v); o.quaternion.copy(q); if (w < 1) { o.position.lerpVectors(was.at, v, w); o.quaternion.slerpQuaternions(was.q, q, w) }
    },
  }
  function hold(at: THREE.Vector3) {
    n.copy(right).addScaledVector(up, 0.08).normalize(); f.copy(ahead).addScaledVector(right, -0.28).addScaledVector(up, 0.06).normalize()
    R.hold(v.copy(at).addScaledVector(n, THICK), n, f, ROUND, 'palm')
  }
  return t
}
export type Toast = ReturnType<typeof toast>
