import * as THREE from 'three/webgpu'
import {
  cameraPosition, cos, cross, dot, exp, float, Fn, hash, instancedArray, instanceIndex, max, mix, mx_noise_float, normalize, positionGeometry,
  positionPrevious, positionViewDirection, pow, sin, smoothstep, storage, uniform, varying, vec2, vec3, vec4, diffuseColor, normalView, cameraViewMatrix,
} from './tsl.ts'
import { random, smooth } from '@core/feel'
import type { Stage } from '@core/stage'
import { pixel, type Air } from './air.ts'
import { ground, LENGTH, SPEED, TRACK_Z } from './plan.ts'

type N = any

/** Sun through a leaf. A blade is bright when the light is behind it, which in this place it always is. */
class BladeLight extends THREE.LightingModel {
  constructor(private o: { through: N; sheen: N }) { super() }
  direct({ lightDirection: L, lightColor, reflectedLight }: any) {
    const V: N = positionViewDirection
    const n: N = normalView
    const c: N = diffuseColor.rgb
    const face = dot(n, L)
    const front = face.max(0).mul(0.42)
    const back = face.negate().max(0).mul(0.5).add(0.14)
    const toward = pow(dot(V.negate(), L).max(0), 5)
    const glow = c.mul(vec3(1.18, 1.08, 0.5)).mul(back.add(toward.mul(0.85))).mul(this.o.through)
    const h = normalize((L as N).add(V))
    const spec = pow(dot(n, h).abs(), 26).mul(this.o.sheen)
    reflectedLight.directDiffuse.addAssign(c.mul(front).add(glow).mul(lightColor).mul(1 / Math.PI))
    reflectedLight.directSpecular.addAssign((lightColor as N).mul(spec).mul(0.05))
  }
  indirect(builder: any) {
    const { irradiance, reflectedLight, ambientOcclusion } = builder.context
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(1 / Math.PI).mul(ambientOcclusion ?? 1))
  }
}
export class BladeMaterial extends THREE.MeshPhysicalNodeMaterial {
  through: N = float(1)
  sheen: N = float(1)
  setupLightingModel(): any { return new BladeLight(this) }
}

/** The air, for anything that bends: a breeze that comes in patches, and the train. */
export function wind(st: Stage, air: Air) {
  const speed = uniform(1)
  const hand = uniform(new THREE.Vector4(0, -10, 0, 0))
  const handPush = uniform(new THREE.Vector2())
  const push = Fn(([p, seed]: N[]) => {
    const t = st.uTime
    // breeze
    const roll = p.mul(0.055).add(vec2(t.mul(-0.34), t.mul(0.11)))
    const patch = mx_noise_float(roll).mul(0.62).add(mx_noise_float(p.mul(0.19).add(vec2(t.mul(-0.62), t.mul(0.2)))).mul(0.38))
    const gust = smoothstep(-0.35, 0.6, patch).mul(speed)
    const quick = sin(t.mul(seed.mul(2.3).add(4.1)).add(seed.mul(40)))
    const out: N = vec2(0.86, 0.3).mul(gust.mul(0.42).add(0.05)).add(vec2(quick, quick.mul(0.6)).mul(gust.mul(0.09).add(0.012))).toVar()
    // the train
    const side = p.y.sub(TRACK_Z)
    const d = side.abs().sub(1.7).max(0)
    const past = air.nose.sub(p.x)
    const left = past.sub(LENGTH)
    const near = float(1).div(d.mul(d).div(30).add(1))
    const away = side.sign()
    const bow = exp(past.add(1.5).div(5.5).pow(2).negate())
    const during = smoothstep(-1.5, 5, past).mul(smoothstep(3, -5, left))
    const churnAt = vec2(p.x.mul(0.17).sub(t.mul(SPEED * 0.115)), p.y.mul(0.24))
    const churn = mx_noise_float(churnAt)
    const churn2 = mx_noise_float(churnAt.mul(2.3).add(5))
    // Each carriage end drags a pocket of air past.
    const beat = cos(past.sub(20).div(22.3).mul(Math.PI * 2)).mul(0.5).add(0.5).pow(3)
    const wake = smoothstep(-4, 3, left).mul(exp(left.max(0).div(-46)))
    const swirl = smoothstep(-2, 12, left).mul(exp(left.max(0).div(-150)))
    // It thrashes, it does not lie down: every blade is thrown over and comes up again, none of them together.
    const whip = sin(t.mul(seed.mul(6).add(8.5)).add(seed.mul(61)).add(p.x.mul(0.9))).mul(churn2.abs().mul(0.9).add(0.35))
    const force = vec2(
      bow.mul(0.75).add(during.mul(churn.mul(1.05).add(beat.mul(0.4)).add(whip.mul(0.62)).add(0.42))).add(wake.mul(1.3)).add(swirl.mul(churn.mul(1.1))),
      away.mul(bow.mul(1.5).add(during.mul(churn2.mul(0.9).add(whip.mul(0.3)).add(0.12))).sub(wake.mul(0.65))).add(swirl.mul(churn2.mul(0.9))),
    )
    out.addAssign(force.mul(near).mul(1.75))
    // a hand going through it
    const toHand = p.sub(hand.xy)
    out.addAssign((handPush as N).mul(exp(dot(toHand, toHand).mul(-7))).mul(hand.w))
    return out
  })
  return { push, speed, hand, handPush }
}
export type Wind = ReturnType<typeof wind>

interface Patch { count: number; from: number; to: number; segments: number; tall: [number, number]; wide: number }

const SPREAD: [number, number] = [-Math.PI * 0.5 - 1.72, -Math.PI * 0.5 + 1.45]
/** The grass goes on further round to the right, where the eye follows the last carriage. */
const SLICES = 11, ROUND: [number, number] = [SPREAD[0], SPREAD[1] + 0.36]

/** Kaash stands in loose clumps, never evenly. The same clumps thin out the grass beneath them. */
export const clumps = (() => {
  const r = random('kaash')
  const out: { x: number; z: number; r: number }[] = []
  // placed by eye: a stand on the left that the line disappears behind, a few at the right edge, a gap to look through
  out.push({ x: -6.4, z: -4.3, r: 1.1 }, { x: -8.8, z: -5.4, r: 1.5 }, { x: -4.6, z: -5.9, r: 0.55 }, { x: 3.4, z: -3.7, r: 0.9 }, { x: 5.6, z: -5.1, r: 1.4 }, { x: -13, z: -5.8, r: 1.7 }, { x: 9.5, z: -4.6, r: 1.6 }, { x: 1.6, z: -6.5, r: 0.45 })
  for (let i = 0; i < 90; i++) {
    const a = r.range(...SPREAD), d = r.range(18, 95)
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    if (Math.abs(z - TRACK_Z) < 5.2) continue
    out.push({ x, z, r: r.range(0.8, 3.2) })
  }
  return out
})()

export async function grass(st: Stage, air: Air, w: Wind, density = 1) {
  const patches: Patch[] = [
    { count: 51000, from: 0.55, to: 7.5, segments: 6, tall: [0.42, 0.98], wide: 0.0052 },
    { count: 117000, from: 6.5, to: 26, segments: 3, tall: [0.38, 0.9], wide: 0.0085 },
    { count: 111000, from: 24, to: 150, segments: 2, tall: [0.4, 0.95], wide: 0.022 },
  ]
  const meshes: THREE.Mesh[] = []
  const steps: N[] = []
  const r = random('grass')
  for (const [level, q] of patches.entries()) {
    const n = Math.round(q.count * density)
    const root = new Float32Array(n * 4)
    const form = new Float32Array(n * 4)
    let i = 0
    while (i < n) {
      const a = r.range(...ROUND)
      // even screen density: closer rings get more per square metre
      const k = r()
      const d = q.from * Math.pow(q.to / q.from, level === 0 ? Math.pow(k, 0.72) : Math.pow(k, 0.8))
      const x = Math.cos(a) * d, z = Math.sin(a) * d
      const track = Math.abs(z - TRACK_Z)
      if (track < 3.15) { if (track > 2 && r.chance(0.04)) {} else continue }
      const bank = 1 - smooth(track, 3, 5.4)
      // a worn place where people stand
      const worn = smooth(Math.hypot(x * 0.8, (z - 0.1) * 1.1), 0.5, 1.5)
      const bushy = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 1.3) * 1.7) * Math.sin(z * 0.8 + x * 0.35)
      const h = (q.tall[0] + (q.tall[1] - q.tall[0]) * (r() * 0.6 + bushy * 0.4)) * (1 - bank * 0.62) * (0.3 + 0.7 * worn)
      root.set([x, ground(x, z) - 0.02, z, h], i * 4)
      form.set([r() * Math.PI * 2, 0.06 + r() * r() * 0.5, r(), bushy], i * 4)
      i++
    }
    // In slices of the view, so that what stands behind the visitor is never sent. What grows at their feet is a slice of its own.
    const slices: number[][] = Array.from({ length: SLICES + 1 }, () => [])
    for (let k = 0; k < n; k++) {
      const x = root[k * 4], z = root[k * 4 + 2]
      let a = Math.atan2(z, x)
      while (a < ROUND[0]) a += Math.PI * 2
      slices[Math.hypot(x, z) < 1.8 ? SLICES : Math.min(SLICES - 1, Math.max(0, Math.floor(((a - ROUND[0]) / (ROUND[1] - ROUND[0])) * SLICES)))].push(k)
    }
    const root0 = root.slice(), form0 = form.slice()
    slices.flat().forEach((k, to) => { root.set(root0.subarray(k * 4, k * 4 + 4), to * 4); form.set(form0.subarray(k * 4, k * 4 + 4), to * 4) })
    const s = q.segments
    const g = new THREE.BufferGeometry()
    const pos: number[] = [], idx: number[] = []
    for (let j = 0; j <= s; j++) {
      const t = j / s
      if (j === s) pos.push(0, t, 0)
      else pos.push(-1, t, 0, 1, t, 0)
      if (j) { const b = (j - 1) * 2; if (j === s) idx.push(b, b + 1, b + 2); else idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 2 ? 1 : 0)), 3))
    g.setIndex(idx)

    const roots: N = instancedArray(root, 'vec4'), forms: N = instancedArray(form, 'vec4')
    /** xy where the tip has gone, zw how fast it is going. */
    const state: N = instancedArray(n, 'vec4')
    /** What was flattened and has not stood up again yet. */
    const bent: N = instancedArray(n, 'vec2')
    const dt = uniform(1 / 60)
    const step = (Fn as any)(() => {
      const b = roots.element(instanceIndex), f = forms.element(instanceIndex)
      const v = state.element(instanceIndex), lie = bent.element(instanceIndex)
      const force = w.push(b.xz, f.z).toVar()
      const stiff = mix(float(11), float(5.2), f.z).mul(float(0.7).div(b.w.max(0.25)).pow(0.5))
      const acc = force.add(lie).sub(v.xy).mul(stiff.mul(stiff)).sub(v.zw.mul(stiff.mul(0.42)))
      const vel = v.zw.add(acc.mul(dt)).toVar()
      const at = v.xy.add(vel.mul(dt)).toVar()
      const far = at.length().max(1e-4)
      at.mulAssign(far.min(2.1).div(far))
      v.assign(vec4(at, vel))
      const over = force.sub(vec2(0.3)).length().sub(0.75).max(0).min(1.2)
      const want = force.normalize().mul(over).mul(f.z.mul(0.5).add(0.35))
      const back = mix(float(0.035), float(0.16), hash(instanceIndex.add(77)))
      lie.assign(mix(lie, want, over.greaterThan(0.01).select(dt.mul(2.2), dt.mul(back))))
    })().compute(n)
    steps.push({ step, dt })

    const m = new BladeMaterial({ side: THREE.DoubleSide })
    const which: N = instanceIndex.add(uniform(0, 'uint').onObjectUpdate(({ object }: any) => object.userData.from))
    const read = (x: N): N => (storage as any)(x.value, 'vec4', n).toReadOnly().element(which)
    const sAttr = read(state), bAttr = read(roots), fAttr = read(forms)
    const t: N = positionGeometry.y
    const tint = varying(fAttr.w)
    const shade = varying(fAttr.z)
    const up = varying(t)
    const wide = mix(float(1), float(0.62), t).mul(smoothstep(-0.12, 0.2, t))
    const world = Fn(() => {
      const turn = fAttr.x
      const lean = vec2(cos(turn), sin(turn)).mul(fAttr.y)
      const bend = lean.add(sAttr.xy).toVar()
      const h = bAttr.w
      const amount = bend.length().max(1e-4)
      // A blade keeps its length: what it gains sideways it loses in height.
      const curl = amount.min(1.4)
      const ang = curl.mul(t.mul(0.55).add(0.45))
      const dirxz = bend.div(amount)
      const along = sin(ang.mul(t)).mul(h).mul(t.mul(0.35).add(0.65))
      const high = cos(ang.mul(t).mul(0.92)).mul(h).mul(t)
      const p = vec3(dirxz.x.mul(along), high, dirxz.y.mul(along)).add(bAttr.xyz)
      const eye = p.sub(cameraPosition)
      const dist = eye.length()
      const face = normalize(cross(vec3(0, 1, 0), eye))
      const own = vec3(cos(turn.add(1.3)), 0, sin(turn.add(1.3)))
      const across = normalize(mix(own, face, level === 0 ? smoothstep(0.8, 5, dist).mul(0.72) : float(0.8)))
      // Never thinner than most of a pixel, or it crawls.
      const width = max(float(q.wide).mul(shade.mul(0.5).add(0.75)), dist.mul(pixel).mul(0.56)).mul(wide)
      const vel3 = vec3(sAttr.z, 0, sAttr.w).mul(dt).mul(t.mul(t)).mul(h)
      const final = p.add(across.mul(positionGeometry.x).mul(width))
      ;(positionPrevious as N).assign(final.sub(vel3))
      return final
    })
    m.positionNode = world()
    const nrm = Fn(() => {
      const turn = fAttr.x
      const own = vec3(cos(turn.add(1.3)), 0, sin(turn.add(1.3)))
      const flat = vec3(own.z.negate(), 0.35, own.x)
      return normalize(flat.add(own.mul(positionGeometry.x).mul(0.55)).add(vec3(sAttr.x, 0, sAttr.y).mul(-0.3)))
    })
    m.normalNode = cameraViewMatrix.mul(vec4(varying(nrm()), 0)).xyz.normalize()
    // --- colour: this year's green low down, straw at the tips, a few dead ones
    const green = mix(vec3(0.044, 0.085, 0.014), vec3(0.105, 0.15, 0.028), shade)
    const straw = mix(vec3(0.235, 0.17, 0.058), vec3(0.36, 0.275, 0.115), shade)
    // The field is not one crop: damp hollows stay green, high ground has already gone over.
    const damp = varying(smoothstep(-0.25, 0.4, mx_noise_float(bAttr.xz.mul(0.085).add(3)).add(mx_noise_float(bAttr.xz.mul(0.31)).mul(0.45))))
    const dry = smoothstep(0.4, 1.1, tint.mul(0.5).add(shade.mul(0.5)).add(damp.mul(-0.55)).add(0.3))
    const foot = mix(float(0.1), float(1), smoothstep(0, level === 0 ? 0.55 : 0.4, up))
    m.colorNode = mix(green, straw, smoothstep(0.25, 1, up).mul(damp.mul(-0.2).add(0.5)).add(dry.mul(0.55)).clamp(0, 1)).mul(foot)
    m.through = smoothstep(0.05, 0.7, up).mul(1.12)
    m.sheen = up
    m.aoNode = mix(float(0.18), float(1), smoothstep(0, 0.75, up))
    let from = 0
    slices.forEach((list) => {
      if (!list.length) return
      const mesh = new THREE.Mesh(g, m)
      ;(mesh as any).count = list.length
      mesh.userData.from = from
      from += list.length
      const box = new THREE.Box3(), v = new THREE.Vector3()
      for (const k of list) box.expandByPoint(v.fromArray(root0, k * 4))
      // Room for a blade to lie down in the wind.
      ;(mesh as any).boundingSphere = box.expandByScalar(1).getBoundingSphere(new THREE.Sphere())
      mesh.receiveShadow = true
      st.scene.add(mesh)
      meshes.push(mesh)
    })
  }
  return {
    meshes,
    step(dt: number) { for (const s of steps) { s.dt.value = Math.min(dt, 1 / 30); st.renderer.compute(s.step) } },
  }
}
