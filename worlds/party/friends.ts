import * as THREE from 'three/webgpu'
import { lights } from 'three/tsl'
import { clamp, damp, smooth } from '@core/feel'
import { person, type ClipName, type Person } from '@core/people'
import { slash } from './air'
import type { Guest, Guests } from './guests'
import { lathe, mesh } from './geo'
import { plain } from './mats'
import { cup } from './props'
import { lay } from './wrist'

/** The two you came with. They are June and Imran, and they have been keeping an eye on the door. */
interface Look {
  near: ClipName; hello: number
  /** Turned a little away from you, radians; metres to the side; the same on a screen that is taller than wide. */
  tilt: number; aside: number; close: number
  /** Where your light comes from for them, which side of the face it is on, and how much of it. */
  lamp: [number, number, number]; side: number; bright: number
  /** Radians the head leans over. */
  lean: number
  /** How far the chin comes down to somebody shorter; and how much of a laugh there is in the smile. */
  chin: number; grin: number
  cup?: string; then?: ClipName
}
const LOOKS: Record<string, Look> = {
  june: { near: 'standD', then: 'danceC', hello: 0.35, tilt: 0.1, aside: -0.56, close: -0.29, lamp: [0.95, 1.62, 0.2], side: 1, bright: 46, lean: 0.05, chin: 0, grin: 0.5 },
  imran: { near: 'standC', hello: 1.2, tilt: 0.12, aside: -0.1, close: -0.38, lamp: [0.2, 1.78, -0.5], side: -1, bright: 74, lean: -0.1, chin: 0.18, grin: 1, cup: '#b23327' },
}

/** Two of them: one is theirs, and one was always going to be yours. */
export interface Cups {
  yours: THREE.Mesh; own: THREE.Mesh
  /** You have asked for it; you have it. */
  asked: boolean; given: boolean
  /** Where the two cups meet, and how far along that is. */
  meet: THREE.Vector3; near: number
}
export interface Friend {
  p: Person
  /** They have stopped what they were doing. */
  busy: boolean
  /** 0 has not noticed you .. 1 is all yours */
  seen: number
  cups: Cups | null
  /** Something good has just happened. */
  cheer(): void
  step(g: Guest, dt: number, you: THREE.Vector3 | null, there: THREE.Vector3 | null): void
  /** After the body has moved. */
  after(): void
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion()

/** A cup with something in it. */
function filled(tint: string) {
  const o = cup(tint), drink = mesh(lathe([[0.0343, 0.097], [0, 0.097]], 28), plain('#4a1c08', 0.06), { cast: false })
  // its paint is the paint of half the bathroom, and must not take these lamps along
  o.material = (o.material as THREE.Material).clone(); drink.material = o.material; o.add(drink)
  return o
}

function friend(p: Person, look: Look, light: ReturnType<typeof slash>): Friend {
  let since = -1, waved = false, settled = false, nod = 0, laugh = 9, smile = 0.1, brow = 0.1, grin = 0, lift = 0, lean = 0, open = 0, glad = 0
  const at = new THREE.Vector3(), left = new THREE.Vector3(), miss = new THREE.Vector3()
  const cups: Cups | null = look.cup ? { yours: filled(look.cup), own: filled('#e3ded0'), asked: false, given: false, meet: new THREE.Vector3(), near: 0 } : null
  if (cups) p.root.parent?.add(cups.yours, cups.own)
  const f: Friend = {
    p, seen: 0, cups, get busy() { return since >= 0 },
    cheer() { glad = 0; nod = 1; laugh = 9; if (!cups) p.play('laugh', { loop: false, fade: 0.4 }) },
    step(g, dt, you, there) {
      if (you && since < 0) { since = glad = 0; waved = settled = false; p.play(look.near, { fade: 0.7 }) }
      if (!you && since >= 0 && f.seen < 0.02) { since = -1; p.play(g.dancing ? g.dance : g.clip, { fade: 0.9 }) }
      if (since >= 0) { since += dt; if (since > look.hello) glad += dt }
      f.seen = damp(f.seen, you ? 1 : 0, 2.6, dt)
      const k = smooth(f.seen, 0, 1), r = p.root, tall = smooth(innerHeight / innerWidth, 1, 1.5), t = since - look.hello
      r.position.z = g.z
      if (you) {
        // turned to you, a little less than all the way: people stand at an angle
        const to = Math.atan2(you.x - r.position.x, you.z - r.position.z) + look.tilt
        r.rotation.y += Math.atan2(Math.sin(to - r.rotation.y), Math.cos(to - r.rotation.y)) * k * 0.92
        r.position.x += (look.aside + (look.close - look.aside) * tall) * k; r.position.z -= 0.12 * tall * k
      }
      p.lookAt(you ?? there, you ? 0.95 : 0.8)

      // Through the door they are only looking who it is. The smile is for you, and as it comes the door swings off their face
      const calm = smooth(glad, 7, 13)
      smile = damp(smile, since < 0 ? (there ? 0.35 : 0.1) : t < 0 ? 0.35 : 1 - 0.4 * calm, 6, dt)
      brow = damp(brow, since < 0 ? 0 : 0.5 * smooth(t, -0.3, 0) * (1 - smooth(t, 0.8, 1.7)), 9, dt)
      grin = damp(grin, t > 0 && since > 0 ? look.grin * (1 - 0.7 * calm) : 0, 6, dt)
      open = damp(open, since > 0 && t > -0.7 ? 1 : 0, 2.6, dt)
      p.face({ smile, browUp: brow, jawOpen: 0.16 * grin, upperLipUp: 0.34 * grin })
      lean = damp(lean, look.lean * (0.4 + 0.6 * k), 2, dt)

      if (t > 0.15 && !waved) { waved = true; if (!cups) p.play('wave', { loop: false, fade: 0.3 }); else nod = 1 }
      if (t > 4.5 && !settled) { settled = true; if (look.then) p.play(look.then, { fade: 1.4 }) }
      nod = Math.max(0, nod - dt / 0.9); p.pose('headDown', look.chin * k + (nod > 0 ? 0.42 * Math.max(0, Math.sin((1 - nod) * Math.PI * 4)) : 0))
      if (since > 14) { laugh -= dt; if (laugh < 0) { laugh = 15 + Math.random() * 14; if (cups) nod = 1; else p.play('laugh', { loop: false, fade: 0.5 }) } }

      if (you) a.copy(you).sub(r.position).setY(0).normalize(); else a.set(Math.sin(r.rotation.y), 0, Math.cos(r.rotation.y))
      b.set(-a.z, 0, a.x)
      if (cups) {
        // one at the chest and the other held out, until you take it. Arms get tired: down for a while, and out again
        const up = !!you && !cups.given && t > 0.1 && (cups.asked || t % 15 < 8), go = 0.025 * Math.max(0, Math.sin((t % 15 - 4) * 5)) * (t % 15 > 4 && t % 15 < 5.3 ? 1 : 0)
        lift = damp(lift, up ? 1 : 0, 4, dt)
        at.copy(r.position).addScaledVector(a, 0.29 + 0.31 * lift).addScaledVector(b, 0.1); at.y = 1.2 + 0.1 * lift + go
        p.reach('R', cups.given ? null : at)
        const w = cups.near
        left.copy(r.position).addScaledVector(a, 0.27).addScaledVector(b, -0.13); left.y = 1.17
        if (w > 0.4) miss.addScaledVector(c.setFromMatrixPosition(cups.own.matrixWorld).sub(cups.meet), -Math.min(1, 7 * dt))
        else miss.multiplyScalar(Math.exp(-6 * dt))
        if (w > 0) left.lerp(c.copy(cups.meet).addScaledVector(a, -0.12), w)
        p.reach('L', left.add(miss))
      } else {
        // an open hand beside the shoulder
        const up = !!you && t > 0.1 && t < 2.1
        lift = damp(lift, up ? 1 : 0, 6, dt)
        if (lift > 0.02) { at.copy(r.position).addScaledVector(a, 0.24 + 0.08 * tall).addScaledVector(b, 0.25 - 0.09 * tall + 0.05 * Math.sin(t * 11)); at.y = 1.5; p.reach('R', at, lift) } else p.reach('R', null)
      }
    },
    after() {
      p.root.updateWorldMatrix(true, true)
      const head = p.bone('head')
      if (lean) {
        a.set(Math.sin(p.root.rotation.y), 0, Math.cos(p.root.rotation.y)); head.parent!.getWorldQuaternion(q0)
        q1.setFromAxisAngle(a.applyQuaternion(q0.clone().invert()), -lean); head.quaternion.premultiply(q1); head.updateWorldMatrix(false, true)
      }
      light.edge(a.setFromMatrixPosition(head.matrixWorld), look.side, open)
      if (cups) {
        // thumbs up and wrists straight, or it ends up on the floor
        const ahead = () => { a.set(Math.sin(p.root.rotation.y), 0, Math.cos(p.root.rotation.y)); b.set(-a.z, 0, a.x) }
        ahead()
        if (!cups.given) { lay(p, 'R', c.copy(a).addScaledVector(b, -0.25).setY(0.12), d.copy(b).negate(), 0.85); p.bone('handR').updateMatrixWorld(true); grip(p, cups.yours, 'R'); ahead() }
        lay(p, 'L', c.copy(a).addScaledVector(b, 0.55).setY(0.1), b, 0.85); p.bone('handL').updateMatrixWorld(true); grip(p, cups.own, 'L'); cups.own.updateMatrixWorld()
      }
    },
  }
  return f
}
/** A cup stands in the fingers: its middle is between the thumb and the middle finger, and up is from the little finger to the first. */
function grip(p: Person, o: THREE.Object3D, s: 'L' | 'R') {
  const at = (n: 'thumb3' | 'middle2' | 'index1' | 'little1' | 'hand' | 'middle1', v: THREE.Vector3) => v.setFromMatrixPosition(p.bone(`${n}${s}`).matrixWorld)
  at('thumb3', a); at('middle2', b); o.position.addVectors(a, b).multiplyScalar(0.5)
  at('index1', a); at('little1', b); a.sub(b).normalize()
  at('hand', b); at('middle1', c); c.sub(b).addScaledVector(a, -c.dot(a)).normalize(); b.crossVectors(a, c)
  o.quaternion.setFromRotationMatrix(m.makeBasis(c, a, b)); o.position.addScaledVector(a, -0.065)
}

/**
 * They are in the crowd from the start as shapes like everybody else. The real ones, with faces that move and eyes that
 * find you, arrive while the title is up and change places with the shapes the first time the door is shut.
 */
export async function friends(crew: Guests, party: THREE.Light[], dusk: any) {
  const root = new THREE.Group(); root.name = 'friends'
  // The door frame cuts your light in two across a face. The point of it in an eye is on both sides of that.
  const spark = new THREE.PointLight('#ffc794', 0, 6, 2); spark.position.set(0.5, 1.72, -1.5); spark.updateMatrixWorld()
  const two = await Promise.all(crew.list.filter((g) => LOOKS[g.who]).map(async (g) => {
    const look = LOOKS[g.who], p = await person(g.who, { seed: g.who === 'june' ? 5 : 8 })
    // what falls out of the bathroom door onto a face. It is on their own short list and nowhere else: a new light in the scene would have everything compiled again
    const lamp = slash(look.lamp, look.cup ? 0.09 : 0.12); lamp.gap.z = 0.2 * look.side
    root.add(p.root)
    const f = friend(p, look, lamp), by: any = lights([...party, lamp.light]), eyes: any = lights([spark])
    root.traverse((o) => { const q = o as THREE.Mesh; if (!q.isMesh || q.userData.by) return; q.userData.by = by; q.castShadow = q.name !== `${p.id}:eyes` && q.name !== `${p.id}:lashes`; q.receiveShadow = false; const s = q.material as THREE.MeshStandardNodeMaterial; s.lightsNode = q === p.parts.eyes ? eyes : by; s.envNode = dusk })
    return { g, p, f, lamp, bright: look.bright }
  }))
  let here = false
  const warm = new THREE.Color('#ffbd86')
  return {
    root, two, spark,
    get here() { return here },
    arrive() {
      if (here) return
      here = true
      for (const { g, p, f } of two) { g.p.root.removeFromParent(); p.root.position.copy(g.p.root.position); p.root.rotation.y = g.ry; if (LOOKS[g.who].cup) g.clip = g.dance = LOOKS[g.who].near /* nobody dances with a full cup */; p.play(g.dancing ? g.dance : g.clip, { fade: 0 }); g.p = p; g.friend = f }
    },
    light(k: number) { for (const x of two) x.lamp.glow.copy(warm).multiplyScalar(x.bright * k); spark.intensity = 7 * k },
  }
}
export type Friends = Awaited<ReturnType<typeof friends>>
