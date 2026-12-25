// Rice flour as matter. A field over the ground holds how much lies where (mm) and when it fell. Clumps land in it,
// steep heaps slump to their angle of repose, and a last pass works out what the day has done to it since.
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, clamp, dot, exp, float, floor, fract, ivec2, max, min, mix, screenCoordinate, sin, smoothstep, step, texture,
  textureLoad, uniform, vec2, vec4, positionGeometry, varying,
} from 'three/tsl'
import { clamp as limit } from '@core/feel'

/** Metres of ground the field covers, centred on the kolam. */
export const SIZE = 1.28
export const HALF = SIZE / 2
const BATCH = 4096
const COARSE = 256

export interface Flour {
  /** r: height in mm, g: stain 0..1, b: loose dust 0..1, a: 0..1 how much of it was trodden */
  view: THREE.Texture
  /** a clump lands: metres, metres, radius in metres, volume in cubic mm, hours since the day began */
  drop(x: number, z: number, radius: number, mm3: number, hour: number): void
  /** takes a share (0..1) of what lies there */
  lift(x: number, z: number, radius: number, share: number): void
  /** cubic mm per square mm near here, from a coarse copy on the CPU: good enough for ants */
  amount(x: number, z: number): number
  coarse: Float32Array
  now: { value: number }
  /** what feet and wheels did, see wear.ts */
  wear: { value: THREE.Texture | null }
  step(hour: number): void
  clear(): void
  res: number
}

/** Cheap, stable value noise for shader passes. `p` in cells. */
export const hash2 = (p: any) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
export const vnoise: any = /*@__PURE__*/ Fn(([p]: any) => {
  const i = floor(p).toVar()
  const f = fract(p).toVar()
  const u: any = f.mul(f).mul(f.mul(-2).add(3))
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y)
})

export function makeFlour(renderer: THREE.WebGPURenderer, wearTexture: THREE.Texture, res = 2048): Flour {
  const target = (mips = false) => {
    const t = new THREE.RenderTarget(res, res, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: mips })
    t.texture.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    t.texture.magFilter = THREE.LinearFilter
    t.texture.anisotropy = mips ? 8 : 1
    t.texture.colorSpace = THREE.NoColorSpace
    t.scissorTest = true
    return t
  }
  let front = target()
  let back = target()
  const out = target(true)

  // --- clumps landing
  const quad = new THREE.InstancedBufferGeometry()
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  const at = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const when = new THREE.InstancedBufferAttribute(new Float32Array(BATCH), 1).setUsage(THREE.DynamicDrawUsage)
  quad.setAttribute('at', at)
  quad.setAttribute('when', when)
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)
  const splat = (body: (shape: any, amount: any, hour: any) => any) => {
    const m = new THREE.NodeMaterial()
    const a: any = attribute('at', 'vec4')
    const c = a.xy.add(positionGeometry.xy.mul(a.z)).div(HALF)
    m.vertexNode = vec4(c.x, c.y.negate(), 0, 1)
    const local: any = varying(positionGeometry.xy)
    const load: any = varying(vec2(a.w, attribute('when', 'float')))
    const k = max(float(1).sub(dot(local, local)), 0)
    m.fragmentNode = body(k.mul(k), load.x, load.y)
    m.depthTest = m.depthWrite = false
    m.transparent = true
    m.side = THREE.DoubleSide
    m.blending = THREE.CustomBlending
    m.blendEquation = THREE.AddEquation
    return m
  }
  const landing = splat((shape, amount, hour) => { const h = shape.mul(amount); return vec4(h, h.mul(hour), h, 0) })
  landing.blendSrc = landing.blendDst = landing.blendSrcAlpha = landing.blendDstAlpha = THREE.OneFactor
  const lifting = splat((shape, amount) => vec4(0, 0, 0, shape.mul(amount)))
  lifting.blendSrc = lifting.blendSrcAlpha = THREE.ZeroFactor
  lifting.blendDst = lifting.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  const clumps = new THREE.Mesh(quad, landing)
  clumps.frustumCulled = false
  const lifts = new THREE.Mesh(quad, lifting)
  lifts.frustumCulled = false
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  // --- slumping
  const source: any = texture(front.texture)
  const diagonal = uniform(0)
  const pixel: any = ivec2(screenCoordinate.xy)
  const slump = new THREE.NodeMaterial()
  const texel = (SIZE / res) * 1000
  slump.fragmentNode = Fn(() => {
    const here: any = textureLoad(source, pixel).toVar()
    const change: any = vec4(0).toVar()
    // rice flour is cohesive: it holds a slope of about 40 degrees, less where a clump is loose
    const hold = mix(0.62, 0.95, hash2(floor(screenCoordinate.xy.div(3)))).mul(texel).mul(mix(1, Math.SQRT2, diagonal))
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const off: any = (ivec2 as any)(mix(vec2(x, y), vec2(x - y, x + y), diagonal))
      const there: any = textureLoad(source, (clamp as any)(pixel.add(off), ivec2(0), ivec2(res - 1)))
      const d = here.r.sub(there.r)
      const down = max(d.sub(hold), 0).mul(0.2)
      const up = max(d.negate().sub(hold), 0).mul(0.2)
      change.addAssign(vec4(there.rg.div(max(there.r, 1e-4)).mul(up).sub(here.rg.div(max(here.r, 1e-4)).mul(down)), 0, 0))
    }
    return here.add(change)
  })()
  slump.depthTest = slump.depthWrite = false
  const slumping = new THREE.QuadMesh(slump)

  // --- what the day did
  const now = uniform(0)
  const wear: any = texture(wearTexture)
  const field: any = texture(front.texture)
  const compose = new THREE.NodeMaterial()
  compose.fragmentNode = Fn(() => {
    const uv = screenCoordinate.xy.div(res)
    const p = uv.sub(0.5).mul(SIZE).toVar()
    const w: any = wear.sample(uv).toVar()
    const here: any = field.sample(uv).toVar()
    const fell = here.g.div(max(here.r, 1e-4)).toVar()
    // steps and wheels only touch what was already there; `w.a` is the hour they came by, 0 for never
    const before = (t: any) => step(0.01, w.a).mul(step(t, w.a))
    const taken = max(w.r, 0)
    const h: any = here.r.mul(float(1).sub(taken.mul(before(fell)))).toVar()
    // what a sole drags along lands a little further on
    const from: any = field.sample(uv.sub(w.gb.div(SIZE))).toVar()
    const dragged = min(from.r, 0.9).mul(taken).mul(before(from.g.div(max(from.r, 1e-4)))).toVar()
    h.addAssign(dragged.mul(0.16))
    // the ants take it in bites, and favour some stretches over others
    const eaten = (t: any) => smoothstep(1.7, 7.4, t).mul(0.62).add(smoothstep(7, 20, t).mul(0.2))
    const share = max(eaten(now).sub(eaten(fell)), 0).toVar()
    const taste = vnoise(p.mul(46)).mul(0.5).add(vnoise(p.mul(420)).mul(0.38)).add(vnoise(p.mul(150)).mul(0.3)).sub(0.09)
    h.mulAssign(mix(float(1), smoothstep(share.sub(0.12), share.add(0.2), taste), step(0.001, share)))
    // wind, dust and dew take the edge off everything
    const hours = max(now.sub(fell), 0)
    h.mulAssign(exp(hours.mul(-0.085)))
    const film = float(1).sub(exp(here.b.mul(-2.2))).mul(exp(hours.mul(-0.05)))
    // just before the next dawn: a bucket of water and a broom, from the door outwards
    const washed = smoothstep(0, 0.5, now.sub(23.35).mul(2.6).sub(uv.x.add(vnoise(p.mul(9)).mul(0.35))))
    const printed = max(w.r.negate(), 0).mul(step(0.01, w.a))
    return vec4(h.mul(washed.oneMinus()), film.mul(washed.mul(-0.93).add(1)), clamp(dragged.mul(0.8).add(printed), 0, 1).mul(washed.oneMinus()), taken.mul(before(fell)).add(washed).clamp(0, 1))
  })()
  compose.depthTest = compose.depthWrite = false
  const composing = new THREE.QuadMesh(compose)

  // --- bookkeeping
  const queue: number[] = []
  const liftQueue: number[] = []
  const coarse = new Float32Array(COARSE * COARSE)
  const box = { x0: res, y0: res, x1: 0, y1: 0 }
  let restless = 0
  let composed = -1
  let all = true
  const grow = (x: number, z: number, r: number) => {
    const px = (x / SIZE + 0.5) * res, py = (z / SIZE + 0.5) * res, pr = (r / SIZE) * res + 10
    box.x0 = Math.min(box.x0, px - pr); box.y0 = Math.min(box.y0, py - pr)
    box.x1 = Math.max(box.x1, px + pr); box.y1 = Math.max(box.y1, py + pr)
  }
  const cut = (t: THREE.RenderTarget, full: boolean) => {
    if (full) { t.scissor.set(0, 0, res, res); return }
    const x = Math.floor(limit(box.x0, 0, res - 2)), y = Math.floor(limit(box.y0, 0, res - 2))
    t.scissor.set(x, y, Math.max(2, Math.ceil(limit(box.x1, 0, res)) - x), Math.max(2, Math.ceil(limit(box.y1, 0, res)) - y))
  }
  const draw = (t: THREE.RenderTarget, mesh: THREE.Mesh, camera: THREE.Camera, full: boolean) => {
    cut(t, full)
    renderer.setRenderTarget(t)
    renderer.render(mesh, camera)
  }
  const flush = (list: number[], mesh: THREE.Mesh) => {
    for (let from = 0; from < list.length; from += BATCH * 5) {
      const n = Math.min(BATCH, (list.length - from) / 5)
      for (let i = 0; i < n; i++) {
        const k = from + i * 5
        at.setXYZW(i, list[k], list[k + 1], list[k + 2], list[k + 3])
        when.setX(i, list[k + 4])
      }
      quad.instanceCount = n
      at.needsUpdate = when.needsUpdate = true
      draw(front, mesh, flat, true)
    }
    list.length = 0
  }

  const flour: Flour = {
    view: out.texture, coarse, now, wear: wear as any, res,
    drop(x, z, radius, mm3, hour) {
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) return
      // volume of (1 - r^2)^2 is pi R^2 / 3
      const R = radius * 1000
      queue.push(x, z, radius, (3 * mm3) / (Math.PI * R * R), hour)
      grow(x, z, radius)
      coarse[cell(x, z)] += mm3 / ((SIZE * 1000) / COARSE) ** 2
    },
    lift(x, z, radius, share) {
      liftQueue.push(x, z, radius, share, 0)
      grow(x, z, radius)
      coarse[cell(x, z)] *= share < 1 ? 1 - share * 0.3 : 0
    },
    amount: (x, z) => (Math.abs(x) > HALF || Math.abs(z) > HALF ? 0 : coarse[cell(x, z)]),
    step(hour) {
      const landed = queue.length > 0 || liftQueue.length > 0
      const aged = Math.abs(hour - composed) > 1 / 120
      if (!landed && restless <= 0 && !aged && !all) return
      const oldTarget = renderer.getRenderTarget()
      const oldClear = renderer.autoClear
      renderer.autoClear = false
      if (all) {
        renderer.setClearColor(0, 0)
        for (const t of [front, back, out]) { cut(t, true); renderer.setRenderTarget(t); renderer.clear() }
      }
      if (queue.length) flush(queue, clumps)
      if (liftQueue.length) flush(liftQueue, lifts)
      if (landed) restless = 14
      if (restless > 0) {
        for (let i = 0; i < 4; i++) {
          diagonal.value = (i >> 1) & 1
          source.value = front.texture
          draw(back, slumping, slumping.camera, all)
          const t = front; front = back; back = t
        }
        restless--
      }
      const full = all || aged
      field.value = front.texture
      now.value = hour
      draw(out, composing, composing.camera, full)
      if (full) composed = hour
      if (restless <= 0 || all) { box.x0 = box.y0 = res; box.x1 = box.y1 = 0 }
      all = false
      renderer.setRenderTarget(oldTarget)
      renderer.autoClear = oldClear
    },
    clear() { all = true; coarse.fill(0); queue.length = liftQueue.length = 0; composed = -1 },
  }
  return flour

  function cell(x: number, z: number) {
    return Math.min(COARSE - 1, Math.floor((z / SIZE + 0.5) * COARSE)) * COARSE + Math.min(COARSE - 1, Math.floor((x / SIZE + 0.5) * COARSE))
  }
}
