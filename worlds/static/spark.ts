import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, exp, float, Fn, max, mix, mx_noise_float, normalize, positionGeometry, screenSize, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import { random } from '@core/feel'

const SEGMENTS = 420

/** Discharges you can see: hairlines on the glass a few millimetres long, and the one that jumps the gap. */
export interface Sparks {
  group: THREE.Group
  light: THREE.PointLight
  /** A crooked line from a to b. `power` 0..1. */
  jump(a: THREE.Vector3, b: THREE.Vector3, power: number, branch?: number): void
  /** The glow in the gap, every frame. */
  gap(skin: THREE.Vector3, glass: THREE.Vector3, amount: number): void
  step(dt: number, t: number): void
}

export function sparks(uTime: any): Sparks {
  const r = random('sparks')
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = SEGMENTS
  const A = new THREE.InstancedBufferAttribute(new Float32Array(SEGMENTS * 4), 4)
  const B = new THREE.InstancedBufferAttribute(new Float32Array(SEGMENTS * 4), 4)
  for (const [n, a] of [['sA', A], ['sB', B]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a) }
  const m = new THREE.NodeMaterial()
  m.transparent = true
  m.depthWrite = false
  m.side = THREE.DoubleSide
  m.blending = THREE.AdditiveBlending
  const a: any = attribute('sA', 'vec4' as any)
  const b: any = attribute('sB', 'vec4')
  const at: any = mix(a.xyz, b.xyz, positionGeometry.y)
  const pixel: any = (max as any)(cameraViewMatrix.mul(vec4(at, 1)).z.negate(), 0.02).mul(2).div((cameraProjectionMatrix as any).element(1).element(1)).div(screenSize.y)
  const wide: any = (max as any)(a.w, pixel.mul(1.5))
  const side: any = normalize((cross as any)(b.xyz.sub(a.xyz).add(vec3(1e-6, 0, 0)), cameraPosition.sub(at)))
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at.add(side.mul(positionGeometry.x).mul(wide)), 1)))
  const x: any = varying(positionGeometry.x, 'spX')
  const power: any = varying(b.w, 'spP')
  m.fragmentNode = Fn(() => {
    const core = exp(x.mul(x).mul(-14))
    const halo = exp(x.mul(x).mul(-3.2)).sub(0.04).max(0)
    return (vec4 as any)(vec3(0.92, 0.86, 1).mul(core).mul(3).add(vec3(0.42, 0.26, 1).mul(halo).mul(0.8)).mul(power), 1)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 8

  const life = new Float32Array(SEGMENTS)
  const born = new Float32Array(SEGMENTS)
  const base = new Float32Array(SEGMENTS)
  let next = 0

  // --- corona: streamers thinner than you can follow, standing between skin and glass
  const u = { from: uniform(new THREE.Vector3()), to: uniform(new THREE.Vector3(0, 0, 1)), amount: uniform(0) }
  const gm = new THREE.NodeMaterial()
  gm.transparent = true
  gm.depthWrite = false
  gm.side = THREE.DoubleSide
  gm.blending = THREE.AdditiveBlending
  const k = positionGeometry.y
  const spine = mix(u.from, u.to, k)
  const across = normalize(cross(u.to.sub(u.from), cameraPosition.sub(spine)))
  const spread = float(0.0058).add(u.to.sub(u.from).length().mul(0.3))
  gm.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(spine.add(across.mul(positionGeometry.x).mul(spread)), 1)))
  const gx = varying(positionGeometry.x, 'gX')
  const gk = varying(k, 'gK')
  gm.fragmentNode = Fn(() => {
    const body = exp(gx.mul(gx).mul(-4.4)).sub(0.012).max(0)
    const fan = gx.div(gk.oneMinus().mul(0.6).add(0.55))
    const n1 = mx_noise_float(vec3(fan.mul(7), gk.mul(1.1), uTime.mul(9)))
    const n2 = mx_noise_float(vec3(fan.mul(17), gk.mul(2.4), uTime.mul(15)))
    const threads = smoothstep(0.1, 0.75, n1.mul(0.7).add(n2.mul(0.5)))
    // brightest where it leaves the skin and where it lands
    const ends = smoothstep(0.55, 1, gk).mul(0.9).add(smoothstep(0.22, 0, gk).mul(0.55)).add(0.22)
    const cut = smoothstep(0, 0.05, gk).mul(smoothstep(1, 0.95, gk))
    return vec4(vec3(0.4, 0.22, 1).mul(body).mul(threads.mul(1.1).add(0.18)).mul(ends).mul(cut).mul(u.amount), 1)
  })()
  const gg = new THREE.BufferGeometry()
  const v: number[] = []
  const ix: number[] = []
  for (let i = 0; i <= 8; i++) v.push(-1, i / 8, 0, 1, i / 8, 0)
  for (let i = 0; i < 8; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  gg.setIndex(ix)
  const veil = new THREE.Mesh(gg, gm)
  veil.frustumCulled = false
  veil.renderOrder = 7

  const light = new THREE.PointLight('#7a55ff', 0, 0.5, 2)
  light.position.set(0, 0.8, 0.3)
  let pulse = 0
  let hum = 0
  const group = new THREE.Group()
  group.add(mesh, veil, light)
  const p = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3()
  let time = 0
  const put = (from: THREE.Vector3, to: THREE.Vector3, w: number, bright: number, secs: number) => {
    const i = next
    next = (next + 1) % SEGMENTS
    A.array.set([from.x, from.y, from.z, w], i * 4)
    B.array.set([to.x, to.y, to.z, bright], i * 4)
    base[i] = bright
    life[i] = secs
    born[i] = time
  }
  const me: Sparks = {
    group, light,
    jump(from, to, amount, branch = 0) {
      d.copy(to).sub(from)
      const long = d.length()
      const n = Math.max(3, Math.min(12, Math.round(long / 0.0011)))
      s1.set(d.y, -d.x, 0.3 * long).normalize()
      s2.copy(d).cross(s1).normalize()
      p.copy(from)
      const secs = 0.028 + 0.05 * amount * r()
      let ox = 0, oy = 0
      for (let i = 1; i <= n; i++) {
        const f = i / n
        const loose = Math.sin(f * Math.PI) * long * 0.2
        ox = ox * 0.5 + r.normal() * loose * 0.6
        oy = oy * 0.5 + r.normal() * loose * 0.35
        q.copy(from).addScaledVector(d, f).addScaledVector(s1, i === n ? 0 : ox).addScaledVector(s2, i === n ? 0 : oy)
        put(p, q, 0.00005 + 0.00011 * amount, (0.5 + 2.6 * amount) * (1 - 0.35 * f), secs)
        if (branch > 0 && i > 1 && i < n && r.chance(branch)) {
          const c = q.clone().addScaledVector(d, 0.18 + 0.2 * r()).addScaledVector(s1, r.normal() * long * 0.25)
          put(q.clone(), c, 0.00004, (0.3 + 1.6 * amount), secs * 0.7)
        }
        p.copy(q)
      }
      if (amount > 0.6) { light.position.copy(from).lerp(to, 0.35); pulse = Math.max(pulse, amount) }
    },
    gap(skin, glass, amount) {
      u.from.value.copy(glass)
      u.to.value.copy(skin)
      u.amount.value = amount
      hum = amount
      if (pulse < 0.05) light.position.copy(glass).lerp(skin, 0.55)
    },
    step(dt, t) {
      time += dt
      pulse *= Math.exp(-dt * 26)
      light.intensity = pulse * 0.011 + hum * 0.00045 * (0.85 + 0.15 * Math.sin(t * 61) * Math.sin(t * 37))
      for (let i = 0; i < SEGMENTS; i++) {
        if (!life[i]) continue
        const k = (time - born[i]) / life[i]
        if (k >= 1) { life[i] = 0; B.array[i * 4 + 3] = 0 } else B.array[i * 4 + 3] = base[i] * (1 - k) ** 1.6
      }
      A.needsUpdate = B.needsUpdate = true
    },
  }
  void vec2
  return me
}
