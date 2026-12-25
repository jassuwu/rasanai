import * as THREE from 'three/webgpu'
import { color, mix, mx_noise_float, positionWorld, sin, smoothstep, texture, uniform, vec3, normalMap, vec2, normalWorld, abs } from './tsl.ts'
import { maps } from '@core/assets'
import { drift, random, spring } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Air } from './air.ts'
import { FENCE_Z, ground } from './plan.ts'
import { strand, strandMaterial } from './wires.ts'

type N = any
export const WIRES = [0.3, 0.56, 0.82, 1.08, 1.33]
const POSTS = [-13.1, -10.0, -6.9, -4.05, -1.18, 1.92, 4.85, 7.9, 10.9, 14]

/** Split granite posts and four strands of wire, the way fields are fenced here. */
export async function fence(st: Stage, air: Air) {
  const { scene } = st
  const rock = await maps('granite_wall')
  const r = random('fence')
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 })
  {
    const p: N = positionWorld
    const w = abs(normalWorld as N)
    const at = mix(p.xy, p.zy, smoothstep(0.4, 0.6, w.x)).mul(vec2(1.1, 0.6))
    const n = mx_noise_float(p.mul(4)), n2 = mx_noise_float(p.mul(vec3(26, 26, 26)))
    const grey = mix(color('#8d8375'), color('#b3a58f'), n.add(0.5))
    const lichen = smoothstep(0.25, 0.5, mx_noise_float(p.mul(9).add(4))).mul(smoothstep(0.2, 1.2, p.y))
    material.colorNode = mix(grey.mul(texture(rock.map, at).r.mul(1.1).add(0.55)), color('#a99a58'), lichen.mul(0.5)).mul(n2.mul(0.22).add(0.95)).mul(smoothstep(-0.05, 0.45, p.y).mul(0.5).add(0.5))
    material.normalNode = (normalMap as any)(texture(rock.normalMap, at), vec2(1.3))
  }
  const posts: { x: number; z: number; lean: number; top: number }[] = []
  POSTS.forEach((x, i) => {
    const h = r.range(1.64, 1.86)
    const g = new THREE.BoxGeometry(0.17, h, 0.13, 5, 14, 4)
    const p = g.attributes.position
    const v = new THREE.Vector3()
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j)
      const k = v.y / h + 0.5
      // Hand-split stone: no edge is straight, the top is broken off.
      const round = 1 - 0.1 * Math.pow(Math.abs(v.x) / 0.085, 3) * Math.pow(Math.abs(v.z) / 0.065, 3)
      v.x = v.x * round * (1.12 - k * 0.24) + drift(v.y * 5 + v.z * 9, i * 7 + 1) * 0.012 + drift(v.y * 17, i * 7 + 2) * 0.006
      v.z = v.z * round * (1.1 - k * 0.2) + drift(v.y * 6 + v.x * 11, i * 7 + 3) * 0.011
      if (k > 0.97) v.y += drift(v.x * 21, i) * 0.028 + drift(v.z * 25, i + 50) * 0.02 - 0.01
      p.setXYZ(j, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    const lean = r.range(-0.05, 0.05)
    const z = FENCE_Z + r.range(-0.05, 0.05)
    const mesh = new THREE.Mesh(g, material)
    mesh.position.set(x, ground(x, z) + h / 2 - 0.22, z)
    mesh.rotation.set(r.range(-0.035, 0.035), r.range(-0.3, 0.3), lean)
    mesh.castShadow = true
    mesh.receiveShadow = true
    scene.add(mesh)
    posts.push({ x, z, lean, top: mesh.position.y + h / 2 })
  })

  /** A plucked wire: where, how hard, and it rings down. */
  const pluck = WIRES.map((_, w) => ({ at: uniform(0), amount: uniform(0), phase: uniform(0), pitch: uniform(31 + w * 5), s: spring(0, 7, 0.965) }))
  const rusty = '#6b5a48'
  WIRES.forEach((y, w) => {
    const u = pluck[w]
    const shake = (_run: N, p: N): N => {
      const near = p.x.sub(u.at).abs().mul(-0.7).exp()
      const past = air.nose.sub(p.x)
      const buffet = smoothstep(-4, 6, past).mul(smoothstep(-560, -470, past.negate())).mul(sin(st.uTime.mul(u.pitch).add(p.x.mul(2.2)))).mul(0.0035)
      return vec3(0, u.amount.mul(near).add(buffet), buffet.mul(0.8))
    }
    const mat = strandMaterial(0.0027, air, rusty, 0.4, shake, 330), dull = strandMaterial(0.00165, air, rusty, 0.09, shake)
    const barbs: THREE.Vector3[][] = []
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i], b = posts[i + 1]
      const pts: THREE.Vector3[] = []
      const slack = r.range(0.012, 0.05) * (w === 1 ? 1.8 : 1)
      const at = (k: number) => new THREE.Vector3(a.x + (b.x - a.x) * k + 0.0, ground(a.x, a.z) * (1 - k) + ground(b.x, b.z) * k + y - 4 * k * (1 - k) * slack + (a.lean * (1 - k) + b.lean * k) * 0.1, a.z + (b.z - a.z) * k + 0.075)
      for (let j = 0; j <= 22; j++) pts.push(at(j / 22))
      scene.add(strand(pts, 0.0027, mat))
      if (w !== 1) for (let d = 0.07; d < b.x - a.x; d += 0.125 + r.range(-0.01, 0.01)) {
        const c = at(d / (b.x - a.x))
        const t = r() * 6.28
        barbs.push([c.clone().add(new THREE.Vector3(-0.004, Math.cos(t) * 0.013, Math.sin(t) * 0.013)), c.clone().add(new THREE.Vector3(0.004, -Math.cos(t) * 0.013, -Math.sin(t) * 0.013))])
        barbs.push([c.clone().add(new THREE.Vector3(0.006, Math.cos(t + 1.4) * 0.013, Math.sin(t + 1.4) * 0.013)), c.clone().add(new THREE.Vector3(-0.002, -Math.cos(t + 1.4) * 0.013, -Math.sin(t + 1.4) * 0.013))])
      }
      // wound twice round the post and twisted off
      const coil: THREE.Vector3[] = []
      for (let j = 0; j <= 26; j++) { const t = (j / 26) * Math.PI * 4.2; coil.push(new THREE.Vector3(a.x + Math.cos(t) * 0.098, ground(a.x, a.z) + y + (j / 26 - 0.5) * 0.02, a.z + Math.sin(t) * 0.08)) }
      scene.add(strand(coil, 0.0016, dull))
    }
    if (barbs.length) scene.add(many(barbs, dull))
  })
  return {
    posts,
    /** Plucks the wire nearest to a point. Returns which one, or -1. */
    pluck(x: number, y: number, hard: number) {
      const base = ground(x, FENCE_Z)
      let best = -1, d = 0.1
      WIRES.forEach((h, i) => { const e = Math.abs(base + h - y); if (e < d) { d = e; best = i } })
      if (best >= 0) { pluck[best].at.value = x; pluck[best].s.kick(hard) }
      return best
    },
    step(dt: number) { for (const p of pluck) { p.s.step(dt); p.amount.value = p.s.value } },
  }
}

/** Many short wires in one draw. */
function many(list: THREE.Vector3[][], material: THREE.Material) {
  const parts = list.map((p) => strand(p, 0, material).geometry)
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0)
  const out = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['along', 3], ['side', 1], ['run', 1]] as const) {
    const a = new Float32Array(total * size)
    let at = 0
    for (const g of parts) { a.set(g.attributes[name].array as Float32Array, at); at += g.attributes[name].array.length }
    out.setAttribute(name, new THREE.BufferAttribute(a, size))
  }
  const idx: number[] = []
  let base = 0
  for (const g of parts) { for (const i of g.index!.array) idx.push(i + base); base += g.attributes.position.count }
  out.setIndex(idx)
  const m = new THREE.Mesh(out, material)
  m.frustumCulled = false
  return m
}
