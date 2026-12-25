import * as THREE from 'three/webgpu'
import {
  attribute, cameraPosition, cameraViewMatrix, cos, cross, float, Fn, instancedArray, instanceIndex, max, mix, normalize, positionGeometry, positionPrevious,
  sin, smoothstep, uniform, varying, vec2, vec3, vec4,
} from './tsl.ts'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { pixel } from './air.ts'
import { BladeMaterial, clumps, type Wind } from './grass.ts'
import { ground, TRACK_Z } from './plan.ts'

type N = any

/** Kaash: grass taller than a child, with a white plume that keeps the light after everything else has let go of it. */
export function kaash(st: Stage, w: Wind) {
  const r = random('plumes')
  const lists: number[][] = [[], []]
  /** Where the near plumes are, for the seeds that come off them. */
  const heads: number[] = []
  for (const c of clumps) {
    const close = Math.hypot(c.x, c.z) < 17
    const n = Math.round(c.r * c.r * (close ? 21 : 7) + 6)
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * c.r
      const x = c.x + Math.cos(a) * d * 1.3, z = c.z + Math.sin(a) * d * 0.8
      if (Math.abs(z - TRACK_Z) < 3.9 || Math.hypot(x, z) < 2.2) continue
      const h = r.range(1.2, 2.0) * (1 - 0.26 * (d / c.r))
      lists[close ? 0 : 1].push(x, ground(x, z), z, h, r() * 6.28, r.range(0.05, 0.3), r(), r.range(0.3, 0.52))
      if (close) heads.push(x, ground(x, z) + h * 0.93, z)
    }
  }
  const steps: { step: N; dt: N }[] = []
  lists.forEach((list, level) => {
    const n = list.length / 8
    const root = new Float32Array(n * 4), form = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) { root.set(list.slice(i * 8, i * 8 + 4), i * 4); form.set(list.slice(i * 8 + 4, i * 8 + 8), i * 4) }

    // Silk: fine strands on a spine, so the edge is soft from anywhere. The shader spreads them.
    const pos: number[] = [], info: number[] = [], idx: number[] = []
    const hairs = level ? 15 : 84
    for (let i = 0; i < hairs; i++) {
      const k = i / (hairs - 1)
      const len = (0.16 + 0.84 * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.62) * 0.93 + 0.1), 0.8)) * r.range(0.7, 1.1)
      const b = pos.length / 3
      for (const [s, t] of [[-1, 0], [1, 0], [-1, 0.5], [1, 0.5], [0, 1]]) { pos.push(s, t, k); info.push(i * 2.39996, len, r(), 1) }
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4)
    }
    const strip = (parts: number, a: number, len: number, kind: number) => {
      for (let j = 0; j <= parts; j++) { const b = pos.length / 3; for (const s of [-1, 1]) { pos.push(s, j / parts, 0); info.push(a, len, r(), kind) } if (j < parts) idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) }
    }
    strip(level ? 3 : 6, 0, 1, 0)
    for (let i = 0; i < (level ? 2 : 6); i++) strip(level ? 2 : 5, i * 1.9 + r(), r.range(0.42, 0.8), 2)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
    g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4))
    g.setIndex(idx)

    const roots: N = instancedArray(root, 'vec4'), forms: N = instancedArray(form, 'vec4'), state: N = instancedArray(n, 'vec4')
    const dt = uniform(1 / 60)
    steps.push({
      dt, step: (Fn as any)(() => {
        const b = roots.element(instanceIndex), f = forms.element(instanceIndex), v = state.element(instanceIndex)
        const force = w.push(b.xz, f.z).mul(1.15)
        // Tall and top-heavy: slow to go, slow to come back, and it overshoots.
        const stiff = mix(float(5.2), float(3.6), f.z)
        const acc = force.sub(v.xy).mul(stiff.mul(stiff)).sub(v.zw.mul(stiff.mul(0.3)))
        const vel = v.zw.add(acc.mul(dt)).toVar()
        const at = v.xy.add(vel.mul(dt)).toVar()
        const far = at.length().max(1e-4)
        at.mulAssign(far.min(1.7).div(far))
        v.assign(vec4(at, vel))
      })().compute(n),
    })

    const b = roots.toAttribute(), f = forms.toAttribute(), s = state.toAttribute()
    const info4: N = (attribute as any)('info', 'vec4')
    const kind = info4.w
    const edge = positionGeometry.x, t = positionGeometry.y, k = positionGeometry.z
    const isHair = kind.greaterThan(0.5).and(kind.lessThan(1.5))
    const isLeaf = kind.greaterThan(1.5)
    const h = b.w
    const place = Fn(() => {
      const lean = vec2(cos(f.x), sin(f.x)).mul(f.y)
      const bend = lean.add(s.xy).toVar()
      const much = bend.length().max(1e-4)
      const way = bend.div(much)
      const spine = (q: N): N => {
        const ang = much.min(1.7).mul(q.mul(0.75).add(0.25))
        const out = sin(ang.mul(q)).mul(h).mul(q)
        return vec3(way.x.mul(out), cos(ang.mul(q)).mul(h).mul(q), way.y.mul(out)).add(b.xyz)
      }
      const plume = f.w.div(h)
      const at = float(1).sub(plume.mul(float(1).sub(k)))
      const foot = spine(at), up = normalize(spine(at.add(0.03)).sub(spine(at.sub(0.03))))
      const a = info4.x.add(f.x)
      const ring = vec3(cos(a), 0, sin(a))
      const len = info4.y.mul(f.w).mul(0.33)
      // Every hair starts up along the spine and then lets the wind have it.
      const drift = vec3(s.x, -0.12, s.y).mul(0.75).add(vec3(0.2, -0.1, 0.06))
      const shiver = sin(st.uTime.mul(info4.z.mul(5).add(6)).add(info4.x)).mul(0.05).mul(s.zw.length().add(0.25))
      const hair = foot.add(up.mul(t.mul(0.95)).add(ring.mul(t.mul(0.27).add(shiver.mul(t)))).add(drift.mul(t.mul(t))).mul(len))
      const stalk = spine(t.mul(0.985))
      const la = info4.x.add(f.x)
      const lw = vec3(cos(la), 0, sin(la))
      const lh = h.mul(info4.y)
      const leaf = b.xyz.add(vec3(s.x, 0, s.y).mul(lh).mul(t.mul(t)).mul(0.8)).add(lw.mul(lh).mul(t.mul(t)).mul(0.5)).add(vec3(0, 1, 0).mul(lh).mul(t.sub(t.pow(3).mul(0.38))))
      const p = isHair.select(hair, isLeaf.select(leaf, stalk)).toVar()
      const eye = p.sub(cameraPosition)
      const dist = eye.length()
      const along = isHair.select(up.add(ring.mul(0.6)), vec3(0, 1, 0))
      const across = normalize(cross(along, eye))
      const thin = isHair.select(float(level ? 0.006 : 0.0011).mul(float(1).sub(t.mul(0.6))), isLeaf.select(float(0.007).mul(float(1).sub(t.mul(0.93))), float(0.0034).sub(t.mul(0.0016))))
      const wide = max(thin, dist.mul(pixel).mul(0.4))
      const q = p.add(across.mul(edge).mul(wide))
      const high = p.y.sub(b.y).div(h).clamp(0, 1)
      ;(positionPrevious as N).assign(q.sub(vec3(s.z, 0, s.w).mul(dt).mul(high.mul(high)).mul(h)))
      return q
    })
    const m = new BladeMaterial({ side: THREE.DoubleSide })
    m.positionNode = place()
    m.normalNode = cameraViewMatrix.mul(vec4(varying(normalize(vec3(sin(info4.x.add(f.x)), 0.4, cos(info4.x.add(f.x))))), 0)).xyz.normalize()
    const silk = varying(isHair.select(float(1), float(0)))
    const lift = varying(t)
    const own = varying(f.z)
    const stalkC = mix(vec3(0.05, 0.075, 0.016), vec3(0.3, 0.23, 0.085), lift)
    m.colorNode = mix(stalkC, mix(vec3(0.36, 0.29, 0.2), vec3(0.5, 0.44, 0.35), own).mul(lift.mul(0.75).add(0.4)), silk)
    m.through = mix(float(0.9), float(1.05), silk)
    m.sheen = mix(float(0.7), float(0.5), silk)
    m.aoNode = mix(smoothstep(0, 0.7, lift), float(0.9), silk)
    const mesh = new THREE.Mesh(g, m)
    ;(mesh as any).count = n
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    st.scene.add(mesh)
  })
  return {
    heads: new Float32Array(heads),
    step(dt: number) { for (const x of steps) { x.dt.value = Math.min(dt, 1 / 30); st.renderer.compute(x.step) } },
  }
}
