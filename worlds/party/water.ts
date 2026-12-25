import * as THREE from 'three/webgpu'
import { clamp, damp, random } from '@core/feel'
import { mesh } from './geo'
import { abs, cameraPosition, color, float, grain, mix, normalLocal, normalView, normalize, pmremTexture, positionLocal, positionViewDirection, positionWorld, pow, reflect, reflectVector, sin, smoothstep, uniform, uv, vec2, vec3, type N } from './mats'
import { ROOM } from './plan'

const DROPS = 90

/** What comes out of the tap: a rope of water, what it throws up where it lands, and the pool it leaves. */
export function water(mouth: THREE.Vector3, bowl: THREE.Vector3, light: { bulb: any; lampAt: THREE.Vector3; env: THREE.Texture }) {
  const root = new THREE.Group(), r = random('tap')
  const u = { flow: uniform(0), t: uniform(0), split: uniform(0), at: uniform(0.18), full: uniform(0), stir: uniform(0), soap: uniform(0) }

  // --- the rope. It narrows as it falls, and lets go into beads near the bottom when the tap is only just open
  const fall = mouth.y - bowl.y
  const g = new THREE.CylinderGeometry(1, 1, 1, 20, 40, true); g.translate(0, -0.5, 0)
  const m = new THREE.MeshBasicNodeMaterial({ name: 'rope', transparent: true, depthWrite: false })
  const down: N = positionLocal.y.negate(), t: N = u.t
  const thin: N = pow(float(1).add(down.mul(fall).mul(19.6).div(0.34)), -0.25)
  const wob: N = sin(down.mul(46).sub(t.mul(31))).mul(0.10).add(sin(down.mul(23).sub(t.mul(19)).add(positionLocal.x.mul(2))).mul(0.08)).mul(smoothstep(0.1, 0.7, down))
  const bead: N = sin(down.mul(78).sub(t.mul(52))).mul(0.5).mul(smoothstep(0.35, 0.95, down)).mul(smoothstep(0.75, 0.15, u.flow))
  const rad: N = mix(0.0016, 0.0056, pow(u.flow, 0.6)).mul(thin).mul(float(1).add(wob).add(bead)).mul(smoothstep(0, 0.04, u.flow))
  m.positionNode = vec3(positionLocal.x.mul(rad), positionLocal.y, positionLocal.z.mul(rad))
  const facing: N = abs(normalView.dot(positionViewDirection)), rim: N = pow(float(1).sub(facing), 1.6)
  const run: N = grain(vec2(uv().x.mul(0.6), down.mul(0.5).sub(t.mul(0.9))), 0.5)
  m.opacityNode = float(0.16).add(rim.mul(0.5)).add(smoothstep(0.55, 0.8, run.g).mul(0.35)).mul(smoothstep(0, 0.03, u.flow)).clamp(0, 0.95)
  // it is only ever the room, bent: what it reflects, and the bulb running down it
  m.colorNode = pmremTexture(light.env, reflectVector, float(0.1)).rgb.mul(1.5).add(color('#ffcf9c').mul(light.bulb).mul(pow(rim, 2).mul(0.3).add(smoothstep(0.62, 0.8, run.g).mul(0.24)).add(0.02)))
  const rope = mesh(g, m, { cast: false, receive: false }); rope.position.copy(mouth); rope.scale.set(1, 1, 1); rope.frustumCulled = false
  root.add(rope)

  // --- the pool: a thin skin of light that climbs the bowl when the water comes faster than it leaves
  const pg = new THREE.CircleGeometry(1, 56); pg.rotateX(-Math.PI / 2)
  const pm = new THREE.MeshBasicNodeMaterial({ name: 'pool', transparent: true, depthWrite: false })
  const p: N = positionWorld.xz.sub(vec2(bowl.x, bowl.z)), d: N = p.length()
  const ring = (k: number, w: number, o: number): N => sin(d.mul(k).sub(t.mul(w)).add(o))
  const lap: N = grain(p.add(vec2(t.mul(0.05), t.mul(-0.04))), 0.13), lap2: N = grain(p.sub(vec2(t.mul(0.07), t.mul(0.03))), 0.06)
  const amp: N = u.flow.mul(0.6).add(u.stir)
  const slope: N = ring(210, 34, 0).mul(0.32).add(ring(330, 51, 1).mul(0.2)).mul(smoothstep(0.17, 0.0, d)).mul(amp)
  const dir: N = p.div(d.max(0.001))
  const tilt: N = vec2(dir.x.mul(slope), dir.y.mul(slope)).add(lap.rg.sub(0.5).mul(amp.mul(1.1).add(0.05))).add(lap2.rg.sub(0.5).mul(amp.mul(0.8)))
  const face: N = normalize(vec3(tilt.x, 1, tilt.y)), eye: N = normalize(positionWorld.sub(cameraPosition))
  const foam: N = smoothstep(0.05, 0.012, d).mul(u.flow).max(smoothstep(0.62, 0.8, lap2.b.add(lap.g.mul(0.2))).mul(u.soap))
  const toLamp: N = normalize(vec3(light.lampAt.x, light.lampAt.y, light.lampAt.z).sub(positionWorld))
  const glint: N = pow(normalize(vec3(tilt.x.mul(1.6), 1, tilt.y.mul(1.6))).dot(normalize(toLamp.add(vec3(0, 0.6, 0.75)))).max(0), 90)
  pm.colorNode = pmremTexture(light.env, reflect(eye, face), float(0.08)).rgb.mul(0.9).add(vec3(0.62, 0.5, 0.36).mul(foam).add(color('#ffd3a0').mul(glint).mul(1.6)).mul(light.bulb))
  pm.opacityNode = float(0.2).add(foam.mul(0.55)).add(glint.mul(0.6)).mul(smoothstep(0.0, 0.05, u.full)).clamp(0, 0.95)
  const pool = mesh(pg, pm, { cast: false }); pool.position.copy(bowl); root.add(pool)

  // --- drops: thrown up where it lands, shaken off a hand, or let go by the lip one at a time
  const dg = new THREE.IcosahedronGeometry(1, 1)
  const dm = new THREE.MeshBasicNodeMaterial({ name: 'drops', transparent: true, depthWrite: false })
  dm.opacityNode = float(0.35).add(pow(float(1).sub(abs(normalView.dot(positionViewDirection))), 1.5).mul(0.6)); dm.colorNode = color('#ffcf9c').mul(light.bulb).mul(normalLocal.y.max(0).pow(6).mul(0.9).add(0.05))
  const drops = new THREE.InstancedMesh(dg, dm, DROPS); drops.frustumCulled = false; drops.castShadow = false; root.add(drops)
  const P = new Float32Array(DROPS * 3), V = new Float32Array(DROPS * 3), S = new Float32Array(DROPS), M = new THREE.Matrix4()
  let next = 0
  function toss(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) { const i = next; next = (next + 1) % DROPS; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz; S[i] = size }

  let owed = 0, hang = 0
  const w = {
    root, u, flow: 0, /** It never quite drains: somebody has been washing glasses in here. */ full: 0.16, hot: 0, level: bowl.y,
    /** Open amounts of the two taps, 0..1. */
    want: { hot: 0, cold: 0 },
    /** Where a hand breaks the fall, in metres above the bowl, or 0. */
    cut: 0,
    onDrip: (() => {}) as () => void,
    splash(at: THREE.Vector3, n: number, hard: number) { for (let i = 0; i < n; i++) { const a = r() * 6.283, s = (0.12 + r() * 0.5) * hard; toss(at.x, at.y, at.z, Math.cos(a) * s, 0.35 * hard + r() * 0.7 * hard, Math.sin(a) * s, 0.0008 + r() * 0.0017) } },
    step(dt: number, time: number) {
      const ask = clamp(w.want.hot * 0.62 + w.want.cold * 0.62)
      w.flow = damp(w.flow, ask, ask > w.flow ? 7 : 11, dt); if (w.flow < 0.004 && ask === 0) w.flow = 0
      w.hot = damp(w.hot, w.want.hot > 0 ? w.want.hot / (w.want.hot + w.want.cold) : 0, 0.4, dt)
      // the plughole is slower than the tap, but not by much
      w.full = clamp(w.full + (w.flow * 0.11 - (0.03 + 0.055 * Math.sqrt(w.full)) * (w.full > 0.16 ? 1 : 0)) * dt)
      u.flow.value = w.flow; u.t.value = time % 600; u.full.value = w.full; u.stir.value = damp(u.stir.value as number, 0, 2.2, dt); u.soap.value = damp(u.soap.value as number, 0, 0.12, dt)
      const h = 0.004 + 0.05 * w.full; w.level = bowl.y + h
      pool.position.y = w.level; const k = h / 0.055, rx = 0.03 + 0.15 * Math.pow(k, 0.6); pool.scale.set(rx, 1, rx * 0.61); pool.visible = w.full > 0.004
      const land = w.cut || w.level; rope.scale.y = Math.max(0.01, mouth.y - land); rope.visible = w.flow > 0.004
      owed += w.flow * dt * (w.cut ? 120 : 55)
      while (owed > 1) { owed--; const a = r() * 6.283, s = 0.1 + r() * (w.cut ? 0.55 : 0.34); toss(mouth.x + Math.cos(a) * 0.006, land + 0.002, mouth.z + Math.sin(a) * 0.006, Math.cos(a) * s, 0.25 + r() * 0.55, Math.sin(a) * s, 0.0005 + r() * 0.0012) }
      if (w.flow === 0) { hang += dt; if (hang > 3.1) { hang = 0; u.stir.value = Math.max(u.stir.value as number, 0.2); toss(mouth.x, mouth.y - 0.004, mouth.z, 0, 0, 0, 0.0024); w.onDrip() } } else hang = 1.6
      for (let i = 0; i < DROPS; i++) {
        const j = i * 3
        if (S[i] > 0) { V[j + 1] -= 9.8 * dt; P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt; const q = Math.hypot((P[j] - bowl.x) / 1.5, P[j + 2] - bowl.z), floor = q < 0.125 ? Math.max(w.level, bowl.y + q * q * 6.5) : -0.01; if (P[j + 1] < floor || P[j + 2] < ROOM.z0) S[i] = 0 }
        const s = S[i]; M.makeScale(s, s * (1 + Math.min(1.2, Math.abs(V[j + 1]) * 0.35)), s); M.setPosition(P[j], P[j + 1], P[j + 2]); drops.setMatrixAt(i, M)
      }
      drops.instanceMatrix.needsUpdate = true
    },
  }
  return w
}
export type Water = ReturnType<typeof water>
