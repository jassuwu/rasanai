import * as THREE from 'three/webgpu'
import { attribute, color, float, Fn, mix, mx_noise_float, positionLocal, positionWorld, sin, smoothstep, uniform, uv, vec3, pow, cameraPosition } from './tsl.ts'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { pixel, type Air } from './air.ts'
import { kit } from './kit.ts'
import { ground, RAIL_Y, TRACK_Z } from './plan.ts'

type N = any
const SPAN = 54
const MAST_Z = TRACK_Z - 2.95
/** Off centre on purpose: no mast may stand on the sun or in the middle of the picture. */
const FIRST = -20.5

/** A wire as a ribbon that always faces the eye and never gets thinner than most of a pixel. */
export function strand(points: THREE.Vector3[], radius: number, material: THREE.Material) {
  const n = points.length
  const pos = new Float32Array(n * 6), dir = new Float32Array(n * 6), side = new Float32Array(n * 2), run = new Float32Array(n * 2)
  const idx: number[] = []
  const d = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    d.copy(points[Math.min(n - 1, i + 1)]).sub(points[Math.max(0, i - 1)]).normalize()
    for (let k = 0; k < 2; k++) { points[i].toArray(pos, (i * 2 + k) * 3); d.toArray(dir, (i * 2 + k) * 3); side[i * 2 + k] = k ? 1 : -1; run[i * 2 + k] = i / (n - 1) }
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('along', new THREE.BufferAttribute(dir, 3))
  g.setAttribute('side', new THREE.BufferAttribute(side, 1))
  g.setAttribute('run', new THREE.BufferAttribute(run, 1))
  g.setIndex(idx)
  const m = new THREE.Mesh(g, material)
  m.userData.radius = radius
  m.frustumCulled = false
  return m
}

/** `shake` gives metres of movement for a place along the wire. */
export function strandMaterial(radius: number, air: Air, tint: string, shine: number, shake?: (run: N, p: N) => N, twist = 0) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const along: N = (attribute as any)('along', 'vec3'), side: N = (attribute as any)('side', 'float'), run: N = (attribute as any)('run', 'float')
  m.positionNode = Fn(() => {
    const p: N = positionLocal.toVar()
    if (shake) p.addAssign(shake(run, p))
    const eye = p.sub(cameraPosition)
    const across = along.cross(eye).normalize()
    return p.add(across.mul(side).mul(eye.length().mul(pixel).mul(0.5).max(radius)))
  })()
  // Lit as a thin cylinder: it flashes where the sun and the eye agree.
  const view = positionWorld.sub(cameraPosition).normalize()
  const t = along.normalize()
  const h = (air.sunDir as N).sub(view).normalize()
  const th = t.dot(h)
  // Only a wire that runs across the light can flash; one hanging down in front of it is a dark line.
  const spec = pow(float(1).sub(th.mul(th)).max(0), 60)
  const sun = air.past(positionWorld)
  let base: N = color(tint)
  if (twist) {
    // Two strands laid round each other: you see each of them every half turn, with a dark seam between.
    const seam = sin(run.mul(twist).add(side.mul(1.35))).abs()
    base = base.mul(smoothstep(0.02, 0.75, seam).mul(0.85).add(0.2)).mul(float(1).sub(side.mul(side).mul(0.45)))
  }
  m.colorNode = base.mul((air.zenith as N).mul(0.8).add(air.horizon.mul(0.5))).add((air.sunColor as N).mul(sun).mul(base.mul(0.12).add(spec.mul(shine))))
  return m
}

const sag = (k: number) => 4 * k * (1 - k)

export function wires(st: Stage, air: Air) {
  const { scene } = st
  const galv = '#8f8b80'
  // --- one mast, used many times
  const k = kit()
  for (const x of [-0.1, 0.1]) k.box('steel', 0.014, 8.4, 0.2, x, 4.2, 0, galv)
  k.box('steel', 0.2, 8.4, 0.012, 0, 4.2, 0, galv)
  k.box('steel', 0.62, 0.55, 0.62, 0, 0.12, 0, '#9b8f7e')
  // cantilever: stay tube, bracket tube, register arm, brown insulators
  const c = 2.95
  k.rod('steel', [0, 7.75, 0.1], [0, 7.05, c * 0.96], 0.022, galv, 7)
  k.rod('steel', [0, 5.7, 0.1], [0, 7.05, c * 0.96], 0.03, galv, 7)
  k.rod('steel', [0, 6.02, 0.75], [0, 6.0, c + 0.55], 0.02, galv, 6)
  k.rod('steel', [0, 6.0, c + 0.55], [0, 5.62, c + 0.18], 0.013, galv, 5)
  const skirt = new THREE.CylinderGeometry(0.075, 0.095, 0.045, 10)
  for (let i = 0; i < 6; i++) {
    k.add('steel', skirt, '#4a1d12', { at: [0, 7.72 - i * 0.017, 0.2 + i * 0.07], turn: [Math.PI / 2 + 0.24, 0, 0] })
    k.add('steel', skirt, '#4a1d12', { at: [0, 5.76 + i * 0.033, 0.2 + i * 0.07], turn: [Math.PI / 2 - 0.45, 0, 0] })
  }
  k.box('steel', 0.26, 0.2, 0.01, 0, 2.15, 0.11, '#d9d2bd')
  const paint: N = (attribute as any)('paint', 'vec4')
  const steel = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.35 })
  {
    const n = mx_noise_float(positionWorld.mul(vec3(5, 1.1, 5)))
    steel.colorNode = mix(paint.rgb, color('#6a3f22'), smoothstep(0.1, 0.6, n).mul(0.6))
  }
  const N_MASTS = 25
  const at = Array.from({ length: N_MASTS }, (_, i) => FIRST + (i - 15) * SPAN)
  const masts = new THREE.InstancedMesh(k.done().steel, steel, N_MASTS)
  const o = new THREE.Object3D()
  const r = random('mast')
  at.forEach((x, i) => { o.position.set(x, ground(x, MAST_Z) - 0.05, MAST_Z); o.rotation.set(r.range(-0.006, 0.006), 0, r.range(-0.008, 0.008)); o.updateMatrix(); masts.setMatrixAt(i, o.matrix) })
  masts.castShadow = true
  masts.receiveShadow = true
  masts.frustumCulled = false
  scene.add(masts)

  // --- the wires over the line. They bounce when the bow goes under and hum for a while after.
  const high = RAIL_Y + 5.55
  const stir: (run: N, p: N) => N = (_run, p) => {
    const past = air.nose.sub(17).sub(p.x)
    const lift = past.max(-2).mul(-0.12).exp().mul(smoothstep(-1, 1, past)).mul(0.07).add(smoothstep(-26, 0, past).mul(smoothstep(4, 0, past)).mul(0.09))
    const hum = sin(past.mul(0.9).sub(st.uTime.mul(9))).mul(smoothstep(0, 5, past)).mul(past.max(0).mul(-0.006).exp()).mul(0.018)
    return vec3(0, lift.add(hum), 0)
  }
  const copper = strandMaterial(0.0062, air, '#2e2620', 0.5, stir), dropper = strandMaterial(0.003, air, '#241d18', 0.02, stir)
  const contact: THREE.Vector3[] = [], carry: THREE.Vector3[] = []
  for (let i = 0; i < N_MASTS - 1; i++) {
    const parts = 18
    const zig = i % 2 ? 0.2 : -0.2
    for (let j = 0; j < parts; j++) {
      const q = j / parts
      const x = at[i] + q * SPAN
      const z = TRACK_Z + zig + (-2 * zig) * q
      contact.push(new THREE.Vector3(x, high + 0.02 - sag(q) * 0.05, z))
      carry.push(new THREE.Vector3(x, high + 1.32 - sag(q) * 0.92, z * 0.02 + TRACK_Z * 0.98))
    }
  }
  scene.add(strand(contact, 0.0062, copper), strand(carry, 0.006, copper))
  for (let i = 10; i < 21; i++) for (let j = 1; j < 7; j++) {
    const q = j / 7
    const x = at[i] + q * SPAN, zig = i % 2 ? 0.2 : -0.2
    const z = TRACK_Z + zig - 2 * zig * q
    scene.add(strand([new THREE.Vector3(x, high + 1.32 - sag(q) * 0.92, TRACK_Z), new THREE.Vector3(x, high - sag(q) * 0.05, z)], 0.003, dropper))
  }
  // the old telegraph line along the far side, half its insulators gone
  return { mastX: at }
}

/** A colour-light signal beside the line. It is green until the train takes the section, then red, then yellow. */
export function signal(st: Stage, air: Air) {
  const x = -33, z = TRACK_Z + 2.9
  const k = kit()
  k.add('steel', new THREE.CylinderGeometry(0.075, 0.085, 4.4, 12), '#b9b4a6', { at: [0, 2.2, 0] })
  k.box('steel', 0.5, 0.5, 0.5, 0, 0.1, 0, '#9b8f7e')
  k.box('steel', 0.09, 1.3, 0.46, 0, 4.7, 0, '#15130f')
  k.box('steel', 0.02, 1.6, 0.66, -0.06, 4.7, 0, '#15130f')
  const hood = new THREE.CylinderGeometry(0.115, 0.115, 0.26, 14, 1, true, 0, Math.PI * 1.25)
  for (let i = 0; i < 3; i++) k.add('steel', hood, '#15130f', { at: [0.17, 5.1 - i * 0.4, 0], turn: [0, 2.6, Math.PI / 2] })
  for (let i = 0; i < 11; i++) k.rod('steel', [-0.1, 0.5 + i * 0.32, -0.42], [-0.1, 0.5 + i * 0.32, -0.12], 0.011, '#8a857a', 5)
  for (const e of [-0.42, -0.12]) k.rod('steel', [-0.1, 0.2, e], [-0.1, 4.1, e], 0.014, '#8a857a', 5)
  k.box('steel', 0.3, 0.85, 0.55, 0.2, 0.55, 0.9, '#8f8b7c')
  const paint: N = (attribute as any)('paint', 'vec4')
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.65, side: THREE.DoubleSide })
  m.colorNode = paint.rgb
  const post = new THREE.Mesh(k.done().steel, m)
  const g = new THREE.Group()
  g.position.set(x, ground(x, z), z)
  g.rotation.y = -0.42
  post.castShadow = true
  post.receiveShadow = true
  g.add(post)
  const on = [0, 1, 2].map(() => uniform(0))
  const colors = [[3.2, 1.5, 0.12], [0.12, 2.6, 0.9], [3.4, 0.16, 0.06]]
  const flares: THREE.Mesh[] = []
  for (let i = 0; i < 3; i++) {
    const c = vec3(...(colors[i] as [number, number, number]))
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 18), new THREE.MeshBasicNodeMaterial())
    ;(lens.material as any).colorNode = c.mul(on[i].mul(3).add(0.006))
    lens.position.set(0.055, 5.1 - i * 0.4, 0)
    lens.rotation.y = Math.PI / 2
    const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    const d = float(1).sub(uv().sub(0.5).length().mul(2)).clamp(0, 1)
    ;(flare.material as any).colorNode = c.mul(pow(d, 3).mul(0.12).add(pow(d, 16))).mul(on[i])
    flare.position.set(0.2, 5.1 - i * 0.4, 0)
    flare.renderOrder = 6
    flares.push(flare)
    g.add(lens, flare)
  }
  st.scene.add(g)
  const q = new THREE.Quaternion()
  return {
    step(dt: number, nose: number, after: number, evening: number) {
      const taken = nose > x
      const want = [taken && after > 26 ? 1 : 0, !taken ? 1 : 0, taken && after <= 26 ? 1 : 0]
      on.forEach((u, i) => { u.value += (want[i] - u.value) * Math.min(1, dt * 9) })
      g.getWorldQuaternion(q).invert()
      for (const f of flares) { f.quaternion.copy(q).multiply(st.camera.quaternion); f.scale.setScalar(0.8 + evening * 0.6) }
    },
  }
  void air
}
