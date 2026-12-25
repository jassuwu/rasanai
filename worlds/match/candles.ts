// Seven candles nobody relit. Hold the match to one for long enough and it takes, and the others take after it, one by one,
// as if they had only been waiting. They burn for as long as the match does, and then go one by one as well.
import * as THREE from 'three/webgpu'
import * as TSL from 'three/tsl'
import { clamp, damp, drift, smooth } from '@core/feel'

const { cameraViewMatrix, exp, float, instancedBufferAttribute, mix, positionGeometry, pow, sin, smoothstep, uv, vec2, vec3, vec4, cameraProjectionMatrix } = TSL as any

interface Candle { at: THREE.Vector3; warm: number; age: number; size: number; /** Seconds it has left once the match is gone. */ left: number; done: boolean; /** When its turn comes, seconds after the first. */ turn: number }

/** Seconds after the first one, in the time of a song everybody knows. */
const TURNS = [0, 1.0, 1.45, 2.05, 2.65, 3.25, 4.35]

export function candles(wicks: THREE.Vector3[]) {
  const all: Candle[] = wicks.map((at, i) => ({ at, warm: 0, age: 0, size: 0, left: 3.4 + ((i * 3 + 2) % 7) * 1.15, done: false, turn: 0 }))
  const data = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const bend = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 2), 2).setUsage(THREE.DynamicDrawUsage)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const spot: any = instancedBufferAttribute(data)
  const lean: any = instancedBufferAttribute(bend)
  const y = positionGeometry.y.add(0.5)
  const local = vec2(positionGeometry.x.mul(0.014), y.mul(0.034).sub(0.004)).mul(spot.w)
  const view = cameraViewMatrix.mul(vec4(spot.xyz, 1)).add(vec4(local.x.add(lean.x.mul(y.mul(y))), local.y, float(0.004), 0))
  ;(m as any).vertexNode = cameraProjectionMatrix.mul(view)
  const h = uv().y.sub(0.1).div(0.9)
  const x = uv().x.sub(0.5).mul(2)
  const wide = pow(h.add(0.1).max(0.001), 0.55).mul(pow(h.oneMinus().max(0), 0.85)).mul(1.25).add(0.001)
  const k = x.div(wide).abs()
  const inside = smoothstep(1.0, 0.45, k).mul(smoothstep(0.02, 0.34, h)).mul(smoothstep(1.0, 0.75, h))
  const cold = exp(k.sub(0.8).div(0.3).mul(k.sub(0.8).div(0.3)).negate()).mul(smoothstep(0.42, 0.0, h)).mul(smoothstep(-0.1, 0.0, h))
  m.colorNode = mix(vec3(1, 0.36, 0.06), vec3(1, 0.70, 0.32), smoothstep(0.9, 0.1, k)).mul(inside).mul(7).add(vec3(0.05, 0.16, 1).mul(cold).mul(0.5)).mul(spot.w.min(1)).mul(sin(h.mul(9)).mul(0.06).add(1))
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, all.length)
  mesh.castShadow = mesh.receiveShadow = false
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.visible = false

  const spotted = new THREE.Vector3()
  const middle = wicks.reduce((a, w) => a.addScaledVector(w, 1 / wicks.length), new THREE.Vector3())
  const c = {
    mesh, all,
    /** Candles burning now. */
    lit: 0,
    /** Seconds since the first one took, 0 before. */
    since: 0,
    /** How many good flames there are, 0 to 7, never in a jump. */
    full: 0,
    /** The middle of them all, lit or not. */
    middle,
    /** Their light together, 1 is one good candle. */
    output: 0,
    centre: new THREE.Vector3(),
    /** Called on the frame one takes, and on the frame one drowns. */
    onCatch: null as null | ((at: THREE.Vector3, which: number) => void),
    onDrown: null as null | ((at: THREE.Vector3) => void),
    /** The wick nearest to what somebody is looking at, within an arm's length, and how much they mean it. `bent` 0..1 is how far
     *  they are bent over it: then they need not look so exactly. */
    wanted(camera: THREE.PerspectiveCamera, x: number, y: number, out: THREE.Vector3, bent: number) {
      if (c.since) return 0
      const wide = 0.55 + bent * 0.5
      let best = wide
      for (const k of all) {
        if (k.at.distanceTo(camera.position) > 0.95) continue
        spotted.copy(k.at).project(camera)
        const off = Math.hypot((spotted.x - x) * Math.min(1.6, camera.aspect), spotted.y - y)
        if (off < best) { best = off; out.copy(k.at) }
      }
      return smooth(best, wide, wide * 0.4)
    },
    /** `heat` is where the match flame reaches, or null when there is none. While `burns`, none of them goes out. */
    update(dt: number, t: number, heat: THREE.Vector3 | null, height: number, burns: boolean) {
      let lit = 0, sum = 0, full = 0
      if (c.since) c.since += dt
      c.centre.set(0, 0, 0)
      for (let i = 0; i < all.length; i++) {
        const k = all[i]
        if (!k.age && !k.done) {
          const near = heat ? Math.hypot(heat.x - k.at.x, heat.z - k.at.z) : 9
          const over = heat ? k.at.y - heat.y : 9
          const licked = near < 0.013 && over > -height * 0.75 && over < height * 1.15
          k.warm = clamp(k.warm + (licked ? dt / 0.42 : -dt * 0.8))
          if (!c.since && k.warm >= 1) {
            c.since = 0.001
            // the nearest first, and so round the cake
            ;[...all].sort((a, b) => Math.abs(all.indexOf(a) - i) - Math.abs(all.indexOf(b) - i)).forEach((o, n) => { o.turn = TURNS[n] })
          }
          if (c.since && c.since >= k.turn) { k.age = 0.001; c.onCatch?.(k.at, TURNS.indexOf(k.turn)) }
        } else if (!k.done) {
          k.age += dt
          if (!burns && k.age > 3) k.left -= dt
          // takes with a jump, shrinks to almost nothing on the old wick, thinks about it, then stands up
          const start = 0.35 + 0.3 * smooth(k.age, 0, 0.12) - 0.42 * smooth(k.age, 0.2, 0.7) + 0.77 * smooth(k.age, 1.1, 2.3)
          const end = smooth(k.left, 0, 2.6)
          const gutter = 1 - (1 - end) * (0.35 + 0.35 * drift(t * 6, i * 7 + 3))
          k.size = damp(k.size, start * end * gutter * (1 + drift(t * 4.1, i * 5) * 0.12), 16, dt)
          if (k.left <= 0) { k.done = true; k.size = 0; c.onDrown?.(k.at) }
        }
        if (k.size > 0.01) { lit++; full += Math.min(1, k.size); const w = k.size * k.size; sum += w; c.centre.addScaledVector(k.at, w) }
        data.setXYZW(i, k.at.x, k.at.y, k.at.z, k.size)
        bend.setXY(i, drift(t * 1.7, i * 11) * 0.003, 0)
      }
      // the ring of them looks over the edge of the cake, one point in the middle would not
      if (sum > 0) { c.centre.divideScalar(sum); c.centre.y += 0.012 + 0.06 * smooth(c.full, 0.8, 5) }
      c.lit = lit
      c.full = damp(c.full, full, full > c.full ? 2.6 : 1.6, dt)
      c.output = Math.pow(sum, 0.8)
      mesh.visible = lit > 0
      data.needsUpdate = true
      bend.needsUpdate = true
    },
  }
  return c
}
