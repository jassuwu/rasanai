import * as THREE from 'three/webgpu'
import type { Head } from '@core/camera'
import { clamp, damp, smooth, spring, wander } from '@core/feel'
import { hand, type Hand } from '@core/hand'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import type { Canopy } from './canopy'
import { EXTRA, type Bump, type Curtain } from './curtain'
import { crowns } from './crowns'
import type { Drops } from './drops'
import type { Film } from './film'
import { NOMIRROR } from './mirror'
import { U } from './mood'
import { P } from './place'
import { ahead, behindStreet } from './rain'
import { FORE, sleeve } from './sleeve'
import { trickle } from './trickle'
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, float, Fn, mrt, mx_noise_float, normalize, normalWorld, positionLocal, positionWorld, smoothstep, uniform, varying, vec2, vec3, vec4 } from './tsl'

const UP = new THREE.Vector3(0, 1, 0)
const UPPER = 0.29

/**
 * Your right arm. It hangs until you move, hovers just inside the dry, and goes out into the water when you press.
 * Nothing here is played back: the wrist is pulled by where you point and pushed by what falls on it.
 */
export async function arm(st: Stage, p: Pointer, head: Head, fall: Curtain, spray: Drops, roof: Canopy, film: Film) {
  const h: Hand = await hand({ side: 'right', skin: 'brown', sleeve: 'none', pose: 'rest' })
  h.root.traverse((o) => { o.layers.set(NOMIRROR) })
  st.scene.add(h.root)
  h.elbow = new THREE.Vector3()
  short(h.mesh)
  {
    // wet skin holds the sky: cool along whatever faces the open street, whichever side the lamp is on
    const eye = normalize(positionWorld.sub(cameraPosition)), n = normalWorld, r = eye.sub(n.mul(dot(eye, n).mul(2)))
    const edge = float(1).sub(dot(n, eye).abs()).pow(2.5), out = smoothstep(P.edgeZ + 0.03, P.edgeZ - 0.05, positionWorld.z)
    // under the canvas there is only sky where a look that way would leave below its edge
    const leaves = positionWorld.y.add(r.y.mul(positionWorld.z.sub(P.edgeZ)).div(r.z.negate().max(0.03)))
    const seen = out.max(smoothstep(2.4, 1.8, leaves).mul(smoothstep(0, -0.2, r.z)))
    h.material.emissiveNode = vec3(U.sky).min(vec3(0.016, 0.05, 0.13)).mul(edge.mul(smoothstep(-0.35, 0.6, r.y)).mul(seen).mul((h.skin.wetness as any).mul(2.8).add(0.9)))
  }
  const shirt = await sleeve('#8d9aa0')
  shirt.mesh.layers.set(NOMIRROR)
  st.scene.add(shirt.mesh)
  const shoulder = new THREE.Vector3(), pole = new THREE.Vector3()
  const lookUp = head.pitch

  const ray = new THREE.Raycaster()
  const aim = new THREE.Vector3(0.5, 1, 0), wrist = new THREE.Vector3(), way = new THREE.Vector3(), side = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m = new THREE.Matrix4(), palm = new THREE.Vector3(), real = new THREE.Vector3(), slip = new THREE.Vector3()
  const box = new THREE.Box3()
  const bumps: Bump[] = []
  const awake = spring(0, 1.5), out = spring(0, 2.1, 0.16), high = spring(0, 1.6), turn = spring(0, 1.4, 0.1), weight = spring(0, 3.4, 0.3), tilt = spring(0, 2.6, 0.22), step = spring(0, 1.45, 0.04)
  const vel = new THREE.Vector3(), was = new THREE.Vector3()
  let rested = 0, still = 0, soaked = 0, stored = 0, cupped = 0, first = true, pose = 'rest', dryFor = 9
  const tips = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const
  const tip = Array.from({ length: EXTRA }, () => new THREE.Vector3())
  const share = new Float32Array(EXTRA)

  // --- a mouthful of water, held in the palm
  const full = uniform(0)
  const pool = new THREE.CircleGeometry(1, 40, 0, Math.PI * 2)
  pool.rotateX(-Math.PI / 2)
  const pm = new THREE.NodeMaterial()
  {
    const t = st.uTime
    const at = positionLocal.xz
    const n = vec2(mx_noise_float(vec3(at.mul(3.2), t.mul(3.4))), mx_noise_float(vec3(at.mul(3.2).add(20), t.mul(3.4))))
    pm.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(positionWorld, 1)))
    const wp = varying(positionWorld), lp = varying(positionLocal)
    const shade = Fn(() => {
      const eye = normalize(wp.sub(cameraPosition))
      const nn = normalize(vec3(n.x.mul(0.35), 1, n.y.mul(0.35)))
      const r = eye.sub(nn.mul(dot(eye, nn).mul(2)))
      const f = float(0.04).add(float(1).sub(dot(nn, eye.negate()).max(0)).pow(5).mul(0.96))
      const lamp = U.lampP.element(0).xyz.sub(wp)
      const d2 = dot(lamp, lamp)
      const glint = dot(normalize(lamp), r).max(0).pow(140).mul(3).add(dot(normalize(lamp), r).max(0).pow(12).mul(0.12))
      const rim = smoothstep(0.7, 0.98, lp.xz.length())
      const c = U.lampC.element(0).xyz.div(d2).mul(glint).add(vec3(U.horizon).mul(f).mul(0.8)).add(U.lampC.element(0).xyz.div(d2).mul(rim).mul(0.12))
      return vec4(c, smoothstep(1, 0.93, lp.xz.length()).mul(behindStreet(film, ahead(wp), 0.004)).mul(full))
    })
    pm.fragmentNode = mrt({ output: shade(), bend: vec4(n.mul(0.012), 0, 0.93) })
  }
  const puddle = new THREE.Mesh(pool, pm)
  puddle.frustumCulled = false
  film.sheet.add(puddle)
  const beads = trickle(h, film, (x, y, z, r) => fall.bead.drip(x, y, z, 0, -0.1, 0, r))
  const bells = crowns(film), rang = new Float32Array(fall.ROPES + 1)

  const self = {
    hand: h, bumps, box,
    /** Water meeting skin this frame, 0..about 2. Sound and force read the same number. */
    load: 0,
    /** First touch after being dry: 0..1, only on the frame it happens. */
    entry: 0,
    out, high, vel,
    get cupped() { return cupped },
    get soaked() { return soaked },
    /** Is the hand pushing the canvas up? */
    lifting: 0,

    before(dt: number) {
      const moved = p.speed > 0.02 || p.down
      rested = moved ? 0 : rested + dt
      awake.target = p.touched && (rested < 6 || p.down || cupped > 0.15) ? 1 : 0
      awake.hz = p.down ? 2.8 : 1.4
      awake.step(dt)
      const cam = st.camera
      ray.setFromCamera(p.at, cam)
      const o = ray.ray.origin, d = ray.ray.direction
      // near the top of the picture you mean the canvas, and your head goes back to look at it
      high.target = smooth(p.at.y, 0.5, 0.74)
      high.step(dt)
      head.pitch = lookUp + 0.4 * high.value
      const press = p.down ? 1 : 0
      out.hz = press ? 3 : 1.5
      out.target = press
      out.step(dt)
      // you come to the edge to watch, and lean out of the dry to touch it; up on your toes for the canvas
      step.target = awake.target * 0.25 + press * (0.22 - 0.06 * high.value) + 0.05 * high.value
      step.step(dt)
      const lean = reducedMotion ? 0.4 : step.value
      head.eye.set(P.eye.x, P.eye.y + (reducedMotion ? 0 : 0.09 * high.value * out.value - 0.07 * step.value), P.eye.z - lean)

      // where the finger is pointing, on a sheet that stands just this side of the water or a hand's length beyond it
      const zed = P.edgeZ + 0.14 - out.value * 0.195
      let k = (zed - o.z) / Math.min(-0.12, d.z)
      aim.copy(o).addScaledVector(d, clamp(k, 0.2, 2.4))
      if (high.value > 0.001) {
        // reaching up: meet the underside of the canvas instead, an arm's length ahead so you can see your own hand do it
        const t = (2.24 - o.y) / Math.max(0.2, d.y)
        const cz = Math.max(P.edgeZ + 0.1, clamp(o.z + d.z * t, o.z - 0.72, o.z - 0.6))
        const cx = clamp(o.x + d.x * t, o.x - 0.5, o.x + 0.62)
        side.set(cx, roof.rest(cx, cz) - 0.06 + out.value * 0.15, cz)
        aim.lerp(side, high.value)
      }
      // Nobody puts a hand out to miss: within a few centimetres, it goes to where the water is.
      if (out.value > 0.05 && high.value < 0.5) {
        let all = 0, mean = 0
        for (let i = 0; i < fall.EDGE; i++) { const u = (fall.ox[i] - aim.x) / 0.075, w = fall.flux[i] * Math.exp(-u * u); all += w; mean += w * fall.ox[i] }
        if (all > 0.05) aim.x += clamp(mean / all - aim.x, -0.07, 0.07) * smooth(out.value, 0.05, 0.7) * Math.min(1, all)
      }
      aim.x = clamp(aim.x, o.x - 0.78, o.x + 0.78)
      // a hand that is filling is held where you can look down into it
      aim.y -= 0.6 * Math.max(0, aim.y - (o.y - 0.3)) * smooth(turn.value, 0.5, 0.95) * (1 - high.value)
      aim.y = clamp(aim.y, 0.82, 2.6)
      // only looking: the hand waits low and close, out of the way of the rain
      const idle = (1 - clamp(out.value)) * (1 - high.value)
      aim.y -= 0.22 * idle; aim.z += 0.1 * idle

      // it hangs by your side when nobody is asking
      const a = smooth(awake.value)
      side.set(o.x + 0.3, 0.88, o.z - 0.33)
      aim.lerp(side, 1 - a)

      // The shoulder gives before the arm runs out, turning the body with it, and then the arm has run out.
      // Reaching across yourself, you turn: the shoulder swings round and lends the arm most of its own width.
      const phi = 1.05 * smooth(o.x - aim.x, 0.1, 0.6) * out.value * (1 - high.value)
      shoulder.set(o.x + 0.2 * Math.cos(phi), o.y - 0.25 + 0.19 * high.value, o.z - 0.02 - 0.07 * out.value - 0.05 * high.value - 0.2 * Math.sin(phi))
      way.copy(aim).sub(shoulder)
      let far = way.length()
      const most = UPPER + FORE + 0.085, give = 0.23 + 0.1 * high.value, cap = most + give - 0.02
      if (far > cap) {
        // out of arm: keep the height and the water, give up only on how far to the side
        const room = cap * cap - way.y * way.y - way.z * way.z
        if (high.value < 0.5 && room > 0) aim.x = shoulder.x + Math.sign(way.x) * Math.sqrt(room)
        else aim.copy(shoulder).addScaledVector(way, cap / far)
      }
      // The elbow answers to where the wrist is now, not where it is being sent, so the arm unfolds as it comes up.
      if (first) real.copy(aim); else real.copy(h.root.position).addScaledVector(slip, dt)
      way.copy(real).sub(shoulder)
      far = way.length()
      way.divideScalar(far)
      const lent = clamp(far - 0.49, 0, give)
      shoulder.addScaledVector(way, lent)
      // pushing up at the left of the picture, the body turns under the arm rather than the sleeve crossing your face
      shoulder.x += Math.max(0, o.x + 0.18 - shoulder.x) * high.value
      const d2 = clamp(far - lent, Math.abs(UPPER - FORE) + 0.03, UPPER + FORE - 0.003)
      const run = (UPPER * UPPER + d2 * d2 - FORE * FORE) / (2 * d2)
      pole.set(0.5 - 0.2 * high.value, -1, 0.12).addScaledVector(way, -((0.5 - 0.2 * high.value) * way.x - way.y + 0.12 * way.z)).normalize()
      h.elbow!.copy(shoulder).addScaledVector(way, run).addScaledVector(pole, Math.sqrt(Math.max(0, UPPER * UPPER - run * run)))
      way.copy(aim).sub(h.elbow!).normalize()
      // fingers lie flatter than the forearm, unless they are pushing up
      way.y = way.y * (0.5 - 0.05 * high.value) - 0.06 * (1 - high.value)
      way.normalize()

      still = p.down && p.speed < 0.22 && high.value < 0.3 ? still + dt : p.down ? Math.max(0, still - dt * 2) : 0
      turn.target = high.value > 0.5 ? 0.92 : p.down && (still > 0.45 || turn.value > 0.6) ? 1 : cupped > 0.12 ? 0.97 : 0.12 + out.value * 0.1
      turn.step(dt)
      const want = high.value > 0.5 ? 'flat' : turn.target > 0.9 ? 'cup' : out.value > 0.35 ? 'spread' : 'rest'
      if (want !== pose) { pose = want; h.pose(want as any, want === 'cup' ? 0.9 : want === 'spread' ? 0.35 : 0.6) }

      // frame: -z along the fingers, then roll about them. Rolling over is supination: thumb up, then out
      palm.copy(UP).addScaledVector(way, -way.y).normalize()
      side.crossVectors(way, palm).normalize()
      m.makeBasis(side, palm, q2s(way))
      q.setFromRotationMatrix(m)
      q.multiply(q2.setFromAxisAngle(Z, -turn.value * Math.PI))

      // the water has weight: the hand sinks under it, tips at the fingers, and comes back slower than it went
      weight.target = -Math.min(1.6, self.load) * 0.042 * (1 - 0.6 * high.value)
      weight.step(dt)
      tilt.target = Math.min(1.6, self.load) * 0.11 * (1 - high.value)
      tilt.step(dt)
      q.multiply(q2.setFromAxisAngle(X, -tilt.value * (turn.value > 0.5 ? -1 : 1)))
      const shiver = self.load * (wander(st.time * 23, 5) * 0.0022)
      const length = turn.value > 0.5 && high.value < 0.5 ? 0.09 : 0.125
      wrist.copy(aim).addScaledVector(way, -length)
      wrist.y += weight.value + shiver
      wrist.x += self.load * wander(st.time * 19, 6) * 0.0016
      h.place(wrist, q, p.down ? 0.04 + 0.03 * Math.min(1, self.load) : 0.085)
      slip.copy(h.root.position)
      h.update(dt)
      slip.subVectors(h.root.position, slip).divideScalar(Math.max(dt, 1e-3))
      h.root.visible = awake.value > 0.02 || awake.target > 0 || st.time < 0.4
      shirt.wet.value = soaked
      if (h.root.visible) shirt.update(h, h.elbow!, shoulder)
      else shirt.mesh.visible = false

      h.tip('palm', palm)
      if (first) { was.copy(palm); first = false }
      vel.copy(palm).sub(was).divideScalar(Math.max(dt, 1e-3))
      was.copy(palm)

      // cloth rests on wherever the hand really got to
      const over = high.value > 0.4 ? palm.y + 0.024 - roof.rest(palm.x, palm.z) : 0
      self.lifting = clamp(over / 0.14) * smooth(high.value, 0.4, 0.8)

      // what the water can hit
      bumps.length = 0
      box.makeEmpty()
      if (h.root.visible) for (const c of h.capsules()) {
        bumps.push({ ax: c.a.x, ay: c.a.y, az: c.a.z, bx: c.b.x, by: c.b.y, bz: c.b.z, r: c.r })
        box.expandByPoint(c.a); box.expandByPoint(c.b)
      }
      box.expandByScalar(0.05)
      k = 0
    },

    /** After the water has moved: what it did to the hand, and where it goes next. */
    after(dt: number) {
      let sum = 0
      const wide = Math.min(1, dt * 60)
      for (const c of fall.hits) {
        sum += c.q * c.speed
        const b = bumps[c.which]
        // thrown off the skin, along it more than up from it, and carried by the hand's own speed
        const cx = b ? c.x - (b.ax + b.bx) / 2 : 0, cz = b ? c.z - (b.az + b.bz) / 2 : 0
        const n = Math.min(9, c.q * 4.2 * wide + Math.random())
        const rope = c.rope < 0 ? fall.ROPES : c.rope
        if ((c.rope < 0 || c.rope < fall.EDGE) && st.time - rang[rope] > (c.rope < 0 ? 0.03 : 0.045)) {
          rang[rope] = st.time
          bells.open(c, (0.021 + 0.019 * Math.min(2, c.q)) * (0.75 + Math.random() * 0.5), vel.x * 0.7, vel.y * 0.7, vel.z * 0.7)
        }
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.283, s = 0.15 + Math.random() * Math.random() * 1.5
          const up = 0.15 + Math.random() * 0.9 * (0.5 + c.speed * 0.14)
          spray.add(c.x + (Math.random() - 0.5) * 0.006, c.y + 0.003, c.z + (Math.random() - 0.5) * 0.006,
            Math.cos(a) * s + cx * 5 + vel.x * 0.5, up + vel.y * 0.35, Math.sin(a) * s + cz * 5 + vel.z * 0.4 + 0.1, 0.0007 + Math.random() * Math.random() * Math.random() * 0.0034, 0.9, 1)
        }
      }
      bells.update(dt)
      const now = clamp((sum * dt * 60) / 26, 0, 2.2)
      self.load = damp(self.load, now, now > self.load ? 26 : 12, dt)
      self.entry = 0
      if (now > 0.05) { if (dryFor > 0.35) { self.entry = clamp(0.35 + now); head.nudge(0, -0.02, 0.035) } dryFor = 0 } else dryFor += dt

      stored = Math.min(2.6, stored + now * dt * 5)
      stored -= stored * dt * (stored > 0.5 ? 2.1 : 0.75)
      // a gust wets you wherever you are standing
      soaked = Math.max(Math.min(1, soaked + now * dt * 5 + (U.gust.value as number) * (U.rain.value as number) * dt * 0.12), soaked - dt / 90)
      h.skin.wetness.value = soaked * 0.62
      beads.update(dt, self.load, soaked)

      // the hollow of the hand fills, and leaks
      const level = clamp((turn.value - 0.75) * 6)
      cupped = clamp(cupped + now * level * dt * 0.9 - dt * (level > 0.5 ? (p.down ? 0.02 : 0.2) : 1.6))
      full.value = smooth(cupped, 0.02, 0.2)
      h.tip('palm', palm)
      const wide2 = 0.018 + 0.02 * Math.sqrt(cupped)
      puddle.position.copy(palm)
      puddle.position.y += 0.002 + cupped * 0.009
      way.set(0, 0, -1).applyQuaternion(h.root.quaternion).setY(0).normalize()
      puddle.position.addScaledVector(way, 0.004)
      puddle.scale.set(wide2 * 0.92, 1, wide2 * 1.15)
      puddle.rotation.y = Math.atan2(-way.x, -way.z)
      puddle.updateMatrixWorld()
      puddle.visible = cupped > 0.02 || st.time < 0.4

      // drips: water finds the lowest places it can and lets go there
      let lowest = 9
      for (let i = 0; i < 5; i++) { h.tip(tips[i], tip[i]); tip[i].y -= 0.004 }
      const joints = ['pinky-finger-metacarpal', 'index-finger-metacarpal', 'wrist', 'pinky-finger-phalanx-proximal'] as const
      for (let i = 0; i < 4; i++) { h.joint(joints[i]).getWorldPosition(tip[5 + i]); tip[5 + i].y -= 0.021 }
      for (let i = 0; i < EXTRA; i++) lowest = Math.min(lowest, tip[i].y)
      let all = 0
      for (let i = 0; i < EXTRA; i++) { share[i] = Math.exp(-(tip[i].y - lowest) * 34) * (i < 5 ? 1.2 : 0.7) * (0.65 + 0.35 * wander(st.time * 0.8, 40 + i)); all += share[i] }
      const leak = stored * 1.15 + (cupped > 0.92 ? now * 1.2 : 0) + (level > 0.5 && !p.down ? cupped * 0.7 : 0)
      // held up at the canvas it runs down the arm, not off the fingers
      const dribble = 1 - 0.9 * smooth(high.value, 0.2, 0.7)
      for (let i = 0; i < EXTRA; i++) {
        const o = fall.EDGE + i
        // the skin shivers under the water; what leaves it does not follow every shake
        const ease = Math.hypot(tip[i].x - fall.ox[o], tip[i].z - fall.oz[o]) > 0.05 ? 1 : 1 - Math.exp(-22 * dt)
        fall.ox[o] += (tip[i].x - fall.ox[o]) * ease; fall.oy[o] = tip[i].y; fall.oz[o] += (tip[i].z - fall.oz[o]) * ease
        const f = h.root.visible ? (leak * dribble * share[i]) / Math.max(all, 0.001) : 0
        fall.flux[o] = damp(fall.flux[o], f * 1.5, 14, dt)
      }

      // the canvas
      roof.poke.on = self.lifting > 0.02
      roof.poke.x = was.x; roof.poke.z = was.z
      roof.poke.lift = self.lifting * 0.14
    },
  }
  return self
}
/** The forearm flares into a cut end that was never meant to be seen. What the sleeve covers is left out. */
function short(mesh: THREE.SkinnedMesh) {
  const from = mesh.geometry, z = from.attributes.position, idx = from.index!, keep: number[] = []
  const g = new THREE.BufferGeometry()
  // skin and nails are two materials on one mesh, so each keeps its own run of triangles
  for (const part of from.groups.length ? from.groups : [{ start: 0, count: idx.count, materialIndex: 0 }]) {
    const start = keep.length
    for (let i = part.start; i < part.start + part.count; i += 3) if (Math.min(z.getZ(idx.getX(i)), z.getZ(idx.getX(i + 1)), z.getZ(idx.getX(i + 2))) < 0.168) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
    if (from.groups.length) g.addGroup(start, keep.length - start, part.materialIndex)
  }
  Object.assign(g.attributes, from.attributes)
  g.morphAttributes = from.morphAttributes; g.morphTargetsRelative = from.morphTargetsRelative
  g.boundingSphere = from.boundingSphere; g.boundingBox = from.boundingBox
  g.setIndex(keep)
  mesh.geometry = g
}
export type Arm = Awaited<ReturnType<typeof arm>>
const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0)
const back = new THREE.Vector3()
const q2s = (v: THREE.Vector3) => back.copy(v).negate()
