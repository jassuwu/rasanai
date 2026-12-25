import * as THREE from 'three/webgpu'
import { hand, type Hand, type HandPose, type PoseName, type ReachOptions } from '@core/hand'
import { damp, smooth } from '@core/feel'
import { mesh } from './geo'

/** How far a hand can get from the shoulder before you have to take a step. */
const REACH = 0.96, UPPER = 0.31, FORE = 0.29
const KNIT = '#24303f'
/** Hands, and nothing else, are on this layer: they are in front of your eyes, not in the wet floor. */
export const HANDS = 2

const RINGS = 36, SIDES = 24
/**
 * The knitted sleeve stops short of the elbow. This is the rest of it, in the same wool: it takes over from the last ring of
 * stitches and goes round the elbow to a shoulder that is never in the picture.
 */
function upperSleeve(knit: THREE.SkinnedMesh, skin: THREE.SkinnedMesh) {
  // the end of the knitted part, in the space of the bone that carries it
  const from = knit.geometry.attributes.position, joint = knit.geometry.attributes.skinIndex.getX(0), bone = knit.skeleton.bones[joint], AROUND = 97, at = from.count - AROUND * 4
  const ring = Array.from({ length: SIDES + 1 }, (_, k) => new THREE.Vector3().fromBufferAttribute(from, at + (k % SIDES) * 4).applyMatrix4(knit.bindMatrix).applyMatrix4(knit.skeleton.boneInverses[joint]))
  const hub = new THREE.Vector3(), back = new THREE.Vector3(), w = new THREE.Vector3()
  for (let k = 0; k < SIDES; k++) { hub.addScaledVector(ring[k], 1 / SIDES); back.addScaledVector(w.fromBufferAttribute(from, at - AROUND * 12 + k * 4).applyMatrix4(knit.bindMatrix).applyMatrix4(knit.skeleton.boneInverses[joint]), 1 / SIDES) }
  const long = new THREE.Vector3().subVectors(hub, back).normalize()
  // the arm inside goes on further than its sleeve, and a bent elbow would let it out: make it thin and short where nobody can see it
  const flesh = skin.geometry.attributes.position, into = new THREE.Matrix4().multiplyMatrices(skin.skeleton.boneInverses[joint], skin.bindMatrix), out = into.clone().invert(), v = new THREE.Vector3()
  for (let i = 0; i < flesh.count; i++) { v.fromBufferAttribute(flesh, i).applyMatrix4(into).sub(hub); const far = v.dot(long) + 0.03; if (far < 0) continue; const e = v.dot(long), k = 1 - 0.6 * Math.min(1, far / 0.015); v.addScaledVector(long, -e).multiplyScalar(k).addScaledVector(long, Math.min(e, 0.004)).add(hub).applyMatrix4(out); flesh.setXYZ(i, v.x, v.y, v.z) }
  flesh.needsUpdate = true
  // each stitch of that ring, as how far along, how far out and which way
  const along = ring.map((q) => q.sub(hub).dot(long)), wide = ring.map((q, k) => q.addScaledVector(long, -along[k]).length()); for (const q of ring) q.normalize()

  const g = new THREE.BufferGeometry(), n = RINGS * (SIDES + 1), p = new Float32Array(n * 3), q = new Float32Array(n * 3), stitch = new Float32Array(n * 3), crush = new Float32Array(n), idx: number[] = [], done = knit.geometry.attributes.cloth.getY(at)
  for (let i = 0; i < RINGS; i++) for (let k = 0; k <= SIDES; k++) stitch.set([(k / SIDES) * 0.19, done + (i / (RINGS - 1)) * 0.4, 2], (i * (SIDES + 1) + k) * 3)
  for (let i = 0; i < RINGS - 1; i++) for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b) }
  const pos = new THREE.BufferAttribute(p, 3), nor = new THREE.BufferAttribute(q, 3)
  g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('cloth', new THREE.BufferAttribute(stitch, 3)); g.setIndex(idx)
  const m = mesh(g, knit.material as THREE.Material, { name: 'upper sleeve' }); m.frustumCulled = false
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), d0 = new THREE.Vector3(), o = new THREE.Vector3(), turn = new THREE.Quaternion(), stand = new THREE.Quaternion(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3(), curl = new THREE.Vector3()
  return {
    mesh: m,
    lay(s: THREE.Vector3) {
      bone.matrixWorld.decompose(s1, stand, s2); a.copy(hub).applyMatrix4(bone.matrixWorld); d0.copy(long).applyQuaternion(stand); b.copy(a).addScaledVector(d0, 0.115)
      for (let i = 0; i < RINGS; i++) {
        // straight on for a little, because the arm inside is longer than its sleeve, and then round the bend
        const t = i / (RINGS - 1), v = Math.max(0, (i - 4) / (RINGS - 5)), u = 1 - v, round = smooth(t, 0, 0.55), on = Math.min(1, i / 4) * 0.045
        c.copy(a).addScaledVector(d0, on); if (v > 0) c.multiplyScalar(u * u).addScaledVector(b, 2 * u * v).addScaledVector(s, v * v)
        if (v > 0) d.copy(a).addScaledVector(d0, on).multiplyScalar(-2 * u).addScaledVector(b, 2 * (u - v)).addScaledVector(s, 2 * v).normalize(); else d.copy(d0)
        // how tightly it bends here, and towards where: on the inside of an elbow there is only so much room for wool
        curl.set(0, 0, 0)
        if (v > 0) { const fast = 2 * Math.hypot(u * (b.x - a.x - d0.x * on) + v * (s.x - b.x), u * (b.y - a.y - d0.y * on) + v * (s.y - b.y), u * (b.z - a.z - d0.z * on) + v * (s.z - b.z)); curl.copy(a).addScaledVector(d0, on).addScaledVector(b, -2).add(s).multiplyScalar(2); curl.addScaledVector(d, -curl.dot(d)).divideScalar(fast * fast) }
        turn.setFromUnitVectors(d0, d).multiply(stand)
        // wool bunches where an arm bends, and hangs in long soft folds after that
        const bunch = Math.exp(-(((t - 0.24) / 0.13) ** 2)) * 0.0025
        for (let k = 0; k <= SIDES; k++) {
          const th = (k / SIDES) * Math.PI * 2, e = (i * (SIDES + 1) + k) * 3
          let l = wide[k] + (0.038 + 0.004 * t - wide[k]) * round + bunch * Math.sin(t * 74 + Math.sin(th + 1) * 1.6) + round * (0.0034 * Math.sin(th * 3 + t * 6) + 0.0022 * Math.sin(th * 2 - t * 17 + 2))
          const f = along[k] * (1 - Math.min(1, i / 4)); o.copy(ring[k]).applyQuaternion(turn); const tight = o.dot(curl); crush[i * (SIDES + 1) + k] = smooth(tight * l, 0.3, 0.7); if (tight * l > 0.45) l = (1 - 0.3025 / (tight * l + 0.1)) / tight
          p[e] = c.x + o.x * l + d.x * f; p[e + 1] = c.y + o.y * l + d.y * f; p[e + 2] = c.z + o.z * l + d.z * f; q[e] = o.x; q[e + 1] = o.y; q[e + 2] = o.z
        }
      }
      // which way each stitch faces, from its neighbours
      const W = (SIDES + 1) * 3
      for (let i = 1; i < RINGS; i++) for (let k = 0; k <= SIDES; k++) {
        const e = i * W + k * 3, u0 = e - W, u1 = i < RINGS - 1 ? e + W : e, v0 = i * W + (k ? k - 1 : SIDES - 1) * 3, v1 = i * W + (k < SIDES ? k + 1 : 1) * 3
        const ux = p[u1] - p[u0], uy = p[u1 + 1] - p[u0 + 1], uz = p[u1 + 2] - p[u0 + 2], vx = p[v1] - p[v0], vy = p[v1 + 1] - p[v0 + 1], vz = p[v1 + 2] - p[v0 + 2]
        let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
        const f = (x * q[e] + y * q[e + 1] + z * q[e + 2] < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1)
        // stitches crushed into the crook of the arm face nowhere in particular, so they face outwards
        const w = crush[i * (SIDES + 1) + k]; x = x * f * (1 - w) + q[e] * w; y = y * f * (1 - w) + q[e + 1] * w; z = z * f * (1 - w) + q[e + 2] * w
        const r = 1 / (Math.hypot(x, y, z) || 1); q[e] = x * r; q[e + 1] = y * r; q[e + 2] = z * r
      }
      pos.needsUpdate = true; nor.needsUpdate = true
    },
  }
}

/** A hand that is somewhere below the picture until it is wanted, comes up with some weight, and goes back when it is done. */
function arm(h: Hand, side: 1 | -1) {
  const home = new THREE.Vector3(), shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), pole = new THREE.Vector3(), way = new THREE.Vector3()
  const right = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3(), flat = new THREE.Vector3(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, side * 0.12, 0))
  const goal = new THREE.Vector3(), n = new THREE.Vector3(), o: ReachOptions & { forward: THREE.Vector3 } = { tip: 'palm', lag: 0.085, press: 0, pitch: 0, forward: new THREE.Vector3() }
  const sleeve = upperSleeve(h.root.getObjectByName('sleeve') as THREE.SkinnedMesh, h.mesh)
  let wanted = false, away = 1, pose: PoseName | HandPose = 'rest', since = 0, seat = 0, thrust = 0
  h.elbow = elbow
  const show = (v: boolean) => { h.root.visible = v; sleeve.mesh.visible = v }
  show(false)
  const a = {
    hand: h, sleeve: sleeve.mesh, show,
    /** 0 gone .. 1 on the thing it is holding */
    near: 0,
    get up() { return h.root.visible },
    hold(at: THREE.Vector3, normal: THREE.Vector3, forward: THREE.Vector3, p: PoseName | HandPose, tip: ReachOptions['tip'] = 'palm', press = 0, pitch = 0) { goal.copy(at); n.copy(normal); o.forward.copy(forward); o.tip = tip; o.press = press; o.pitch = pitch; if (p !== pose) { pose = p; h.pose(p, 0.3) } wanted = true },
    step(dt: number, cam: THREE.Camera) {
      const e = cam.matrixWorld.elements, p = cam.position
      right.set(e[0], e[1], e[2]); up.set(e[4], e[5], e[6]); ahead.set(-e[8], -e[9], -e[10])
      // shoulders turn with you but do not nod with your head
      flat.set(right.z, 0, -right.x).normalize()
      shoulder.copy(p).addScaledVector(right, side * 0.17).addScaledVector(flat, -0.02); shoulder.y -= (cam as THREE.PerspectiveCamera).aspect < 1 ? 0.48 : 0.32 // a tall picture sees further down
      home.copy(p).addScaledVector(right, side * 0.17).addScaledVector(up, -0.4).addScaledVector(ahead, 0.24)
      // the shoulder goes with it, as far as a shoulder goes
      if (wanted) { way.subVectors(goal, shoulder); const d = way.length(); thrust = damp(thrust, Math.min(0.12, Math.max(0, d - 0.7)), 9, dt); shoulder.addScaledVector(way, thrust / d) } else thrust = damp(thrust, 0, 6, dt)
      // an arm is only so long: until you have walked there, there is nothing to hold
      if (wanted && goal.distanceTo(shoulder) < REACH) {
        if (!h.root.visible) { show(true); h.release(); h.root.position.copy(home); h.root.quaternion.copy(cam.quaternion).multiply(tilt); joint(home); h.place(home, h.root.quaternion, 0.01); h.snap(); since = 0 }
        since += dt; away = 0
        // slow to start, quick in the middle, careful at the end
        seat = damp(seat, 1, 5.5, dt); o.lag = 0.02 + 0.15 * (1 - seat)
        h.reach(goal, n, o)
        a.near = Math.min(1, since / 0.34)
      } else if (h.root.visible) {
        away += dt; seat = 0; a.near = damp(a.near, 0, 9, dt)
        if (pose !== 'rest') { pose = 'rest'; h.pose('rest', 0.35) }
        q.copy(cam.quaternion).multiply(tilt); h.place(home, q, 0.16)
        if (away > 0.75) show(false)
      }
      if (h.root.visible) {
        joint(h.root.position); h.update(dt); sleeve.lay(shoulder)
      }
      h.skin.wetness.value = Math.max(0, h.skin.wetness.value - dt * 0.025)
      wanted = false
    },
  }
  /** Where the elbow goes: down and a little out, as far along as two bones allow. */
  function joint(wrist: THREE.Vector3) {
    way.subVectors(wrist, shoulder); const d = way.length() || 1, k = Math.max(1, d / (UPPER + FORE) + 0.002), u = UPPER * k, f = FORE * k; way.divideScalar(d)
    const x = (d * d + u * u - f * f) / (2 * d), y = Math.sqrt(Math.max(0, u * u - x * x))
    pole.set(0, -1, 0).addScaledVector(right, side * 0.9).addScaledVector(flat, -0.25); pole.addScaledVector(way, -pole.dot(way)).normalize()
    elbow.copy(shoulder).addScaledVector(way, x).addScaledVector(pole, y)
  }
  return a
}

export async function hands() {
  const [r, l] = await Promise.all([hand({ side: 'right', skin: 'brown', sleeve: 'sweater', sleeveColor: KNIT }), hand({ side: 'left', skin: 'brown', sleeve: 'sweater', sleeveColor: KNIT })])
  const right = arm(r, 1), left = arm(l, -1); let shown = false
  for (const o of [r.root, l.root, right.sleeve, left.sleeve]) o.traverse((x) => x.layers.set(HANDS))
  return { right, left, things: [r.root, l.root, right.sleeve, left.sleeve] as THREE.Object3D[], /** Only for getting them ready out of sight. */ show(v: boolean) { shown = v; right.show(v); left.show(v) }, step(dt: number, cam: THREE.Camera) { if (shown) return; right.step(dt, cam); left.step(dt, cam) }, wet(k: number) { r.skin.wetness.value = Math.max(r.skin.wetness.value, k); l.skin.wetness.value = Math.max(l.skin.wetness.value, k) } }
}
export type Hands = Awaited<ReturnType<typeof hands>>
