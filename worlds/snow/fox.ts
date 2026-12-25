// The fox that made the tracks is still about. It keeps well ahead of you, looks back, and goes where it was going anyway.
import * as THREE from 'three/webgpu'
import { clamp, damp, random, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import { BLACK, CREAM, RUST, head } from './foxhead.ts'
import { surface } from './land.ts'
import type { Light } from './light.ts'
import { type Hair, Pelt, coat, curve, loft, rings } from './pelt.ts'
import type { Powder } from './powder.ts'

const SIZE = 1.15
/** Rump to nape: ahead, up, half as wide, half as high, all without the coat. The last two are moved by the neck. */
const BODY = [
  [-0.332, 0.366, 0.016, 0.018], [-0.275, 0.36, 0.052, 0.058], [-0.15, 0.364, 0.049, 0.054], [0, 0.352, 0.056, 0.066], [0.135, 0.343, 0.06, 0.08],
  [0.235, 0.4, 0.05, 0.066], [0.312, 0.475, 0.036, 0.036],
]
/** The tail as it hangs, as it streams behind a run, how thick under the hair, and how long the hair. */
const HANG = [[-0.312, 0.378], [-0.376, 0.332], [-0.412, 0.258], [-0.434, 0.182], [-0.476, 0.122], [-0.545, 0.108]]
const STREAM = [[-0.312, 0.38], [-0.405, 0.376], [-0.5, 0.36], [-0.595, 0.348], [-0.685, 0.352], [-0.765, 0.37]]
const TAIL = [0.016, 0.02, 0.03, 0.036, 0.027, 0.005], BRUSH = [0.022, 0.038, 0.056, 0.066, 0.06, 0.034]
/** Hip or shoulder, knee, hock, heel, ball, toe: half as wide, half as deep. */
const FORE = [[0.026, 0.04], [0.02, 0.025], [0.0115, 0.0125], [0.0125, 0.0135], [0.0165, 0.0125], [0.006, 0.004]]
const HIND = [[0.032, 0.066], [0.027, 0.046], [0.0115, 0.0145], [0.0125, 0.0135], [0.0165, 0.0125], [0.006, 0.004]]
/** Nobody stands with his feet in pairs. */
const STAND = [0.028, -0.026, -0.058, 0.034]

export function animal(st: Stage, li: Light, pw: Powder, path: { way: number[]; away: number[] }) {
  const root = new THREE.Group(), rnd = random('fox about'), { material: skin, rime, stride } = coat(li)
  const add = (s: Pelt) => { root.add(s.mesh); return s }
  // Below is where the sine is positive.
  const trunk = add(new Pelt(45, 24, [128, 170], 9, -1, skin, (k, an, o) => {
    const low = Math.sin(an), neck = smooth(k, 0.64, 0.86), rump = smooth(k, 0.36, 0.08), pale = smooth(low + 0.1 * Math.sin(k * 61 + an * 7), 0.55 - 0.12 * neck, 0.86 - 0.1 * neck) * (1 - 0.4 * rump)
    o.c.copy(RUST).lerp(CREAM, pale).multiplyScalar(1 - 0.45 * pale * smooth(k, 0.84, 1))
    o.griz = clamp(smooth(-low, 0, 0.85) * (0.95 - 0.55 * neck) + 0.45 * rump * (1 - pale))
    o.len = SIZE * (0.026 + 0.01 * smooth(low, 0.2, 0.9) + 0.006 * rump + neck * (0.02 + 0.016 * smooth(low, -0.5, 0.5)))
    o.lay = 0.85 - 0.3 * neck
    o.snow = -smooth(-low, 0.3, 0.8) * smooth(k, 0.1, 0.25) * smooth(k, 0.9, 0.7)
  }))
  const brush = add(new Pelt(25, 16, [78, 104], 9, 1, skin, (k, an, o) => {
    const tip = smooth(k, 0.7, 0.78)
    o.c.copy(RUST).lerp(CREAM, Math.max(tip, 0.45 * smooth(Math.sin(an), 0.3, 0.9) * smooth(k, 0.7, 0.4)))
    o.griz = (0.35 + 0.4 * smooth(k, 0.1, 0.6)) * (1 - tip); o.len = SIZE * curve(BRUSH, k * 5); o.lay = 0.72
  }))
  const shank = (front: boolean) => (k: number, _: number, o: Hair) => {
    o.c.copy(RUST).lerp(BLACK, front ? smooth(k, 0.18, 0.33) : smooth(k, 0.28, 0.43))
    o.len = SIZE * (front ? 0.005 + 0.015 * smooth(k, 0.5, 0) : 0.005 + 0.02 * smooth(k, 0.5, 0)); o.lay = 0.85; o.griz = front ? 0 : 0.5 * smooth(k, 0.24, 0)
  }
  const legs = [0, 1, 2, 3].map((i) => add(new Pelt(24, 10, [66, 120], 5, 1, skin, shank(i < 2))))
  const face = head(li, skin)
  face.root.scale.setScalar(SIZE * 1.1); root.add(face.root)
  const coats = [trunk, brush, ...legs, ...face.coats]
  st.scene.add(root)

  const column = (s: Pelt, list: number[][], q: number) => rings(s, list.map((r) => r[q]), SIZE)
  const trunkW = column(trunk, BODY, 2), trunkH = column(trunk, BODY, 3), brushR = rings(brush, TAIL, SIZE)
  const legW = [0, 1, 2, 3].map((i) => column(legs[i], i < 2 ? FORE : HIND, 0)), legH = [0, 1, 2, 3].map((i) => column(legs[i], i < 2 ? FORE : HIND, 1))
  const points = (n: number) => Array.from({ length: n }, () => new THREE.Vector3())
  const P = points(BODY.length), T = points(TAIL.length), leg = points(6), Lp = points(4)
  const F = new THREE.Vector3(), R = new THREE.Vector3(), Fh = new THREE.Vector3(), Rh = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), foot = new THREE.Vector3(), basis = new THREE.Matrix4()

  // ---------- where it is and what it is thinking
  let line = path.way, s = 0, v = 0, to = 0, pause = 1e9, yaw = 0, phase = 0, low = 1, turn = 0, gone = false, woke = false, hello = 2.3, alarm = 0, hark = 0, lastStep = 0, looked = 0, breaths = 0
  const at = new THREE.Vector3(), heard = new THREE.Vector3()
  const long = () => (line.length / 2 - 1) * 0.25
  const spot = (q: number, out: THREE.Vector3) => { const u = clamp(q / 0.25, 0, line.length / 2 - 1.001), i = Math.floor(u), k = u - i; return out.set(line[i * 2] + (line[i * 2 + 2] - line[i * 2]) * k, 0, line[i * 2 + 1] + (line[i * 2 + 3] - line[i * 2 + 1]) * k) }
  // The door opens and there it is, nose in the snow.
  for (let i = 0; i < line.length / 2; i++) if (line[i * 2] > -0.7) { s = to = i * 0.25; break }
  spot(s, at); spot(s + 0.4, foot); yaw = Math.atan2(-(foot.x - at.x), -(foot.z - at.z))

  function think(dt: number, d: number, open: number) {
    alarm = Math.max(0, alarm - dt)
    if (open > 0.35) woke = true
    if (!woke) return
    if (hello > 0) { if ((hello -= dt) <= 0 || d < 5) { hello = 0; to = s + 12; pause = 3 } return }
    if (line === path.way) {
      const end = s > long() - 0.6
      if (d < (end ? 15 : 7) || (end && alarm > 0)) { if (end) { line = path.away; s = 0; to = long() } else to = Math.min(long(), s + 14) }
      else if (d < 13 || alarm > 0) to = Math.max(to, Math.min(long(), s + 9))
      else if (Math.abs(to - s) < 0.3 && (pause -= dt) < 0) { pause = 3.5 + rnd() * 5; if (d < 25) to = Math.min(long(), s + 7 + rnd() * 6) }
    } else if (s > long() - 1) gone = true
  }

  return {
    at, face: face.root, get gone() { return gone },
    /** A sound at the house: it stops, and looks past you to where that came from. */
    listen(x: number, z: number) { if (woke && !gone) { hark = 7; heard.set(x, 0, z) } },
    /** Something came down close to it. */
    startle(x: number, z: number) { if (Math.hypot(x - at.x, z - at.z) < 7) alarm = 2.5 },
    update(dt: number, t: number, me: { x: number; z: number }, open: number) {
      root.visible = !gone
      if (gone) { li.u.fox.value.w = 0; return }
      const d = Math.hypot(me.x - at.x, me.z - at.z)
      think(dt, d, open)
      if ((hark -= dt) > 0 && d > 6) to = Math.min(to, s + 0.25)
      const left = to - s, haste = line === path.away || d < 7 ? 6.4 : d < 12 || alarm > 0 ? 3.9 : 2.2
      v = damp(v, left > 0.05 ? Math.min(haste, 0.35 + left * 1.6) : 0, 3.5, dt)
      if (v < 0.02) v = 0
      s = Math.min(long(), s + v * dt)
      spot(s, at); spot(s + 0.35, foot)
      if (Math.hypot(foot.x - at.x, foot.z - at.z) > 0.05) { const want = Math.atan2(-(foot.x - at.x), -(foot.z - at.z)); yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-7 * dt)) }
      F.set(-Math.sin(yaw), 0, -Math.cos(yaw)); R.set(Math.cos(yaw), 0, -Math.sin(yaw))

      // Standing, it looks back at you, then finds something in the snow, then looks back again.
      const still = v < 0.3, busy = !woke || (hark <= 0 && Math.sin(t * 0.55 + 1) > 0.25 && d > 16), it = hark > 0 ? heard : me
      low = damp(low, still && busy ? 1 : 0, 4, dt)
      const back = Math.atan2(-(it.x - at.x), -(it.z - at.z)) - yaw
      turn = damp(turn, still && !busy ? clamp(Math.atan2(Math.sin(back), Math.cos(back)), -1.75, 1.75) : 0, 5, dt)

      const run = smooth(v, 3.9, 5.2), cycle = 0.5 + 0.12 * v + 0.55 * run, walk = clamp(v / 0.7), duty = 0.52 - 0.2 * run
      phase = (phase + (v * dt) / cycle) % 1
      const hop = walk * (0.012 * Math.sin(phase * 12.566) * (1 - run) + 0.06 * run * Math.sin(phase * 6.283)), rock = 0.16 * run * Math.sin(phase * 6.283 + 1.3)
      at.y = surface(at.x, at.z)
      const rise = (surface(at.x + F.x * 0.25, at.z + F.z * 0.25) - surface(at.x - F.x * 0.25, at.z - F.z * 0.25)) * 1.3 + rock
      const put = (out: THREE.Vector3, x: number, y: number, w = 0) => out.copy(at).addScaledVector(F, x * SIZE).addScaledVector(R, w * SIZE).setY(at.y + (y - 0.03 + hop + rise * x) * SIZE)
      for (let i = 0; i < 5; i++) put(P[i], BODY[i][0], BODY[i][1])
      const h = low * (0.92 + 0.08 * Math.sin(t * 7)), bend = turn * 0.45
      put(P[5], BODY[5][0] + 0.03 * h, BODY[5][1] - 0.09 * h, -Math.sin(bend) * 0.035)
      put(P[6], BODY[6][0] + 0.09 * h, BODY[6][1] - 0.265 * h, -Math.sin(bend) * 0.08)
      Fh.copy(F).multiplyScalar(Math.cos(turn)).addScaledVector(R, -Math.sin(turn)); Rh.copy(R).multiplyScalar(Math.cos(turn)).addScaledVector(F, Math.sin(turn))
      loft(trunk, P, trunkW, trunkH, R, Rh, 4, 5.6)
      const dip = -0.14 - 0.97 * h
      a.copy(Fh).multiplyScalar(-Math.cos(dip)).setY(-Math.sin(dip)); b.crossVectors(a, Rh)
      face.root.quaternion.setFromRotationMatrix(basis.makeBasis(Rh, b, a)); face.root.position.copy(P[6]).addScaledVector(b, 0.012 * SIZE)
      face.ears(run)
      // From further off nobody can count the shells.
      const every = a.copy(at).sub(st.camera.position).length() > 9 ? 2 : 1
      if (stride.value !== every) { stride.value = every; for (const q of coats) q.shells(every) }
      // What it digs up stays on its nose for a while.
      rime.value = h > 0.7 ? 1 : damp(rime.value, 0, 0.05, dt)

      const wag = Math.sin(t * 1.3) * 0.05 * (1 - walk) + Math.sin(phase * 6.283) * 0.03 * walk, hang = (1 - run) * (1 - 0.6 * walk)
      for (let i = 0; i < 6; i++) { const q = i / 5; put(T[i], STREAM[i][0] + (HANG[i][0] - STREAM[i][0]) * hang, STREAM[i][1] + (HANG[i][1] - STREAM[i][1]) * hang, wag * q * q * 1.6) }
      loft(brush, T, brushR, brushR, R)

      for (let i = 0; i < 4; i++) {
        const front = i < 2, sd = i % 2 ? 1 : -1, trot = i === 0 || i === 3 ? 0 : 0.5, leap = front ? 0.45 + 0.1 * (i % 2) : 0.1 * (i % 2)
        const u = (phase + trot * (1 - run) + leap * run) % 1, A = (cycle * duty) / 2, w = (u - duty) / (1 - duty)
        const x = (front ? 0.145 : -0.262) + STAND[i] * (1 - walk) + ((u < duty ? A * (1 - (2 * u) / duty) : -A + 2 * A * smooth(w, 0, 1)) * walk) / SIZE, y = u < duty ? 0 : (0.1 + 0.05 * run) * Math.sin(w * Math.PI) * walk
        put(foot, x, 0, sd * (front ? 0.034 : 0.038)); foot.y = surface(foot.x, foot.z) - (0.026 * walk - 0.004) + y * SIZE
        Lp[i].copy(foot)
        put(leg[0], front ? 0.135 : -0.232, front ? 0.345 : 0.35, sd * (front ? 0.036 : 0.034)); leg[3].copy(foot)
        // Elbows bend back, knees forward, hocks back again.
        leg[1].copy(leg[0]).lerp(foot, front ? 0.4 : 0.38).addScaledVector(F, (front ? -0.028 - 0.25 * y : 0.062 + 0.2 * y) * SIZE)
        leg[2].copy(leg[0]).lerp(foot, front ? 0.74 : 0.69).addScaledVector(F, (front ? 0.008 : -0.05 - 0.2 * y) * SIZE)
        leg[3].y += 0.016 * SIZE
        leg[4].copy(foot).addScaledVector(F, 0.024 * SIZE).setY(foot.y + (0.002 - 0.3 * y) * SIZE); leg[5].copy(foot).addScaledVector(F, 0.046 * SIZE).setY(foot.y - (0.002 + 0.55 * y) * SIZE)
        loft(legs[i], leg, legW[i], legH[i], R)
      }
      // When it looks back at you, it breathes out.
      looked = still && !busy && d < 40 ? looked + dt : 0
      if (looked === 0) breaths = 0
      while (looked > 0.55 + breaths * 0.055 && breaths < 16) { breaths++; pw.breath(a.copy(Fh).multiplyScalar(0.155 * SIZE).add(P[6]).setY(P[6].y - 0.015), b.set(Fh.x + (rnd() - 0.5) * 0.7, (rnd() - 0.35) * 0.45, Fh.z + (rnd() - 0.5) * 0.7).multiplyScalar(0.5 + rnd()), 0.6, 6) }
      // Its steps throw a little light.
      const step = Math.floor(phase * 2)
      if (step !== lastStep && v > 1) { lastStep = step; const q = Lp[step ? 1 : 0]; pw.shed(q.x, q.y + 0.05, q.z, F.x * v * 0.4, F.z * v * 0.4, 5 + Math.round(16 * run)); pw.puff(q.x, q.y + 0.05, q.z, 0.08, 1 + Math.round(5 * run), 0.35 + 0.5 * run, 0.22 + 0.2 * run) }

      const S = li.u.sun.value
      li.u.fox.value.set(at.x, at.y + (0.32 + hop) * SIZE, at.z, 1)
      a.copy(F).addScaledVector(S, -F.dot(S)); const sine = a.length()
      li.u.foxAlong.value.copy(a.divideScalar(Math.max(sine, 1e-3)))
      li.u.foxHalf.value.set(Math.hypot(0.36 * sine, 0.08 * F.dot(S)) * SIZE, 0.088 * SIZE, 0.2 * sine * SIZE)
    },
  }
}
