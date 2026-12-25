import * as THREE from 'three/webgpu'
import { damp, lerp, smooth, story } from '@core/feel'
import type { Stage } from '@core/stage'
import { night, type cabin } from './cabin.ts'
import { carried, indoor } from './carry.ts'
import type { Drive } from './drive.ts'
import type { Family, Lines } from './family.ts'
import type { Gaze } from './gaze.ts'
import { rain, type windows } from './glass.ts'
import { bulbs, PLAN, type Home } from './home.ts'
import { lids, type Eyelids } from './lids.ts'
import type { Beam } from './light.ts'
import type { Passing } from './passing.ts'
import type { Road } from './road.ts'
import type { Sounds } from './sound.ts'
import type { HomeSounds } from './sound-home.ts'

const WARM = new THREE.Color('#ffb066'), DOME = new THREE.Color('#ffd9a0'), LAMP = new THREE.Color('#ff8a30'), WHITE = new THREE.Color('#dfe8ff')

export interface Night {
  st: Stage; d: Drive; road: Road; room: Awaited<ReturnType<typeof cabin>>; glass: ReturnType<typeof windows>; people: Family; g: Gaze; eyes: Eyelids
  pass: Passing; high: [Beam, Beam]; low: Beam; house: Home; snd: Sounds; home: HomeSounds; pointer: { x: () => number; y: () => number }; lines: Lines | null
}

/** The end of the drive, and the way in. Everything in it happens to you. */
export function arrival(n: Night) {
  const { st, d, road, room, glass, people, g, eyes, pass, high, low, house, snd, home: h } = n
  const s = story(st)
  const carry = carried(st, g, eyes, people, house, room.coat, { a: high[0], b: high[1], c: low }, h, n.pointer)
  const a = { state: 'drive' as 'drive' | 'slowing' | 'parked' | 'carried' | 'bed', carry, tapeAt: -1, tapeFrom: 0, glow: 0, sweep: -1, fan: null as THREE.Object3D | null, bedFor: 0, moon: 0 }
  void house.things.then((t) => { a.fan = t.fan })
  let carRest = { ...g.rest, at: g.rest.at.clone() }
  const blanket = [...room.parts.blanket, ...room.parts.hem]
  const cold = new THREE.Color('#31405e')

  st.tick((dt, t) => {
    if (a.state === 'drive') return
    h.step(dt, t, eyes.shut)
    if (a.tapeAt >= 0) { a.tapeAt = t - a.tapeFrom; if (a.tapeAt > 23.2) a.tapeAt = -1 }
    if (a.state === 'slowing') house.group.position.z = d.s - d.until
    if (a.state === 'carried' || a.state === 'bed') people.stepOut(dt)
    if (a.fan) a.fan.rotation.y += dt * 1.9
    // Through the lids: whatever bulb is nearest.
    if (a.state !== 'slowing') {
      let e = 0
      const at = st.camera.position
      for (const b of Object.values(bulbs)) {
        const p = b.at.value as THREE.Vector3, c = b.color.value as THREE.Color
        const inside = smooth(at.x, b.from - 0.2, b.from + 0.4) * (1 - smooth(at.x, b.to - 0.4, b.to + 0.2))
        e += ((c.r * 0.6 + c.g * 0.3) * inside) / (0.55 * p.distanceToSquared(at) + 1.1)
      }
      e = e * 1.1 + (night.lamp as any).value * (a.state === 'parked' ? 0.34 : 0) + (a.sweep >= 0 ? 0.1 * Math.sin(Math.PI * a.sweep) : 0) + 0.012
      a.glow = damp(a.glow, e, e > a.glow ? 5 : 3, dt)
      ;(lids.glow as any).value.setRGB(1, 0.6, 0.4).multiplyScalar(0.004 + 0.16 * Math.pow(a.glow, 1.1))
      ;(lids.at as any).value.lerp(new THREE.Vector2(0.44, 0.34), 1 - Math.exp(-dt * 1.5))
    }
    if (a.state === 'bed') {
      a.moon = damp(a.moon, 1, 0.5, dt)
      bulbs.moon.color.value.copy(cold).multiplyScalar(0.16 * a.moon)
      house.stars.value = damp(house.stars.value, 0.55, 0.012, dt)
    }
  }, 60)

  async function lampsOfOthers() {
    // Somebody else going home. Their lights come in at the window and go across your own ceiling.
    const beam = high[0], from = new THREE.Vector3(), aim = new THREE.Vector3()
    while (a.state === 'bed') {
      await s.wait(4 + Math.random() * 6)
      if (a.state !== 'bed') return
      const way = Math.random() < 0.5 ? 1 : -1
      h.passing(way)
      await s.over(5.2, (k) => {
        a.sweep = k
        const x = -17.35 - way * lerp(9, -9, k)
        from.set(x, 0.6, -13); aim.set(-17.35 + way * lerp(2.6, -2.6, k), PLAN.upper + 2.3, -0.4)
        indoor(beam, from, aim, 0.32, 210 * Math.pow(Math.sin(Math.PI * k), 1.4), WHITE, 3, 24)
      }, (k) => k)
      a.sweep = -1
      beam.light.intensity = 0
    }
  }

  async function run() {
    a.state = 'slowing'
    carRest = { ...g.rest, at: g.rest.at.clone() }
    // --- the last corner. The road is laid so that it ends at the gate.
    const v0 = Math.max(4.5, Math.min(d.v, 6.5))
    const total = d.follow((t) => {
      const hump = 1 - 0.62 * smooth(t, 1.2, 3.7) * (1 - 0.55 * smooth(t, 5.0, 6.2))
      return v0 * hump * (1 - smooth(t, 6.2, 8.25)) * (t < 8.25 ? 1 : 0)
    }, 8.3)
    road.arrive(d.s + total)
    house.group.visible = true
    house.group.position.z = -total
    bulbs.porch.color.value.copy(WARM).multiplyScalar(1.15)
    snd.talk(false)
    people.use(n.lines)
    a.tapeFrom = st.time; a.tapeAt = 0
    const tape = h.say(0, 23.3, 0.85, 1500, 0, 0.3)
    const till = (t: number) => s.until(() => st.time - a.tapeFrom >= t)
    h.room('yard'); h.outside(0); h.night(0); h.held(0)
    await till(4.2); d.hits.push({ at: 'bump', k: 1.2 }); d.bumpV += 0.62
    await till(4.95); d.hits.push({ at: 'bump', k: 1.0 }); d.bumpV += 0.5
    await till(8.3)
    house.group.position.z = 0
    d.home = true
    await till(8.6); h.brake()
    a.state = 'parked'
    pass.own = true
    indoor(high[0], new THREE.Vector3(4.2, 6.3, -5.5), new THREE.Vector3(-1.6, 0, 0.3), 0.72, 150, LAMP, 1.2, 18)
    await till(11.4)
    snd.engineOff()
    h.night(1)
    ;(night.arrow as any).value = 0
    void s.over(0.5, (k) => { (night.dash as any).value = 1 - 0.85 * k })
    await till(13.1); h.belt(-0.3)
    await till(13.7); h.belt(0.3)
    // --- both front doors, and the little lamp in the roof. Your eyes shut themselves.
    await till(17.9)
    eyes.most = 0.97
    await till(18.4)
    h.carOpen(true, 0.35); (night.lamp as any).value = 1
    indoor(high[1], new THREE.Vector3(0, 1.10, 0.12), new THREE.Vector3(0, 0.3, 0.14), 1.35, 1.6, DOME, 0.04, 4)
    low.light.intensity = 0
    h.outside(0.55); tape.lowpass(4200, 0.3)
    await till(19.2); h.carOpen(true, -0.35)
    await till(22.4); h.carShut(true, 0.4)
    people.leave()
    await till(23.1); h.carShut(true, -0.35)
    h.outside(0.12)
    for (let i = 0; i < 4; i++) { await s.wait(0.52); h.foot('yard', 0.22 + i * 0.09, i % 2 ? 1 : -1, -19.3 + 5 - i * 1.4) }
    // --- yours. The night comes in.
    h.carOpen(false, 0)
    room.unlatch([glass.drops[0], glass.films[0]])
    room.outside(true)
    ;(rain.mist as any).value *= 0.4
    // The night breathes on your window, and there it is, the wrong way round.
    glass.hand.again()
    { const from = (rain.breath as any).value; void s.over(1.6, (k) => { (rain.breath as any).value = lerp(from, 1, k) }) }
    void s.over(1.1, (k) => { room.swing.rotation.y = -1.28 * k; h.outside(lerp(0.12, 1, k)) }, (k) => 1 - (1 - k) ** 2)
    await s.wait(1.5)
    h.held(1)
    a.state = 'carried'
    void s.wait(2.6).then(() => { eyes.most = 0.4; for (const m of blanket) m.visible = false })
    void s.until(() => carry.state.stage === 'walk', 20).then(async () => {
      await s.wait(2.0)
      void s.over(0.42, (k) => { room.swing.rotation.y = -1.28 * (1 - k) }, (k) => k * k)
      await s.wait(1.3)
      await s.over(0.7, (k) => { (night.lamp as any).value = 1 - k; high[1].light.intensity = 1.6 * (1 - k) })
      indoor(high[1], new THREE.Vector3(bulbs.porch.at.value.x, 2.5, 0), new THREE.Vector3(-3.6, -0.3, 0.1), 1.3, 0, WARM, 0.08, 9)
      await s.over(0.9, (k) => { high[1].light.intensity = 6 * k })
    })
    await carry.run()
    a.state = 'bed'
    a.bedFor = 0
    await s.over(1.2, (k) => { eyes.most = lerp(0.4, 0.22, k) })
    void lampsOfOthers()
    // --- and if you really do go to sleep, you are still in the car.
    let asleep = 0
    await s.until(() => { a.bedFor += st.dt; asleep = eyes.shut > 0.93 ? asleep + st.dt : 0; return asleep > 13 })
    await back()
  }

  /** The same night again, from the motorway. */
  async function back() {
    h.quiet()
    a.state = 'drive'
    eyes.most = 0
    for (const m of blanket) m.visible = true
    people.back()
    room.coat.visible = false
    room.swing.rotation.y = 0
    room.outside(false)
    house.group.visible = false; house.frontDoor.rotation.y = 0; house.roomDoor.rotation.y = 0; house.stars.value = 0
    for (const o of [...house.bags, house.hung]) o.visible = false
    for (const b of Object.values(bulbs)) b.color.value.setRGB(0, 0, 0)
    ;(night.dash as any).value = 1; (night.lamp as any).value = 0
    g.rest = { ...carRest, at: carRest.at.clone() }
    g.carry.on = 0
    g.cut()
    pass.own = false
    d.again()
    road.rebuild()
    snd.engineOn(); snd.inside = 1; snd.carRoom()
    snd.talk(true)
  }
  return { ...a, a, run, back }
}
export type Arrival = ReturnType<typeof arrival>
