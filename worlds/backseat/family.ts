import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, float, Fn, mix, normalWorld, positionGeometry, positionWorld, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { clamp, damp, drift, spring } from '@core/feel'
import { people as cast, person, type Person, type PersonId } from '@core/people'
import type { Drive } from './drive.ts'
import { dashLight, dials, sky } from './light.ts'
import { roomLight } from './plan.ts'
import type { Dressed } from './stuff.ts'

export interface Lines { her: string; him: string }

/** Whoever of these has moved in. */
const first = (ids: string[]): Promise<Person> => person((ids.find((id) => id in cast) ?? Object.keys(cast)[0]) as PersonId, { seed: 4 })

/** 1 while they sit in front of their instruments, 0 outside. */
const near = uniform(1)
/**
 * What the dials do for a face at night: cool, from below and in front, enough to know that two people are there. And the
 * sky through the windscreen catches on whatever is round: hair, a shoulder, the edge of an ear.
 */
const faces: any = Fn(() => {
  const n: any = normalWorld, p: any = positionWorld
  const from = (x: number, y: number, z: number) => { const to: any = vec3(x, y, z).sub(p), d2: any = to.dot(to).add(0.06); return to.normalize().dot(n).mul(0.6).add(0.4).max(0).div(d2) }
  const lit: any = vec3(0.40, 0.62, 0.72).mul(from(0.36, 0.7, -0.72).add(from(-0.12, 0.66, -0.74).mul(0.8)))
  const away: any = (cameraPosition as any).sub(p).normalize().dot(n).clamp(0, 1).oneMinus()
  const edge: any = (sky.front as any).mul(1.1).add(vec3(0.05, 0.062, 0.09)).mul(away.mul(away).mul(away))
  return lit.mul(0.05).mul(dials).add(edge).mul(near)
})()

/** Skin and wool take the soft light of the windows too, not only the lamps. */
function warm(p: Person, light: any) {
  for (const [name, m] of Object.entries(p.parts)) {
    const mat = m?.material as any
    if (!mat?.colorNode || mat.userData.warmed) continue
    mat.userData.warmed = true
    const ao = m!.geometry.attributes.color ? (attribute('color', 'vec4') as any).x.mul(0.8).add(0.2) : float(1)
    mat.emissiveNode = mat.colorNode.rgb.mul((light as any).mul((near as any).mul(name === 'body' ? 1.7 : 2.4).add(1)).add(dashLight).add(faces).add((roomLight as any).mul(1.7))).mul(ao).mul(1 / Math.PI)
    mat.needsUpdate = true
  }
}

/** Two people in front, seen from behind. They look at the road, at each other, and now and then in the mirror at you. */
export async function family(scene: THREE.Scene, light: any, coat: Dressed) {
  const [him, her] = await Promise.all([first(['rohan', 'arjun', 'appa']), first(['amma', 'meera', 'nila'])])
  // The coat you are carried in covers the shoulder you lie on. Past it show his neck, his collar, and the slope of his shoulders in the same cloth. Not the arms.
  const wrapped = uniform(0), p: any = positionGeometry
  const cloth = him.parts.body.material as any
  // Oatmeal wool under an orange lamp is the colour of skin. His is blue.
  const round: any = (vec2(p.x, p.z.add(0.02)) as any).length()
  const herring: any = (texture(coat.map, vec2(p.x, p.z.sub(p.y)).mul(coat.a.x)) as any).rgb.mul(coat.b.x)
  const jumper: any = cloth.colorNode.rgb.mul(mix(vec3(1), vec3(0.42, 0.54, 0.74), cloth.parts.cloth))
  cloth.colorNode = vec4((mix as any)(jumper, herring, (wrapped as any).min(1).mul(round.greaterThan(0.09).select(1, 0)).mul(cloth.parts.cloth)), 1)
  cloth.maskNode = (wrapped as any).lessThan(0.5).or((wrapped as any).greaterThan(1.5)).or(p.y.greaterThan(1.42).and(round.lessThan(0.115))).or(p.y.greaterThan(p.x.abs().sub(0.12).max(0).pow(2).mul(4).add(1.3)).and(p.z.lessThan(0.05)))
  const front = new THREE.Group()
  scene.add(front)
  const seat = (p: Person, x: number, z: number, y: number) => {
    p.root.rotation.y = Math.PI
    p.root.position.set(x, y, z)
    front.add(p.root)
    warm(p, light)
  }
  him.pose('driving'); her.play('sitRelaxed'); her.pose('seated', 0.6)
  him.update(0.02); her.update(0.02)
  // Whatever chair the clip was sitting on, their hips go where this seat is.
  const v = new THREE.Vector3()
  seat(him, 0.335, 0, 0); seat(her, -0.335, 0, 0)
  const settle = (p: Person, x: number, y: number, z: number) => { p.root.updateWorldMatrix(true, true); p.bone('hips').getWorldPosition(v); p.root.position.x += x - v.x; p.root.position.y += y - v.y; p.root.position.z += z - v.z }
  settle(him, 0.335, 0.385, -0.2); settle(her, -0.335, 0.38, -0.19)
  const home = { him: him.root.position.clone(), her: her.root.position.clone() }
  const hips = { him: new THREE.Vector3(0.335, 0.385, -0.2), her: new THREE.Vector3(-0.335, 0.38, -0.19) }
  const facing = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'ZXY')
  /** Turns somebody in their seat, about the hips. */
  const sit = (p: Person, who: 'him' | 'her', yaw: number, roll: number, pitch: number, x: number, y: number, z: number) => {
    q.setFromEuler(e.set(pitch, yaw, roll))
    p.root.quaternion.copy(q).multiply(facing)
    p.root.position.copy(home[who]).sub(hips[who]).applyQuaternion(q).add(hips[who])
    p.root.position.x += x; p.root.position.y += y; p.root.position.z += z
  }
  // Now and then one of them turns half round to see how you are. She does it when it has been quiet back there; he does it at the red light.
  const check = { her: spring(0, 0.42), near: spring(0, 0.3), him: spring(0, 0.38), herFor: 0, next: 9, slept: 0, red: 0 }

  const road = new THREE.Vector3(0.3, 0.95, -20), mirror = new THREE.Vector3(0.02, 1.03, -0.6), gear = new THREE.Vector3(0.0, 0.475, -0.37)
  const herWindow = new THREE.Vector3(-3.2, 1.0, -3.4), ahead = new THREE.Vector3(3.4, 0.85, -7)
  const headOf = { him: new THREE.Vector3(), her: new THREE.Vector3() }
  const gaze = { him: road.clone(), her: ahead.clone() }
  const talk = { him: 0, her: 0, himFor: 0, herFor: 0 }
  let himTo: 'road' | 'mirror' | 'her' = 'road', himFor = 6, herTo: 'ahead' | 'window' | 'him' = 'ahead', herFor = 4
  let lines: Lines | null = null
  let gearFor = 0, lastV = 0
  // Once on the way home, in the dark, her hand finds his on the gear stick.
  const touch = { met: false, open: 0, at: -1, k: spring(0, 0.45), to: new THREE.Vector3() }
  return {
    him, her, front, talk, touch,
    /** 1 is the coat as you see it from his shoulder, 2 the whole man in it, 0 without. */
    wrap(how: 0 | 1 | 2) { (wrapped as any).value = how },
    /** Where his hands are busy, outside the car. */
    hands: null as { L: THREE.Vector3; R: THREE.Vector3 } | null,
    use(l: Lines | null) { lines = l },
    /** Out of the car and gone from in front of you. */
    leave() { him.root.visible = her.root.visible = false },
    back() {
      for (const p of [him, her]) { p.root.visible = true; p.root.scale.setScalar(1); p.root.rotation.set(0, Math.PI, 0); p.lookAt(null) }
      (wrapped as any).value = 0; (near as any).value = 1
      check.her.set(0); check.him.set(0); check.next = 30
      him.root.position.copy(home.him); her.root.position.copy(home.her)
      him.play('sitRelaxed', { fade: 0 }); him.pose('driving'); her.play('sitRelaxed', { fade: 0 }); her.pose('seated', 0.6)
    },
    /** On their feet. */
    stepOut(dt: number) { (near as any).value = damp((near as any).value, 0, 4, dt); him.reach('L', this.hands?.L ?? null); him.reach('R', this.hands?.R ?? null); him.update(dt); her.update(dt) },
    /** `at` is where the tape is, in seconds, or below 0 when nobody is talking. */
    step(dt: number, d: Drive, at: number, rnd: () => number, you: { awake: boolean; at: THREE.Vector3; shut: number; shutFor: number; right: number }) {
      const i = Math.floor(at * 25)
      const read = (s?: string) => (s && at >= 0 ? (s.charCodeAt(i) - 48) / 9 || 0 : 0)
      const a = read(lines?.him), b = read(lines?.her)
      talk.him = damp(talk.him, a, 22, dt); talk.her = damp(talk.her, b, 22, dt)
      talk.himFor = a > 0.12 ? 1.4 : Math.max(0, talk.himFor - dt); talk.herFor = b > 0.12 ? 1.4 : Math.max(0, talk.herFor - dt)
      him.bone('head').getWorldPosition(headOf.him); her.bone('head').getWorldPosition(headOf.her)
      him.face({ jawOpen: talk.him * 0.5, smile: 0.12 + 0.1 * drift(at * 0.1, 1) }); her.face({ jawOpen: talk.her * 0.5, smile: 0.2 })

      himFor -= dt
      if (himFor < 0) {
        const still = d.v < 0.5
        himTo = himTo !== 'road' ? 'road' : talk.herFor > 0 || talk.himFor > 0 ? (rnd() < (still ? 0.9 : 0.55) ? 'her' : 'road') : rnd() < 0.5 ? 'mirror' : 'road'
        himFor = himTo === 'road' ? 2.5 + rnd() * 6 : himTo === 'mirror' ? 0.9 + rnd() * 0.8 : still ? 3 + rnd() * 2 : 0.8 + rnd() * 0.7
      }
      herFor -= dt
      if (herFor < 0) {
        herTo = talk.herFor > 0 || talk.himFor > 0 ? (rnd() < 0.75 ? 'him' : 'ahead') : rnd() < 0.5 ? 'window' : 'ahead'
        herFor = herTo === 'him' ? 1.6 + rnd() * 3 : 4 + rnd() * 8
      }
      // She looks when you have been asleep for a while, and stays until just after you open your eyes. Otherwise every minute or so.
      if (you.awake) {
        check.next -= dt
        check.slept = you.shutFor > 3 ? 2.6 : Math.max(0, check.slept - dt)
        if (check.next < 0 && you.shut < 0.5 && !d.arriving) { check.herFor = 3.6; check.next = 55 + rnd() * 40 }
        check.herFor -= dt
        check.red = d.lights === 'red' && d.v < 0.2 ? check.red + dt : 0
      }
      const quiet = d.arriving ? 0 : 1
      check.her.target = quiet * (check.herFor > 0 || check.slept > 0 ? 1 : 0); check.him.target = quiet * (check.red > 1.6 && check.red < 7.4 ? 1 : 0)
      // She sits half turned towards him, clear of the headrest, and straightens up only to look out.
      check.near.target = herTo === 'him' || d.arriving || you.right > 0.08 ? 1 : herTo === 'window' ? 0.62 : 0.9
      const kHer = check.her.step(dt), kHim = check.him.step(dt), kNear = check.near.step(dt) * (1 - Math.min(1, kHer))
      if (kHer > 0.3) her.face({ jawOpen: talk.her * 0.5, smile: 0.55 }); if (kHim > 0.3) him.face({ jawOpen: talk.him * 0.5, smile: 0.4 })

      const quick = 1 - Math.exp(-dt * 7)
      gaze.him.lerp(check.him.target > 0.5 ? you.at : himTo === 'road' ? road : himTo === 'mirror' ? mirror : headOf.her, quick)
      gaze.her.lerp(check.her.target > 0.5 ? you.at : herTo === 'ahead' ? ahead : herTo === 'window' ? herWindow : headOf.him, quick)
      him.lookAt(gaze.him, 1); her.lookAt(gaze.her, 0.95)

      if (Math.abs(d.v - lastV) > 0.018 * 60 * dt && d.v > 0.3) gearFor = 2.2
      lastV = d.v
      gearFor -= dt
      if (d.way < 0.02) touch.met = false
      touch.open = you.shut < 0.4 && you.awake ? touch.open + dt : 0
      if (!touch.met && touch.open > 3 && d.way > 0.352 && you.right > -0.3 && d.lights !== 'red' && !d.arriving) { touch.met = true; touch.at = 0 }
      if (touch.at >= 0 && (touch.at += dt) > 13) touch.at = -1
      touch.k.target = touch.at > 2.6 && touch.at < 9.5 ? 1 : 0
      const hold = clamp(touch.k.step(dt))
      him.reach('L', gear, gearFor > 0 || d.v < 0.5 || hold > 0.05 ? 1 : 0)
      touch.to.copy(gear); touch.to.x -= 0.1 + 0.08 * (1 - hold); touch.to.y += 0.062 + 0.10 * (1 - hold); touch.to.z += 0.018 + 0.06 * (1 - hold)
      her.reach('R', hold > 0.01 ? touch.to : null, hold)

      // They ride the same springs as you.
      const lean = d.bend * 0.045
      sit(him, 'him', 0.55 * kHim, lean * 0.5 + 0.16 * kHim, 0, -lean * 0.25, d.bump * 0.5, clamp(d.a * -0.006, -0.02, 0.02))
      sit(her, 'her', -1.75 * kHer - 0.4 * kNear, lean * 0.7 - 0.1 - 0.36 * kHer - 0.33 * kNear, 0, -lean * 0.3 + 0.05 * kHer + 0.035 * kNear, d.bump * 0.6, clamp(d.a * -0.007, -0.02, 0.02))
      him.update(dt); her.update(dt)
    },
  }
}
export type Family = Awaited<ReturnType<typeof family>>
