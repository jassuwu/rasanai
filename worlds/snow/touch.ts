// Down on your knees with one glove in it: draw with a finger, gather a handful, throw it. And the other way down: backwards.
import * as THREE from 'three/webgpu'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { hand } from '@core/hand'
import { maps } from '@core/assets'
import { clamp, damp, random, smooth, spring, spring3 } from '@core/feel'
import type { Pointer } from '@core/pointer'
import { reducedMotion, type Stage } from '@core/stage'
import { follow, nodOf, over, under as scoop } from './arm.ts'
import { Kind, mark, type Field, type Mark } from './field.ts'
import { clearOf, onPorch, pondness, snowAt, solids, surface, tread } from './land.ts'
import type { Light } from './light.ts'
import { HOUSE, snowOn } from './place.ts'
import type { Powder } from './powder.ts'
import type { Sound } from './sound.ts'
import { angelMarks, wipe } from './trail.ts'
import type { Walk } from './walk.ts'
import { Fn, cameraPosition, dot, float, fract, mix, normalLocal, normalWorld, normalize, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, uv, vec2, vec3, vec4, looks } from './tsl.ts'

/** How far from where you knelt a finger gets, metres. */
const REACH = 0.5

export type Touch = Awaited<ReturnType<typeof touch>>

/** What a snowball leaves on a wall: a low heap with torn rays, and the crumbs that flew off it. Flat side at z = 0. */
function splatShape(seed: number) {
  const pos: number[] = [], idx: number[] = []
  const rnd = (n: number) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x) }
  const heap = (cx: number, cy: number, turn: number, long: number, wide: number, high: number, rays: number, rings: number, torn: number) => {
    const first = pos.length / 3, c = Math.cos(turn), s = Math.sin(turn)
    pos.push(cx, cy, high)
    for (let k = 1; k <= rings; k++) for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2, q = k / rings, edge = 1 - torn * (0.25 + 0.75 * rnd(i + cx * 9)) * q * q
      const x = Math.cos(a) * long * q * edge, y = Math.sin(a) * wide * q * edge
      pos.push(cx + x * c - y * s, cy + x * s + y * c, k === rings ? 0 : high * (1 - q * q) * (0.72 + 0.5 * rnd(i * 3.7 + k * 11)))
      const at = first + 1 + (k - 1) * rays, next = (i + 1) % rays
      if (k === 1) idx.push(first, at + i, at + next)
      else idx.push(at - rays + i, at + i, at + next, at - rays + i, at + next, at - rays + next)
    }
  }
  heap(0, 0, 0, 1, 1, 0.34, 34, 6, 0.62)
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + rnd(i + 50), far = 0.92 + rnd(i + 70) * 0.75, size = 0.035 + 0.075 * rnd(i + 90) ** 2
    heap(Math.cos(a) * far, Math.sin(a) * far, a, size * 1.7, size, size * 0.8, 9, 2, 0.3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The hands take the longest to arrive, so they are sent for before anything needs them. */
export const gloves = () => Promise.all([hand({ side: 'right', skin: 'brown', sleeve: 'none', pose: 'rest' }), hand({ side: 'left', skin: 'brown', sleeve: 'none', pose: 'rest' }), maps('knitted_fleece')])

export async function touch(st: Stage, p: Pointer, li: Light, f: Field, pw: Powder, so: Sound, wk: Walk, o: { gloves: ReturnType<typeof gloves>; color: string; stroke(points: number[], r: number): void; angel(a: number[]): void; hit(x: number, y: number, z: number): void; land(x: number, z: number): void; now(): number }) {
  const cam = st.camera, rnd = random('touch')
  const [h, l, knit] = await o.gloves

  // ---------- a woollen glove over the hand
  const wool = new THREE.MeshBasicNodeMaterial()
  const tint = new THREE.Color(o.color)
  const hash = (q: any) => fract(sin(dot(q, vec2(12.9898, 78.233))).mul(43758.5453))
  const soft = (q: any) => { const i = q.floor(), f = fract(q), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }
  wool.positionNode = positionLocal.add(normalLocal.mul(0.0032))
  wool.opacityNode = float(1).sub(smoothstep(0.044, 0.046, positionGeometry.z)) // from there on it is the coat's
  wool.alphaTest = 0.5
  wool.colorNode = looks(() => {
    const P = positionWorld, V = normalize(cameraPosition.sub(P)), at = uv().mul(4.5)
    const t = texture(knit.map, at).rgb, tn = texture(knit.normalMap, at).xyz.mul(2).sub(1)
    const n0 = normalize(normalWorld), T = normalize(vec3(n0.z, 0, n0.x.negate()).add(1e-4)), n = normalize(n0.add(T.mul(tn.x).mul(1.7)).add(n0.cross(T).mul(tn.y).mul(1.7)))
    const lum = dot(t, vec3(0.3, 0.6, 0.1)).mul(2.6).add(0.1)
    const crumbs = smoothstep(0.66, 0.78, soft(uv().mul(210)).mul(0.5).add(soft(uv().mul(74)).mul(0.5))).mul(smoothstep(0.35, -0.5, n0.y).mul(0.75).add(0.12))
    const a = mix(vec3(tint.r, tint.g, tint.b).mul(lum), vec3(0.85, 0.9, 0.96), crumbs)
    const lit = li.sunlit(P)
    const c = a.mul(li.skyLight(n).add(li.skyLight(vec3(0, 1, 0)).mul(n.y.negate().mul(0.35).add(0.35))).add(li.u.sunColor.mul(lit).mul(dot(n, li.u.sun).add(0.15).div(1.15).max(0))))
    const fuzz = float(1).sub(dot(n0, V).abs()).pow(2.5).mul(0.5)
    return vec4(c.add(vec3(tint.r, tint.g, tint.b).add(0.12).mul(fuzz).mul(li.skyLight(n0).add(li.u.sunColor.mul(lit).mul(0.4)))), 1)
  })
  for (const g of [h, l]) {
    g.mesh.material = [wool, wool]
    g.root.traverse((m) => { if ((m as THREE.Mesh).isMesh && m !== g.mesh) m.visible = false }) // wool has no arm hair
    g.root.visible = false
    st.scene.add(g.root)
  }

  // ---------- the ball
  const round = new THREE.IcosahedronGeometry(1, 9)
  round.deleteAttribute('uv'); round.deleteAttribute('normal')
  const lump = mergeVertices(round, 1e-3), lp = lump.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < lp.count; i++) { v.fromBufferAttribute(lp, i); const k = 1 + 0.05 * Math.sin(v.x * 5 + 1) * Math.sin(v.y * 4.3) + 0.035 * Math.sin(v.z * 9 + v.x * 6) + 0.02 * Math.sin(v.y * 17 + v.z * 13); lp.setXYZ(i, v.x * k, v.y * k, v.z * k) }
  lump.computeVertexNormals()
  const stars = [splatShape(3), splatShape(17), splatShape(40)]
  const ballMat = snowOn(li), shadowMat = new THREE.MeshBasicNodeMaterial()
  const inHand = new THREE.Mesh(lump, ballMat)
  inHand.visible = false
  st.scene.add(inHand)
  const flying: { m: THREE.Mesh; s: THREE.Mesh; v: THREE.Vector3; r: number; spin: THREE.Vector3; rest: boolean }[] = []
  let ballR = 0

  let mode: 'off' | 'kneel' | 'fall' | 'lie' | 'rise' = 'off'
  let since = 0
  const at = new THREE.Vector3(), target = new THREE.Vector3(), prev = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0)
  const eye = spring3(new THREE.Vector3(), 0.95, 0.06), aim = { yaw: spring(0, 1.1, 0.03), pitch: spring(0, 1.1, 0.03) }
  const eul = new THREE.Euler(0, 0, 0, 'YXZ')
  const handAt = new THREE.Vector3(), handV = new THREE.Vector3()
  const raw0 = new THREE.Vector2(), start = new THREE.Vector3(), shoulder = new THREE.Vector3()
  let doing: 'none' | 'touch' | 'draw' | 'gather' = 'none', hold = 0, moved = 0, points: number[] = [], strokeR = 0.012, packs = 0, dip = 0
  let armed = false, look = 0, pond = false
  const right = new THREE.Vector3(), fwd = new THREE.Vector3()

  function frameAxes(yaw: number) { fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw)) }

  function kneel(where: THREE.Vector3) {
    if (mode !== 'off' || onPorch(where.x, where.z) || onPorch(wk.gait.body.x, wk.gait.body.y)) return
    mode = 'kneel'; since = 0; doing = 'none'; armed = leaving = false; lower()
    at.copy(where)
    wk.mode = 'away'
    const yaw = Math.atan2(-(at.x - wk.gait.body.x), -(at.z - wk.gait.body.y))
    frameAxes(yaw)
    // Never closer than your own knees.
    const near = 0.46 - Math.hypot(at.x - wk.gait.body.x, at.z - wk.gait.body.y)
    if (near > 0) { at.addScaledVector(fwd, near); at.y = surface(at.x, at.z) }
    look = yaw
    eye.set(cam.position)
    sit.set(at.x - fwd.x * 0.25, surface(at.x, at.z) + 0.62, at.z - fwd.z * 0.25)
    eye.target.copy(sit)
    eul.setFromQuaternion(cam.quaternion)
    aim.yaw.set(eul.y); aim.pitch.set(eul.x)
    aim.yaw.target = eul.y + Math.atan2(Math.sin(yaw - eul.y), Math.cos(yaw - eul.y))
    aim.pitch.target = -1.0
    h.root.visible = true
    h.pose('rest', 0.01)
    handAt.copy(at).addScaledVector(right, 0.24).addScaledVector(fwd, -0.12); handAt.y += 0.2
    h.reach(handAt, normal, { tip: 'index', lag: 0.01 }); h.snap()
  }
  let kneesDown = false, leaving = false, lift = 0
  const sit = new THREE.Vector3()

  function stand() {
    if (mode !== 'kneel') return
    if (doing !== 'none') release()
    mode = 'rise'; since = 0; turned = false; lower()
    h.pose('rest', 0.3)
  }

  // ---------- going down backwards
  let tilt = 0, tiltV = 0, arms = 0, legs = 0, armMost = 0, legMost = 0, heel = new THREE.Vector3(), downYaw = 0, stampedArm = 0, sweep = 0
  function fall() {
    if (mode !== 'off' || !wk.gait.standing) return
    // Not onto boards, not onto ice, not into a fence.
    const bx = wk.gait.body.x, bz = wk.gait.body.y, by = wk.look.yaw.value
    for (let i = 0; i < 5; i++) { const x = bx + Math.sin(by) * i * 0.45, z = bz + Math.cos(by) * i * 0.45; if (onPorch(x, z) || pondness(x, z) < 1.1 || solids.some((q) => Math.hypot(q.x - x, q.z - z) < (q.skirt ?? q.r) + 0.25) || !clearOf(x, z, 0.5)) return }
    mode = 'fall'; since = 0; tilt = 0.02; tiltV = 0.35; lower()
    wk.mode = 'away'
    downYaw = wk.look.yaw.value
    heel.set(wk.gait.body.x, 0, wk.gait.body.y); heel.y = surface(heel.x, heel.z)
    arms = legs = armMost = legMost = stampedArm = 0
    eul.setFromQuaternion(cam.quaternion)
    aim.yaw.set(eul.y); aim.pitch.set(eul.x)
  }
  const angelNow = () => { const s = 0.92; return [Math.round((heel.x + Math.sin(downYaw) * s) * 100), Math.round((heel.z + Math.cos(downYaw) * s) * 100), Math.round(((downYaw + Math.PI) * 180) / Math.PI), Math.round(armMost * 57.3), Math.round(legMost * 57.3)] }
  function pressAngel() { const t = o.now(); f.press(angelMarks(angelNow(), t, t).map((m) => ({ ...m, rim: m.rim * 0.25 }))) }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function under(out: THREE.Vector3) {
    ndc.copy(p.at)
    ray.setFromCamera(ndc, cam)
    const r = ray.ray
    // two steps of Newton are plenty on ground this smooth
    let t = (r.origin.y - at.y) / Math.max(0.05, -r.direction.y)
    for (let i = 0; i < 3; i++) { const x = r.origin.x + r.direction.x * t, z = r.origin.z + r.direction.z * t; t += (r.origin.y + r.direction.y * t - surface(x, z)) / Math.max(0.05, -r.direction.y) }
    t = clamp(t, 0.1, 6)
    out.copy(r.origin).addScaledVector(r.direction, t)
    const far = Math.hypot(out.x - at.x, out.z - at.z)
    if (far > REACH) { out.x = at.x + ((out.x - at.x) / far) * REACH; out.z = at.z + ((out.z - at.z) / far) * REACH }
    out.y = surface(out.x, out.z)
    return r.direction.y > -0.16 ? 99 : far
  }

  function draw(a: THREE.Vector3, b: THREE.Vector3, r: number, depth: number, flat: number) {
    if (r > 0.03) { f.add(wipe(a.x, a.z, b.x, b.z, r, o.now(), rnd() * 60)); return }
    const m: Mark = mark({ kind: Kind.Stroke, x: a.x, z: a.z, a: b.x, b: b.z, c: r, d: flat, depth, rim: clamp(a.distanceTo(b) * 0.22, 0, 0.004), t: o.now(), seed: rnd() * 60 })
    f.add(m)
  }

  p.on('down', () => {
    if (mode === 'lie' && since > 1.2) armed = true
    if (mode !== 'kneel' || since < 0.5) return
    if (under(target) > 90 || p.raw.y > 0.74) { if (ballR > 0) toss(); else stand(); return }
    if (ballR > 0) { armed = true; return }
    doing = 'touch'; hold = 0; moved = 0
    pond = pondness(target.x, target.z) < 0.88
    points = []; strokeR = pond ? 0.062 : 0.0125
    prev.copy(target); start.copy(target); raw0.copy(p.raw)
    aim.yaw.target = aim.yaw.value; aim.pitch.target = aim.pitch.value; eye.target.copy(eye.value)
  })
  p.on('up', release)
  p.on('tap', () => { if (mode === 'off' && ballR > 0) toss() })
  function release() {
    if (mode === 'kneel' && armed && ballR > 0) { armed = false; toss() }
    if (doing === 'draw' || doing === 'touch') { if (points.length) o.stroke(points, strokeR); h.pose('rest', 0.35) }
    // Too little to hold together.
    if (doing === 'gather' && ballR < 0.02) { pw.shed(target.x, target.y + 0.04, target.z, 0, 0, 9); ballR = 0; h.pose('rest', 0.3) }
    else if (doing === 'gather') { h.pose({ thumb: { out: 34, drop: 34, roll: 48, mcp: 20, ip: 22 }, index: { mcp: 42, pip: 44, dip: 26 }, middle: { mcp: 44, pip: 46, dip: 28 }, ring: { mcp: 46, pip: 48, dip: 30 }, pinky: { mcp: 46, pip: 44, dip: 28 }, cup: 0.7 }, 0.3) }
    doing = 'none'
    so.snow(2, 0, 0, 0, 0)
    so.glove(0, 0)
  }

  // ---------- throwing: the click starts an arm, and the arm lets go
  let arm = -1, sent = false, clip = over, flick = 0
  const heading = new THREE.Vector3(), wrist = new THREE.Vector3(), level = new THREE.Quaternion(), wristQ = new THREE.Quaternion()
  function toss() {
    if (ballR <= 0 || arm >= 0) return
    // On your knees you look at the snow, so the throw has an angle of its own: let go above the middle and it flies,
    // below the middle and you only put it down.
    clip = mode === 'kneel' && p.raw.y <= 0 ? scoop : over
    ndc.copy(p.at)
    ray.setFromCamera(ndc, cam)
    heading.copy(ray.ray.direction)
    arm = 0; sent = open = false; flick = 0
    level.copy(cam.quaternion).invert()
    clip.keys[0].at.copy(h.root.position).sub(cam.position).applyQuaternion(level)
    clip.keys[0].q.copy(level).multiply(h.root.quaternion)
    if (mode === 'kneel' && clip === over) lift = 1.5
    h.life = 0
    so.swish(clip === over ? 1 : 0.3)
  }
  /** With nothing under it a hand this quick must not trail behind its own speed, or the wrist folds. */
  function lower() { arm = -1; h.life = 0.3 }
  function swing(dt: number) {
    arm += dt
    flick = Math.max(flick, clamp(p.velocity.length() * 2.2, 0, 7))
    level.copy(cam.quaternion)
    if (!reducedMotion && clip === over) { cam.rotateX(nodOf(arm, clip.end)); cam.updateMatrixWorld() }
    follow(clip, arm, wrist, wristQ)
    handAt.copy(wrist).applyQuaternion(level).add(cam.position)
    h.elbow = wk.figure.elbowR
    h.place(handAt, wristQ.premultiply(level), 0.014)
    h.update(dt)
    ballInPalm(dt)
    // Fingers are slower than an arm, so they begin to open before the ball has to be gone.
    if (!open && !sent && arm >= clip.let - 0.05) { open = true; h.pose('open', 0.03) }
    if (!sent && arm >= clip.let) { sent = true; letGo() }
    else if (open && arm > clip.let + 0.24) { open = false; h.pose('rest', 0.3) }
    if (arm >= clip.end) lower()
  }
  let open = false
  function letGo() {
    const m = new THREE.Mesh(lump, ballMat), s = new THREE.Mesh(lump, shadowMat)
    m.position.copy(inHand.position); m.scale.setScalar(ballR); s.scale.copy(m.scale); s.position.copy(m.position)
    const V = new THREE.Vector3().copy(heading)
    if (clip === scoop) { V.multiplyScalar(1.4 + flick * 0.5); V.y += 0.7 }
    else if (mode === 'kneel') { V.y = 0; V.normalize(); V.y = Math.max(-0.1, heading.y); V.multiplyScalar(9 + flick * 0.6); V.y += 2.5 }
    else { V.multiplyScalar(10.5 + flick); V.y += 1.9 }
    st.scene.add(m); li.movers.add(s)
    flying.push({ m, s, v: V, r: ballR, spin: new THREE.Vector3(rnd() * 9 - 4, rnd() * 6 - 3, rnd() * 9 - 4), rest: false })
    if (flying.length > 14) { const old = flying.shift()!; old.m.removeFromParent(); old.s.removeFromParent() }
    // What the glove keeps of it.
    pw.shed(inHand.position.x, inHand.position.y, inHand.position.z, V.x * 0.25, V.z * 0.25, 9)
    ballR = 0; inHand.visible = false
  }

  /** What a ball meets on its way, and which way that looks. */
  const facing = new THREE.Vector3()
  function meets(q: THREE.Vector3, r: number): 'wall' | 'post' | 'tree' | '' {
    const H = HOUSE, up = q.y - H.floor
    // At the corners the ends of the side walls stand out in front.
    const doorway = Math.abs(q.x) < 0.5 - r && up < 2.05
    const face = H.front - (Math.abs(Math.abs(q.x - H.x) - H.half) < 0.12 ? 0.3 : doorway && !H.open ? -0.02 : 0.115)
    if (Math.abs(q.x - H.x) < H.half + 0.12 && q.z > face - r && q.z < H.back + 0.12 && up < H.wall + 0.3) {
      // While the door stands open there is a way in, and then three walls and a floor.
      if (H.open && doorway && q.z < H.front + 0.3) return ''
      if (q.z > H.front + 0.3 && Math.abs(q.x - H.x) < H.half - 0.12 - r && q.z < H.back - 0.12 - r) { if (up > r) return ''; facing.set(0, 1, 0); q.y = H.floor + 0.012; return 'wall' }
      if (q.z > H.back - 0.4) { facing.set(0, 0, -1); q.z = H.back - 0.115 }
      else if (q.z > H.front + 0.3 && Math.abs(q.x - H.x) < H.half) facing.set(-Math.sign(q.x - H.x), 0, 0)
      else if (q.z < H.front + 0.25) { facing.set(0, 0, -1); q.z = face } else facing.set(Math.sign(q.x - H.x), 0, 0)
      return 'wall'
    }
    // the roof, and the night's worth on it
    const mid = (H.front + H.back) / 2
    if (Math.abs(q.x - H.x) < H.half + 0.6 && q.z > H.front - 0.96 && q.z < H.back + 0.7 && up > H.wall - 0.4) {
      const top = H.ridge + 0.34 - Math.abs(q.z - mid) * H.pitch
      if (q.y < top && q.y > top - 0.6) { facing.set(0, 1, Math.sign(q.z - mid) * H.pitch).normalize(); return 'tree' }
    }
    // The circles around the cabin are there to keep people out, and stand well clear of its walls.
    if (Math.abs(q.x - H.x) < H.half + 0.9 && q.z > H.front - 1.2 && q.z < H.back + 0.6) return ''
    for (const s of solids) {
      const thick = s.r > 0.3, top = surface(s.x, s.z) + (thick ? 9 : 1.1), wide = thick ? s.r + clamp((top - q.y) * 0.16, 0, 1.3) : s.r
      if (q.y < top && Math.hypot(q.x - s.x, q.z - s.z) < wide + r) { facing.set(q.x - s.x, 0, q.z - s.z).normalize(); return thick ? 'tree' : 'post' }
    }
    return ''
  }
  function balls(dt: number) {
    for (const b of flying) {
      if (b.rest) continue
      const q = b.m.position
      b.v.y -= 9.81 * dt
      b.v.multiplyScalar(1 - 0.06 * dt)
      q.addScaledVector(b.v, dt)
      b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt
      const hit = meets(q, b.r), boards = !hit && onPorch(q.x, q.z), g = tread(q.x, q.z)
      if (hit || q.y < g + b.r * 0.2) {
        const force = b.v.length(), near = 1 / (1 + q.distanceTo(cam.position) * 0.05)
        b.rest = true
        if (!hit && force < 4.5) {
          // Set down, it stays whole.
          q.y = g + b.r * 0.55
          pw.puff(q.x, g, q.z, b.r * 1.5, 4, 0.2, 0.2); pw.shed(q.x, g + 0.02, q.z, b.v.x * 0.12, b.v.z * 0.12, 10)
          if (!boards) f.add(mark({ kind: Kind.Stroke, x: q.x, z: q.z, a: q.x + 0.001, b: q.z, c: b.r * 0.9, depth: b.r * 0.6, rim: 0.004, t: o.now(), seed: rnd() * 60 }))
          so.splat(q, 0.25)
          b.s.position.copy(q)
          continue
        }
        if (!hit) { facing.set(0, 1, 0); q.y = g + 0.01 }
        if (hit === 'tree') o.hit(q.x, q.y, q.z)
        o.land(q.x, q.z)
        pw.burst(q, b.v, facing, b.r / 0.043)
        so.splat(q, clamp(force / 11, 0.4, 1.2))
        if (!hit && !boards) {
          const speed = Math.hypot(b.v.x, b.v.z) || 1, dx = b.v.x / speed, dz = b.v.z / speed, frozen = pondness(q.x, q.z) < 0.92
          if (frozen) { so.tock(0.7 * near); so.ice(q, 0.75) }
          f.add(mark({ kind: Kind.Stroke, x: q.x - dx * 0.03, z: q.z - dz * 0.03, a: q.x + dx * 0.07, b: q.z + dz * 0.07, c: b.r * 1.5, depth: frozen ? 0.03 : 0.085, rim: 0.016, t: o.now(), seed: rnd() * 60 }))
          // and what is left of it, lying where it was thrown
          for (let i = 0; i < 11; i++) {
            const far = 0.1 + rnd() * rnd() * 0.75, a = (rnd() - 0.5) * 1.7, c = Math.cos(a), s = Math.sin(a)
            f.add(mark({ kind: Kind.Lump, x: q.x + (dx * c - dz * s) * far, z: q.z + (dz * c + dx * s) * far, c: 0.009 + rnd() * rnd() * 0.022, depth: 0.007 + rnd() * 0.014, t: o.now(), seed: rnd() * 50 }))
          }
        } else if (hit !== 'tree') {
          // On wood it stays: a flat white star.
          b.m.quaternion.setFromUnitVectors(v.set(0, 0, 1), facing); b.m.rotateZ(rnd() * 6)
          b.m.geometry = b.s.geometry = stars[Math.floor(rnd() * stars.length)]
          b.m.scale.set(b.r * (hit === 'post' ? 1.3 : 3.8), b.r * 3.6, b.r * 1.7)
          if (hit === 'wall') { if (facing.x) q.x = HOUSE.x + Math.sign(q.x - HOUSE.x) * HOUSE.half + facing.x * 0.115; else if (facing.z) q.z -= 0.012 }
          b.s.scale.copy(b.m.scale); b.s.quaternion.copy(b.m.quaternion); b.s.position.copy(q)
          continue
        }
        b.m.removeFromParent(); b.s.removeFromParent()
      }
      b.s.position.copy(q)
    }
  }

  function update(dt: number, t: number) {
    since += dt
    balls(dt)
    const keysMove = ['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].some((k) => p.keys.has(k))
    if (mode === 'off') {
      h.root.visible = ballR > 0 || hung || arm >= 0
      if (arm >= 0) swing(dt); else if (ballR > 0) carry(dt)
      return
    }

    if (mode === 'kneel') {
      // Head and shoulders go after the hand. While it draws they hold still, or the line would run on by itself.
      lift = Math.max(0, lift - dt)
      if (doing === 'none') {
        aim.yaw.target = look - p.at.x * 0.3; aim.pitch.target = lift > 0 ? -0.34 : -0.98 + clamp(p.at.y, -1, 1) * 0.24
        eye.target.copy(sit).addScaledVector(right, p.at.x * 0.12).addScaledVector(fwd, p.at.y * 0.1)
      }
      eye.step(dt)
      aim.yaw.step(dt); aim.pitch.step(dt)
      cam.position.copy(eye.value)
      cam.position.y += Math.sin(t * 1.5) * 0.002
      cam.quaternion.setFromEuler(eul.set(aim.pitch.value, aim.yaw.value, 0))
      cam.updateMatrixWorld()
      if (!kneesDown && since > 0.34) {
        kneesDown = true
        for (const s of [-1, 1]) {
          const x = wk.gait.body.x + fwd.x * 0.2 + right.x * s * 0.13, z = wk.gait.body.y + fwd.z * 0.2 + right.z * s * 0.13
          f.add(mark({ kind: Kind.Stroke, x, z, a: x - fwd.x * 0.3, b: z - fwd.z * 0.3, c: 0.072, d: 0.5, depth: Math.min(0.12, snowAt(x, z).depth * 0.62), rim: 0.012, t: o.now(), seed: s * 9 + 20 }))
          pw.stomp(x, surface(x, z), z, wk.gait.yaw, 0.5, 0, 0)
        }
        so.crack(2, 0.5); so.touch(2, 0.8)
      }
      const settling = since > 0.34 && since < 0.95 ? Math.sin(((since - 0.34) / 0.61) * Math.PI) : 0
      // Changing your mind halfway down counts; you only have to finish kneeling first.
      if (keysMove) leaving = true
      if (leaving && since > 0.7) { stand(); return }

      const reachable = under(target)
      // While the hand is still, the spot is what it holds, whatever the head is doing.
      if (doing === 'gather' || (doing === 'touch' && p.raw.distanceTo(raw0) < 0.03)) target.copy(start)
      const speed = Math.hypot(target.x - prev.x, target.z - prev.z) / Math.max(dt, 1e-3)
      let deep = -0.045
      if (doing === 'touch') {
        hold += dt
        moved = p.raw.distanceTo(raw0)
        dip = damp(dip, pond ? snowAt(target.x, target.z).depth - 0.012 : 0.024, 16, dt)
        deep = dip
        if (hold > 0.05 && !points.length) { points.push(Math.round(target.x * 1000), Math.round(target.z * 1000)); draw(target, v.copy(target).setX(target.x + 0.0008), strokeR, 0.03, 0.1); h.pose(pond ? 'flat' : 'point', 0.16); so.touch(2, 0.15); prev.copy(target) }
        if (hold > 0.08 && moved > 0.03) { doing = 'draw' }
        else if (hold > 0.5 && !pond) { doing = 'gather'; h.pose('cup', 0.35); packs = 0; if (points.length) points = []; }
      }
      if (doing === 'draw') {
        deep = dip = damp(dip, pond ? snowAt(target.x, target.z).depth - 0.012 : 0.03, 12, dt)
        const d = Math.hypot(target.x - prev.x, target.z - prev.z)
        if (d > (pond ? 0.022 : 0.005)) {
          draw(prev, target, strokeR, 0.034, 0.12)
          points.push(Math.round(target.x * 1000), Math.round(target.z * 1000))
          if (points.length > 700) { o.stroke(points, strokeR); points = points.slice(-2) }
          if (rnd() < d * 26) pw.shed(target.x, target.y + 0.01, target.z, (target.x - prev.x) / dt * 0.25, (target.z - prev.z) / dt * 0.25, 1)
          prev.copy(target)
        }
        so.snow(2, clamp(speed * 0.55, 0, 0.75), 0.24, 0.3, 0, 0.8)
        so.glove(speed * 0.9, 0.5)
      } else if (doing === 'gather') {
        // Scoop, press, scoop. It only holds because you squeeze it.
        packs += dt
        const beat = (packs * 1.35) % 1, squeeze = beat > 0.45 ? Math.sin(((beat - 0.45) / 0.55) * Math.PI) : 0
        const before = ballR
        // Enough to throw comes at once. The rest you have to press together.
        ballR = Math.min(0.043, ballR + dt * (ballR < 0.024 ? 0.055 : 0.014 + Math.min(0.02, speed * 0.03)))
        if (before === 0 || Math.floor(packs * 1.35) !== Math.floor((packs - dt) * 1.35)) {
          const a = packs * 5, q = v.copy(target); q.x += Math.cos(a) * 0.05; q.z += Math.sin(a) * 0.05
          f.add(mark({ kind: Kind.Stroke, x: q.x, z: q.z, a: q.x - fwd.x * 0.04, b: q.z - fwd.z * 0.04, c: 0.05, d: 0.25, depth: 0.05 + Math.min(0.03, packs * 0.01), rim: 0.007, t: o.now(), seed: rnd() * 60 }))
          pw.shed(q.x, q.y, q.z, 0, 0, 7); so.crack(2, 0.12)
        }
        deep = 0.02 - 0.05 * smooth(packs, 0.2, 1.1)
        h.curl('index', 0.32 + squeeze * 0.16); h.curl('middle', 0.34 + squeeze * 0.16); h.curl('ring', 0.36 + squeeze * 0.16); h.curl('pinky', 0.34 + squeeze * 0.14)
        so.snow(2, squeeze * 0.11 + clamp(speed * 0.3, 0, 0.3), 0.75, 0.72 + 0.25 * smooth(ballR, 0.01, 0.04), 0, 0.7)
        prev.copy(target)
      } else if (doing === 'none') {
        dip = 0
        if (settling > 0) so.snow(2, settling * 0.42, 1, 0.5 + 0.5 * smooth(since, 0.34, 0.95), 0, 1)
        else so.snow(2, 0, 0, 0, 0)
        so.glove(0, 0)
        prev.copy(target)
      }
      // hand
      shoulder.copy(cam.position).addScaledVector(right, 0.21).addScaledVector(fwd, -0.1); shoulder.y -= 0.17
      h.elbow = wk.figure.elbowR
      const holding = ballR > 0 && doing !== 'gather'
      // Whoever is already drawing again gets the hand back early.
      if (arm > clip.let + 0.15 && doing !== 'none') lower()
      const busy = arm >= 0
      h.life = busy ? 0 : doing === 'none' ? 0.3 : 1
      if (busy) swing(dt)
      else if (holding) {
        handAt.copy(cam.position).addScaledVector(v.set(0.17, -0.17, -0.42).applyQuaternion(cam.quaternion), 1)
        h.reach(handAt, v.set(-0.2, -0.75, 0.55).applyQuaternion(cam.quaternion).normalize(), { tip: 'palm', lag: 0.14 })
      } else {
        handAt.copy(target)
        if (doing === 'none') {
          handAt.addScaledVector(right, 0.02); handAt.y += 0.05
          // Looking past its reach, the hand does not strain after your eyes. It waits by your knee.
          v.copy(at).addScaledVector(right, 0.24).addScaledVector(fwd, -0.12); v.y += 0.07
          handAt.lerp(v, smooth(reachable, REACH + 0.15, REACH + 0.8))
        }
        h.reach(handAt, normal, { tip: doing === 'gather' || (pond && doing !== 'none') ? 'palm' : 'index', lag: doing === 'none' ? 0.13 : 0.05, press: deep, pitch: doing === 'gather' ? 0 : 8 })
      }
      if (doing !== 'gather') for (const g of ['index', 'middle', 'ring', 'pinky'] as const) h.curl(g, null)
      if (!busy) { h.update(dt); ballInPalm(dt) }
      const sunk = smooth(since, 0, 0.6)
      tuck(sunk)
      wk.dress(dt, t, 0.95, surface(wk.gait.body.x, wk.gait.body.y) + 0.24 + 0.62 * (1 - sunk), { r: h.root.position, shoulder }, 0.85 * sunk)
      untuck()
      return
    }

    if (mode === 'rise') {
      // Shared by both: get your feet under you, straighten up, and only then look about.
      const k = smooth(since, 0, 1.05)
      eye.target.copy(wk.gait.eye)
      eye.hz = 0.6 + 0.8 * k
      eye.step(dt)
      aim.pitch.target = turned ? -1.0 : -0.28; aim.yaw.target = turned ? downYaw + Math.PI : look
      aim.yaw.hz = turned ? 0.42 : 0.9; aim.pitch.hz = 0.7
      aim.yaw.step(dt); aim.pitch.step(dt)
      cam.position.copy(eye.value)
      cam.quaternion.setFromEuler(eul.set(aim.pitch.value, aim.yaw.value, 0.02 * Math.sin(since * 3) * (1 - k)))
      cam.updateMatrixWorld()
      if (h.root.visible) { handAt.copy(cam.position).add(v.set(0.24, -0.42, -0.2).applyQuaternion(cam.quaternion)); h.reach(handAt, normal, { tip: 'palm', lag: 0.16 }); h.update(dt); ballInPalm(dt) }
      if (since < 0.5 && turned) so.snow(2, 0.18 * Math.sin((since / 0.5) * Math.PI), 0.8, 0.5, 0); else so.snow(2, 0, 0, 0, 0)
      const sunk = turned ? 0 : 1 - smooth(since, 0, 0.6)
      if (!turned) tuck(sunk)
      wk.dress(dt, t, 0.6 * (1 - k), wk.gait.hips - 0.35 * (1 - k), undefined, 0.85 * sunk)
      if (!turned) untuck()
      if (since > (turned ? 2.3 : 1.05)) {
        mode = 'off'; kneesDown = false
        h.root.visible = ballR > 0
        wk.face(aim.yaw.value, aim.pitch.value, true)
        wk.mode = 'walk'
        turned = false
        eye.hz = 0.95; aim.yaw.hz = aim.pitch.hz = 1.1
      }
      return
    }

    // ---------- falling: a plank on a hinge, which is exactly what you are
    if (mode === 'fall') {
      if (reducedMotion) tiltV = 0.75
      else tiltV += (9.81 / 1.35) * Math.sin(tilt) * dt * 1.05
      tilt = Math.min(Math.PI / 2, tilt + tiltV * dt)
      place(dt)
      toes(tilt)
      wk.dress(dt, t, -tilt * 0.94, heel.y + 0.9 * Math.cos(tilt) + 0.12, fling(smooth(tilt, 0.04, 0.42), dt), 0.9 * Math.sin(tilt))
      if (tilt >= Math.PI / 2) {
        mode = 'lie'; since = 0; armed = false
        armMost = 0.18; legMost = 0.05
        pressAngel()
        const hx = heel.x + Math.sin(downYaw) * 1.0, hz = heel.z + Math.cos(downYaw) * 1.0
        for (let i = -4; i <= 6; i++) { const q = 0.25 + i * 0.16, x = heel.x + Math.sin(downYaw) * (0.9 + q * 0.6), z = heel.z + Math.cos(downYaw) * (0.9 + q * 0.6); for (const s of [-1, 1]) pw.puff(x + Math.cos(downYaw) * s * 0.3, surface(x, z) + 0.02, z - Math.sin(downYaw) * s * 0.3, 0.12, 2, 1.1, 0.3) }
        for (let i = 0; i < 9; i++) pw.stomp(hx + rnd() - 0.5, surface(hx, hz), hz + rnd() - 0.5, rnd() * 6, 1.5, 0, 0)
        so.crack(2, 0.85); so.crack(0, 0.55); so.touch(0, 0.95); so.touch(1, 0.85)
        thud = reducedMotion ? 0 : 1
      }
      return
    }

    if (mode === 'lie') {
      thud = damp(thud, 0, 5, dt)
      // Moving the hand moves both arms and both legs. The first sweep is stiff, the next ones are not.
      const wantArm = clamp((p.at.y + 0.85) / 1.5) * 1.42
      const go = since > 0.9 && (p.touched || p.down) && p.speed > 0.02 ? 1 : 0
      const before = arms
      arms = damp(arms, go ? wantArm : arms, arms > armMost - 0.05 ? 2.6 : 5, dt)
      legs = arms * 0.36
      sweep = damp(sweep, Math.abs(arms - before) / Math.max(dt, 1e-3), 16, dt)
      armMost = Math.max(armMost, arms); legMost = Math.max(legMost, legs)
      if (armMost > stampedArm + 0.07) { stampedArm = armMost; pressAngel(); for (const s of [-1, 1]) { const a = downYaw + Math.PI + s * (Math.PI - 0.32 - armMost * 1.45); const x = heel.x + Math.sin(downYaw) * 1.36 - Math.sin(a) * 0.5, z = heel.z + Math.cos(downYaw) * 1.36 - Math.cos(a) * 0.5; pw.puff(x, surface(x, z), z, 0.08, 1, 0.5, 0.14) } }
      const early = since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.35 : 0
      so.snow(2, Math.max(early, clamp(sweep * 0.16, 0, 0.6)), 0.7, 0.4 + 0.3 * early, 0, 0.9)
      so.glove(sweep * 0.35, 0.8)
      place(dt)
      toes(tilt)
      if (since >= 0.6) calmArms()
      wk.dress(dt, t, -1.47, heel.y + 0.1, since < 0.6 ? fling(1 - smooth(since, 0, 0.5), dt) : undefined, 0.9)
      if (since > 1.6 && (keysMove || (armed && p.held < 0.3 && !p.down))) {
        const t1 = o.now(), a = angelNow()
        for (const m of angelMarks(a, t1, t1)) f.keep(m)
        o.angel(a)
        so.snow(2, 0, 0, 0, 0); so.glove(0, 0)
        mode = 'rise'; since = 0; turned = true
        // A step clear of it, so that all of it can be seen.
        wk.plant(heel.x - Math.sin(downYaw) * 0.5, heel.z - Math.cos(downYaw) * 0.5, downYaw + Math.PI)
        eye.set(cam.position); eye.hz = 0.6
        eul.setFromQuaternion(cam.quaternion)
        const y = Number.isFinite(eul.y) ? eul.y : downYaw
        aim.yaw.set(downYaw + Math.atan2(Math.sin(y - downYaw), Math.cos(y - downYaw)) * 0.5); aim.pitch.set(Math.min(1.45, eul.x))
        li.touch()
      }
      if (!p.down && armed && p.held > 0.3) armed = false
    }
  }
  let thud = 0, turned = false, headUp = 0
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()

  /** Eyes, on the end of a body that turns about its heels. */
  function place(dt: number) {
    const L = 1.62, back = Math.sin(tilt) * L, up = Math.cos(tilt) * L
    cam.position.set(heel.x + Math.sin(downYaw) * back, heel.y - 0.09 + Math.max(0.17, up) + (mode === 'lie' ? 0.012 * thud * Math.sin(since * 40) : 0), heel.z + Math.cos(downYaw) * back)
    const from = aim.pitch.value
    // Lying down you look straight up, and the pointer rolls your head.
    // Going over you tuck your chin and see your own boots leave the ground. Then the head goes back into the snow.
    // After that arms down lifts the chin again, and arms up lays it back.
    const pitch = mode === 'fall' ? from + (0.5 - from) * smooth(tilt, 0.02, 0.75)
      : 0.5 + 0.92 * smooth(since, 0.02, 0.85) - 0.94 * smooth(since, 1.3, 2.9) * (1 - smooth(headUp, 0.15, 1.25))
    headUp = mode === 'lie' ? damp(headUp, arms, 2.2, dt) : 0
    qa.setFromEuler(eul.set(pitch, downYaw, 0))
    if (mode === 'lie') { const k = smooth(since, 0.6, 1.8); lx = damp(lx, -p.at.x * 0.5 * k, 4, dt); qb.setFromEuler(eul.set(0, lx, lx * 0.25)); qa.multiply(qb) } else lx = 0
    cam.quaternion.copy(qa)
    cam.updateMatrixWorld()
  }
  let lx = 0

  /** Arms go out in front of you by themselves when the ground is no longer where it was. */
  const sL = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3(), X1 = new THREE.Vector3(), Y1 = new THREE.Vector3(), Z1 = new THREE.Vector3(), basis = new THREE.Matrix4(), turn = new THREE.Quaternion()
  const limbs = { l: l.root.position, r: h.root.position, shoulder, shoulderL: sL }
  let flailing = false
  function fling(k: number, dt: number) {
    const s = Math.sin(downYaw), c = Math.cos(downYaw), st1 = Math.sin(tilt), ct = Math.cos(tilt)
    up.set(s * st1, ct, c * st1); out.set(-s * ct, st1, -c * ct); side.set(c, 0, -s)
    // Shoulders belong to the body, hands to what the eyes are looking at: you reach for what you are leaving.
    for (const g of [l, h]) {
      const i = g === l ? -1 : 1, sh = g === l ? sL : shoulder, beat = Math.sin(since * 10 + i * 1.3)
      sh.copy(cam.position).addScaledVector(up, -0.22).addScaledVector(out, -0.02).addScaledVector(side, i * 0.19)
      v.set(i * (0.21 + 0.03 * beat + 0.3 * (1 - k)), -0.14 + 0.025 * Math.sin(since * 9 - i) - 0.5 * (1 - k), -0.42 + 0.2 * (1 - k)).applyQuaternion(cam.quaternion).add(cam.position)
      // Fingers up and a little apart, palms to the sky you are falling away from.
      Z1.set(i * 0.2 + 0.08 * beat, 0.86, -0.42).applyQuaternion(cam.quaternion).normalize().negate()
      Y1.set(i * -0.25, 0.1, 1).applyQuaternion(cam.quaternion)
      X1.crossVectors(Y1, Z1).normalize(); Y1.crossVectors(Z1, X1)
      turn.setFromRotationMatrix(basis.makeBasis(X1, Y1, Z1))
      g.elbow = g === l ? wk.figure.elbowL : wk.figure.elbowR
      g.place(v, turn, 0.03)
      if (!flailing) { g.root.visible = true; g.pose('open', 0.25); g.snap() }
      const spread = 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(since * 13 + i * 2))
      g.curl('index', spread * 0.6); g.curl('middle', spread); g.curl('ring', spread * 1.3); g.curl('pinky', spread * 1.1)
      g.update(dt)
    }
    flailing = true
    return limbs
  }
  function calmArms() {
    if (!flailing) return
    flailing = false
    for (const g of [l, h]) { g.root.visible = false; g.pose('rest', 0.01); for (const q of ['index', 'middle', 'ring', 'pinky'] as const) g.curl(q, null) }
  }
  /** Walking with your eyes down, the gloves hang at the ends of your swinging arms. A hand with a ball in it is busy. */
  let hung = false
  function hang(dt: number) {
    const on = mode === 'off' && wk.look.pitch.value < -0.4, fig = wk.figure
    if (!on) {
      if (hung) { l.root.visible = false; if (mode === 'off') h.root.visible = ballR > 0 || arm >= 0 }
      hung = false
      return
    }
    const s = Math.sin(wk.gait.yaw), c = Math.cos(wk.gait.yaw)
    for (const g of [l, h]) {
      if (g === h && (ballR > 0 || arm >= 0)) continue
      const i = g === l ? -1 : 1, at = g === l ? fig.wristL : fig.wristR, el = g === l ? fig.elbowL : fig.elbowR
      // Fingers carry on from the arm and drop a little, the back of the hand looks out and forward.
      Z1.copy(el).sub(at).normalize(); Z1.y += 0.35; Z1.normalize()
      Y1.set(i * c - s * 0.55, 0.1, -i * s - c * 0.55)
      X1.crossVectors(Y1, Z1).normalize(); Y1.crossVectors(Z1, X1)
      g.release()
      g.root.position.copy(at); g.root.quaternion.setFromRotationMatrix(basis.makeBasis(X1, Y1, Z1))
      g.elbow = el
      if (!g.root.visible) { g.root.visible = true; g.pose('rest', 0.01); g.snap() }
      g.update(dt)
    }
    hung = true
  }
  /** Going down, your legs fold away behind you and leave the snow in front free. Only to be looked at: the prints stay where you stood. */
  const boots = wk.gait.feet.map(() => ({ at: new THREE.Vector3(), pitch: 0 }))
  function tuck(k: number) {
    wk.gait.feet.forEach((f, i) => {
      boots[i].at.copy(f.at); boots[i].pitch = f.pitch
      v.set(wk.gait.body.x, 0, wk.gait.body.y).addScaledVector(fwd, -1.2).addScaledVector(right, f.side * 0.12)
      v.y = surface(v.x, v.z) - 0.02
      f.at.lerp(v, k); f.at.y += 0.1 * Math.sin(k * Math.PI); f.pitch += (-1.15 - f.pitch) * k
    })
  }
  function untuck() { wk.gait.feet.forEach((f, i) => { f.at.copy(boots[i].at); f.pitch = boots[i].pitch }) }
  /** Heels stay where they were and the toes come up. */
  function toes(a: number) {
    for (const f of wk.gait.feet) { f.pitch = a * 0.92 }
  }

  function ballInPalm(dt: number) {
    inHand.visible = ballR > 0
    if (!inHand.visible) return
    h.tip('palm', v)
    const n = handV.set(0, -1, -0.15).applyQuaternion(h.root.quaternion)
    inHand.position.copy(v).addScaledVector(n, ballR * 0.92)
    inHand.scale.setScalar(ballR)
    inHand.rotation.y += dt * 0.2
  }
  /** Walking with one in your hand. */
  function carry(dt: number) {
    const bob = Math.sin(wk.gait.phase * Math.PI) * 0.012
    handAt.copy(cam.position).add(v.set(0.2, -0.2 + bob, -0.4).applyQuaternion(cam.quaternion))
    h.elbow = wk.figure.elbowR
    h.reach(handAt, v.set(-0.25, -0.7, 0.6).applyQuaternion(cam.quaternion).normalize(), { tip: 'palm', lag: 0.09 })
    h.update(dt)
    ballInPalm(dt)
  }

  return {
    /** Both arms are in the air. */
    get flung() { return mode === 'fall' || (mode === 'lie' && since < 0.6) },
    /** Draw glove and ball once before anyone needs them. */
    warm(v: boolean) { h.root.visible = l.root.visible = inHand.visible = v },
    get hung() { return hung },
    kneel, fall, stand, toss, update, hang, hand: h,
    get mode() { return mode }, get ball() { return ballR }, /** The right hand holds something or is throwing it. */ get busy() { return ballR > 0 || arm >= 0 }, get doing() { return doing }, get spread() { return armMost },
    get target() { return target },
    /** The glove is lying on the ice. */
    get onIce() { return mode === 'kneel' && pond && (doing === 'touch' || doing === 'draw') },
    get resting() { return doing === 'touch' || doing === 'draw' ? prev.distanceTo(target) : 1 },
  }
}
