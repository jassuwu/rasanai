import * as THREE from 'three/webgpu'
import { coarse, fixedClock, reducedMotion, stage } from '@core/stage'
import { clamp, damp, lerp, random, smooth } from '@core/feel'
import { late } from '../late.ts'
import { visit, visited } from '../worlds.ts'
import type { Page } from '../page.ts'
import { ACROSS, view } from '../view.ts'
import { furniture, plainMaterial, plants, props, washing } from './dressing.ts'
import { facade } from './facade.ts'
import { layout } from './layout.ts'
import { glassMaterial, glow, haze, reliefMap, uEye, wallMaterial } from './light.ts'
import { life } from './life.ts'
import { cinema, rooms, type Room } from './rooms.ts'
import { sill } from './sill.ts'
import { sound } from './sound.ts'
import { sky, street } from './street.ts'
import { file } from '@core/files'

const picture = (url: string, colour = false) => new THREE.TextureLoader().loadAsync(file(url)).then((t) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  return t
})

export async function block(ui: Page) {
  const began = performance.now()
  const marks: Record<string, number> = {}
  const mark = (n: string) => { marks[n] = Math.round(performance.now() - began) }
  const tall = innerWidth / innerHeight < 0.95
  const L = layout(tall)
  document.documentElement.classList.toggle('wide', !tall)
  const query = new URLSearchParams(location.search)
  const frozen = query.has('still')
  const slugHere = decodeURIComponent(location.hash.slice(1))
  const loads = Promise.all([
    picture('/hub/plaster.webp', true), picture('/hub/plaster-n.webp'), picture('/hub/peeled.webp', true), picture('/hub/peeled-n.webp'),
    picture('/hub/road.webp', true), picture('/hub/road-n.webp'), picture('/hub/kerb.webp', true), picture('/hub/kerb-n.webp'),
  ])
  const st = await stage({
    slug: 'hub', fov: 46, near: 0.05, far: 140, gi: false,
    look: { ...ACROSS_THE_STREET, bloomRadius: 0.7, bloomThreshold: 0.72, grain: 0.03, shadows: '#7c8088', highlights: '#828080' },
  })
  mark('renderer')
  const { scene, camera, renderer } = st
  const v = view(camera, L, reducedMotion, Number(query.get('still')) || 1)
  v.crane = CRANE(0, tall)
  v.size(innerWidth, innerHeight)
  if (tall) v.scroll = 0
  v.settle()

  const light = glow(L)
  const eye = new THREE.Vector3(0, tall ? 0 : 6.7, ACROSS)
  const inside = rooms(L, light, eye, st.uTime, reducedMotion)
  const [plaster, plasterN, peeled, peeledN, road, roadN, kerb, kerbN] = await loads
  mark('textures')
  const built = facade(L)
  const lampAt = new THREE.Vector3(L.lampX, 5.3, 3.3)
  const moonFrom = new THREE.Vector3(12, 17, 15)
  const wall = new THREE.Mesh(built.geometry)
  const relief = reliefMap(renderer, L, [wall])
  scene.add(wall)
  relief.render()
  wall.material = wallMaterial(L, light, { plaster, plasterN, peeled, peeledN }, relief.height)
  wall.castShadow = wall.receiveShadow = true
  wall.frustumCulled = false
  const panes = new THREE.Mesh(built.glass, glassMaterial(moonFrom))
  panes.frustumCulled = false
  const ground = street(L, light, { road, roadN, kerb, kerbN, peeled }, lampAt, st.uTime, inside.sheet, relief.height)
  scene.add(inside.group, panes, ground.mesh, sky({ peeled, plaster }, st.uTime))
  scene.add(haze(light, lampAt))
  const reels = cinema(inside.uGain, inside.sheet, tall ? 3 : 4)
  scene.add(reels.group)

  const moon = new THREE.DirectionalLight('#93aef0', 0.75)
  const middle = L.roof / 2 - 0.5
  moon.target.position.set(0, middle, 0)
  moon.position.copy(moonFrom).add(moon.target.position)
  moon.castShadow = true
  const s = moon.shadow
  s.mapSize.set(2048, 2048)
  s.camera.left = L.left - 3; s.camera.right = L.right + 3; s.camera.top = middle + 5; s.camera.bottom = -middle - 5; s.camera.near = 5; s.camera.far = 70
  s.bias = -0.0008; s.normalBias = 0.02; s.radius = 2.5
  const sodium = new THREE.PointLight('#ff9d4d', 58, 26, 2)
  sodium.position.copy(lampAt)
  sodium.castShadow = true
  sodium.shadow.mapSize.set(1024, 1024)
  sodium.shadow.camera.near = 0.2; sodium.shadow.bias = -0.002; sodium.shadow.normalBias = 0.03; sodium.shadow.radius = 3
  const freeze = () => { for (const l of [moon, sodium]) l.shadow.needsUpdate = true }
  for (const l of [moon, sodium]) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = true }
  scene.add(moon, moon.target, sodium)

  mark('wall')
  // --- what people have put on it
  const plain = plainMaterial(light)
  const green = plants(built.slots, L, light, st.uTime, reducedMotion)
  const linen = washing(built.slots, L, light, st.uTime, reducedMotion)
  scene.add(green.leaves, linen.cloth)
  for (const m of [green.pots, linen.lines, furniture(L, lampAt)]) {
    const mesh = new THREE.Mesh(m.build(), plain)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshBasicNodeMaterial({ color: '#ffa556' }))
  const filament = new THREE.Color('#ffa556').multiplyScalar(16)
  bulb.material.color.copy(filament)
  bulb.scale.y = 0.55
  bulb.position.set(lampAt.x, lampAt.y + 0.12, lampAt.z)
  scene.add(bulb)
  const front = sill(tall)
  scene.add(front.mesh)

  let dressed = false
  // Usually here before the first frame. If not, they arrive while the lights are still coming on.
  const extras = props(built.slots, L, light).then((g) => { scene.add(g); freeze(); dressed = true; mark('props') })
  mark('dressing')
  // --- who is being looked at
  const list = inside.list
  const bySlug = new Map(list.map((r) => [r.world.slug, r]))
  const rng = random(fixedClock ? 'same every time' : Date.now())
  let current: Room | null = null
  let leaving = false
  const ears = sound(() => current?.world ?? null)
  const point = (r: Room | null) => { if (r === current || leaving) return; current = r; ui.say(r?.world ?? null); ears.point(r?.world ?? null) }

  const ray = new THREE.Raycaster()
  const at = new THREE.Vector2()
  const hit = new THREE.Vector3()
  const front0 = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
  function under(x: number, y: number, slack: number): Room | null {
    ray.setFromCamera(at.set(x, y), camera)
    if (!ray.ray.intersectPlane(front0, hit)) return null
    let best: Room | null = null
    let near = slack
    for (const r of list) {
      const d = Math.hypot(Math.max(0, Math.abs(hit.x - r.o.x) - r.o.w / 2), Math.max(0, Math.abs(hit.y - r.o.y) - r.o.h / 2)) - (r === current ? 0.35 : 0)
      if (d < near) { near = d; best = r }
    }
    return best
  }

  const hand = { x: 0, y: 0, live: false, moved: 0 }
  /** A thumb on a phone held sideways, which takes hold of the street instead of pointing at it. */
  const thumb = { id: -1, x: 0, y: 0, vx: 0, vy: 0, at: 0, used: false }
  window.addEventListener('pointerdown', (e) => {
    thumb.id = e.pointerType === 'touch' && !tall ? e.pointerId : -1
    thumb.x = e.clientX; thumb.y = e.clientY; thumb.vx = thumb.vy = 0; thumb.at = e.timeStamp
  }, { passive: true })
  const lift = (e: PointerEvent) => {
    if (e.pointerId !== thumb.id) return
    thumb.id = -1
    // A flick carries on for a moment.
    if (e.timeStamp - thumb.at < 60) v.pull(thumb.vx * 180, thumb.vy * 180)
  }
  window.addEventListener('pointerup', lift)
  window.addEventListener('pointercancel', lift)
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (e.pointerId !== thumb.id || v.flying) return
      const dx = (e.clientX - thumb.x) / innerHeight, dy = (e.clientY - thumb.y) / innerHeight, ms = Math.max(1, e.timeStamp - thumb.at)
      thumb.vx = lerp(thumb.vx, dx / ms, 0.5); thumb.vy = lerp(thumb.vy, dy / ms, 0.5)
      thumb.x = e.clientX; thumb.y = e.clientY; thumb.at = e.timeStamp
      thumb.used = true; hand.live = false; hand.moved = st.time
      return v.pull(dx, dy)
    }
    thumb.used = false
    hand.x = (e.clientX / innerWidth) * 2 - 1; hand.y = 1 - (e.clientY / innerHeight) * 2
    hand.live = true; hand.moved = st.time
    if (!tall) v.aim.set(hand.x, hand.y)
    if (!v.flying) point(under(hand.x, hand.y, 0.55))
  }, { passive: true })
  document.documentElement.addEventListener('pointerleave', (e) => { if (e.pointerType === 'touch') return; hand.live = false; if (!ui.focused) point(null) })

  async function enter(r: Room) {
    if (leaving) return
    point(r)
    leaving = true
    visit(r.world.slug)
    ui.leave()
    ears.go(2.2)
    const door = ui.open(r.world)
    if (reducedMotion) { if (!door.soft()) { st.look({ fade: 1 }, 0.35); await after(0.45) } } else {
      const trip = v.fly(r, false, 2.6)
      reels.meet(r, 2.9)
      st.look(CLOSE, 2.4)
      await trip
    }
    // Inside, looking at its picture. The world itself is being made ready behind it; it will take the picture's place.
    await door.ready()
    ears.leave(0.35)
    if (door.soft()) await after(0.3)
    else if (!reducedMotion) { st.look({ fade: 1 }, 0.36); await after(0.4) }
    ui.go(r.world)
  }
  const after = (seconds: number) => new Promise<void>((done) => { const end = st.time + seconds; const off = st.tick(() => { if (st.time >= end) { off(); done() } }) })
  /** `soft`: the room we come from is still on the screen and will melt into its own window. */
  async function arrive(r: Room, soft = false) {
    visit(r.world.slug)
    leaving = false
    point(r)
    ears.back()
    lit = Math.min(lit, st.time - 9)
    for (const q of list) { q.on = 1; q.delay = 0 }
    const x = clamp(r.o.x / (L.span + 1), -1, 1), y = clamp((r.o.y - 6.25) / 7, -1, 1)
    if (!tall) { v.aim.set(x, y); v.want = 1 } else ui.scrollTo((v.top - r.o.y) / Math.max(0.01, v.top - v.bottom))
    st.look(CLOSE)
    st.look(ACROSS_THE_STREET, 2.6)
    st.look({ fade: soft ? 0 : 1 })
    if (reducedMotion) { ui.live(); ui.arrive(); v.home(); return st.look({ fade: 0 }, 0.6) }
    for (let i = 0; i < 3; i++) v.settle()
    if (tall) v.scroll = ui.scrolled()
    if (!soft) st.look({ fade: 0 }, 1.1)
    after(1.5).then(() => { if (!leaving) ui.arrive() })
    history.replaceState(null, '', location.pathname + location.search)
    const trip = v.fly(r, true, 2.9)
    ui.live()
    await trip
  }

  ui.bind({
    enter(slug) { const r = bySlug.get(slug); if (r) enter(r) },
    focus(slug) {
      const r = slug ? bySlug.get(slug)! : null
      if (!r) return void (hand.live || point(null))
      if (tall) ui.scrollTo((v.top - r.o.y) / Math.max(0.01, v.top - v.bottom))
      else v.aim.set(clamp(r.o.x / L.span, -1, 1), clamp((r.o.y - 6.4) / 6, -1, 1))
      point(r)
    },
    press(x, y, slug) {
      // The view leans on after the hand has come to rest, and the window slides away from under it. The one that is lit
      // and named is still the one that is meant.
      const resting = hand.live && Math.hypot((x - hand.x) * innerWidth, (y - hand.y) * innerHeight) < 8
      const r = (resting && current) || (slug && bySlug.get(slug)) || under(x, y, 0.55)
      if (r) enter(r)
    },
    neighbour(slug, dx, dy) {
      const from = (slug && bySlug.get(slug)) || current
      if (!from) return list.reduce((a, b) => (Math.hypot(b.o.x, b.o.y - v.eye.y) < Math.hypot(a.o.x, a.o.y - v.eye.y) ? b : a)).world.slug
      let best: Room | null = null
      let score = Infinity
      for (const r of list) {
        const x = r.o.x - from.o.x, y = r.o.y - from.o.y
        const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx)
        if (r === from || along < 0.6) continue
        const q = along + across * 2.4
        if (q < score) { score = q; best = r }
      }
      return best?.world.slug ?? null
    },
    returned(slug) { const r = bySlug.get(slug); if (r) arrive(r, true); else { leaving = false; v.home(); st.look({ fade: 0 }, 0.6); ui.arrive() } },
  })

  function size() {
    v.size(innerWidth, innerHeight)
    front.size(innerWidth / innerHeight)
    if (tall) ui.pages(((v.top - v.bottom) / v.metresTall) * innerHeight)
    // A turned phone is a different building.
    if (st.time > 1 && innerWidth / innerHeight < 0.95 !== tall) location.reload()
  }
  st.resize(size)

  // --- every frame
  /** The moment the lights start to come on. Until then this is exactly the picture in public/hub/street.webp. */
  let lit = Infinity
  const order = [...list].sort((a, b) => a.o.y - b.o.y + (Math.sin(a.k * 7.1) - Math.sin(b.k * 7.1)) * 5)
  order.forEach((r, i) => { r.delay = 0.2 + i * 0.085 + (i % 3) * 0.05 })
  const dims = light.lit.map((o, k) => ({ o, k, on: 0, want: 1, telly: 0 })).filter((d) => !d.o.slug)
  const alive = life({ L, slots: built.slots, light, lamp: lampAt, uTime: st.uTime, reduced: reducedMotion, coarse, ground, walker: inside.walker, dims, homes: list.filter((r) => ['tadka', 'velvet', 'fan', 'sneeze', 'shoulder'].includes(r.world.slug)).map((r) => r.o), busy: () => v.flying, playing: () => reels.on(), curtains: list.filter((r) => r.o.drape !== 'none').map((r) => r.k), onThunder: () => { if (!leaving) ears.thunder() }, seed: fixedClock ? 'same every time' : Date.now(), onRain: (k) => { if (!leaving) ears.rain(k) } })
  scene.add(alive.group)
  const night = light.uSky.value.clone()
  const dimColour = new THREE.Color('#ffb066')
  let round = 0
  let hushed = 1
  let gazed = 0
  const gaze = new THREE.Vector2()
  let closer = 0
  let shuffled: Room[] = []
  const corner = new THREE.Vector3()

  st.tick((dt, t) => {
    if (tall) {
      v.scroll = damp(v.scroll, ui.scrolled(), 22, dt)
      if (!v.flying && !hand.live && !ui.focused) {
        // The reading point slides down the glass as you scroll, so the top and bottom floors get their turn as well.
        const k = v.scroll
        point(ui.scrolled() > 0.015 ? under(Math.sin(k * 40) * 0.3, 0.5 - k * 0.98, 3) : null)
      }
    } else if (!v.flying) {
      const still = t - hand.moved
      // Nobody has touched anything for a while. A hand left lying on a window lets go of it, and the eyes begin to wander.
      const idle = still > 30 && !ui.focused && !reducedMotion
      if (idle && current && still > 45) point(null)
      const looking = hand.live && still < 12 || thumb.used && still < 30 || ui.focused
      // No finger rests on a window, so the one in the middle of the picture is the one that is named.
      if (thumb.used && !ui.focused && !idle) point(under(0, 0.12, 3))
      v.peer = current?.o ?? null
      if (!hand.live || !current || still < 0.1) v.grip = null
      else if (!v.grip) {
        ray.setFromCamera(at.set(hand.x, hand.y), camera)
        if (ray.ray.intersectPlane(front0, hit)) v.grip = { x: hit.x, y: hit.y, nx: hand.x, ny: hand.y }
      }
      if (idle && !current) {
        v.pace = damp(v.pace, 0.3, 1, dt)
        if (t > gazed) {
          const at = alive.sight() ?? { x: 0, y: 6.4, near: 0 }
          gaze.set(clamp(at.x / (L.span + 2), -0.9, 0.9), clamp((at.y - 6.2) / 7.5, -0.8, 0.9))
          closer = at.near
          gazed = t + rng.range(13, 24)
        }
        v.want = damp(v.want, closer, 0.5, dt)
        v.aim.x = damp(v.aim.x, gaze.x, 0.7, dt)
        v.aim.y = damp(v.aim.y, gaze.y, 0.7, dt)
      } else {
        v.pace = damp(v.pace, 1, 6, dt)
        gazed = 0
        v.want = current ? 1.2 : looking ? 1 : 0
        if (!looking) v.aim.set(Math.sin(t * 0.07) * 0.12, Math.sin(t * 0.051) * 0.08)
      }
    }
    const since = t - lit
    v.crane = reducedMotion || arrived ? 0 : CRANE(Math.max(0, since), tall)
    v.update(dt, Math.max(0, since))
    uEye.value.copy(camera.position)

    // Everybody else goes a little quiet, which says more about a bright window than making it brighter would.
    hushed = damp(hushed, v.flying ? 0.45 : current ? 0.47 : 1, current ? 8 : 4, dt)
    const inward = v.flying ? smooth(v.progress, 0.35, 0.95) : 0
    for (const r of list) {
      const mine = r === current
      const start = arrived ? 1 : clamp((since - r.delay) / 0.14)
      const luma = r.colour.r * 0.21 + r.colour.g * 0.72 + r.colour.b * 0.07
      r.want = mine ? lerp(1.22 + 0.2 / (0.12 + luma), 1, inward) : hushed
      r.on = damp(r.on, r.want * start, start < 1 ? 30 : mine ? 11 : 7, dt)
      r.spill = damp(r.spill, mine ? 1 - inward : 0, mine ? 9 : 5, dt)
      // Somebody in there draws the curtain back a little to see who is looking.
      r.pull += ((mine ? 1 : alive.drawn(r.k)) - r.open) * 46 * dt - r.pull * 8.6 * dt
      r.open += r.pull * dt
      r.shown = damp(r.shown, lerp(r.seen || r.gain, INSIDE, mine ? inward : 0), 6, dt)
      const f = r.on * r.flicker(t)
      const p = light.power[r.k]
      const b = f * (1.25 + 1.35 * r.spill)
      p.x = r.colour.r * b; p.y = r.colour.g * b; p.z = r.colour.b * b
      p.w = damp(p.w, visited.has(r.world.slug) ? start : 0, 3, dt)
      const g = inside.uGain.array[r.k]
      const q = r.shown * f
      g.x = q; g.y = q; g.z = q
      const o = inside.uOpen.array[r.k]
      o.y = o.x; o.x = r.open
    }
    for (const d of dims) {
      d.on = damp(d.on, d.want, 9, dt)
      const p = light.power[d.k]
      const b = d.on * lerp(d.o.dim, 0.55, clamp(d.telly)) * (arrived ? 1 : clamp((since - 0.45) / 0.2)) * hushed
      p.x = lerp(dimColour.r, 0.5, d.telly) * b; p.y = lerp(dimColour.g, 0.68, d.telly) * b; p.z = lerp(dimColour.b, 1.1, d.telly) * b
    }

    if (since > 0) alive.update(dt, since)
    sodium.intensity = 58 * alive.lamp
    ground.lampOn.value = alive.lamp
    bulb.material.color.copy(filament).multiplyScalar(alive.lamp)
    light.uSky.value.copy(night).multiplyScalar(1 + alive.flash * 2.6)

    // The one you are looking at moves, and so do a few others, taking turns.
    if (t > round) { round = t + 5.5; shuffled = [...list].filter((r) => r !== current).sort(() => rng() - 0.5).slice(0, tall ? 2 : 3) }
    reels.show(current ? [current, ...shuffled] : shuffled)
    reels.update(dt, st.frame)

    const away = v.flying ? clamp((ACROSS - camera.position.z) / 6 - 0.35) : 0
    front.follow(camera, tall ? 0 : v.lookX * 0.6, tall ? 0 : v.lookY * 0.6, away, frozen ? 0 : clamp(since / 1.4))

    pin()
  })

  function pin() {
    camera.updateMatrixWorld()
    ui.track((slug, put) => {
      const o = bySlug.get(slug)!.o
      corner.set(o.x - o.w / 2, o.y + o.h / 2, o.z).project(camera)
      const x0 = (corner.x + 1) * 0.5 * innerWidth, y0 = (1 - corner.y) * 0.5 * innerHeight
      corner.set(o.x + o.w / 2, o.y - o.h / 2, o.z).project(camera)
      put(x0, y0, (corner.x + 1) * 0.5 * innerWidth - x0, (1 - corner.y) * 0.5 * innerHeight - y0)
    })
  }

  const from = bySlug.get(slugHere)
  let arrived = !!from || query.has('now')
  if (query.has('rain')) alive.pour(Number(query.get('rain')) || 1, true)
  alive.update(0, 0)
  size()
  pin()
  await Promise.race([Promise.all([inside.ready, extras]), new Promise((r) => setTimeout(r, 900))])
  mark('built')
  const unseen = [...alive.late, ...reels.group.children]
  for (const o of unseen) o.visible = true
  ears.warm()
  await st.ready()
  for (const o of unseen) o.visible = false
  mark('ready')
  late((w, url) => inside.take(w.slug, url))
  if (from) arrive(from, (window as any).__melts === true)
  else {
    // The still picture of the street has been up all this time. This one lies exactly on top of it.
    st.look({ fade: 0 })
    if (frozen) st.look({ grain: 0, vignette: 0 })
    else lit = arrived ? st.time - 9 : st.time + 0.3
    ui.live()
    ui.lit()
    if (ui.hand && !tall) { hand.x = ui.hand.x; hand.y = ui.hand.y; hand.live = true; hand.moved = st.time; v.aim.set(hand.x, hand.y); point(under(hand.x, hand.y, 0.55)) }
    const asked = ui.asked && bySlug.get(ui.asked)
    if (asked) after(0.7).then(() => enter(asked))
  }
  if (import.meta.env.DEV) (window as any).__hub = { marks, alive, ui, get dressed() { return dressed }, v, list, light, ground, enter, arrive, point, get current() { return current?.world.slug }, moon, sodium, st, hand }
}

/** The view rises the last half metre as the lights come on. */
const CRANE = (since: number, tall: boolean) => -(tall ? 3.2 : 0.7) * Math.exp(-since * 1.15)
/** From here the block is graded like a film. With your nose against a picture, the picture has to look the way it was taken. */
const ACROSS_THE_STREET = { exposure: 1.3, contrast: 1.12, saturation: 1.12, bloom: 0.45, vignette: 0.3 }
const CLOSE = { exposure: 1.05, contrast: 1.06, saturation: 1.2, bloom: 0.1, vignette: 0.1 }
const INSIDE = 1.3
