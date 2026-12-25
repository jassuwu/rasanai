import * as THREE from 'three/webgpu'
import { clamp, damp, spring, wander } from '@core/feel'
import { reducedMotion, type Stage } from '@core/stage'
import { barLength, type Now } from './music/clock'
import { DOOR, ROOM } from './plan'
import type { World } from './scene'

const tint = (c: THREE.Color, hue: number, s: number, l: number) => c.setHSL(((hue % 1) + 1) % 1, s, l, THREE.SRGBColorSpace)

const DOORSTEP = new THREE.Vector3(0.1, 1.85, ROOM.z0 + 0.05)
/** Everything in the room that knows what the music is doing. It all reads one clock, so it cannot drift. */
export function night(st: Stage, w: World) {
  const a = new THREE.Color(), b = new THREE.Color(), c = new THREE.Color(), bulb = spring(1, 5, 0.1), L = w.lights
  const walkers = [{ x: -1, v: 0, wait: 6 }, { x: -1, v: 0, wait: 15 }]
  let level = 0.8, exposure = 1.2, lean = 0, sinceKick = 9, note = 0, which = 0, sinceBang = 9, bang = 0
  const n = {
    on: true,
    /** Two feet that stay where they are: somebody is at the door. */
    waiting: false,
    /** 1 on the kick, falling. */
    thump: 0, energy: 0.7, bulb: 1,
    /** Something hit the door, or the door hit its frame. 1 is a slam. */
    hit(v: number) { sinceBang = 0; bang = v },
    step(dt: number, now: Now, gap: number, out: number, doorSpeed: number, party: number) {
      const six = barLength(now.song) / 16, s = now.score
      sinceKick += dt
      for (let i = 0; i < s.kick.length; i++) { const age = (now.step - s.kick[i]) * six; if (age >= 0 && age < sinceKick) sinceKick = age }
      n.thump = Math.exp(-sinceKick * 7) * (s.kick.length ? 1 : 0)
      let bass = 0
      for (let i = 0; i < s.bass.length; i++) { const q = s.bass[i], age = now.step - q[0]; if (age >= 0 && age < q[2]) { bass = Math.min(1, age * 2.5) * (1 - 0.45 * (age / q[2])); which = q[1] } }
      note = damp(note, bass, bass > note ? 30 : 9, dt)
      n.energy = damp(n.energy, s.energy, 0.9, dt)
      level = damp(level, 0.5 + 0.55 * s.energy, 0.8, dt)

      // --- colour. It washes from one to the next over seconds, and the kick only leans on it
      const k = 1 - Math.exp(-0.7 * dt), swell = 1 + (reducedMotion ? 0.03 : 0.13) * Math.exp(-sinceKick * 4.2) * (s.kick.length ? 1 : 0.2), drift = Math.sin(party * 0.21) * 0.035
      ;(w.u.a.value as THREE.Color).lerp(tint(a, s.hue + drift, 0.95, 0.56), k); (w.u.b.value as THREE.Color).lerp(tint(b, s.hue + 0.66 - drift, 0.85, 0.5), k)
      // under the door it is whichever colour is not the colour of a light bulb
      const amber = (s.hue + 0.05) % 1 < 0.24; (w.u.glow.value as THREE.Color).lerp(tint(c, s.hue + (amber ? 0.68 : 0) + 0.06 * Math.sin(party * 0.37), 0.95, 0.55), k)
      w.u.level.value = level * swell
      L.wash.color.copy(w.u.a.value as THREE.Color); L.second.color.copy(w.u.b.value as THREE.Color)
      L.wash.intensity = 40 * level * swell * clamp(Math.max(out, gap * 40)); L.second.intensity = 46 * level * swell; L.kickA.color.copy(L.wash.color); L.kickB.color.copy(L.second.color); L.kickA.intensity = 15 * level * swell; L.kickB.intensity = 17 * level * swell; L.table.intensity = 2.6 * level; w.u.seep.value = 4.6 * level * swell * (1 - clamp(gap * 5))
      w.air.step(party, level * swell)
      // your own light, out over their floor as far as the door lets it
      w.spill.gap.y = DOOR.x0 + Math.max(0.001, gap); w.spill.glow.set('#ffbd86').multiplyScalar(30 * n.bulb * Math.min(1, gap * 8))
      // the bright line is only there while there is a door above it
      w.line.position.y = gap > 0.012 ? -0.1 : 0.0072

      // --- the bulb, and eyes getting used to the dark
      bulb.target = n.on ? 1 : 0; bulb.hz = n.on ? 5 : 2.6; bulb.step(dt)
      const sag = clamp(bulb.value) * (1 - 0.018 * n.thump); n.bulb = sag
      w.u.bulb.value = Math.pow(sag, 1.6); L.bulb.intensity = 10.5 * Math.pow(sag, 1.5); L.glow.intensity = 0.85 * Math.pow(sag, 1.5); L.back.intensity = 0.55 * Math.pow(sag, 1.5)
      L.sleeve.position.lerpVectors(L.back.position, DOORSTEP, clamp(out)); L.sleeve.updateMatrixWorld(); L.sleeve.intensity = (0.55 + 13 * clamp(out) * clamp(gap * 2.5)) * Math.pow(sag, 1.5)
      const want = out > 0.5 ? 1.15 : 1.2 + (1 - clamp(sag)) * 1.1 * (1 - clamp(gap * 1.6))
      const next = damp(exposure, want, want > exposure ? 0.55 : 2.4, dt); if (Math.abs(next - exposure) > 1e-4) { exposure = next; st.look({ exposure }) }

      // --- candle: it minds the door more than anybody
      lean = damp(lean, clamp(-doorSpeed * 0.9 + (gap > 0.03 ? 0.25 * wander(party * 2.1, 4) : 0), -1, 1), 7, dt)
      const f = w.wick, g = 0.9 + 0.09 * wander(party * 5.3, 1) + 0.06 * wander(party * 11, 2) - 0.25 * Math.abs(lean)
      ;(f.lean.value as THREE.Vector2).set(lean + 0.12 * wander(party * 1.7, 3), 0); f.flick.value = g; L.flame.intensity = 0.15 * g * (1 + 1.2 * (1 - sag)); L.gleam.intensity = 0.5 * g; f.flame.scale.set(1, 0.92 + 0.12 * wander(party * 3.1, 5) - 0.18 * Math.abs(lean), 1)

      // --- water in a glass: one figure for low notes, another for high ones, and a ring for every kick
      sinceBang += dt; const r = w.water.ring, hi = clamp((which - 32) / 9)
      r.a.value = note * (1 - 0.75 * hi) * 0.9; r.b.value = note * (0.2 + 0.8 * hi) * 0.8; const kick = Math.exp(-sinceKick * 5) * 1.1, hit = bang * Math.exp(-sinceBang * 2.6), loud = hit > kick; r.kick.value = loud ? hit : kick; r.age.value = Math.min(9, loud ? sinceBang : sinceKick); r.t.value = party
      ;(w.glass.u.shake.value as THREE.Vector2).set(0.0011 * (n.thump + 2.5 * hit) * Math.sin(party * 190), 0.0016 * (n.thump + 2.5 * hit) * Math.sin(party * 163))
      for (const cone of w.party.cones) cone.position.z = 0.18 + 0.006 * n.thump

      // --- feet across the light under the door
      for (const q of walkers) { if (q.v === 0) { q.wait -= dt; q.x = -1; if (q.wait < 0) { q.v = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.35); q.x = q.v > 0 ? DOOR.x0 - 0.15 : DOOR.x1 + 0.15; q.wait = 7 + Math.random() * 16 } } else { q.x += q.v * dt * (0.55 + 0.6 * Math.abs(Math.sin(q.x * 9))); if (q.x < DOOR.x0 - 0.3 || q.x > DOOR.x1 + 0.3) q.v = 0 } }
      const F = w.feet.value as THREE.Vector4; F.x = walkers[0].x; F.y = walkers[1].x
      const z = n.waiting ? 0.4 : -1, y = n.waiting ? 0.57 : -1; F.z = z < 0 ? -1 : F.z < 0 ? DOOR.x0 - 0.1 : damp(F.z, z, 5, dt); F.w = y < 0 ? -1 : F.w < 0 ? DOOR.x0 - 0.1 : damp(F.w, y, 4, dt)
    },
  }
  return n
}
export type Night = ReturnType<typeof night>
