/**
 * A tree outside, made of real leaves in the wind. They are drawn twice: once as a silhouette from the sun's side, which
 * the light function then blurs by the size of the sun, and once where you can see them through the glass.
 */
import * as THREE from 'three/webgpu'
import { Fn, attribute, float, mix, normalGeometry, positionGeometry, texture, uniform, uv, varying, vec2, vec3, vec4, vogelDiskSample } from 'three/tsl'
import { clamp, damp, drift, random, smooth } from '@core/feel'
import { reducedMotion, type Stage } from '@core/stage'
import { LEAF, leafTexture, light } from './sun.ts'

const NEAR = 420
const FAR = 1400
const N = NEAR + FAR

export interface Leaves {
  /** 0 still .. 1 a real gust. Sound listens to this. */
  gust: number
  /** Move the tree so that it stands between this sun and the window. */
  stand(): void
  /** Soft light left after the leaves at a point on the window, 0..1. */
  shade(u: number, v: number, radius: number): number
}

function leafShape() {
  // Folded a little along the midrib and curling down at the tip.
  const rows = 7
  const p: number[] = [], n: number[] = [], ix: number[] = [], t: number[] = []
  for (let i = 0; i <= rows; i++) {
    const k = i / rows
    const w = Math.pow(Math.sin(Math.PI * Math.pow(k, 0.72)), 0.85) * (1 - k * 0.25) * 0.5
    const drop = -0.22 * k * k
    p.push(-w, k, drop + w * 0.35, 0, k, drop, w, k, drop + w * 0.35)
    n.push(0.33, 0.2 * k, 0.94, 0, 0.3 * k, 0.95, -0.33, 0.2 * k, 0.94)
    t.push(0, k, 0.5, k, 1, k)
    if (i < rows) { const a = i * 3; ix.push(a, a + 1, a + 4, a, a + 4, a + 3, a + 1, a + 2, a + 5, a + 1, a + 5, a + 4) }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2))
  g.setIndex(ix)
  return g
}

export function leaves(st: Stage): Leaves {
  const rnd = random('ficus')
  const shape = leafShape()
  const at = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)
  const turn = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)
  const size = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)
  at.setUsage(THREE.DynamicDrawUsage)
  turn.setUsage(THREE.DynamicDrawUsage)
  shape.setAttribute('leafAt', at)
  shape.setAttribute('leafTurn', turn)
  shape.setAttribute('leafSize', size)
  shape.instanceCount = N

  // --- where things grow, in window space: u, v and how far outside
  const home = new Float32Array(N * 3)
  const branch = new Uint8Array(N)
  const rest: THREE.Quaternion[] = []
  const phase = new Float32Array(N)
  const e = new THREE.Euler()
  const twigs = [
    { u: 0.95, v: 2.75, du: -1.25, dv: -1.05, z: 2.1 }, { u: 0.98, v: 1.75, du: -0.95, dv: -0.72, z: 1.7 },
    { u: -0.15, v: 2.95, du: -0.42, dv: -1.25, z: 2.6 }, { u: 0.80, v: 1.02, du: -0.72, dv: -0.42, z: 1.5 },
  ]
  let i = 0
  const put = (u: number, v: number, z: number, b: number, w: number, l: number, tone: number, q: THREE.Quaternion) => {
    home[i * 3] = u; home[i * 3 + 1] = v; home[i * 3 + 2] = z
    branch[i] = b; phase[i] = rnd() * 6.283; rest.push(q)
    size.setXYZW(i, w, l, tone, 0)
    i++
  }
  const wild = (droop: number) => new THREE.Quaternion().setFromEuler(e.set(rnd.range(-0.9, 0.9), rnd.range(-1.2, 1.2), Math.PI * droop + rnd.normal() * 0.7))
  twigs.forEach((t, b) => {
    const len = Math.hypot(t.du, t.dv)
    const lean = Math.atan2(t.dv, t.du) - Math.PI / 2
    put(t.u, t.v, t.z, b, 0.0065, len * 1.02, 0, new THREE.Quaternion().setFromEuler(e.set(0, 0, lean)))
    const n = Math.round((NEAR - 40) * [0.32, 0.27, 0.22, 0.19][b])
    for (let j = 0; j < n; j++) {
      const k = Math.pow(rnd(), 0.8)
      const side = rnd.chance(0.5) ? 1 : -1
      const out = Math.abs(rnd.normal()) * 0.11 * side
      const l = rnd.range(0.055, 0.105)
      put(t.u + t.du * k - (t.dv / len) * out, t.v + t.dv * k + (t.du / len) * out + 0.02, t.z + rnd.normal() * 0.16, b, l * rnd.range(0.4, 0.52), l, rnd.range(0.4, 1), wild(1 + side * 0.18))
    }
  })
  while (i < NEAR) put(rnd.range(-0.9, 0.9), rnd.range(2.2, 2.9), rnd.range(2, 3), 2, 0.034, 0.075, rnd(), wild(1))
  while (i < N) {
    // The crown further off: clumps with holes between them. The holes are what make round suns on the floor.
    const u = rnd.range(-1.0, 1.0), v = rnd.range(0.12, 3.0)
    const clump = Math.sin(u * 4.1 + 1.2) * Math.sin(v * 3.3 + u * 1.7 + 0.4) + Math.sin(u * 9.0 - v * 7.1) * 0.45
    const want = smooth(clump + (v - 1.35) * 0.42 + Math.abs(u + 0.05) * 0.3, -0.05, 0.6)
    if (rnd() > want) continue
    const l = rnd.range(0.08, 0.135)
    put(u, v, rnd.range(3.7, 5.2), 4 + rnd.int(0, 3), l * 0.5, l, rnd(), wild(1))
  }

  // --- drawing
  const a = attribute('leafAt', 'vec4') as any, q = attribute('leafTurn', 'vec4') as any, s = attribute('leafSize', 'vec4') as any
  const spin = (p: any) => p.add(q.xyz.cross(q.xyz.cross(p).add(p.mul(q.w))).mul(2))
  const world = spin(positionGeometry.mul(vec3(s.x.mul(1.35), s.y, s.x.mul(2)))).add(a.xyz)
  const flat = new THREE.NodeMaterial()
  const along = light.L.xy.div(light.L.z)
  const onWindow = world.xy.sub(along.mul(world.z)).sub(vec2(LEAF.x0, LEAF.y0)).div(vec2(LEAF.w, LEAF.h))
  flat.vertexNode = vec4(onWindow.mul(2).sub(1), 0.5, 1)
  const far = a.w
  // A leaf lets a little light through, a twig none.
  flat.fragmentNode = vec4(mix(float(0.07), float(1), far), mix(float(1), float(0.05), far), 1, 1)
  flat.blending = THREE.MultiplyBlending
  flat.transparent = true
  flat.premultipliedAlpha = true
  flat.depthTest = flat.depthWrite = false
  flat.side = THREE.DoubleSide
  const stencil = new THREE.Mesh(shape, flat)
  stencil.frustumCulled = false
  const inner = new THREE.Scene()
  inner.add(stencil)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const sharp = new THREE.RenderTarget(640, 1080, { depthBuffer: false, samples: 4, generateMipmaps: false })
  const soft = new THREE.RenderTarget(320, 540, { depthBuffer: false, type: THREE.HalfFloatType, generateMipmaps: false })
  leafTexture.node = texture(soft.texture)

  const wide = uniform(1)
  const blurred = Fn(() => {
    const base = uv()
    const disk = (n: number, r: number, turnBy: number) => {
      let sum: any = vec2(0)
      for (let k = 0; k < n; k++) sum = sum.add((texture as any)(sharp.texture, (base as any).add((vogelDiskSample as any)(k, n, float(turnBy)).mul((vec2(r / LEAF.w, r / LEAF.h) as any).mul(wide as any) as any))).level(0).rg)
      return sum.div(n)
    }
    const all = disk(24, 0.1, 0.4)
    return vec4(disk(10, 0.013, 0.1).r, disk(18, 0.032, 0.9).r, disk(26, 0.039, 0.3).g, all.r.mul(all.g))
  })
  const blurMaterial = new THREE.NodeMaterial()
  blurMaterial.fragmentNode = blurred()
  const quad = new THREE.QuadMesh(blurMaterial)

  // --- the same leaves, seen from inside
  const seen = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  seen.positionNode = world
  const nrm = varying(spin(normalGeometry)) as any
  const facing = nrm.dot(light.L)
  const veins = uv().x.sub(0.5).abs().smoothstep(0.02, 0.05).mul(0.25).add(0.75)
  const tone = s.z
  const lit = (facing as any).abs().mul(0.75).add(0.25)
  const green = mix(vec3(0.045, 0.10, 0.014), vec3(0.12, 0.17, 0.022), tone).mul(tone.mul(4).min(1))
  seen.colorNode = green.mul(veins).mul(light.beam.mul(lit).mul(0.17).add(light.sky.mul(0.5)))
  const show = new THREE.Mesh(shape, seen)
  show.frustumCulled = false
  show.castShadow = false
  st.scene.add(show)

  // --- wind
  const calm = reducedMotion ? 0.3 : 1
  const Q = new THREE.Quaternion(), F = new THREE.Quaternion()
  const sway = new Float32Array(16)
  const now = new Float32Array(N * 2)
  const old = new THREE.Color()
  const api: Leaves = {
    gust: 0.3,
    stand() { wide.value = light.spread.value / 0.0067 },
    shade(u, v, radius) {
      let near = 1, away = 1
      for (let k = 0; k < N; k++) {
        const isFar = k >= NEAR
        const r = radius + (isFar ? 0.039 : 0.03)
        const dx = now[k * 2] - u, dy = now[k * 2 + 1] - v
        const d2 = (dx * dx + dy * dy) / (r * r)
        if (d2 > 4) continue
        const cover = Math.min(0.9, (size.getX(k) * size.getY(k) * 0.34) / (Math.PI * r * r)) * Math.exp(-d2 * 1.3) * 1.3
        if (isFar) away *= 1 - Math.min(0.9, cover); else near *= 1 - Math.min(0.9, cover)
      }
      return near * away
    },
  }
  st.tick((dt, t) => {
    const want = clamp(0.32 + drift(t * 0.11, 3) * 0.5 + Math.max(0, drift(t * 0.31, 9)) * 0.5, 0.05, 1)
    api.gust = damp(api.gust, want, 1.2, dt)
    const g = api.gust * calm
    for (let b = 0; b < 8; b++) {
      sway[b * 2] = (Math.sin(t * (0.9 + b * 0.13) + b * 2.1) * 0.6 + drift(t * 0.5, 20 + b)) * (0.012 + g * 0.045)
      sway[b * 2 + 1] = (Math.sin(t * (1.15 + b * 0.09) + b) * 0.5 + drift(t * 0.43, 40 + b)) * (0.008 + g * 0.028)
    }
    const { x: lx, y: ly, z: lz } = light.L.value
    const A = at.array as Float32Array, T = turn.array as Float32Array
    for (let k = 0; k < N; k++) {
      const b = branch[k]
      const w = phase[k]
      const loose = k < NEAR ? 1 : 1.6
      const u = home[k * 3] + sway[b * 2] * loose + Math.sin(t * 1.9 + w) * 0.004 * g
      const v = home[k * 3 + 1] + sway[b * 2 + 1] * loose + Math.cos(t * 1.6 + w * 2) * 0.004 * g
      const z = -home[k * 3 + 2]
      const s2 = z / lz
      A[k * 4] = u + lx * s2; A[k * 4 + 1] = v + ly * s2; A[k * 4 + 2] = z; A[k * 4 + 3] = k < NEAR ? 0 : 1
      now[k * 2] = u; now[k * 2 + 1] = v
      const f = Math.sin(t * (1.5 + (w % 1.3)) + w) * (0.06 + g * 0.42)
      Q.copy(rest[k]).multiply(F.set(f * 0.4, f * 0.5, 0, 1).normalize())
      T[k * 4] = Q.x; T[k * 4 + 1] = Q.y; T[k * 4 + 2] = Q.z; T[k * 4 + 3] = Q.w
    }
    at.needsUpdate = turn.needsUpdate = true
    const r = st.renderer
    const target = r.getRenderTarget()
    r.getClearColor(old as any)
    const alpha = r.getClearAlpha()
    r.setClearColor(0xffffff, 1)
    r.setRenderTarget(sharp)
    r.render(inner, cam)
    r.setRenderTarget(soft)
    quad.render(r)
    r.setRenderTarget(target)
    r.setClearColor(old, alpha)
  }, 50)
  return api
}
