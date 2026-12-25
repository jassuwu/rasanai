import * as THREE from 'three/webgpu'
import { clamp, lerp, random, smooth } from '@core/feel'
import { INNER, type FullGlass } from './glass.ts'
import { holder, type Holder } from './hands.ts'
import type { Company } from './men.ts'
import { sleeve } from './sleeve.ts'

type Man = Company['men'][number]
/** What each of them has on under the shawl, and how far to his left the shawl opens. */
const ARMS: Record<string, { skin: any; wool: string; rib: string; gap: number }> = {
  kabir: { skin: 'brown', wool: '#a39a88', rib: '#cfc6b2', gap: 0.085 }, dev: { skin: 'deep', wool: '#34323a', rib: '#6b6872', gap: -0.05 }, gopal: { skin: 'brown', wool: '#8f939c', rib: '#c0c4cc', gap: -0.05 },
}
/** How close to the glass the fingers open, metres. */
const HALF = 0.1

/** The right arms of the men across the counter. Each comes out of its own shawl, and leaves the glass in his own hand. */
export async function takers(scene: THREE.Scene, street: () => Company) {
  const outer = { bottom: INNER.bottom + 0.003, top: INNER.top + 0.0025, height: 0.072 }
  const make = async (id: string) => {
    const { skin, wool, rib, gap: open } = ARMS[id]
    const h = await holder({ side: 'right', skin, glass: outer, only: 'glass', back: new THREE.Vector3(0, 0, 0), bare: 0.13 })
    // they face us, so everything about them is turned round
    const turn = new THREE.Group()
    scene.add(turn)
    turn.rotation.y = Math.PI
    turn.add(h.hand.root)
    const s = sleeve({ wool, rib, from: 0.22, cuff: 0.041, elbow: 0.056, loose: 1.3 })
    scene.add(s.mesh)
    // drawn for a few frames inside the fire-box, where nobody can see, so that the first real reach does not stutter
    h.hand.root.position.set(0.66, 0.96, 0.2)
    h.elbow.set(-0.66, 0.95, -0.21)
    s.set(new THREE.Vector3(-0.66, 0.96, -0.2), h.elbow, new THREE.Vector3(-0.66, 0.94, -0.22))
    return { id, open, h, s, turn, job: null as Job | null }
  }
  interface Job { glass: FullGlass; man: Man; k: number; keeps: boolean; back: boolean; from: THREE.Vector3; closed: boolean; ready: boolean; done: () => void; onTouch?: (g: FullGlass) => void; speed: number }
  const arms = await Promise.all(Object.keys(ARMS).map(make))
  const proxy = new THREE.Object3D(), local = new THREE.Vector3(), elbow = new THREE.Vector3(), shoulder = new THREE.Vector3(), wrist = new THREE.Vector3(), end = new THREE.Vector3(), gap = new THREE.Vector3(), ahead = new THREE.Vector3(), across = new THREE.Vector3()
  const rnd = random('takers')
  let warm = 5
  return {
    arms,
    get busy() { return arms.reduce((n, a) => n + (a.job ? 1 : 0), 0) },
    /**
     * Who takes what: whatever stands in front of him, so that no arm crosses another. A man has one hand free, so whatever he passes on to
     * somebody behind him goes first and his own comes last; bringing them back it is the other way round.
     */
    share(list: { glass: FullGlass; home: THREE.Vector3 }[], back: boolean) {
      const crew = street()
      if (!crew.men.length) return []
      const plan = crew.men.map((man) => ({ man, list: [] as { glass: FullGlass; home: THREE.Vector3; keeps: boolean }[] }))
      const own = (g: FullGlass) => plan.find((p) => p.man.glass === g)
      const row = [...list].sort((a, b) => a.home.x - b.home.x)
      row.forEach((g, i) => {
        const mine = back ? own(g.glass) : undefined
        if (mine) mine.list.unshift({ ...g, keeps: true })
        else plan[Math.floor(((i + 0.5) * plan.length) / row.length)].list.push({ ...g, keeps: false })
      })
      if (!back) for (const p of plan) if (p.list.length && !p.man.glass) p.list[p.list.length - 1].keeps = true
      return plan.filter((p) => p.list.length)
    },
    /** Take this glass away, or bring it back empty. */
    go(man: Man, glass: FullGlass, home: THREE.Vector3, back: boolean, keeps: boolean, onTouch?: (g: FullGlass) => void) {
      return new Promise<void>((done) => {
        const who = arms.find((a) => a.id === man.id) ?? arms[0]
        if (back && keeps) street().take(glass)
        who.h.hold(false, 'glass', 0)
        who.h.half(0)
        who.h.hand.snap()
        who.h.hand.root.visible = who.s.mesh.visible = true
        who.job = { glass, man, keeps, k: 0, back, from: home.clone(), closed: false, ready: false, done, onTouch, speed: 1 / (keeps || back ? rnd.range(1.9, 2.3) : rnd.range(1.5, 1.8)) }
      })
    },
    step(dt: number) {
      const crew = street()
      if (warm > 0 && --warm === 0) for (const q of arms) if (!q.job) q.h.hand.root.visible = q.s.mesh.visible = false
      for (const who of arms) {
        const j = who.job
        if (!j) continue
        j.k += dt * j.speed
        const k = clamp(j.k)
        const t = j.back ? 1 - k : k
        const near = smooth(t, 0.04, 0.4)
        const grip = t > 0.43
        const carry = smooth(t, 0.5, 1)
        if (grip !== j.closed) {
          j.closed = grip
          who.h.hold(grip, 'glass', 0.2)
          if (grip !== j.back) j.onTouch?.(j.glass)
        }
        const root = j.man.p.root
        ahead.set(0, 0, 1).applyQuaternion(root.quaternion); across.set(1, 0, 0).applyQuaternion(root.quaternion)
        // into his own hand at the chest, or in through the opening of the shawl
        if (j.keeps) end.copy(j.man.at)
        else end.copy(root.position).addScaledVector(across, who.open - 0.01).addScaledVector(ahead, 0.02).setY(1.13)
        crew.expect(j.man, smooth(k, 0, 0.12) * (1 - smooth(k, 0.93, 1)))
        const g = j.glass.root
        if (j.back) g.quaternion.identity()
        g.position.lerpVectors(j.from, end, carry)
        g.position.y += Math.sin(carry * Math.PI) * 0.06 + smooth(carry, 0, 0.12) * 0.025
        g.visible = j.keeps || t < 0.985
        // before it holds, the hand is somewhere on the way from under his shawl
        const out = 1 - near
        gap.set(0, 0, 0)
        if (!j.closed || out > 0.001) {
          gap.copy(root.position).addScaledVector(across, who.open + 0.01).addScaledVector(ahead, 0.03).setY(1.1).sub(g.position).multiplyScalar(out)
          gap.y += Math.sin(out * Math.PI) * 0.07
          const wide = gap.length() < HALF
          if (wide !== j.ready && !j.closed) { j.ready = wide; if (wide) who.h.hold(false, 'glass', 0.22); else who.h.half(0.25) }
        }
        // the hand works in its own turned-round space
        local.copy(g.position).add(gap); who.turn.worldToLocal(local)
        proxy.position.copy(local)
        proxy.quaternion.identity()
        who.h.near = 1
        // out of the wool at the opening, the elbow low and in front of him: never through his side
        shoulder.copy(root.position).addScaledVector(across, who.open).addScaledVector(ahead, 0.03).setY(1.2)
        who.h.update(dt, proxy, (e, w) => {
          wrist.copy(w); who.turn.localToWorld(wrist)
          elbow.lerpVectors(shoulder, wrist, 0.46).addScaledVector(across, -0.02); elbow.y -= 0.1 * (1 - smooth(wrist.distanceTo(shoulder), 0.3, 0.62)) + 0.015
          e.copy(elbow)
        })
        who.h.hand.root.getWorldPosition(wrist)
        elbow.copy(who.h.elbow)
        who.s.set(wrist, elbow, shoulder)
        if (k >= 1) {
          who.job = null
          who.h.hand.root.visible = who.s.mesh.visible = false
          crew.expect(j.man, 0)
          if (j.back) { g.position.copy(j.from); g.quaternion.identity(); g.visible = true }
          else if (!j.keeps || !crew.give(j.man, j.glass)) g.visible = false
          j.done()
        }
      }
    },
  }
}
export type Takers = Awaited<ReturnType<typeof takers>>
