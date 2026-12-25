import * as THREE from 'three/webgpu'
import { people, person, type ClipName, type Person, type PersonId } from '@core/people'
import { damp, random, smooth } from '@core/feel'
import type { Friend } from './friends'
import type { Hands } from './hands'
import { mix, smoothstep, texture, uniform, uv, vec3, type N } from './mats'
import { lay, tip } from './wrist'

export interface Guest { /** Somebody who knows you. */ friend?: Friend; who: PersonId; p: Person; x: number; z: number; ry: number; clip: ClipName; role: 'dance' | 'talk' | 'lean' | 'sit'; keen: number; phase: number; dance: ClipName; dancing: boolean; bob: number; turn: number; /** 0 where they were .. 1 out of your way */ aside: number; off?: [number, number]; back?: number }

/**
 * Who is where. Most of them are only ever a shape against the light, so the light set is enough. They stand close, the way
 * people do near a speaker, and leave a way through the middle. `off` is where somebody steps to when you want to pass.
 */
const CAST: { like: string[]; x: number; z: number; ry: number; role: Guest['role']; clip: ClipName; dance: ClipName; keen: number; off?: [number, number]; back?: number }[] = [
  { like: ['june', 'dev'], x: 0.56, z: -3.5, ry: 0.5, role: 'dance', clip: 'dance', dance: 'dance', keen: 0.2 },
  { like: ['imran', 'ravi'], x: 1.28, z: -3.75, ry: -0.75, role: 'dance', clip: 'danceB', dance: 'danceB', keen: 0.3 },
  { like: ['tara', 'amma'], x: -0.62, z: -4.35, ry: 2.5, role: 'dance', clip: 'danceC', dance: 'danceC', keen: 0.1 },
  { like: ['kofi', 'dev'], x: 0.98, z: -5.3, ry: -1.9, role: 'dance', clip: 'danceD', dance: 'danceD', keen: 0.4 },
  { like: ['asha', 'amma'], x: 0.52, z: -5.0, ry: 2.9, role: 'dance', clip: 'danceB', dance: 'danceB', keen: 0.5 },
  { like: ['kabir', 'dev'], x: -1.0, z: -5.0, ry: 1.3, role: 'dance', clip: 'talkRelaxed', dance: 'dance', keen: 0.7 },
  { like: ['rohan', 'ravi'], x: 2.02, z: -4.42, ry: -2.5, role: 'talk', clip: 'talk', dance: 'danceB', keen: 0.8 },
  { like: ['kavya', 'amma'], x: 1.66, z: -4.85, ry: 0.55, role: 'talk', clip: 'laugh', dance: 'laugh', keen: 2, back: 0.75 },
  { like: ['ken', 'ravi'], x: 0.98, z: -6.5, ry: 0.15, role: 'lean', clip: 'phone', dance: 'danceD', keen: 0.9 },
  { like: ['nila', 'amma'], x: 0.04, z: -2.62, ry: 2.75, role: 'talk', clip: 'talkRelaxedB', dance: 'dance', keen: 0.85, off: [-0.62, -2.45] },
  { like: ['arjun', 'dev'], x: 1.12, z: -2.2, ry: 3.6, role: 'talk', clip: 'listen', dance: 'danceB', keen: 0.9, off: [1.72, -2.35] },
]

/** The same shape without the makings of a smile or a blink: a face that can move is its own program to compile, and there are eleven. */
function still(from: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry(); g.index = from.index; g.boundingSphere = from.boundingSphere; g.boundingBox = from.boundingBox
  for (const k of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(k, from.attributes[k])
  return g
}
/**
 * Two materials for everybody: one for skin and clothes, one for hair. Each person carries their own photographs and hands
 * them over as they are drawn. Behind a door, in smoke, by coloured light, nobody can tell; and eleven people cost what one did.
 */
const BROWN: N = vec3(0.5, 0.42, 0.36)
function wardrobe(name: string) {
  const none = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); none.colorSpace = THREE.SRGBColorSpace; none.minFilter = THREE.LinearMipmapLinearFilter; none.magFilter = THREE.LinearFilter; none.needsUpdate = true
  const photo = () => texture(none, uv()).onObjectUpdate(({ object }: any) => object.userData.photo ?? none)
  const skin = new THREE.MeshStandardNodeMaterial({ name, roughness: 0.72 }), hair = new THREE.MeshStandardNodeMaterial({ name: name + ' hair', roughness: 0.6, side: THREE.DoubleSide, alphaTest: 0.45 })
  const c: N = photo().rgb
  // your own jumper is the blue one on your arms, and your neck is as brown as your hands
  skin.colorNode = name === 'you' ? c.mul(mix(vec3(1), BROWN, smoothstep(0.12, 0.3, c.r))).add(vec3(0.02, 0.034, 0.058).mul(smoothstep(0.1, 0.03, c.r)).mul((uniform(0) as N).onObjectUpdate(({ object }: any) => (object.userData.body ? 1 : 0)))) : c; hair.colorNode = photo()
  return (p: Person, face = false) => {
    for (const [part, m] of Object.entries(p.parts) as [string, THREE.SkinnedMesh | undefined][]) {
      if (!m) continue
      if (face && part !== 'body') { if (part === 'head') { const q = m.material as THREE.NodeMaterial; q.colorNode = (q.colorNode as N).mul(BROWN) } continue }
      if (part === 'lashes' || part === 'glasses') { m.removeFromParent(); continue }
      let first: THREE.Texture | null = null
      ;(m.material as THREE.MeshPhysicalNodeMaterial).colorNode?.traverse((n: any) => { if (!first && n.isTextureNode) first = n.value })
      m.userData.photo = first; m.userData.body = part === 'body'; m.material = part === 'hair' ? hair : skin
      m.geometry = still(m.geometry)
    }
  }
}

export async function guests(limit = CAST.length) {
  const root = new THREE.Group(), list: Guest[] = [], r = random('guests'), wear = wardrobe('guest')
  const here = (id: string) => id in people
  await Promise.all(CAST.slice(0, limit).map(async (c, i) => {
    const who = (c.like.find(here) ?? Object.keys(people)[i % Object.keys(people).length]) as PersonId
    try {
      const p = await person(who, { light: true, seed: i + 3 }); wear(p)
      p.root.position.set(c.x, 0, c.z); p.root.rotation.y = c.ry
      p.play(c.clip, { fade: 0, at: r() * 3, speed: 0.92 + r() * 0.16 })
      p.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = !c.off; m.receiveShadow = false } })
      if (c.back) p.pose('lookUp', c.back)
      root.add(p.root)
      list.push({ who, p, ...c, phase: r() * 0.12 - 0.06, dancing: c.role === 'dance', bob: 0, turn: 0, aside: 0 })
    } catch (e) { console.warn('[party] a guest could not come: ' + String(e)) }
  }))
  let pushed = 0
  return {
    root, list,
    /** `beat` from the one clock; `mood` 0 chatting .. 1 everyone is up. `you` is where to look when someone comes out, `there` when the door only stands open. */
    update(dt: number, beat: number, energy: number, mood: number, you: THREE.Vector3 | null, there: THREE.Vector3 | null) {
      pushed = damp(pushed, mood, 0.8, dt)
      for (const g of list) {
        const wants = g.role === 'dance' || pushed > g.keen
        if (wants !== g.dancing && !g.friend?.busy) { g.dancing = wants; g.p.play(wants ? g.dance : g.clip, { fade: 0.9, at: r() * 2 }) }
        g.bob = damp(g.bob, g.friend?.busy ? 0.6 : g.dancing ? 1 : 0.28, 2, dt)
        // knees go on the beat, heads a moment after
        const b = (beat + g.phase) % 1, dip = Math.pow(1 - b, 2.2) * 0.7 + smooth(b, 0.7, 1) * 0.3
        g.p.root.position.y = -0.04 * dip * g.bob * (0.5 + energy * 0.6)
        g.p.root.position.x = g.x + Math.sin((beat + g.phase) * Math.PI * 0.5) * 0.045 * g.bob * (g.dancing ? 1 : 0.25)
        g.p.root.rotation.y = g.ry + Math.sin((beat + g.phase * 9) * Math.PI * 0.125) * 0.22 * (g.dancing ? 1 : 0.15)
        if (g.off) { g.aside = damp(g.aside, you ? 1 : 0, 1.9, dt); const k = smooth(g.aside, 0, 1); g.p.root.position.x += (g.off[0] - g.x) * k; g.p.root.position.z = g.z + (g.off[1] - g.z) * k }
        if (g.friend) g.friend.step(g, dt, you, there)
        else if (you && !g.off) { const d = Math.hypot(you.x - g.x, you.z - g.z); g.p.lookAt(d < 1.9 && Math.sin(beat * 0.17 + g.phase * 60) > -0.2 ? you : null, 0.8) } else g.p.lookAt(null)
        g.p.update(dt); g.friend?.after()
      }
    },
  }
}
export type Guests = Awaited<ReturnType<typeof guests>>

/** Whoever you are, and nobody in the crowd is: people who share a face share its light too. Only ever seen in the fogged glass and the wet floor. */
export async function self() {
  const root = new THREE.Group()
  const who = (['meera', 'nila', 'rohan'].find((x) => x in people) ?? Object.keys(people)[0]) as PersonId
  const wear = wardrobe('you')
  const dress = (p: Person, face: boolean) => { wear(p, face); p.play('breathe', { fade: 0 }); p.root.traverse((o) => { o.layers.set(1); const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false } }); return p }
  let p = dress(await person(who, { light: true, seed: 1 }), false)
  root.add(p.root)
  let sitting = false, pleased = 0, relief = -1, found = 0, eased = 0, startled = 0
  const face = new THREE.Vector3(), at = { L: new THREE.Vector3(), R: new THREE.Vector3() }, w = { L: 0, R: 0 }, lack = new THREE.Vector3(), v = new THREE.Vector3(), along = new THREE.Vector3(), palm = new THREE.Vector3()
  return {
    root, get p() { return p },
    /** Seconds since you first saw your own face tonight, or -1. */
    get relief() { return relief },
    /** The one with lashes, whose eyes find themselves in the glass and shut now and then. Comes later, and changes places behind the fog. */
    real: async () => dress(await person(who, { seed: 1 }), true),
    become(q: Person) { q.root.position.copy(p.root.position); q.root.rotation.copy(p.root.rotation); p.root.removeFromParent(); root.add(q.root); p = q; if (sitting) p.play('sitRelaxed', { fade: 0 }) },
    /** `clear` 0..1 is how much of the face the glass shows. `hush` 1 while somebody is at the door, which is at `door`. */
    update(dt: number, cam: THREE.Camera, sit: boolean, clear: number, hands: Hands, hush: number, door: THREE.Vector3) {
      if (sit !== sitting) { sitting = sit; p.play(sit ? 'sitRelaxed' : 'breathe', { fade: 0.6 }) }
      const e = cam.matrixWorld.elements
      const fx = -e[8], fz = -e[10], len = Math.hypot(fx, fz) || 1, turn = Math.atan2(fx, fz) - p.root.rotation.y
      // the short way round: straight at the glass is where a full circle starts and ends
      p.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-5 * dt))
      p.root.position.set(e[12] - (fx / len) * 0.09, sit ? 0 : Math.min(0, e[13] - people[who].eyes - 0.02), e[14] - (fz / len) * 0.09)

      // what your hands do, theirs do; and if it is far, they lean the way you do
      lack.set(0, 0, 0)
      for (const s of ['L', 'R'] as const) {
        const a = s === 'R' ? hands.right : hands.left, on = a.up ? smooth(a.near, 0, 0.8) : 0
        w[s] = damp(w[s], on, 12, dt); if (a.up) at[s].copy(a.hand.root.position)
        p.reach(s, w[s] > 0.01 ? at[s] : null, w[s])
        if (w[s] > 0.01) { v.copy(at[s]).sub(p.root.position); v.y -= people[who].eyes - 0.24; const far = v.length(); lack.addScaledVector(v.setY(0), (Math.min(0.22, Math.max(0, far - 0.5)) / far) * w[s] * (w.L > 0.1 && w.R > 0.1 ? 0.5 : 1)) }
      }
      p.root.position.add(lack)

      // They have had their shoulders up round their ears since the door fell shut. Then you find each other in the glass:
      // one breath in, and all of it out again. Not before the hand that was in the way is gone
      if (relief >= 0) relief += dt; else if (clear > 0.86) { found += dt; if (w.R < 0.3 && found > 0.3 || found > 4) relief = 0 } else found = 0
      startled = damp(startled, hush, hush ? 9 : 1.6, dt)
      eased = relief < 0 ? 0 : relief < 0.9 ? -0.5 * smooth(relief, 0, 0.9) : -0.5 + 1.5 * smooth(relief, 0.95, 2.7)
      pleased = damp(pleased, relief > 1.4 && clear > 0.55 ? 1 : relief > 1.4 ? 0.4 : 0, 1.6, dt)
      // knuckles on the door: the eyes go there first
      if (startled > 0.25) face.copy(door); else face.set(e[12] - e[8] * 2, e[13] - e[9] * 2, e[14] - e[10] * 2)
      p.lookAt(face, 1)
      p.face({ smile: 0.62 * pleased * (1 - startled), lidsDown: 0.4 * smooth(relief, 1.2, 1.9) * (1 - smooth(relief, 2.4, 3.1)), browUp: 0.35 * startled, wide: 0.4 * startled })
      p.update(dt)
      p.root.updateMatrixWorld(true)
      const lift = (0.1 * (1 - eased) - 0.05 * Math.max(0, eased) + 0.06 * startled) * (sit ? 0.5 : 1), ry = p.root.rotation.y
      face.set(Math.sin(ry), 0, Math.cos(ry)); tip(p.bone('shoulderL'), face, lift); tip(p.bone('shoulderR'), face, -lift)
      for (const s of ['L', 'R'] as const) if (w[s] > 0.02) { const q = (s === 'R' ? hands.right : hands.left).hand.root.matrixWorld.elements; p.bone(`shoulder${s}`).updateMatrixWorld(true); lay(p, s, along.set(-q[8], -q[9], -q[10]), palm.set(-q[4], -q[5], -q[6]), w[s]) }
    },
  }
}
