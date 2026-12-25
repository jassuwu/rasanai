import * as THREE from 'three/webgpu'
import { clamp, damp, drift, lerp, random, smooth } from '@core/feel'
import type { Person, PersonId } from '@core/people'
import { CUTTING, type FullGlass } from './glass.ts'
import type { Shawl } from './shawl.ts'
import type { Steam } from './steam.ts'

const ML = 1e-6
/** From the wrist to the middle of a glass held in the fingers. */
const HAND = 0.088
/** How each of them stood when his shawl was hung on him: hips, and the shoulders. The right one goes up with its arm. */
const HIPS = new THREE.Vector3(0.023, 0.898, -0.01), LEFT = new THREE.Vector3(0.229, 1.437, -0.027), RIGHT = new THREE.Vector3(-0.195, 1.451, -0.027), RAISED = new THREE.Vector3(-0.192, 1.469, -0.056)

/** What he does with the first sip. They take turns from round to round. */
type Part = 'smile' | 'nod' | 'savour' | ''
const PARTS: Part[] = ['smile', 'nod', 'savour']
/** Who begins: the man in the middle, then the one on the left. */
const TURN = [1, 0, 2]
/** Seconds a glass is held out to you before it goes to the lips. */
const HAIL = 1.25
const NOD = 1.6
/** Further aside than this and his chest would turn with his head, out from under the wool. */
const ASIDE = 0.93

export interface Man { id: PersonId; p: Person; shawl: Shawl; seed: number; clip: any }

/** The men in the street: cold, in no hurry, and glad of whatever you put in front of them. */
export function company(list: Man[], mist: Steam, bus: THREE.Vector3) {
  const rnd = random('company')
  const you = new THREE.Vector3(0.02, 1.45, 0.5), rope = new THREE.Vector3(0, 1.62, 0)
  const hung = new THREE.Vector3(), up = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion()
  const Y = new THREE.Vector3(0, 1, 0)
  const men = list.map((m, i) => ({
    ...m, i, glass: null as FullGlass | null, open: 0, coming: 0, out: 0, sip: 0, next: 0, sips: 0, pleased: 0, glad: 0, hail: 0, part: '' as Part, nod: 0, savour: 0, gape: 0,
    face: { blinkL: 0, blinkR: 0, jawOpen: 0, browUp: 0 },
    was: m.p.root.position.clone(), walk: 0,
    left: new THREE.Vector3(), right: new THREE.Vector3(), mouth: new THREE.Vector3(), dir: new THREE.Vector3(0.4, 0.6, 0.6).normalize(), at: new THREE.Vector3(),
    look: new THREE.Vector3(), eyes: new THREE.Vector3(), aim: null as THREE.Vector3 | null, turn: rnd.range(2, 5), glance: 0, wait: 0, shift: rnd.range(5, 12) + i * 4, breath: rnd() * 4,
    trail: new THREE.Vector3(), before: m.p.root.position.clone(),
    // a fist round the two edges of the wool; the shared body only makes one for poses of its own
    fist: Object.entries((m.p as any).rig.curl('L', [0.5, 0.62, 0.68, 0.72, 0.74]) as Record<string, THREE.Quaternion>).map(([k, q]) => ({ bone: m.p.bone(k as any), q })),
    puff: mist.column({ x: 0, y: 0, z: 0, height: 0.16, width: 0.09, density: 0, speed: 0.55 }),
  }))
  type M = (typeof men)[number]
  let wasHigh = false, wasStill = false, glances = 0, rounds = 0

  const local = (m: M, x: number, y: number, z: number, out: THREE.Vector3) => m.p.root.localToWorld(out.set(x, y, z))
  /** The same, but it turns with his chest as the wool does. */
  const worn = (m: M, x: number, y: number, z: number, out: THREE.Vector3) => m.shawl.root.localToWorld(out.set(x, y, z))
  function ahead(m: M) {
    const e = m.p.root.worldToLocal(m.eyes.copy(m.look)), far = Math.hypot(e.x, e.z), yaw = Math.atan2(e.x, e.z)
    if (Math.abs(yaw) > ASIDE) { e.x = Math.sin(ASIDE) * Math.sign(yaw) * far; e.z = Math.cos(ASIDE) * far }
    return m.p.root.localToWorld(e)
  }
  function lookSomewhere(m: M) {
    m.turn = rnd.range(3.2, 8)
    const r = rnd()
    m.aim = r < 0.28 ? you : r < 0.45 ? bus : r < 0.62 && men.length > 1 ? men[(m.i + 1) % men.length].mouth : r < 0.75 && m.glass ? m.glass.root.position : null
  }
  return {
    men,
    get holding() { return men.reduce((n, m) => n + (m.glass ? 1 : 0), 0) },
    /** Whoever is smiling at you now: where his face is. Not before the other one has nodded, you would miss it. */
    glad() { let who: M | null = null; for (const m of men) if (m.nod > 0) return null; else if (m.glad > 0 && m.glad > (who?.glad ?? 0)) who = m; return who && who.mouth },
    /** It has reached his chest: from here on it is in his own hand. False if he has one already and passes it back. */
    give(m: M, g: FullGlass) {
      if (m.glass) return false
      m.glass = g
      m.out = m.open = 1
      m.sips = 0
      // he waits for the others, but not for ever
      m.next = 6 + m.i * 1.4
      m.part = ''
      m.p.play('drink', { fade: 0.5, at: m.seed })
      // hardly anything in it: he looks at the glass, then at you
      const thin = g.volume < 16 * ML
      m.aim = g.root.position
      m.turn = thin ? 1.5 : 0.9
      m.glance = 0
      m.pleased = thin ? -1 : clamp((g.volume / ML - 16) / 30)
      return true
    },
    /** All of them have theirs: up it goes, a sip, and then one of them smiles at you and another only nods. */
    toast() {
      let k = 0
      for (let i = 0; i < men.length; i++) {
        const m = men[TURN[(i + rounds) % TURN.length] % men.length]
        if (!m.glass || m.sips) continue
        m.part = m.pleased > 0.25 ? PARTS[k++ % PARTS.length] : ''
        m.hail = HAIL + i * 0.12
        m.next = 0.95 + i * 0.16
        m.aim = you; m.turn = 1.5; m.glance = 0
      }
      rounds++
    },
    /** An arm is out: the wool lets it through. */
    expect(m: M, k: number) { m.coming = k },
    take(g: FullGlass) { for (const m of men) if (m.glass === g) { m.glass = null; m.coming = m.glad = m.hail = m.nod = m.savour = 0; m.p.play(m.clip, { fade: 0.7, at: m.seed }); m.p.face({ smile: 0 }) } },
    step(dt: number, t: number, stretch: number, beat: number) {
      // they look up while it is still going up: a head needs a second to turn
      const high = stretch > 0.45
      const rose = high && !wasHigh, still = beat > 0 && !wasStill
      wasHigh = high; wasStill = beat > 0
      if (rose) glances++
      for (const m of men) {
        const { p } = m, root = p.root
        // a body that is going somewhere dips a little on every step
        m.was.y = root.position.y
        const gone = m.was.distanceTo(root.position)
        m.was.copy(root.position)
        m.walk += gone * 8.5
        root.position.y = -Math.abs(Math.sin(m.walk)) * 0.018 * Math.min(1, gone / Math.max(dt, 1e-3) / 0.5)
        root.updateMatrixWorld()
        p.bone('head').getWorldPosition(m.mouth)
        v.set(0, 0, 1).applyQuaternion(root.quaternion)
        m.mouth.addScaledVector(v, 0.105); m.mouth.y += 0.028

        // --- the left hand holds the wool shut, and goes where the wool goes; the right one keeps warm under it
        m.shawl.root.updateMatrixWorld()
        p.reach('L', m.shawl.root.localToWorld(m.left.set(0.078, p.height * 0.718, 0.212)), 1)
        m.out = damp(m.out, m.glass ? 1 : 0, 5, dt)
        m.open = damp(m.open, m.glass ? 1 : m.coming, 5, dt)
        let k = 0, shut = 0, lifted = 0
        if (m.glass) {
          m.next -= dt
          if (m.next <= 0 && m.sip <= 0 && m.glass.volume > 2 * ML) { m.sip = 1; m.next = rnd.range(6, 9); m.sips++ }
          if (m.sip > 0) {
            m.sip -= dt / 2.7
            k = smooth(1 - m.sip, 0, 0.3) * smooth(m.sip, 0, 0.32)
            if (k > 0.9) { m.glass.volume = Math.max(1.5 * ML, m.glass.volume - dt * 6 * ML); m.glass.froth = Math.max(ML, m.glass.froth - dt * ML) }
            if (m.part && m.sips === 1 && m.sip > 0.06 && m.sip < 0.68) shut = 1
            if (m.sip <= 0) {
              m.breath = 0
              const first = m.sips === 1
              if (m.part === 'smile' ? first : m.part && m.sips === 2) {
                m.aim = you; m.turn = m.glad = first ? 4 : 3.4; p.face({ smile: first ? 0.6 : 0.5 })
              } else if (first && m.part === 'nod') { m.aim = you; m.turn = 2.6; m.nod = NOD; p.face({ smile: 0.2 }) }
              else if (first && m.part) { m.savour = 1.5; m.aim = m.glass.root.position; m.turn = 2.4; p.face({ smile: 0.3 }) }
            }
          }
        }
        if (m.savour > 0) { m.savour -= dt; shut = 1 }
        // it goes the way it came, and a little of it stays
        if (m.glad > 0 && (m.glad -= dt) <= 0) p.face({ smile: 0.2 })
        // where the glass should be: warm against the chest, or at the lips
        const h = p.height
        worn(m, -0.062 + drift(t * 0.3, m.seed + 5) * 0.008, h * 0.722 + drift(t * 0.4, m.seed) * 0.006, 0.285, m.at)
        if (m.hail > 0) {
          m.hail -= dt
          lifted = smooth(m.hail, 0, 0.4) * (1 - smooth(m.hail, HAIL - 0.5, HAIL))
          m.at.lerp(worn(m, -0.035, h * 0.785, 0.36, w), lifted)
        }
        w.copy(m.mouth).addScaledVector(v, 0.055); w.y -= 0.075
        m.at.lerp(w, k)
        m.right.copy(m.at).addScaledVector(m.dir, -HAND)
        w.copy(worn(m, -0.1, h * 0.61, 0.1 - 0.09 * m.open, w)); m.right.lerpVectors(w, m.right, smooth(m.out))
        p.reach('R', m.right, 1)

        // --- where he looks
        m.turn -= dt
        if (!m.glass && m.glance <= 0 && (still || (rose && (glances < 5 || rnd() < 0.45)))) { m.wait = 0.05 + ((m.i + glances) % 3) * 0.1; m.glance = 2.4 + rnd() }
        // the tea hangs there a metre long, and one of them forgets his mouth
        if (still && !m.glass) m.gape = 2
        if (m.wait > 0) m.wait -= dt
        else if (m.glance > 0) { m.glance -= dt; m.aim = rope; m.turn = Math.max(m.turn, 0.3) }
        if (m.turn <= 0) { if (m.pleased < 0 && m.aim !== you && m.glass) { m.aim = you; m.turn = 2.2; m.pleased = 0 } else lookSomewhere(m) }
        // bent over a glass his eyes would be up long before his head, and all white
        if (m.aim) { if (m.look.lengthSq() < 1e-6) m.look.copy(m.aim); m.look.lerp(m.aim, 1 - Math.exp(-dt * (m.glass && m.aim.y > m.look.y + 0.03 ? 2.2 : 7))) }
        p.lookAt(m.aim ? ahead(m) : null, k > 0.2 ? 0.25 : 0.85)

        // --- and stands
        m.shift -= dt
        if (m.shift <= 0 && !m.glass) { m.shift = rnd.range(17, 34); p.play('shiftWeight', { loop: false, fade: 0.9 }) }
        // empty-handed, his right arm is under the wool or out across the counter in takers.ts: never here as well
        p.bone('armR').scale.setScalar(m.glass ? 1 : 0.3)
        if (m.gape > 0) m.gape -= dt
        const f = m.face, awe = m.gape > 0 ? 1 : 0, lids = damp(f.blinkL, shut * 0.9, shut ? 8 : 5, dt), brow = damp(f.browUp, Math.max(awe * 0.5, shut * 0.28), 5, dt), jaw = damp(f.jawOpen, m.i === 1 ? awe * 0.34 : 0, 4, dt)
        if (Math.abs(lids - f.blinkL) + Math.abs(brow - f.browUp) + Math.abs(jaw - f.jawOpen) > 1e-4) { f.blinkL = f.blinkR = lids; f.browUp = brow; f.jawOpen = jaw; p.face(f) }
        p.update(dt)
        if (m.nod > 0) {
          m.nod -= dt
          const s = NOD - m.nod, tip = 0.3 * Math.sin(Math.PI * clamp((s - 0.4) / 0.55)) ** 2 + 0.13 * Math.sin(Math.PI * clamp((s - 0.98) / 0.45)) ** 2
          const skull = p.bone('head')
          u.set(1, 0, 0).applyQuaternion(root.quaternion).applyQuaternion(skull.parent!.getWorldQuaternion(q).invert())
          skull.quaternion.premultiply(q.setFromAxisAngle(u, tip))
        }
        // the wool hangs on him: where his hips and shoulders go, it goes
        root.worldToLocal(p.bone('hips').getWorldPosition(w))
        root.worldToLocal(p.bone('armL').getWorldPosition(v)); root.worldToLocal(p.bone('armR').getWorldPosition(u))
        const wool = m.shawl.root
        hung.copy(RIGHT).lerp(RAISED, m.out)
        q.setFromAxisAngle(Y, Math.atan2(LEFT.z - hung.z, LEFT.x - hung.x) - Math.atan2(v.z - u.z, v.x - u.x))
        v.add(u).multiplyScalar(0.5); hung.add(LEFT).multiplyScalar(0.5)
        wool.quaternion.setFromUnitVectors(up.subVectors(hung, HIPS).normalize(), u.subVectors(v, w).normalize()).multiply(q)
        wool.position.copy(v).sub(hung.applyQuaternion(wool.quaternion))
        // on its way to the lips the elbow swings out as well, for a moment
        m.shawl.set(smooth(m.open), k, Math.max(lifted, 3 * k * (1 - k)))
        // and the loose part of it comes after him
        m.trail.x = damp(m.trail.x, clamp((m.before.x - root.position.x) / Math.max(dt, 1e-3), -1, 1) * 0.07, 3, dt)
        m.trail.z = damp(m.trail.z, clamp((m.before.z - root.position.z) / Math.max(dt, 1e-3), -1, 1) * 0.07, 3, dt)
        m.before.copy(root.position)
        const co = Math.cos(root.rotation.y), si = Math.sin(root.rotation.y)
        m.shawl.stir(t + m.seed, m.trail.x * co - m.trail.z * si, m.trail.x * si + m.trail.z * co)
        for (const b of m.fist) b.bone.quaternion.copy(b.q)

        // --- the glass sits in the fingers wherever the arm really went
        if (m.glass) {
          p.bone('handR').getWorldPosition(w)
          p.bone('forearmR').getWorldPosition(v)
          m.dir.lerp(v.subVectors(w, v).normalize(), 1 - Math.exp(-dt * 10)).normalize()
          const g = m.glass.root
          e.set(-k * Math.min(0.62, Math.max(0.1, m.glass.brim() - 0.07)), 0, 0)
          g.quaternion.setFromAxisAngle(Y, root.rotation.y).multiply(q.setFromEuler(e))
          g.position.copy(w).addScaledVector(m.dir, HAND)
          v.set(0, CUTTING.height * 0.5, 0).applyQuaternion(g.quaternion)
          g.position.sub(v)
        }

        // --- breath you can see
        m.breath += dt
        const cycle = 4.1 + m.i * 0.37
        // not in front of a smile
        if (m.glad > 0) m.breath = cycle * 0.62
        const b = (m.breath % cycle) / cycle, warm = m.glass ? 1.35 : 1
        v.set(0, 0, 1).applyQuaternion(root.quaternion)
        m.puff.move(m.mouth.x + v.x * 0.03, m.mouth.y - 0.03, m.mouth.z + v.z * 0.03)
        m.puff.blow(v.x * 1.5, v.z * 1.5)
        m.puff.set(k > 0.1 ? 0 : 0.34 * warm * smooth(b, 0, 0.1) * (1 - smooth(b, 0.16, 0.5)), 0.17, lerp(0.05, 0.12, b))
      }
    },
  }
}
export type Company = ReturnType<typeof company>
