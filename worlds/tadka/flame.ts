// A gas ring. Every flame is one soft tongue that turns to face you: a hard blue root, a paler skin, almost no yellow.
import * as THREE from 'three/webgpu'
import { abs, attribute, cameraPosition, cross, exp, float, Fn, mix, normalize, positionLocal, sin, uniform, uv, varying, vec2, vec3 } from 'three/tsl'
import { damp } from '@core/feel'
import { smoothstep, u, perlin } from './optics'
import type { Stage } from '@core/stage'

const COUNT = 24

export interface Flame {
  group: THREE.Group
  /** 0 off .. 1 full. Moves with the knob. */
  level: number
  /** Seconds since it caught: a ring lights from one side to the other, with a soft whoomp. */
  light(): void
  readonly lit: boolean
  off(): void
  /** The lighter clicks: one blue-white point, gone in three frames. */
  spark(): void
  /** The same spark somewhere else: at the end of the lighter, for nothing. */
  click(at: THREE.Vector3): void
  update(dt: number, t: number): void
}

export function flame(st: Stage): Flame {
  const group = new THREE.Group()
  const uLevel = u.flame
  const uCatch: any = { value: 0 }
  const layers = 2
  const g = new THREE.PlaneGeometry(1, 1, 3, 12).translate(0, 0.5, 0)
  const inst = new THREE.InstancedBufferGeometry()
  inst.index = g.index
  inst.setAttribute('position', g.attributes.position)
  inst.setAttribute('uv', g.attributes.uv)
  const n = COUNT * layers
  const a = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const ang = (((i % COUNT) + 0.5) / COUNT) * Math.PI * 2
    a[i * 4] = ang; a[i * 4 + 1] = i < COUNT ? 0 : 1; a[i * 4 + 2] = Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1; a[i * 4 + 3] = 1
  }
  const own = new THREE.InstancedBufferAttribute(a, 4)
  own.setUsage(THREE.DynamicDrawUsage)
  inst.setAttribute('own', own)
  inst.instanceCount = n
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const o: any = attribute('own', 'vec4')
  const t = positionLocal.y
  const outer = o.y
  const wob = perlin(vec3(o.z.mul(40), st.uTime.mul(5.5).sub(t.mul(1.6)), o.x.mul(3)))
  const gust = perlin(vec3(o.x.mul(1.1), st.uTime.mul(1.3), 4))
  const tall = uLevel.mul(o.w).mul(float(0.0265).add(wob.mul(0.0042)).add(gust.mul(0.004))).mul(mix(float(0.52), float(1.22), outer))
  const dir = vec3(sin(o.x.add(Math.PI / 2)), 0, sin(o.x))
  // Out of the slot sideways, then up, then along the belly of the pan.
  const bend = t.mul(t)
  const spread = float(0.0125).add(uLevel.mul(0.012))
  const root = dir.mul(0.0318)
  const axis = root.add(dir.mul(t.mul(1.25).sub(bend.mul(0.55)).add(bend.mul(t).mul(0.55)).mul(spread).mul(o.w))).add(vec3(0, float(0.0205).add(tall.mul(t.mul(0.62).add(bend.mul(0.38)))), 0))
    .add(vec3(wob, 0, gust).mul(bend).mul(0.0022))
  const tangent = normalize(dir.mul(spread).mul(float(1.2).sub(t)).add(vec3(0, tall, 0)).add(vec3(0, 1e-5, 0)))
  const sideways = normalize(cross(tangent, cameraPosition.sub(axis)))
  const wide = mix(float(0.0042), float(0.0078), outer).mul(uLevel.mul(0.45).add(0.55))
  m.positionNode = axis.add(sideways.mul(positionLocal.x).mul(wide))
  m.colorNode = Fn(() => {
    const own2: any = varying(o)
    const q = uv(), x = q.x.sub(0.5).mul(2), y = q.y
    const flick = perlin(vec3(x.mul(1.4), y.mul(2.6).sub(st.uTime.mul(7)), own2.z.mul(60)))
    const half = smoothstep(0, 0.16, y).mul(0.32).add(0.46).mul(smoothstep(1.02, 0.42, y).mul(0.78).add(0.22)).add(flick.mul(y).mul(0.12))
    const d = abs(x).div(half)
    const body = smoothstep(1, 0.35, d).mul(smoothstep(1, 0.55, y))
    // The skin of a flame glows, its middle is clear.
    const shell = exp(d.sub(0.82).mul(3.4).pow(2).negate()).mul(smoothstep(1.35, 0.9, d))
    const inner = (mix as any)(vec3(0.012, 0.09, 0.8), vec3(0.16, 0.72, 1.6), smoothstep(0.75, 0.1, y)).mul(body.mul(0.9).add(shell.mul(0.7))).mul(smoothstep(0, 0.05, y)).mul(3.4)
    const skin = (mix as any)(vec3(0.02, 0.045, 0.62), vec3(0.17, 0.055, 0.42), y).mul(shell.mul(0.95).add(body.mul(0.28))).mul(smoothstep(0, 0.14, y)).mul(smoothstep(1, 0.6, y)).mul(1.45)
    const lick = (vec3(1.2, 0.36, 0.05) as any).mul(body).mul(smoothstep(0.35, 0.8, y)).mul(smoothstep(0.42, 0.62, flick.add(own2.z.mul(0.35)))).mul(0.55)
    return mix(inner, skin.add(lick), own2.y).mul(own2.w).mul(smoothstep(0, 0.12, uLevel))
  })()
  const mesh = new THREE.Mesh(inst, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  group.add(mesh)

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0018, 10, 8), new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  const uSnap: any = uniform(0)
  ;(dot.material as any).colorNode = vec3(2.2, 3.4, 9).mul(uSnap)
  const HOME = new THREE.Vector3(0.027, 0.026, 0.024)
  dot.position.copy(HOME)
  group.add(dot)
  let snap = 0
  let lit = false, since = 0, level = 0
  const f: Flame = {
    group, level: 1,
    get lit() { return lit },
    light() { if (!lit) { lit = true; since = 0 } },
    off() { lit = false },
    spark() { dot.position.copy(HOME); snap = 1 },
    click(at) { dot.position.copy(at); snap = 1 },
    update(dt, time) {
      since += dt
      level = damp(level, lit ? 0.32 + 0.68 * f.level : 0, lit ? 9 : 16, dt)
      // The first breath of gas burns tall, then the ring settles.
      uLevel.value = level * (1 + (lit ? 0.75 * Math.exp(-since * 5) * Math.min(1, since * 12) : 0))
      for (let i = 0; i < n; i++) {
        const away = Math.abs(((((i % COUNT) + 0.5) / COUNT) * 2 - 0.6 + 3) % 2 - 1)
        a[i * 4 + 3] = lit ? Math.min(1, Math.max(0, (since - (1 - away) * 0.17) * 12)) : a[i * 4 + 3] * Math.exp(-dt * 22)
      }
      snap = snap > 0.99 ? 0.95 : snap * Math.exp(-dt * 30)
      uSnap.value = snap
      own.needsUpdate = true
    },
  }
  void [uCatch, vec2]
  return f
}
