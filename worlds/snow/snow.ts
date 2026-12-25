// The surface you walk on: a quadtree of small grids, fine under the feet, and light that goes into the snow and comes out blue.
import * as THREE from 'three/webgpu'
import {
  Fn, If, Loop, abs, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, fwidth, length, log2, max, mix, normalize, positionGeometry,
  positionPrevious, positionWorld, pow, reflect, sin, smoothstep, texture, uniform, vec2, vec3, vec4, looks,
} from './tsl.ts'
import { maps } from '@core/assets'
import type { Stage } from '@core/stage'
import type { Field } from './field.ts'
import type { Ice } from './ice.ts'
import type { Light } from './light.ts'
import { FIELD, ground, groundNode, skinNode } from './land.ts'

const GRID = 32
const FINEST = 0.01
const LEVELS = 9
const REACH = 5.2 // in blocks: how far each level extends from the focus

export type Snow = Awaited<ReturnType<typeof snow>>

export async function snow(st: Stage, f: Field, li: Light, ic: Ice) {
  const scan = await maps('snow_02'), rough = await maps('snow_01')

  const { u } = li

  // ---------- reading the field

  const sampleField = (p: any, lod: any | null) => {
    const out = vec4(0).toVar()
    const cover = float(0).toVar()
    for (const l of f.levels) {
      const size = l.n * l.texel
      const rel = p.sub(l.centre).abs()
      const inside = float(1).sub(smoothstep(0.84, 0.95, max(rel.x, rel.y).div(l.half)))
      let t: any = texture(l.texture, p.div(size))
      if (lod) t = t.level(lod.sub(Math.log2(l.texel / FINEST)).max(0))
      const w = inside.mul(float(1).sub(cover))
      out.addAssign(t.mul(w))
      cover.addAssign(w)
    }
    return out
  }

  // ---------- mesh

  const block = new THREE.PlaneGeometry(1, 1, GRID, GRID).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5)
  const geo = new THREE.InstancedBufferGeometry()
  geo.instanceCount = 1 // until the first update; unset it means infinitely many
  geo.index = block.index
  geo.setAttribute('position', block.attributes.position)
  geo.setAttribute('normal', block.attributes.normal)
  geo.setAttribute('uv', block.attributes.uv)
  const MAXB = 900
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(MAXB * 4), 4)
  cells.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('cell', cells)
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400)
  const focus = uniform(new THREE.Vector3())

  const mat = new THREE.MeshBasicNodeMaterial()
  mat.positionNode = Fn(() => {
    const c: any = attribute('cell', 'vec4')
    const s = c.z.div(GRID)
    const g = positionGeometry.xz.mul(GRID).round()
    const w = c.xy.add(g.mul(s)).toVar()
    // Near the outside of its ring a grid relaxes into the next coarser one, so there is never a crack or a pop.
    const d = max(abs(w.x.sub(focus.x)), abs(w.y.sub(focus.z)))
    const k = smoothstep(REACH * 0.72, REACH * 0.96, d.div(c.z))
    w.subAssign(fract(g.mul(0.5)).mul(2).mul(s).mul(k))
    const lod = log2(s.div(FINEST)).add(k).toVar()
    const y = groundNode(w).add(skinNode(w, lod.sub(0.1).max(0)).height).add(sampleField(w, lod.sub(0.5).max(0)).x)
    const p = vec3(w.x, y, w.y).toVar()
    positionPrevious.assign(p)
    return p
  })()

  // ---------- light

  const hash3 = (p: any) => fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))).mul(43758.5453))
  const eye = cameraPosition

  /** Photographed snow for the skin of it, turned and mixed so that it never repeats, and loose grains when you are close. */
  const grains = (p: any, foot: any, packed: any) => {
    const turned = (q: any, a: number, size: number, src: any) => {
      const c = Math.cos(a), s = Math.sin(a)
      const t = texture(src.normalMap, vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).div(size)).xy.mul(2).sub(1)
      return vec2(t.x.mul(c).add(t.y.mul(s)), t.x.mul(s).negate().add(t.y.mul(c)))
    }
    const a = turned(p, 0.4, 1.35, scan), b = turned(p.add(3.7), 2.1, 0.83, scan), c = turned(p, 1.2, 0.47, rough)
    const total = a.mul(vec2(-0.62, 0.62)).add(b.mul(vec2(-0.5, 0.5))).add(c.mul(vec2(-0.32, 0.32)).mul(packed.mul(0.8).add(0.5))).toVar()
    const layer = (scale: number, amp: number) => {
      const q = p.mul(scale), i = floor(q), t = fract(q), s = t.mul(t).mul(t.mul(-2).add(3))
      const h0 = hash3(i.mod(1024)), h1 = hash3(i.add(vec2(1, 0)).mod(1024)), h2 = hash3(i.add(vec2(0, 1)).mod(1024)), h3 = hash3(i.add(vec2(1, 1)).mod(1024))
      const m = mix(mix(h0, h1, s.x), mix(h2, h3, s.x), s.y)
      total.addAssign(m.xy.sub(0.5).mul(amp).mul(float(1).sub(smoothstep(0.3, 0.8, foot.mul(scale)))))
    }
    layer(330, 0.62); layer(760, 0.7)
    return total
  }

  /** Crystals lie as they fell. Each cell holds one flat mirror; it flashes only when it happens to be turned right. */
  const sparkle = (p: any, toLight: any, toEye: any, foot: any, tight: number, seed: number) => {
    const level = log2(foot.mul(1.25).max(0.0016).div(0.0016)).toVar()
    const sum = float(0).toVar()
    for (const o of [0, 1]) {
      const l = floor(level).add(o)
      const size = pow(float(2), l).mul(0.0016)
      const weight = o === 0 ? float(1).sub(fract(level)) : fract(level)
      const q = p.div(size), i = floor(q), h: any = hash3(i.add(seed + 17.3).mod(2048)), h2: any = hash3(i.add(seed + 91.7).mod(2048))
      const tilt = vec3(h.x.sub(0.5).mul(1.7), h.y.mul(h.y).mul(0.98).add(0.07), h.z.sub(0.5).mul(1.7)).normalize()
      const r = reflect(toEye.negate(), tilt)
      const hit = smoothstep(1 - tight, 1 - tight * 0.25, dot(r, toLight))
      const dotShape = smoothstep(0.5, 0.18, length(fract(q).sub(h2.xy.mul(0.4).add(0.3))))
      sum.addAssign(hit.mul(dotShape).mul(weight).mul(pow(h2.z, 5).mul(3.4).add(0.035)))
    }
    return sum
  }

  const shade = Fn(() => {
    const P: any = positionWorld.toVar()
    const p = P.xz
    const V = normalize(eye.sub(P)).toVar()
    const dist = length(eye.sub(P)).toVar()
    // Footprint of a pixel on the ground, the shorter way across.
    const fw = fwidth(p)
    const foot = max(fw.x, fw.y).min(dist.mul(0.004)).max(0.0003).toVar()
    const fine = dist.mul(0.00125).max(0.0003).toVar()

    const fd = sampleField(p, null).toVar()
    const skin = skinNode(p)
    const e = 0.12
    const g0 = groundNode(p).toVar()
    const gx = groundNode(p.add(vec2(e, 0))).sub(g0).div(e), gz = groundNode(p.add(vec2(0, e))).sub(g0).div(e)
    const packed = clamp(fd.y, 0, 1).toVar(), ice = smoothstep(1.25, 1.75, fd.y).toVar()
    const slope = vec2(gx, gz).add(skin.slope).add(fd.zw.clamp(-5, 5)).toVar()
    const big = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar()
    const gr = grains(p, foot, packed).mul(mix(0.62, 0.45, packed)).toVar()
    const N = normalize(vec3(slope.x.add(gr.x).negate(), 1, slope.y.add(gr.y).negate())).toVar()

    // How deep in a hole is this, and how much sky is left up there.
    const l0 = f.levels[0], l1 = f.levels[1]
    const rel = p.sub(l0.centre).abs()
    const close = float(1).sub(smoothstep(0.84, 0.95, max(rel.x, rel.y).div(l0.half))).toVar()
    const h = fd.x
    const mip = (l: any, lod: number) => (texture(l.texture, p.div(l.n * l.texel)) as any).level(lod).x
    const deep = (lod: number, reach: number) => max(mix(mip(l1, Math.max(0, lod - 2.68)), mip(l0, lod), close).sub(h), 0).div(reach)
    const a1 = deep(3.4, 0.05).toVar(), a2 = deep(4.8, 0.085).toVar(), a3 = deep(5.8, 0.16).toVar()
    const open = float(1).div(float(1).add(a1.mul(a1).mul(0.9)).add(a2.mul(a2).mul(1.1)).add(a3.mul(a3).mul(0.8))).toVar()

    // The sun, walked back through the snow itself: at this angle a boot print is a well of shadow.
    const S = u.sun
    const lit = li.sunlit(P.add(vec3(0, 0.02, 0))).mul(li.foxShade(P)).toVar()
    const run = normalize(S.xz), rise = S.y.div(length(S.xz))
    const own = float(1).toVar()
    If(lit.greaterThan(0.01).and(dist.lessThan(26)), () => {
      const jitter = li.grainAt()
      Loop(11, ({ i }: any) => {
        const k = float(i).add(jitter.mul(0.8).add(0.3)).div(11)
        const t = k.mul(k).mul(1.5).add(0.006)
        const q = p.add(run.mul(t))
        const lod = log2(t.mul(0.09).div(l0.texel)).max(0)
        const hh = mix((texture(l1.texture, q.div(l1.n * l1.texel)) as any).level(lod.sub(2.68).max(0)).x, (texture(l0.texture, q.div(l0.n * l0.texel)) as any).level(lod).x, close)
        const over = h.add(t.mul(rise.add(dot(slope.sub(fd.zw), run).negate().max(-0.05)))).sub(hh)
        own.assign(own.min(smoothstep(-0.006, 0.004, over.div(t.mul(0.35).add(0.3)))))
      })
    })
    const sunHere = lit.mul(own).toVar()

    const ndl = dot(N, S)
    const wide = dot(big, S)
    // Light enters, wanders and comes out nearby: the edge of a shadow is soft, and red gets lost on the way.
    const direct = ndl.max(0)
    const wrapped = vec3(wide.add(0.12).div(1.12).max(0), wide.add(0.2).div(1.2).max(0), wide.add(0.3).div(1.3).max(0)).mul(vec3(0.12, 0.17, 0.25))
    const around = lit.mul(own.mul(0.55).add(0.45).mul(mix(1, 0.55, a1.min(1))))
    // Facing the light, thin edges glow from behind.
    const through = pow(dot(V, S.negate()).max(0), 5).mul(clamp(h.mul(26), 0, 1)).mul(0.9).add(pow(dot(V, S.negate()).max(0), 3).mul(0.05))
    const sunPart = u.sunColor.mul(vec3(direct.mul(1.22)).mul(sunHere).add(wrapped.mul(around)).add(vec3(1, 0.86, 0.8).mul(through).mul(sunHere.mul(0.8).add(lit.mul(0.2)))))

    // Sky, dimmed by the walls of the print and then given back by them, bluer each time it bounces.
    const albedo = vec3(0.9, 0.935, 0.972)
    const bounce = open.div(vec3(1).sub(albedo.mul(open.oneMinus().mul(0.94))))
    const dig = exp(vec3(-3.4, -1.5, -0.5).mul(max(h.negate(), 0).mul(5.5).mul(open.oneMinus().add(0.15))))
    const pits = clamp(float(1).sub(gr.length().mul(0.34)), 0.55, 1)
    const skyPart = li.skyLight(normalize(mix(big, N, 1.25))).mul(li.foxUnder(P)).mul(bounce).mul(dig).mul(vec3(pits.pow(1.25), pits.pow(1.05), pits.pow(0.8)))

    // The lamp by the door.
    const toLamp = u.lamp.sub(P), dl = length(toLamp), Ld = toLamp.div(dl)
    const lampPart = u.lampColor.mul(dot(N, Ld).mul(0.8).add(0.12).max(0)).div(dl.mul(dl).add(0.4)).mul(open.mul(0.7).add(0.3))

    const color = albedo.mul(mix(vec3(1), vec3(0.93, 0.955, 0.985), packed)).mul(sunPart.add(skyPart).add(lampPart)).toVar()

    // A thin pressed skin where a sole has been: just enough gloss to catch the light.
    const H = normalize(V.add(S))
    const gloss = pow(dot(N, H).max(0), 38).mul(packed).mul(1.2).add(pow(dot(N, H).max(0), 9).mul(0.1))
    color.addAssign(u.sunColor.mul(gloss).mul(sunHere).mul(0.5))
    const fresnel = pow(float(1).sub(dot(N, V).max(0)), 5)
    color.addAssign(li.skyLight(reflect(V.negate(), big)).mul(fresnel).mul(0.12).mul(open))

    const seen = float(1).sub(smoothstep(14, 60, dist))
    const G = normalize(u.glint.sub(P)).toVar()
    const flash = sparkle(p, S, G, fine, 0.0065, 0).mul(sunHere).mul(34)
    const cold = sparkle(p, normalize(vec3(0.25, 0.75, -0.6)), G, fine, 0.02, 400).mul(open).mul(1.5)
    const warm = sparkle(p, Ld, V, fine, 0.02, 800).mul(9).div(dl.mul(dl).add(0.5))
    color.addAssign(u.sunColor.mul(flash).add(vec3(0.75, 0.85, 1).mul(cold)).add(u.lampColor.mul(warm)).mul(seen).mul(packed.mul(0.6).oneMinus()))

    If(ice.greaterThan(0.01), () => {
      color.assign(mix(color, ic.colour(P, V, sunHere, smoothstep(1, 0.4, ice)), ice))
    })

    const air = li.airNode(P, eye)
    return mix(color, air.rgb, air.a)
  })
  mat.colorNode = looks(() => vec4(shade(), 1))
  mat.fog = false

  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.name = 'snow'
  st.scene.add(mesh)

  // ---------- choosing blocks

  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), box = new THREE.Box3()
  let count = 0
  const heights = new Map<number, [number, number]>()
  function range(x: number, z: number, s: number): [number, number] {
    const k = (Math.round(x * 4) + 8192) * 65536 * 16 + (Math.round(z * 4) + 8192) * 16 + Math.round(Math.log2(s / 0.32))
    let r = heights.get(k)
    if (!r) {
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const y = ground(x + (i / 4) * s, z + (j / 4) * s); lo = Math.min(lo, y); hi = Math.max(hi, y) }
      r = [lo - 0.35 - s * 0.02, hi + 0.25 + s * 0.02]
      if (heights.size > 20000) heights.clear()
      heights.set(k, r)
    }
    return r
  }
  function visit(x: number, z: number, level: number) {
    const s = FINEST * GRID * 2 ** level
    const [lo, hi] = range(x, z, s)
    box.min.set(x, lo, z); box.max.set(x + s, hi, z + s)
    if (!frustum.intersectsBox(box)) return
    const F = focus.value as THREE.Vector3
    const dx = Math.max(x - F.x, F.x - x - s, 0), dz = Math.max(z - F.z, F.z - z - s, 0)
    if (level > 0 && Math.max(dx, dz) < (REACH * s) / 2) {
      const q = s / 2
      visit(x, z, level - 1); visit(x + q, z, level - 1); visit(x, z + q, level - 1); visit(x + q, z + q, level - 1)
      return
    }
    if (count >= MAXB) return
    const a = cells.array as Float32Array, o = count * 4
    a[o] = x; a[o + 1] = z; a[o + 2] = s; a[o + 3] = 0
    count++
  }
  const root = FINEST * GRID * 2 ** (LEVELS - 1)
  return {
    mesh, material: mat, focus, sampleField,
    /** After the camera has moved. `x`, `z`: where the finest grid belongs. */
    update(x: number, y: number, z: number) {
      const cam = st.camera
      cam.updateMatrixWorld()
      focus.value.set(x, y, z)
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem)
      count = 0
      const span = 4
      const ox = Math.floor(FIELD.x / root), oz = Math.floor(FIELD.z / root)
      for (let i = -span; i < span; i++) for (let j = -span; j < span; j++) visit((ox + i) * root, (oz + j) * root, LEVELS - 1)
      geo.instanceCount = count
      cells.clearUpdateRanges()
      cells.addUpdateRange(0, count * 4)
      cells.needsUpdate = true
    },
    get blocks() { return count },
  }
}
