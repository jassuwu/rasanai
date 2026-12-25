import * as THREE from 'three/webgpu'
import { clamp, damp, smooth, type story } from '@core/feel'
import { person, type Person } from '@core/people'
import type { Stage } from '@core/stage'
import { LAMP, type Light } from './light'
import { spare } from './spare'

/** In by the door behind you, past your knees, to the end of the sofa. */
const WAY = new THREE.CatmullRomCurve3([[2.8, 1.95], [1.95, 1.4], [0.7, 1.08], [-0.35, 0.9], [-1.13, 0.46]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
const LONG = WAY.getLength(), STEP = 0.56
/** The wrist, when the fingers are on the switch: right between the bulb and the cushion, so that the first thing the light shows you is a hand. */
const SWITCH = new THREE.Vector3(LAMP.x + 0.14, LAMP.y + 0.182, LAMP.z + 0.055), AWAY = new THREE.Vector3(LAMP.x + 0.26, LAMP.y + 0.15, LAMP.z + 0.43)
/** Which way the fingers point there, and the palm. */
const FINGERS = new THREE.Vector3(-0.3, 0.16, -0.94).normalize(), PALM = new THREE.Vector3(-0.85, -0.35, 0.32)
PALM.addScaledVector(FINGERS, -PALM.dot(FINGERS)).normalize()

type Hears = { step(at: THREE.Vector3, soft: number): void; door(open: boolean): void; click(): void }

/** Somebody who lives here. It has got dark, so they come in and put the lamp on, see what you have drawn, and leave you to it. */
export function guest(st: Stage, light: Light, sound: Hears) {
  const root = new THREE.Group()
  root.visible = false
  st.scene.add(root)
  let who: Person | null = null
  let walking: THREE.AnimationAction | null = null
  let grip: Record<string, THREE.Quaternion> = {}, held = 0, holds = 0
  let bow = 0, bows = 0
  let face = 0, turn = 0, along = 0, steps = 0
  const wrist = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), back = new THREE.Quaternion()
  const at = new THREE.Vector3(), way = new THREE.Vector3(), look = new THREE.Vector3(-0.35, 0.5, 0.02)
  const me = { here: false, ready: false, load, visit, get who() { return who } }

  async function load() {
    const p = await person('amma', { light: true, seed: 5 })
    grip = (p as any).rig.curl('R', [0.5, 0.42, 0.5, 0.58, 0.66])
    p.play('stand', { fade: 0 }); p.update(0)
    root.add(p.root)
    spare(root)
    await compile(st, root, light.lamp)
    who = p
    me.ready = true
  }

  st.tick((dt) => {
    if (!who || !root.visible) return
    const p = who
    held = damp(held, holds, 7, dt)
    // an arm is not long enough for it: you bend over the table a little
    bow = damp(bow, bows, 4.5, dt)
    face += Math.atan2(Math.sin(turn - face), Math.cos(turn - face)) * (1 - Math.exp(-dt * 6))
    p.root.position.copy(at); p.root.rotation.set(bow, face, 0, 'YXZ')
    p.update(dt)
    if (held < 0.01) return
    const { rig, bones } = p as any
    back.copy(p.root.quaternion).invert()
    rig.handFacing('R', a.copy(FINGERS).applyQuaternion(back), b.copy(PALM).applyQuaternion(back), q)
    rig.q.handR.slerp(q, held); rig.settle('handR')
    for (const n in grip) bones[n].quaternion.slerp(grip[n], held)
  }, 88)

  function put(d: number, back: boolean) {
    WAY.getPointAt(clamp(d / LONG), at)
    WAY.getTangentAt(clamp(d / LONG), way)
    turn = Math.atan2(back ? -way.x : way.x, back ? -way.z : way.z)
  }
  /** One way or the other, starting and stopping like somebody with a body. */
  async function walk(s: ReturnType<typeof story>, back: boolean) {
    const p = who!, pace = p.pace('walk') * 0.92, slow = 0.42, long = LONG / pace + slow
    const gait = back ? smoothGo : smoothStop
    walking = p.play('walk', { fade: back ? 0.3 : 0 })
    let was = 0
    steps = 0
    await s.over(long, (k) => {
      along = gait(k, slow * 2 / long) * LONG
      put(back ? LONG - along : along, back)
      const v = (along - was) / Math.max(st.dt, 1e-3); was = along
      if (walking) walking.timeScale = clamp(v / p.pace('walk'), 0.25, 1.1)
      if (along > steps * STEP + 0.12) { steps++; sound.step(at, back ? 1 : smooth(along, LONG, LONG - 0.6)) }
    }, (k) => k)
  }

  /** The whole visit. `lit` is called the moment the switch goes over. */
  async function visit(s: ReturnType<typeof story>, lit: () => void) {
    sound.door(true)
    await s.wait(0.75)
    if (!who) { await s.wait(4.6); sound.click(); await s.wait(0.055); lit(); return }
    const p = who
    put(0, false); face = turn; root.visible = true; me.here = true
    p.lookAt(null)
    const there = walk(s, false)
    await s.wait(LONG / (p.pace('walk') * 0.92) - 0.7)
    p.lookAt(SWITCH)
    await there
    p.play('standB', { fade: 0.35, at: 2 })
    turn = Math.atan2(LAMP.x + 0.2 - at.x, LAMP.z - at.z)
    p.reach('R', wrist.copy(SWITCH), 1); holds = 1; bows = 0.16
    await s.wait(0.95)
    sound.click()
    await s.wait(0.055)
    lit()
    // For as long as the light takes, there is only the shadow of a hand. Then it is taken away, and that uncovers the drawing.
    await s.wait(0.5)
    p.lookAt(look, 1); bows = 0
    await s.over(1.1, (k) => { wrist.lerpVectors(SWITCH, AWAY, k) }, smooth)
    p.reach('R', null); holds = 0
    await s.wait(1.7)
    p.lookAt(null)
    await walk(s, true)
    root.visible = false; me.here = false
    sound.door(false)
  }
  return me
}
export type Guest = ReturnType<typeof guest>

/** Steady, then slower over the last `e` of the time; and the same from the other end. */
const smoothStop = (k: number, e: number) => { const v = 1 / (1 - e / 2); return k < 1 - e ? k * v : 1 - (v / (2 * e)) * (1 - k) * (1 - k) }
const smoothGo = (k: number, e: number) => 1 - smoothStop(1 - k, e)

/**
 * Has everything made that drawing them takes, while they are still under the floor: the shaders for each picture the
 * room is drawn into, and then once the lamp's shadow with them in it, so that nobody sees the light hang as it comes on.
 */
async function compile(st: Stage, what: THREE.Object3D, lamp: THREE.SpotLight) {
  const r = st.renderer as any, scene = st.scene, into = new Map<string, [any, any, any]>()
  let sample: THREE.Object3D | null = null
  scene.traverse((o) => { if (!sample && (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === 'velvet') sample = o })
  const s = sample as THREE.Object3D | null
  if (!s) return
  const old = s.onBeforeRender
  s.onBeforeRender = () => { const t = r.getRenderTarget(); if (t && !scene.overrideMaterial) into.set(t.uuid, [t, r.getMRT(), r.contextNode]) }
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  s.onBeforeRender = old
  const culled: THREE.Object3D[] = []
  what.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o) } })
  what.position.y = -4; what.updateMatrixWorld(true)
  what.visible = true
  for (const [t, mrt, context] of into.values()) {
    const was = [r.getRenderTarget(), r.getMRT(), r.contextNode]
    r.setRenderTarget(t); r.setMRT(mrt); r.contextNode = context
    what.visible = true
    const made = r.compileAsync(what, st.camera, scene)
    what.visible = false
    r.setRenderTarget(was[0]); r.setMRT(was[1]); r.contextNode = was[2]
    await made
  }
  what.visible = true
  lamp.shadow.needsUpdate = true
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
  what.visible = false
  what.position.y = 0
  for (const o of culled) o.frustumCulled = true
}
