import * as THREE from 'three/webgpu'
import { attribute, float, Fn, hash, instanceIndex, mix, positionGeometry, positionWorld, smoothstep, uniform, uv, vec2, vec3, vec4, cameraProjectionMatrix, cameraViewMatrix } from 'three/tsl'
import { clamp, damp, random, smooth } from '@core/feel'
import type { Slots } from './facade.ts'
import { facing, figure } from './rooms.ts'
import { uEye, type Glow } from './light.ts'
import type { Layout } from './layout.ts'

const capsule = (p: any, a: any, b: any, r: number, r2 = r) => { const pa = p.sub(a), ba = b.sub(a); const h = pa.dot(ba).div(ba.dot(ba)).clamp(0, 1); return pa.sub(ba.mul(h)).length().sub(mix(float(r), float(r2), h)) }

/** A cat, side on, at the size a cat is across a street. Everything about it is in how the tail moves. */
export function cat(light: Glow, uTime: any) {
  const phase: any = uniform(0), sit: any = uniform(0), way: any = uniform(1), stare: any = uniform(0)
  const m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5, side: THREE.DoubleSide })
  const shape = Fn(() => {
    const q = (uv() as any).sub(vec2(0.5, 0)).mul(vec2(1.1, 0.75))
    const p = vec2(q.x.mul(way), q.y)
    const s = phase.sin(), c = phase.cos()
    const step = sit.oneMinus()
    const hip = mix(vec2(-0.17, 0.215), vec2(-0.075, 0.11), sit)
    const chest = mix(vec2(0.13, 0.225), vec2(0.065, 0.235), sit)
    const head = mix(vec2(0.235, 0.3), vec2(0.085, 0.365), sit).add(vec2(stare.mul(-0.012), s.mul(0.004).mul(step)))
    let d: any = capsule(p, hip, chest, 0.066, 0.058)
    d = d.min(capsule(p, hip.add(vec2(0.01, -0.01)), hip.add(vec2(-0.005, -0.02)), 0.078, 0.07).add(sit.oneMinus().mul(0.012)))
    d = d.min(capsule(p, chest, head, 0.047, 0.036))
    d = d.min(p.sub(head).div(vec2(1.08, 0.95)).length().sub(0.049))
    d = d.min(capsule(p, head.add(vec2(0.02, -0.012)), head.add(vec2(0.05, -0.016)), 0.026, 0.018))
    for (const e of [-0.026, 0.018]) d = d.min(capsule(p, head.add(vec2(e, 0.03)), head.add(vec2(e - 0.003, 0.077)), 0.017, 0.002))
    const paw = (x: any, k: any) => vec2(x.add(k.sin().mul(0.075).mul(step)), k.cos().max(0).mul(0.035).mul(step).add(0.012))
    const f0 = paw(chest.x, phase), f1 = paw(chest.x.add(0.012), phase.add(3.14)), b0 = paw(hip.x.sub(0.01), phase.add(1.6)), b1 = paw(hip.x.add(0.012), phase.add(4.74))
    for (const f of [f0, f1]) d = d.min(capsule(p, chest.add(vec2(0, -0.03)), f, 0.026, 0.014))
    for (const f of [b0, b1]) { const knee = mix(hip.add(vec2(0.03, -0.09)), vec2(0.0, 0.05), sit); d = d.min(capsule(p, hip, knee, 0.04, 0.022)).min(capsule(p, knee, mix(f, vec2(0.03, 0.014), sit), 0.02, 0.013)) }
    // Four bones of tail. Up and hooked when it walks, laid along the ledge and flicking at the end when it sits.
    const w = uTime.mul(1.5).sin(), w2 = uTime.mul(3.4).sin().mul(uTime.mul(0.43).sin().max(0))
    const t0 = mix(vec2(-0.225, 0.235), vec2(-0.14, 0.05), sit)
    const t1 = mix(vec2(-0.3, 0.27).add(vec2(0, w.mul(0.01))), vec2(-0.22, 0.016), sit)
    const t2 = mix(vec2(-0.355, 0.35).add(vec2(c.mul(0.008), w.mul(0.012))), vec2(-0.3, -0.02), sit)
    const t3 = mix(vec2(-0.345, 0.435).add(vec2(w.mul(0.03), 0)), vec2(-0.355, -0.05).add(vec2(0, w2.mul(0.055).add(0.02))), sit)
    d = d.min(capsule(p, hip.add(vec2(-0.03, 0.0)), t0, 0.028, 0.02)).min(capsule(p, t0, t1, 0.02, 0.018)).min(capsule(p, t1, t2, 0.018, 0.016)).min(capsule(p, t2, t3, 0.016, 0.011))
    const eyes = (smoothstep(0.0085, 0.004, p.sub(head.add(vec2(-0.016, 0.004))).length()) as any).max(smoothstep(0.0085, 0.004, p.sub(head.add(vec2(0.018, 0.004))).length())).mul(stare)
    return vec2(d, eyes)
  })
  const f = shape().toVar() as any
  m.opacityNode = smoothstep(0.004, -0.004, f.x)
  const rim = smoothstep(-0.022, 0, f.x)
  const P: any = positionWorld
  const glow = light.irradiance(P, vec3(0, 0.6, 0.8)).add(light.irradiance(P, vec3(0, 0, -1)).mul(rim).mul(1.6)).add(light.uSky.mul(0.55))
  m.colorNode = vec3(0.075, 0.062, 0.055).mul(glow.mul(rim.mul(0.9).add(0.35))).add(vec3(0.75, 0.95, 0.4).mul(f.y).mul(1.5))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.75).translate(0, 0.375, 0), m)
  mesh.frustumCulled = false
  return { mesh, phase, sit, way, stare }
}

/** Rain you can only see where there is light for it to fall through. */
export function rainfall(light: Glow, lamp: THREE.Vector3, uTime: any, L: Layout, coarse: boolean) {
  const amount: any = uniform(0)
  const count = coarse ? 1600 : 4200
  const g = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(1, 1)
  g.index = plane.index
  g.setAttribute('position', plane.attributes.position)
  g.setAttribute('uv', plane.attributes.uv)
  g.instanceCount = count
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const i: any = (instanceIndex as any).toFloat()
  const r1 = hash(i.add(1.3)) as any, r2 = hash(i.mul(1.7).add(71.1)) as any, r3 = hash(i.mul(2.3).add(311.7)) as any
  const high = L.tall ? L.roof + 5 : 19
  const speed = r3.mul(2.2).add(8.2)
  const fall = uTime.mul(speed).div(high).add(r2).fract()
  const wide = L.tall ? 12 : 40
  const near = r3.mul(r3).mul(17).add(0.35)
  const y = fall.oneMinus().mul(high).sub(0.1)
  const base = vec3(r1.sub(0.5).mul(wide).add(uEye.x.mul(near.div(24))).add(y.mul(0.045)), y, near)
  const col = light.irradiance(base, vec3(0, 0, -1)).mul(0.5).add(light.irradiance(base, vec3(0, 0, 1)).mul(0.12)) as any
  const e = vec3(lamp.x, lamp.y, lamp.z).sub(base)
  const lampLight = vec3(1, 0.58, 0.26).mul(3.4).div(e.dot(e).add(0.6))
  const shine = (col.add(lampLight).add(vec3(0.02, 0.027, 0.045)) as any).toVarying('vRain')
  // Never thinner than a pixel, and bright, because the picture is averaged over time and a drop is only ever there once.
  const thick = uEye.z.sub(near).max(1).mul(0.00135)
  const p: any = positionGeometry
  const world = base.add(vec3(p.x.mul(thick).add(p.y.mul(0.02)), p.y.mul(speed.mul(0.055)), 0))
  m.vertexNode = (cameraProjectionMatrix as any).mul((cameraViewMatrix as any).mul(vec4(world, 1)))
  const u: any = uv()
  m.colorNode = shine.mul(3)
  m.opacityNode = smoothstep(0, 0.35, u.y).mul(smoothstep(1, 0.7, u.y)).mul(amount).mul(hash(i.add(5)).lessThan(amount).select(1, 0))
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 20
  return { mesh, amount }
}

/** Somebody walking home along the pavement, against the shops. */
export function passer(light: Glow) {
  const phase: any = uniform(0), way: any = uniform(1), brolly: any = uniform(0)
  const m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5, side: THREE.DoubleSide })
  const q = (uv() as any).mul(vec2(1.6, 2.3)).sub(vec2(0.8, 0))
  const p = vec2(q.x.mul(way), q.y)
  const body = figure(p, phase)
  const top = p.sub(vec2(0.1, 1.72)).div(vec2(1, 0.62)).length()
  const dome = smoothstep(0.62, 0.6, top).mul(smoothstep(1.79, 1.81, p.y))
  const stick = smoothstep(0.014, 0.006, capsule(p, vec2(0.12, 1.05), vec2(0.1, 2.0), 0))
  const all = body.max(dome.max(stick).mul(brolly))
  m.opacityNode = all
  const P: any = positionWorld
  const cloth = mix(vec3(0.05, 0.055, 0.075), vec3(0.11, 0.04, 0.035), dome.mul(brolly))
  const edge = smoothstep(1, 0.6, body)
  m.colorNode = cloth.mul(light.irradiance(P, vec3(0, 0.2, 1)).mul(0.8).add(light.irradiance(P, vec3(way.mul(0.7), 0, -0.7)).mul(edge.mul(1.5).add(0.12))).add(light.uSky.mul(0.4)))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.3).translate(0, 1.15, 0), m)
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, phase, way, brolly }
}

/** A dark shape inside a lit room: somebody crossing it, or somebody who has noticed you. */
function silhouette(light: Glow) {
  const phase: any = uniform(0), way: any = uniform(1), front: any = uniform(0), lift: any = uniform(0), sway: any = uniform(0), glow: any = uniform(new THREE.Color(0))
  const m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5, side: THREE.DoubleSide })
  const q = (uv() as any).mul(vec2(1.3, 1.9)).sub(vec2(0.65, 0))
  const body = mix(figure(vec2(q.x.mul(way), q.y), phase), facing(q, lift, sway), front)
  m.opacityNode = body
  m.colorNode = vec3(0.018, 0.014, 0.013).add(glow.mul(smoothstep(1, 0.55, body)).mul(0.35)).add(light.uSky.mul(0.01))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.9).translate(0, 0.95, 0), m)
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, phase, way, front, lift, sway, glow }
}

/** What the block does when nobody asks it to. */
interface Dim { o: { x: number; y: number; w: number; h: number; i: number; z: number; guest: boolean }; k: number; want: number; telly: number }
export function life(o: { L: Layout; slots: Slots; light: Glow; lamp: THREE.Vector3; uTime: any; reduced: boolean; coarse: boolean; ground: { rain: any }; walker: any; dims: Dim[]; homes: { x: number; y: number; z: number; w: number; h: number }[]; seed: number | string; onRain?: (k: number) => void; onThunder?: () => void; busy(): boolean; playing(): { x: number; y: number }[]; curtains: number[] }) {
  const rng = random(o.seed)
  const group = new THREE.Group()
  const c = cat(o.light, o.uTime)
  const rain = rainfall(o.light, o.lamp, o.uTime, o.L, o.coarse)
  const walkers = [passer(o.light), passer(o.light)]
  group.add(c.mesh, ...walkers.map((w) => w.mesh))
  if (!o.reduced) group.add(rain.mesh)

  const ledges = o.slots.ledges.filter((l) => l.x1 - l.x0 > 1.5)
  const roofline = ledges.slice(0, o.L.tower ? 2 : 1)
  let ledge = roofline[0]
  const puss = { x: 0, to: 0, dir: 1, mode: 'sit' as 'sit' | 'walk', until: 0, sit: 1, v: 0 }
  const settle = (l: typeof ledge, x: number) => { ledge = l; puss.x = puss.to = clamp(x, l.x0 + 0.4, l.x1 - 0.4); c.mesh.position.set(puss.x, l.y, l.z + 0.06) }
  settle(roofline[0], o.L.tall ? 1.6 : -7.9)
  puss.until = 7

  const people = walkers.map((w, i) => ({ w, x: 0, dir: 1, speed: 1, wait: i === 0 ? 3.5 : 24, z: 1.2 + i * 0.75, tall: 1, going: false }))
  let wet = 0, wetWant = 0, change = rng.range(38, 60)
  const curtained = o.dims.filter((d) => !d.o.guest)
  const guest = o.dims.find((d) => d.o.guest) ?? null
  if (guest) guest.want = 0
  const crosser = silhouette(o.light), caller = silhouette(o.light)
  group.add(crosser.mesh, caller.mesh)
  const home = { on: false, wait: 6, x: 0, dir: 1, to: 0, pause: 0 }
  const hello = { at: 72, from: 0 }
  let t0 = 0
  let house = { on: false, x: 0, dir: 1, from: 0, to: 0, wait: 9, d: curtained[0] }

  // The small habits of an old street. Each has its own clock, and none of them keeps time.
  const lamp = { at: rng.range(48, 110), from: -9, long: 1 }
  const storm = { at: 0, from: -9, twice: 0.2 }
  const telly = { d: null as Dim | null, at: rng.range(16, 34), until: 0, cut: 0, to: 1 }
  const tug = { k: -1, at: rng.range(20, 40) }
  let shine = 1, flash = 0
  const seen = { x: 0, y: 0, near: 0 }

  return {
    group, cat: puss, rain,
    /** Not there yet, but they will be, and their shaders should not wait for the day. */
    late: [rain.mesh, crosser.mesh, caller.mesh, ...walkers.map((w) => w.mesh)] as THREE.Object3D[],
    get lamp() { return shine },
    get flash() { return flash },
    /** How far the people behind window `k` have pulled their curtain aside, for reasons of their own. */
    drawn: (k: number) => (k === tug.k ? 0.62 : 0),
    /** Something worth resting your eyes on for a while. */
    sight() {
      const p = people.find((q) => q.going && Math.abs(q.x) < o.L.span * 0.7)
      const on = o.playing()
      const what = hello.from && guest ? 'guest' : rng.pick(['cat', 'far', 'room', 'room', 'room', p ? 'walker' : 'room', home.on ? 'home' : 'far', telly.d && t0 > telly.at ? 'telly' : 'room'])
      seen.near = rng.range(0.75, 1.5)
      if (what === 'guest') { seen.x = guest!.o.x; seen.y = guest!.o.y; seen.near = 1.5 }
      else if (what === 'cat') { seen.x = puss.x; seen.y = ledge.y }
      else if (what === 'walker') { seen.x = p!.x + p!.dir * 5; seen.y = 2 }
      else if (what === 'home') { seen.x = home.x; seen.y = crosser.mesh.position.y + 1 }
      else if (what === 'telly') { seen.x = telly.d!.o.x; seen.y = telly.d!.o.y }
      else if (what === 'room' && on.length) { const q = rng.pick(on); seen.x = q.x; seen.y = q.y }
      else { seen.x = rng.range(-6, 6); seen.y = 6.4; seen.near = 0 }
      return seen
    },
    get wet() { return wet },
    greet(t: number) { hello.from = t },
    /** For pictures and for the curious. */
    pour(k: number, now = false) { wetWant = k; change = Infinity; if (now) wet = k },
    update(dt: number, t: number) {
      t0 = t
      // An old sodium lamp, now and then not quite sure of itself.
      if (t > lamp.at) { lamp.from = t; lamp.long = rng.range(0.5, 1.5); lamp.at = t + rng.range(70, 210) }
      const l = (t - lamp.from) / lamp.long
      shine = o.reduced || l > 1 ? 1 : l < 0.12 || (l > 0.3 && l < 0.4) ? 0.12 : 0.55 + 0.45 * smooth(l, 0.4, 1) + 0.12 * Math.sin(t * 61) * (1 - l)

      // A storm somewhere past the rooftops.
      if (wet > 0.6 && t > storm.at) {
        if (storm.at) { storm.from = t; storm.twice = rng.range(0.12, 0.3); setTimeout(() => o.onThunder?.(), rng.range(2200, 5200)) }
        storm.at = t + rng.range(14, 38)
      }
      const f = t - storm.from
      flash = o.reduced ? 0 : Math.exp(-f * 9) * 0.55 + (f > storm.twice ? Math.exp(-(f - storm.twice) * 5) : 0)
      if (flash < 0.002) flash = 0

      // Somebody up late with the television on.
      if (curtained.length && !o.reduced) {
        if (!telly.d && t > telly.at) { telly.d = rng.pick(curtained); telly.d.want = 1; telly.until = t + rng.range(40, 95) }
        else if (telly.d) {
          const over = t > telly.until
          if (t > telly.cut) { telly.cut = t + (rng.chance(0.3) ? rng.range(0.1, 0.4) : rng.range(0.7, 3.4)); telly.to = rng.range(0.5, 1.25) }
          telly.d.telly = damp(telly.d.telly, over ? 0 : telly.to, over ? 2 : 14, dt)
          if (over && telly.d.telly < 0.02) { telly.d.telly = 0; telly.d = null; telly.at = t + rng.range(50, 130) }
        }
      }
      if (t > tug.at) { tug.k = tug.k < 0 && o.curtains.length ? rng.pick(o.curtains) : -1; tug.at = t + (tug.k < 0 ? rng.range(18, 45) : rng.range(6, 15)) }

      // rain
      if (t > change) { wetWant = wetWant > 0 ? 0 : rng.range(0.5, 1); change = t + (wetWant > 0 ? rng.range(35, 65) : rng.range(70, 130)) }
      wet = damp(wet, wetWant, 0.22, dt)
      rain.amount.value = smooth(wet, 0.02, 0.95)
      rain.mesh.visible = wet > 0.02
      o.ground.rain.value = o.reduced ? 0 : smooth(wet, 0.05, 0.8)
      o.onRain?.(wet)

      // the cat
      if (!o.reduced) {
        if (t > puss.until) {
          if (puss.mode === 'sit') { puss.mode = 'walk'; const span = ledge.x1 - ledge.x0; puss.to = clamp(puss.x + rng.pick([-1, 1]) * rng.range(1.5, Math.min(7, span)), ledge.x0 + 0.4, ledge.x1 - 0.4); if (Math.abs(puss.to - puss.x) < 0.8) puss.to = puss.x > (ledge.x0 + ledge.x1) / 2 ? ledge.x0 + 0.6 : ledge.x1 - 0.6; puss.dir = Math.sign(puss.to - puss.x) || 1; puss.until = Infinity }
        }
        if (puss.mode === 'walk') {
          const left = Math.abs(puss.to - puss.x)
          puss.v = damp(puss.v, left < 0.25 ? 0.12 : 0.62, 4, dt)
          if (puss.sit < 0.25) puss.x += puss.dir * Math.min(left, puss.v * dt)
          if (left < 0.02) { puss.mode = 'sit'; puss.until = t + rng.range(9, 26); puss.v = 0 }
        }
        puss.sit = damp(puss.sit, puss.mode === 'sit' ? 1 : 0, 3.2, dt)
        c.phase.value += puss.v * dt * 13
        c.way.value = puss.dir
        c.sit.value = smooth(puss.sit)
        c.stare.value = damp(c.stare.value, puss.mode === 'sit' && Math.sin(t * 0.23) > 0.55 ? 1 : 0, 6, dt)
        c.mesh.position.x = puss.x
      } else c.sit.value = 1

      // people on their way home
      for (const p of people) {
        if (!p.going) {
          p.wait -= dt
          if (p.wait < 0) { p.going = true; p.dir = rng.pick([-1, 1]); p.x = -p.dir * (o.L.tall ? 6 : 19); p.speed = rng.range(0.95, 1.4); p.tall = rng.range(0.9, 1.04); p.w.mesh.visible = !o.reduced }
          continue
        }
        const hurry = 1 + wet * 0.45
        p.x += p.dir * p.speed * hurry * dt
        p.w.phase.value += p.speed * hurry * dt * 4.1
        p.w.way.value = p.dir
        p.w.brolly.value = wet > 0.25 ? 1 : 0
        p.w.mesh.position.set(p.x, 0, p.z)
        p.w.mesh.scale.setScalar(p.tall)
        if (Math.abs(p.x) > (o.L.tall ? 6.2 : 19.5)) { p.going = false; p.wait = rng.range(9, 34); p.w.mesh.visible = false }
      }

      // somebody at home, seen for a moment against their own light
      if (o.homes.length && !o.reduced) {
        if (!home.on) {
          home.wait -= dt
          if (home.wait < 0) {
            const h = rng.pick(o.homes)
            home.on = true; home.dir = rng.pick([-1, 1]); home.pause = rng.chance(0.6) ? rng.range(1.5, 5) : 0
            home.x = h.x - home.dir * (h.w / 2 + 0.75); home.to = h.x + home.dir * (h.w / 2 + 0.75)
            crosser.mesh.position.set(home.x, h.y - h.h / 2 - (h.h < 1.8 ? 0.8 : 0.14), h.z - 0.62)
            crosser.mesh.visible = true
          }
        } else {
          const middle = Math.abs((home.x + home.to) / 2 - home.x) < 0.95 && home.pause > 0
          const still = middle && Math.abs(home.to - home.x) < 1.9
          if (still) home.pause -= dt
          else { home.x += home.dir * 0.72 * dt; crosser.phase.value += dt * 3.9 }
          crosser.way.value = home.dir
          crosser.mesh.position.x = home.x
          if ((home.to - home.x) * home.dir <= 0) { home.on = false; home.wait = rng.range(4, 13); crosser.mesh.visible = false }
        }
      }

      // Look for long enough and somebody looks back.
      if (guest && !o.reduced) {
        if (!hello.from && t > hello.at && !o.busy()) hello.from = t
        if (hello.from) {
          const k = t - hello.from
          const g = guest.o
          guest.want = k < 12.5 ? 1 : 0
          caller.mesh.visible = k > 1.2 && k < 13.4
          const walk = clamp((k - 1.2) / 2.6)
          const side = g.x + g.w / 2 + 0.6
          const goes = clamp((k - 10.4) / 2.2)
          caller.mesh.position.set(side + (g.x + 0.18 - side) * smooth(walk) + (side - g.x) * goes * goes, g.y - g.h / 2 - 0.1, g.z - 0.5)
          caller.way.value = goes > 0 ? 1 : -1
          caller.phase.value += dt * (walk < 1 || goes > 0 ? 4 : 0)
          caller.front.value = walk >= 1 && goes <= 0 ? 1 : 0
          const up = smooth(k, 5.4, 6.0) * (1 - smooth(k, 8.7, 9.3))
          caller.lift.value = up
          caller.sway.value = Math.sin((k - 6) * 8.2) * up
          caller.glow.value.setRGB(0.25, 0.17, 0.09)
          if (k > 16) { hello.from = 0; hello.at = t + rng.range(150, 260) }
        }
      }

      // somebody behind drawn curtains crosses the room, and turns the light out
      if (curtained.length && !o.reduced) {
        if (!house.on) {
          house.wait -= dt
          if (house.wait < 0) {
            const d = rng.pick(curtained)
            const dir = rng.pick([-1, 1])
            house = { on: true, d, dir, x: d.o.x - dir * 1.9, from: d.o.x - dir * 1.9, to: d.o.x + dir * 1.9, wait: 0 }
            if (d.want === 0) { d.want = 1; house.on = false; house.wait = rng.range(5, 12) }
            else o.walker.value.set(d.k, house.x, d.o.y - d.o.h / 2 - (d.o.h < 1.8 ? 0.82 : 0.12), 0)
          }
        } else {
          house.x += house.dir * 0.62 * dt
          o.walker.value.y = house.x
          o.walker.value.w += dt * 3.4 * house.dir
          if (Math.abs(house.x - house.from) > 3.8) { house.on = false; o.walker.value.x = -1; house.wait = rng.range(7, 20); if (rng.chance(0.55)) { const d = house.d; setLater.push({ d, at: t + 1.4 }) } }
        }
        for (let i = setLater.length - 1; i >= 0; i--) if (t > setLater[i].at) { setLater[i].d.want = 0; setLater.splice(i, 1) }
      }
    },
  }
}
const setLater: { d: { want: number }; at: number }[] = []
void attribute
