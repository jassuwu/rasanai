// What can happen, in order: peel it, hold it up, put it down, squeeze more on, spread it, let it dry, peel it.
import * as THREE from 'three/webgpu'
import type { Hand } from '@core/hand'
import type { Head } from '@core/camera'
import type { Pointer } from '@core/pointer'
import type { Stage } from '@core/stage'
import type { Title } from '@core/title'
import { audio } from '@core/audio'
import { clamp, damp, random, smooth } from '@core/feel'
import { TIP, makeBottle } from './bottle'
import { makeCling } from './cling'
import { fbm } from './field'
import { GAMMA, makeFilm, type Film } from './film'
import { filmLook, filmMesh, type FilmMesh } from './filmMesh'
import type { Give } from './give'
import type { Palm, Attached } from './palm'
import { firstPour } from './pour'
import { REACH, makeRightHand } from './righthand'
import { SUN } from './room'
import { cutSheet } from './sheet'
import type { makeSound } from './sound'
import type { makeStrings } from './strings'
import type { Wet } from './wet'

export type Mode = 'peel' | 'hold' | 'lay' | 'empty' | 'fetch' | 'pour' | 'stand' | 'spread' | 'dry'
interface Layer { film: Film; mesh: FilmMesh; at: Attached; area: number; live: boolean }
interface View { eye: THREE.Vector3; look: THREE.Vector3; fov: number; focus: number; range: number; bokeh: number; exposure: number }

export interface World {
  st: Stage; p: Pointer; h: Head; t: () => Title | null
  left: Hand; right: Hand; palm: Palm; give: Give; wet: Wet; print: THREE.Texture
  bottle: ReturnType<typeof makeBottle>; strings: ReturnType<typeof makeStrings>; sound: Awaited<ReturnType<typeof makeSound>> | null
  views: Record<'palm' | 'window' | 'pour' | 'bottle' | 'close', View>
}

const V = () => new THREE.Vector3()

export function play(w: World) {
  const { st, p, palm, give, wet, bottle, strings } = w
  const { scene, camera } = st
  const doer = makeRightHand(w.right)
  const r = random('play')
  const allowed = (x: number, z: number) => palm.facing(x, z) > 0.42
  const layers: Layer[] = []
  let mode: Mode = 'peel', since = 0, round = 0, stayed = 0
  let view: View = w.views.palm
  /** Each line is said once, and again only to somebody who has been standing there a while. */
  const said = new Map<string, number>()
  let shown = false
  const say = (id: string, text: string, again = Infinity) => { if (stayed - (said.get(id) ?? -Infinity) < again) return; said.set(id, stayed); shown = true; w.t()?.say(text, 5) }
  const go = (m: Mode, v?: View) => { mode = m; since = 0; if (shown) { shown = false; w.t()?.say('') } if (v) aim(v) }
  function aim(v: View) { view = v; st.look({ focusRange: v.range, bokeh: v.bokeh, exposure: v.exposure }, 1.5) }

  // ---------- films ----------

  /** In steps, so that a new film can be made between frames. */
  function* laying(thickness: Float32Array, seed: number): Generator<undefined, Layer> {
    const sheet = cutSheet(thickness, () => true, random(seed))
    yield
    const s = new Float32Array(sheet.n)
    for (let i = 0; i < sheet.n; i++) {
      const x = sheet.uv[i * 2], z = sheet.uv[i * 2 + 1]
      // Some of the palm was damp, some was greasy, and the lines hold on longest.
      s[i] = GAMMA * Math.exp(fbm(x, z, 0.0075, 77 + seed) * 0.95) * (sheet.inset[i] < 0.004 ? 0.75 : 1)
    }
    yield
    const film = makeFilm(sheet, s)
    yield
    const at = palm.attach(sheet.uv)
    yield
    film.lay(palm.follow(at, give), (i) => {
      const lift = 0.0016 + Math.max(0, fbm(sheet.uv[i * 2], sheet.uv[i * 2 + 1], 0.021, 5 + seed)) * 0.0085
      return sheet.inset[i] < lift ? 0.00015 : 0
    })
    film.contact = palm.contact
    const mesh = filmMesh(film, w.print)
    mesh.group.position.set(0, 0, 0)
    scene.add(mesh.group)
    const layer: Layer = { film, mesh, at, area: film.pieces.reduce((a, q) => a + q.area, 0), live: true }
    layers.push(layer)
    while (layers.length > 5) layers.shift()!.mesh.dispose()
    return layer
  }
  function lay(thickness: Float32Array, seed: number) {
    const g = laying(thickness, seed)
    for (;;) { const r = g.next(); if (r.done) return r.value }
  }
  let now = lay(wet.trim(firstPour(palm.marks, allowed)), 4)
  let coming: ReturnType<typeof laying> | null = null

  const cling = makeCling(8000)
  // Never quite still: the room breathes on whatever is loose, more on what is far from the fingers.
  const airOn = (f: Film) => (v: number, t: number) => (Math.sin(t * 2.3 + f.uv[v * 2] * 70) + Math.sin(t * 5.1 + f.uv[v * 2 + 1] * 110) * 0.6) * 0.016 * (0.6 + 0.4 * Math.sin(t * 0.7))
  now.film.wind = airOn(now.film)

  // ---------- the pinch ----------

  const q = V(), d = V(), from = V(), hit = V(), nrm = V(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const target = V(), away = V(), inward = V()
  let held = false, reach = 0, scratch = 0, aloft = 0
  const flat = (y: number, out: THREE.Vector3) => { plane.constant = -y; return p.onPlane(camera, plane, out) ?? out }

  /** The loose bit of film nearest to the finger; rims are easiest. */
  function loose(limit: number) {
    const ray = p.ray(camera).ray, f = now.film
    let best = limit, at = -1
    for (let v = 0; v < f.n; v++) {
      if (f.bonded[v]) continue
      q.fromArray(f.x, v * 3)
      const k = ray.distanceToPoint(q) + (f.rim[v] ? 0 : 0.005)
      if (k < best) { best = k; at = v }
    }
    return at
  }
  /** Where the pointer touches skin: world point, normal, map position. */
  const touch = { on: false, x: 0, z: 0 }
  function feel() {
    const ray = p.ray(camera).ray, a = wet.skin.out.p, N = wet.skin.out.n
    let best = 0.009, at = -1
    for (let v = 0; v < wet.skin.n; v++) {
      const i = v * 3
      q.set(a[i], a[i + 1], a[i + 2])
      if (N[i] * ray.direction.x + N[i + 1] * ray.direction.y + N[i + 2] * ray.direction.z > 0) continue
      const k = ray.distanceToPoint(q)
      if (k < best) { best = k; at = v }
    }
    touch.on = at >= 0
    if (at < 0) return false
    nrm.fromArray(N, at * 3); q.fromArray(a, at * 3)
    const t = q.clone().sub(ray.origin).dot(nrm) / ray.direction.dot(nrm)
    hit.copy(ray.origin).addScaledVector(ray.direction, t)
    away.copy(hit).sub(q).applyQuaternion(back)
    touch.x = wet.skin.uv[at * 2] + clamp(away.x, -0.003, 0.003); touch.z = wet.skin.uv[at * 2 + 1] + clamp(away.z, -0.003, 0.003)
    return true
  }
  const back = new THREE.Quaternion()

  p.on('down', () => {
    since = Math.max(since, 0)
    if (mode === 'peel') {
      const v = loose(p.type === 'touch' ? 0.02 : 0.012)
      if (v >= 0) grab(v)
      else if (nearBottle() && bonds() < now.film.n * 0.3) fetch()
    } else if (mode === 'hold' && since > 1.2) putDown()
    else if (mode === 'empty' && nearBottle()) fetch()
  })
  p.on('up', () => {
    if (mode === 'peel' && held) {
      held = false
      const f = now.film, piece = f.pieces[f.piece[f.grip.v]]
      if (piece && piece.bonds === 0) { putDown() } else f.release()
    }
    if (mode === 'spread') wet.lift(touch.x, touch.z)
  })
  /** Before it has gone anywhere the hand already leans the way it will be pulled: in over what is still stuck. */
  function lean(v: number) {
    const f = now.film, piece = f.piece[v]
    inward.set(0, 0, 0)
    for (let u = 0; u < f.n; u++) if (f.bonded[u] && f.piece[u] === piece) { inward.x += f.x[u * 3] - f.x[v * 3]; inward.z += f.x[u * 3 + 2] - f.x[v * 3 + 2] }
    inward.normalize()
  }
  function grab(v: number) {
    lean(v)
    now.film.grab(v); from.fromArray(now.film.x, v * 3); target.copy(from); held = true; reach = aloft = 0
    w.h.follow = 0.25
  }

  // ---------- laying things aside ----------

  const spot = V()
  let carried = 0
  function putDown() {
    carried++
    const k = carried % 6
    spot.set(0.158 + r.range(-0.012, 0.03), 0.02, -0.03 + r.range(-0.03, 0.03) + (k % 3) * 0.02)
    from.copy(target)
    held = false
    if (whole && now.film.posed) layOpen(); else { whole = false; now.film.posed = false }
    go('lay', w.views.palm)
  }

  const rest = () => (bonds() === 0 ? go('empty', w.views.bottle) : go('peel'))
  const bonds = () => now.film.pieces.reduce((a, q) => a + q.bonds, 0)
  /** Nothing left worth peeling: scraps may stay, but not a film that hangs by its last corner. */
  function done() {
    let left = 0
    for (const q of now.film.pieces) if (q.bonds) { if (q.area > now.area * 0.2) return false; left += q.bonds }
    return left < now.film.n * 0.05
  }
  let zip = 0
  /** The last corner has nobody left to hold on to, and runs off by itself. */
  function lastBonds(dt: number, g: number, left: number) {
    const f = now.film
    // Hanging by a thread it need not even be pulled tight.
    if (f.grip.force < 0.12 && !(reach > 0.015 && left < f.n * 0.012)) return
    zip += dt * 85
    while (zip >= 1) {
      zip--
      let best = 1e9, at = -1
      for (const v of f.front) if (f.bonded[v] && f.piece[v] === f.piece[g] && f.geo[v] < best) { best = f.geo[v]; at = v }
      if (at < 0) return
      f.letGo(at); f.breaks.push({ v: at, energy: 0.8 + r() * 0.8 })
    }
  }
  function nearBottle() {
    const ray = p.ray(camera).ray
    q.copy(bottle.group.position); q.y += 0.05
    return ray.distanceToPoint(q) < 0.05
  }

  // ---------- the bottle ----------

  const home = { p: new THREE.Vector3(0.137, 0, -0.158), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.42, 0)) }
  bottle.group.position.copy(home.p); bottle.group.quaternion.copy(home.q)
  const bp = home.p.clone(), bq = home.q.clone(), bqTo = home.q.clone(), bpTo = home.p.clone()
  const UP = new THREE.Vector3(0, 1, 0)
  // Upside down in the fist, little finger nearest the nozzle, label showing between the fingers.
  const gripQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2))
  const inHand = new THREE.Matrix4().compose(new THREE.Vector3(-0.057, -0.034, -0.08), gripQ, new THREE.Vector3(1, 1, 1))
  const pourQ = new THREE.Quaternion()
  function setPour(lean: THREE.Vector3, f: THREE.Vector3) {
    const X = lean.clone().normalize(), F = f.clone().addScaledVector(X, -f.dot(X)).normalize().negate(), Y = V().crossVectors(F, X)
    pourQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, F)).multiply(gripQ)
  }
  setPour(new THREE.Vector3(-0.62, -0.72, 0.1), new THREE.Vector3(-0.8, 0.1, -0.45))
  const inHandInv = inHand.clone().invert(), bm = new THREE.Matrix4(), hm = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1)
  let flow = 0, gap = 0, poured = 0
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 6, true), new THREE.MeshPhysicalNodeMaterial({ color: '#f5f1e6', roughness: 0.12 }))
  stream.visible = false; stream.castShadow = true
  scene.add(bottle.group, stream)

  function fetch() {
    // Whatever is still stuck to the palm stays there, and goes under the next pour.
    const f = now.film
    for (let v = 0; v < f.n; v++) if (f.bonded[v]) wet.squeeze(f.uv[v * 2], f.uv[v * 2 + 1], 0)
    now.live = false; now.mesh.rest()
    w.right.pose({ thumb: { out: 34, drop: 46, roll: 58, mcp: 18, ip: 18 }, index: { mcp: 40, pip: 50, dip: 24, spread: 3 }, middle: { mcp: 44, pip: 54, dip: 26, spread: 0 }, ring: { mcp: 48, pip: 56, dip: 28, spread: -2 }, pinky: { mcp: 52, pip: 56, dip: 28, spread: -5 }, cup: 0.5, wrist: 8 }, 0.4)
    wet.mesh.visible = true
    poured = 0; gap = 0; smeared = 0
    go('fetch')
  }

  function holdBottle(dt: number, k: number) {
    bp.lerp(bpTo, 1 - Math.exp(-k * dt)); bq.slerp(bqTo, 1 - Math.exp(-k * 0.8 * dt))
    bottle.group.position.copy(bp); bottle.group.quaternion.copy(bq)
    bm.compose(bp, bq, one); hm.multiplyMatrices(bm, inHandInv)
  }
  const hp = V(), hq = new THREE.Quaternion(), hs = V(), ARM = new THREE.Vector3(0.24, 0.03, 0.09)
  function handOnBottle(amount: number, dt: number) {
    hm.decompose(hp, hq, hs)
    doer.free()
    w.right.root.position.lerp(hp, amount); w.right.root.quaternion.slerp(hq, amount)
    // The arm comes from the right, elbow out, wherever the wrist has to turn.
    w.right.elbow!.copy(w.right.root.position).add(ARM)
    doer.update(dt)
  }

  // ---------- every frame ----------

  let lifted = 0
  let breath: ReturnType<typeof audio.hiss> | null = null
  let blowing = 0, idle = 0, tension = 0, drag = 0, smeared = 0
  const mapPrev = { x: 0, z: 0, on: false }

  function pull(dt: number) {
    const f = now.film
    // A piece that has come away is brought up to be looked at.
    aloft = damp(aloft, f.pieces[f.piece[f.grip.v]]?.bonds === 0 ? 1 : 0, 3.2, dt)
    // The pinch stays under the pointer and rises as it goes, so a long pull folds the film back over itself.
    for (let k = 0; k < 3; k++) { reach = Math.hypot(d.x - from.x, d.z - from.z); flat(from.y + 0.005 + 0.05 * (1 - Math.exp(-reach * 11)) + aloft * 0.04, d) }
    target.copy(d)
    f.grip.target[0] = target.x; f.grip.target[1] = target.y; f.grip.target[2] = target.z
  }

  /** On a tall screen the palm still has to fit across, and the bottle too once it is wanted. */
  let across = 0.181
  const wide = (fov: number) => Math.max(fov, 2 * Math.atan(across / camera.aspect) * 180 / Math.PI)
  function step(dt: number, time: number) {
    since += dt; if (p.touched) stayed += dt
    w.sound?.step(dt)
    // It goes while the second one is up against the sun. Whoever is still here after that is the last in the room.
    if (stayed > 240 || (round >= 1 && mode === 'hold' && since > 3.5)) w.sound?.bell()
    back.copy(w.left.root.quaternion).invert()
    const f = now.film
    // camera
    // The eyes follow the film up to the window, they do not get there first.
    lifted = mode === 'hold' ? Math.max(lifted, smooth(since, 0.4, 1.7)) : damp(lifted, 0, 2.6, dt)
    filmLook.held.value = lifted
    if (f.grip.on) filmLook.pinch.value.set(f.uv[f.grip.v * 2], f.uv[f.grip.v * 2 + 1])
    across = damp(across, (/peel|spread|dry/.test(mode) && (mode !== 'peel' || held || bonds() > f.n * 0.3) ? 0.235 : 0.3) * (view === w.views.palm ? 0.77 : 1), 3, dt)
    const low = mode === 'hold' || view === w.views.window ? w.views.palm : view, high = w.views.window
    w.h.eye.lerpVectors(low.eye, high.eye, lifted); w.h.target.lerpVectors(low.look, high.look, lifted); w.h.fov = wide(low.fov + (high.fov - low.fov) * lifted)
    w.h.follow = damp(w.h.follow, held || mode === 'spread' ? 0.3 : 1, 3, dt)

    if (mode === 'peel') {
      if (held) {
        pull(dt)
        const piece = f.pieces[f.piece[f.grip.v]]
        if (piece && piece.bonds === 0) {
          // Most of it, in one piece: this one goes up to the light.
          if (piece.area > now.area * 0.55) { held = false; go('hold', w.views.window); pickAngle() }
        } else if (piece && piece.area > now.area * 0.2 && piece.bonds < f.n * 0.035) lastBonds(dt, f.grip.v, piece.bonds)
      } else if (p.down && feel()) scratching(dt)
      else if (!p.down && since > 14 && p.still > 3 && bonds() > now.film.n * 0.8) say('edge', 'find an edge and pull, slowly', 40)
      if (mode === 'peel' && !held && since > 0.6 && done()) go('empty', w.views.bottle)
    } else if (mode === 'hold') holding(dt, time)
    else if (mode === 'lay' && whole) layingOpen(time)
    else if (mode === 'lay') {
      const k = smooth(since, 0, 0.95)
      target.lerpVectors(from, spot, k); target.y += Math.sin(k * Math.PI) * 0.045
      f.grip.target[0] = target.x; f.grip.target[1] = target.y; f.grip.target[2] = target.z
      if (since > 1.15) { f.release(); rest() }
    } else if (mode === 'empty') {
      if (since > 2.2) say('more', 'there is more in the bottle', 16)
      if (p.down && loose(0.009) >= 0 && !nearBottle()) { grab(loose(0.009)); go('peel', w.views.palm) }
    } else if (mode === 'fetch' || mode === 'pour' || mode === 'stand') pouring(dt)
    else if (mode === 'spread') spreading(dt)
    else if (mode === 'dry') drying(dt)

    // the film, the skin, and what is between them
    const skin = palm.follow(now.at, give)
    if (now.live) {
      f.step(dt, skin)
      if (mode !== 'hold') cling.step(f, dt)
      const pull = f.grip
      const inv = 1 / (pull.force || 1)
      if (f.grip.on) for (const v of f.front) {
        const l = f.load[v]
        if (l < 0.03) continue
        // Skin comes up toward the fingers, and a bit along with them.
        q.set(pull.pull[0] * inv, pull.pull[1] * inv, pull.pull[2] * inv).applyQuaternion(back)
        const a = 0.0021 * Math.min(1.25, l)
        give.pull(f.uv[v * 2], f.uv[v * 2 + 1], q.x * a, Math.min(-0.3, q.y) * a, q.z * a)
      }
      for (const b of f.breaks) strings.add(now.film, b.v, b.energy)
      // The whole hand is lifted a little by a hard pull, and drops when it gives.
      tension = damp(tension, f.grip.on ? f.grip.force : 0, 14, dt)
    }
    give.step(dt)
    strings.update(dt, now.film, skin)
    for (const l of layers) if (l.live || l.film.active) { if (l !== now && l.live) l.film.step(dt, palm.follow(l.at, null)); if (l.live) l.mesh.update() }
    wet.draw()

    // the other hand
    if (held || (mode === 'lay' && f.grip.on) || mode === 'hold') {
      q.fromArray(f.grip.p)
      if (mode === 'hold' || (whole && since < 0.35)) doer.show(q)
      else { away.set(target.x - from.x, 0, target.z - from.z).normalize().lerp(inward, 1 - smooth(reach, 0.004, 0.03)); doer.pinch(q, Math.min(1, 0.4 + reach * 9), away) }
      doer.update(dt)
    } else if (mode === 'peel' || mode === 'empty' || mode === 'lay' || mode === 'dry') {
      const y = 0.052
      flat(y, d)
      if (!p.touched || mode === 'dry') d.set(0.3, 0.07, 0.24)
      else { d.x += 0.012; d.z += 0.01; d.x = Math.max(-0.12, Math.min(0.3, d.x)); d.z = Math.max(-0.22, Math.min(0.25, d.z)) }
      // Left alone it drifts aside and lets you see your palm. Nor does it follow a pointer that only clicked its way in.
      if (mode !== 'dry') d.lerp(ASIDE, Math.max(smooth(p.still, 0.9, 2.2), 1 - smooth(st.steer, 0.2, 0.28)) * (p.down ? 0 : 1))
      const near = mode === 'peel' ? loose(0.014) : -1
      if (near >= 0) lean(near)
      doer.hover(d, near >= 0 ? inward : undefined)
      doer.update(dt)
    }
    const n = f.breaks.length
    q.fromArray(f.grip.p).project(camera)
    w.sound?.peel({ breaks: f.breaks, tore: now.live ? f.tore : 0, force: f.grip.on ? f.grip.force : 0, speed: 0, strain: f.grip.on ? f.grip.strain : 0, snaps: strings.snapped + cling.tacks, wet: flow * 0.1 + drag * 0.13, pan: clamp(q.x * 0.5, -0.6, 0.6), dt })
    if (n > 24) w.h.nudge(0, -0.0006 * Math.min(3, n / 24), 0)
    if (f.tore > 2) w.h.nudge(0.002, 0.002, 0)
    st.look({ focus: focusAt() })
  }

  const ASIDE = new THREE.Vector3(0.2, 0.06, 0.12)
  let focus = w.views.palm.focus
  function focusAt() {
    let to = view.focus
    if (mode === 'peel' && f_on()) { q.fromArray(now.film.grip.p); to = Math.min(view.focus, camera.position.distanceTo(q) + 0.028) }
    if (mode === 'hold') { q.fromArray(now.film.grip.p); to = camera.position.distanceTo(middle) }
    focus = damp(focus, to, 5, st.dt)
    return focus
  }
  const f_on = () => now.film.grip.on

  function scratching(dt: number) {
    // Rub at the rim with a nail and it comes up.
    const f = now.film
    scratch = damp(scratch, Math.min(1, p.speed * 2.5), 10, dt)
    for (let v = 0; v < f.n; v++) {
      if (!f.bonded[v]) continue
      const dx = f.uv[v * 2] - touch.x, dz = f.uv[v * 2 + 1] - touch.z, k = dx * dx + dz * dz
      if (k > 3.2e-5) continue
      let edge = f.rim[v] === 1
      if (!edge) for (const u of around(f, v)) if (!f.bonded[u]) { edge = true; break }
      if (edge) { f.damage[v] += dt * 5 * scratch; if (f.damage[v] > 1) f.letGo(v) }
    }
    // Once there is enough of it up to pinch, it is pinched.
    if (p.held > 0.35) { const v = loose(0.005); if (v >= 0) { grab(v); return } }
    give.pull(touch.x, touch.z, 0, 0.0012 * p.pressure, 0, 0.6)
  }
  const ring: number[] = []
  function around(f: Film, v: number) {
    ring.length = 0
    for (let e = 0; e < f.edges; e++) { if (f.e0[e] === v) ring.push(f.e1[e]); else if (f.e1[e] === v) ring.push(f.e0[e]) }
    return ring
  }

  // --- held up to the window, and laid down open afterwards
  const middle = V(), ex = V(), ey = V(), ez = V(), centre = V()
  /** The plane a whole film is held in: across it, up it, and out of it. */
  const pane = new THREE.Quaternion(), basis = new THREE.Matrix4(), paneFrom = new THREE.Quaternion(), midFrom = V(), midTo = V()
  // Flat on the desk, the way it hung: what was up now points away from you.
  const FLAT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)))
  let angle = 0, angleFrom = 0, angleTo = 0, tiltX = 0, tiltY = 0, hx = 0, hy = 0, whole = false
  const hung = new Float32Array(24000)
  /** The sheet is longer than its shadow on the map. */
  const GROWN = 1.12
  function pickAngle() {
    // Turn it so the fingers point up, as nearly as the grip allows with a hand coming from the right.
    const f = now.film, g = f.grip.v
    let cx = 0, cy = 0, cz = 0, n = 0
    for (let v = 0; v < f.n; v++) if (f.piece[v] === f.piece[g]) { cx += f.uv[v * 2]; cz += f.uv[v * 2 + 1]; cy += now.at.p[f.root[v] * 3 + 1]; n++ }
    centre.set(cx / n, cy / n, cz / n)
    const a = Math.atan2(-(f.uv[g * 2 + 1] - centre.z), -(f.uv[g * 2] - centre.x))
    // `a` is where the grip sits, seen with the fingers up. Bring it to between half past five and one o'clock.
    const lo = -1.25, hi = 0.8
    let turn = 0
    if (a < lo) turn = lo - a; else if (a > hi) turn = hi - a
    if (turn > Math.PI) turn -= Math.PI * 2; if (turn < -Math.PI) turn += Math.PI * 2
    angle = turn; whole = true
    from.copy(target)
  }
  /** Where a point of the film goes in the pane. `cast` is how much of the palm's relief is left standing in it, `air` how much it moves. */
  function place(v: number, time: number, cast: number, air: number, out: THREE.Vector3) {
    const f = now.film, c = Math.cos(angle), s = Math.sin(angle)
    const u = (centre.x - f.uv[v * 2]) * GROWN, t = (centre.z - f.uv[v * 2 + 1]) * GROWN, a = u * c - t * s, b = u * s + t * c
    // A cast of the palm, not a pane of glass: every hollow and mound is still in it, and the far end bows and trembles.
    const far = Math.hypot(a - hx, b - hy), sway = Math.sin(time * 1.9 + a * 26) * 0.6 + Math.sin(time * 3.3 + b * 41) * 0.4
    const z = (now.at.p[f.root[v] * 3 + 1] - centre.y) * -cast + air * (far * sway * 0.028 - far * far * 1.1 - b * tiltY * 0.8 + a * tiltX * 0.8)
    return out.copy(middle).addScaledVector(ex, a * Math.cos(tiltX * 0.8)).addScaledVector(ey, b * Math.cos(tiltY * 0.8)).addScaledVector(ez, z)
  }
  function setPane() {
    const f = now.film, g = f.grip.v, c = Math.cos(angle), s = Math.sin(angle), u = (centre.x - f.uv[g * 2]) * GROWN, t = (centre.z - f.uv[g * 2 + 1]) * GROWN
    hx = u * c - t * s; hy = u * s + t * c
    basis.makeRotationFromQuaternion(pane); basis.extractBasis(ex, ey, ez)
  }
  function holding(dt: number, time: number) {
    if (since > 8) say('down', p.type === 'touch' ? 'tap to put it down' : 'click to put it down', 12)
    const f = now.film, k = smooth(since, 0.1, 1.7)
    // In front of the sun, a little to one side of it so that it burns through the fingers.
    ez.copy(camera.position).sub(q.copy(view.eye).addScaledVector(SUN, 1)).normalize()
    ex.set(0, 1, 0).cross(ez).normalize(); ey.crossVectors(ez, ex)
    pane.setFromRotationMatrix(basis.makeBasis(ex, ey, ez))
    tiltX = damp(tiltX, p.at.x * 0.55 + Math.sin(time * 0.6) * 0.05, 4, dt); tiltY = damp(tiltY, p.at.y * 0.4 + Math.sin(time * 0.43) * 0.04, 4, dt)
    middle.copy(view.eye).addScaledVector(ez, -0.31).addScaledVector(ex, 0.018 + p.at.x * 0.02).addScaledVector(ey, -0.012 + p.at.y * 0.012)
    setPane()
    place(f.grip.v, time, 0.8, 1, q)
    target.lerpVectors(from, q, k); target.addScaledVector(ez, Math.sin(k * Math.PI) * 0.03)
    f.grip.target[0] = target.x; f.grip.target[1] = target.y; f.grip.target[2] = target.z
    // It swings off the hand like cloth, then opens from the fingers outward and stands by itself.
    if (since < 0.3) return
    const at = f.grip.p
    if (!f.posed) { f.posed = true; for (let v = 0; v < f.n; v++) for (let m = 0; m < 3; m++) hung[v * 3 + m] = f.x[v * 3 + m] - at[m] }
    const quick = 1 - Math.exp(-dt * 14)
    for (let m = 0; m < 3; m++) at[m] += (target.getComponent(m) - at[m]) * (k < 1 ? quick : 1)
    place(f.grip.v, time, 0.8, 1, away)
    for (let v = 0; v < f.n; v++) {
      if (f.piece[v] !== f.piece[f.grip.v]) continue
      place(v, time, 0.8, 1, q).sub(away)
      const i = v * 3, open = smooth(since - 0.3 - Math.min(0.5, q.length() * 4), 0, 0.95)
      for (let m = 0; m < 3; m++) f.x[i + m] = at[m] + hung[i + m] + (q.getComponent(m) - hung[i + m]) * open
    }
  }
  /** A whole one is put down open, like a leaf in a book. */
  let stack = 0
  function layOpen() {
    paneFrom.copy(pane); midFrom.copy(middle); angleFrom = angle
    midTo.set(0.13 + r.range(-0.006, 0.02), 0.0014 + stack * 0.0011, 0.016 + r.range(-0.012, 0.014)); angleTo = angle - Math.atan2(Math.sin(angle), Math.cos(angle)) - 0.72 + r.range(-0.3, 0.2)
    stack++
  }
  function layingOpen(time: number) {
    const f = now.film, k = smooth(since, 0, 1.15), air = 1 - smooth(since, 0.7, 1.15)
    pane.slerpQuaternions(paneFrom, FLAT, k); angle = angleFrom + (angleTo - angleFrom) * k
    middle.lerpVectors(midFrom, midTo, k); middle.y += Math.sin(k * Math.PI) * 0.03
    setPane()
    const cast = 0.8 + (0.1 - 0.8) * k
    for (let v = 0; v < f.n; v++) {
      if (f.piece[v] !== f.piece[f.grip.v]) continue
      place(v, time, cast, air, q)
      // The thin edges never quite lie down.
      q.y = Math.max(q.y, midTo.y - 0.0004) + f.rim[v] * 0.0011 * k
      q.toArray(f.x, v * 3)
    }
    q.fromArray(f.x, f.grip.v * 3); target.copy(q); q.toArray(f.grip.p)
    if (since < 1.2) return
    const piece = f.pieces[f.piece[f.grip.v]]
    f.posed = false; f.release(); if (piece) piece.asleep = true
    whole = false
    rest()
  }

  // --- squeezing, spreading, waiting
  const tipAt = V(), ground = V(), BELOW = new THREE.Vector3(0.36, 0.1, 0.36)
  function pouring(dt: number) {
    if (mode === 'fetch') {
      const k = smooth(since, 0, 0.5)
      bpTo.copy(home.p); bqTo.copy(home.q)
      if (since > 0.55) { bpTo.y = 0.05 }
      holdBottle(dt, 7); handOnBottle(1 - Math.exp(-dt * (4 + k * 14)), dt)
      if (since > 0.95) { go('pour', w.views.pour); say('squeeze', 'hold to squeeze') }
      return
    }
    if (mode === 'pour') {
      const on = feel()
      if (on) ground.copy(hit); else flat(0.045, ground)
      ground.x = clamp(ground.x, -0.12, 0.2); ground.z = clamp(ground.z, -0.18, 0.12)
      tipAt.copy(ground).addScaledVector(UP, 0.013)
      bqTo.copy(pourQ)
      q.copy(TIP).applyQuaternion(bqTo); bpTo.copy(tipAt).sub(q)
      holdBottle(dt, 12); handOnBottle(1 - Math.exp(-dt * 26), dt)
      const press = p.down && since > 0.5 ? 1 : 0
      flow = damp(flow, press * (poured > 7.5 ? 0 : 1), press ? 6 : 14, dt)
      bottle.squeeze.value = damp(bottle.squeeze.value, press, 9, dt)
      q.copy(TIP).applyQuaternion(bq).add(bp)
      if (flow > 0.05 && on) {
        const ml = flow * 1.15 * dt
        wet.squeeze(touch.x + (r() - 0.5) * 0.0004, touch.z + (r() - 0.5) * 0.0004, ml)
        poured += ml; bottle.level.value = Math.max(0.15, bottle.level.value - ml * 0.006)
      }
      const drop = q.y - hit.y
      stream.visible = flow > 0.08 && on && drop > 0
      if (stream.visible) { stream.position.set((q.x + hit.x) / 2, (q.y + hit.y) / 2, (q.z + hit.z) / 2); q.sub(hit); const l = q.length(); stream.scale.set(0.0011 + flow * 0.0006, l, 0.0011 + flow * 0.0006); stream.quaternion.setFromUnitVectors(UP, q.normalize()) }
      gap = p.down ? 0 : gap + dt
      wet.step(dt, 0.002)
      if (gap > 5 && poured < 1.2) say('squeeze', 'hold to squeeze', 9)
      if ((poured > 2.4 && gap > 1.3) || (poured > 1.2 && gap > 3.5) || (poured > 7.4 && gap > 0.25)) { stream.visible = false; go('stand', w.views.palm) }
      return
    }
    flow = damp(flow, 0, 12, dt); bottle.squeeze.value = damp(bottle.squeeze.value, 0, 8, dt)
    bpTo.copy(home.p); bqTo.copy(home.q); if (since < 0.55) bpTo.y = 0.05
    holdBottle(dt, 6); handOnBottle(1 - Math.exp(-dt * 24), dt)
    wet.step(dt, 0.002)
    if (since > 1.25) { bp.copy(home.p); bq.copy(home.q); bottle.group.position.copy(bp); bottle.group.quaternion.copy(bq); w.right.pose('point', 0.35); go('spread'); idle = 0; mapPrev.on = false; say('spread', 'spread it thin') }
  }

  function spreading(dt: number) {
    w.right.elbow!.lerp(BELOW, 1 - Math.exp(-dt * 6))
    const on = feel()
    let to = 0
    if (on) {
      const down = p.down
      w.right.reach(hit, nrm, { tip: 'index', lag: 0.045, press: down ? 0.0012 : -0.016, pitch: 6 })
      if (down && mapPrev.on) {
        const vx = (touch.x - mapPrev.x) / dt, vz = (touch.z - mapPrev.z) / dt
        const n = Math.min(6, Math.ceil(Math.hypot(touch.x - mapPrev.x, touch.z - mapPrev.z) / 0.0025))
        for (let k = 1; k <= n; k++) to = Math.max(to, wet.spread(mapPrev.x + (touch.x - mapPrev.x) * k / n, mapPrev.z + (touch.z - mapPrev.z) * k / n, vx, vz, p.pressure, dt / n))
        give.pull(touch.x, touch.z, clamp(vx, -0.1, 0.1) * 0.006, 0.0009, clamp(vz, -0.1, 0.1) * 0.006, 0.5)
      }
      mapPrev.x = touch.x; mapPrev.z = touch.z; mapPrev.on = down
      idle = down ? 0 : idle + dt
    } else {
      flat(0.06, d); w.right.reach(d, UP, { tip: 'index', lag: 0.07 })
      mapPrev.on = false; idle += dt
    }
    w.right.update(dt)
    drag = damp(drag, to, 14, dt)
    // Glue that is played with goes on drying, so nobody can keep it wet for ever.
    smeared += dt
    wet.step(dt, 0.006 + Math.min(0.06, smeared * 0.0012))
    if ((idle > 2.6 && wet.volume > 0.5) || smeared > 40) { w.right.release(); doer.cut(d.copy(hit)); go('dry', w.views.palm); say('dry', 'blow on it, or wait') }
  }

  function drying(dt: number) {
    drag = damp(drag, 0, 10, dt)
    const on = p.down && feel()
    blowing = damp(blowing, on ? 1 : 0, on ? 2.2 : 5, dt)
    if (p.down && p.held > 0.12 && p.speed > 0.35 && since < 6 && smeared < 16 && wet.wettest > 0.93) { w.right.pose('point', 0.3); go('spread'); idle = 0; return }
    if (blowing > 0.01) {
      breath ??= audio.hiss({ kind: 'pink', gain: 0, lowpass: 2400, highpass: 240, room: 0.04 })
      const puff = 0.82 + 0.18 * Math.sin(st.time * 7.1) * Math.sin(st.time * 3.3)
      breath.gain(blowing * 0.2 * puff, 0.08); breath.lowpass(900 + blowing * 1900 * puff, 0.08)
    } else if (breath) { breath.gain(0, 0.1) }
    view = blowing > 0.35 ? w.views.close : w.views.palm
    wet.step(dt, 0.03 + Math.min(0.12, since * 0.0022), blowing, touch.x, touch.z)
    if (wet.wettest <= 0.001 && since > 1) {
      if (!coming) { round++; coming = laying(wet.dried(), 10 + round) }
      const made = coming.next()
      if (!made.done) return
      coming = null
      const was = now
      now = made.value
      now.film.wind = airOn(now.film); cling.clear()
      was.live = false; was.mesh.rest()
      wet.clear()
      breath?.stop(0.4); breath = null; blowing = 0
      go('peel', w.views.palm)
    }
  }

  return {
    step, doer, layers,
    rehearse(on: boolean) {
      wet.mesh.visible = on || mode === 'pour' || mode === 'fetch'
      stream.visible = on; if (on) { stream.position.set(0, -0.2, 0); stream.scale.setScalar(0.001) }
    },
    get film() { return now.film }, get mode() { return mode }, get now() { return now },
    /** For studies: put the world in a given state. */
    test: import.meta.env.DEV ? {
      fetch, reach: REACH, look: filmLook,
      freeAll() { const f = now.film; for (let v = 0; v < f.n; v++) f.letGo(v) },
      /** Straight to the window, held by the wrist end, or by the side it leans to. */
      lift(x = 0.6, z = 1) {
        const f = now.film, big = f.pieces.reduce((a, b) => (b.area > a.area ? b : a)).id; let best = -1e9, at = 0
        for (let v = 0; v < f.n; v++) { f.letGo(v); const k = f.uv[v * 2] * x + f.uv[v * 2 + 1] * z; if (f.piece[v] === big && k > best) { best = k; at = v } }
        grab(at); held = false; go('hold', w.views.window); pickAngle()
      },
    } : null,
  }
}
