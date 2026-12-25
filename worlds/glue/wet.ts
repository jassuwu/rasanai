// Wet glue on the palm: a sheet of heights that is squeezed on, pushed about with a finger, levels, and dries from
// its thin edges inward. When the last of it has gone clear these same heights are cut into the next film.
import * as THREE from 'three/webgpu'
import { attribute, float, mix, normalLocal, normalView, positionLocal, positionViewDirection, pow, screenUV, smoothstep, texture, uniform, varying, vec2, vec3, viewportMipTexture } from 'three/tsl'
import { CELL, GH, GW, MAP, gx, gz, noise2 } from './field'
import { blot } from './filmMesh'
import { NOMINAL } from './film'
import type { Give } from './give'
import type { Palm } from './palm'
import { onMap, relief, tip } from './relief'

/** Glue loses this much of itself as it dries. */
const SOLIDS = 0.46
/** Millimetres. Thinner than this there is nothing to see. */
const CUT = 0.025

export type Wet = ReturnType<typeof makeWet>
export function makeWet(palm: Palm, print: THREE.Texture, give: Give, allowed: (x: number, z: number) => boolean) {
  const n = GW * GH
  /** Metres of glue as it lies, and how wet it is 0..1. */
  const H = new Float32Array(n), W = new Float32Array(n)
  const can = new Uint8Array(n)
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) can[j * GW + i] = allowed(MAP.x0 + (i + 0.5) * CELL, MAP.z0 + (j + 0.5) * CELL) ? 1 : 0
  // Glue thins to nothing where the palm turns away, so its edge never shows the grid.
  // `soft` is the same for the eye, wider and further in, so that no step of the grid is left in what is drawn.
  const brim = Float32Array.from(can), soft = Float32Array.from(can)
  for (const [edge, reach, steep, from] of [[brim, 3, 5.5, 0.5], [soft, 5, 4.2, 0.63]] as const) {
    const t = new Float32Array(n)
    const pad = reach * GW + reach
    for (let k = 0; k < 3; k++) for (const [a, b, d] of [[edge, t, 1], [t, edge, GW]] as const) for (let o = pad; o < n - pad; o++) { let m = 0; for (let j = -reach; j <= reach; j++) m += a[o + j * d]!; b[o] = m / (reach * 2 + 1) }
    for (let o = 0; o < n; o++) edge[o] = 1 - Math.exp(-Math.max(0, edge[o] - from) * steep)
  }
  const data = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) data[(j * GW + i) * 4 + 2] = half(blot(MAP.x0 + (i + 0.5) * CELL, MAP.z0 + (j + 0.5) * CELL))
  const tex = new THREE.DataTexture(data, GW, GH, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.magFilter = tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true

  // --- the skin it lies on
  const { at: skin, index } = palm.shell(0.12)
  const geo = new THREE.BufferGeometry()
  const pos = new THREE.BufferAttribute(skin.out.p, 3), nor = new THREE.BufferAttribute(skin.out.n, 3)
  pos.setUsage(THREE.DynamicDrawUsage); nor.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('map', new THREE.BufferAttribute(skin.uv, 2)); geo.setIndex(index)
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10)

  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.1, ior: 1.45, side: THREE.DoubleSide }) as any
  const show = uniform(1)
  {
    const at: any = varying(attribute('map', 'vec2'), 'vWetMap'), u = onMap(at)
    const s: any = texture(tex, u)
    m.positionNode = positionLocal.add(normalLocal.mul((texture(tex, onMap(attribute('map', 'vec2'))) as any).level(0).x.mul(0.001).add(0.00012)))
    const w = s.y
    const e = 1 / GW, f = 1 / GH
    const hh = (o: any): any => (texture(tex, u.add(o)) as any).x
    const right = hh(vec2(e, 0)), left = hh(vec2(-e, 0)), down = hh(vec2(0, f)), up = hh(vec2(0, -f))
    const slope = vec2(right.sub(left).div(2 * CELL), down.sub(up).div(2 * CELL)).mul(0.001)
    // Evened out over the neighbours, and thin to nothing at the edge, or the edge shows the grid it is kept in.
    const even = s.x.mul(2).add(right).add(left).add(down).add(up).div(6), h = even.sub(CUT).max(0).mul(smoothstep(CUT, 0.11, even).mul(0.35).add(0.65))
    const r = relief(print, at, float(0.000018), float(0.0002), float(0.00005)), blotch = s.z
    // Skin shows through the surface as the water leaves.
    m.normalNode = tip(normalView, at, slope.mul(0.9).add(r.slope.mul(mix(float(0.32), float(0.05), smoothstep(0, 0.5, w)))))
    const t = h.div(NOMINAL * 1000)
    const white = smoothstep(0.02, 0.75, w.add(blotch.mul(0.12).mul(smoothstep(0, 0.2, w))))
    const dry = float(0.055).add(t.mul(0.05)).mul(blotch.mul(0.35).add(1))
    const milk = mix(dry, float(1).sub(t.mul(-1.5).mul(white.mul(1.4).add(0.1)).exp()), white).clamp(0, 0.985)
    m.colorNode = mix(vec3(0.97, 0.955, 0.915), vec3(0.965, 0.95, 0.92), white)
    m.roughnessNode = mix(float(0.2), float(0.09), smoothstep(0, 0.6, w))
    const behind: any = viewportMipTexture(screenUV, milk.mul(3))
    const graze = pow(normalView.dot(positionViewDirection).clamp(0, 1).oneMinus(), 4).mul(0.4)
    m.backdropNode = behind.rgb.mul(mix(vec3(1), vec3(0.9, 0.86, 0.83), smoothstep(0, 0.4, t)))
    m.backdropAlphaNode = milk.add(graze.mul(smoothstep(0, 0.3, t))).oneMinus().clamp(0, 1)
    // Light goes in and comes out again further on.
    m.emissiveNode = vec3(1, 0.86, 0.68).mul(milk).mul(white).mul(0.05)
    m.maskNode = even.greaterThan(CUT)
    m.specularIntensityNode = smoothstep(0, 0.07, h)
  }
  const mesh = new THREE.Mesh(geo, m)
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 19; mesh.visible = false
  void show; void normalView

  let dirty = false, carry = 0, deepest = 1, wettest = 0, volume = 0, x0 = GW, x1 = 0, z0 = GH, z1 = 0
  const grow = (i0: number, i1: number, j0: number, j1: number) => { x0 = Math.min(x0, i0); x1 = Math.max(x1, i1); z0 = Math.min(z0, j0); z1 = Math.max(z1, j1) }
  function disc(x: number, z: number, r: number, f: (o: number, d: number, dx: number, dz: number) => void) {
    const ci = gx(x), cj = gz(z), rr = r / CELL
    const i0 = Math.max(1, Math.floor(ci - rr)), i1 = Math.min(GW - 2, Math.ceil(ci + rr)), j0 = Math.max(1, Math.floor(cj - rr)), j1 = Math.min(GH - 2, Math.ceil(cj + rr))
    grow(i0, i1, j0, j1)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i - ci) / rr, dz = (j - cj) / rr, d = Math.hypot(dx, dz); if (d < 1 && can[j * GW + i]) f(j * GW + i, d, dx, dz) }
    dirty = true
  }
  const cell = CELL * CELL

  return {
    mesh, H, W, skin,
    get volume() { return volume }, get wettest() { return wettest },
    /** Millilitres out of the nozzle at a point. */
    squeeze(x: number, z: number, ml: number) {
      // It joins the puddle already there, so the more there is the wider it lands.
      let R = 0.0034
      for (; R < 0.017; R += 0.0011) {
        let m = 0, c = 0
        disc(x, z, R, (o) => { m += H[o]; c++ })
        if (c && m / c < 0.0011 + R * 0.1) break
      }
      let sum = 0
      const share = (o: number, d: number) => (1 - d * d) * Math.exp(-H[o] / 0.0016)
      disc(x, z, R, (o, d) => { sum += share(o, d) })
      if (!sum) return
      const k = (ml * 1e-6) / cell / sum
      disc(x, z, R, (o, d) => { H[o] += share(o, d) * k; W[o] = 1 })
    },
    /** A finger dragged through it: lifts what is deep, carries it, and lays it where there is none. Returns drag 0..1. */
    spread(x: number, z: number, vx: number, vz: number, press: number, dt: number) {
      const v = Math.hypot(vx, vz), R = 0.0078
      if (v < 0.002) return 0
      const ux = vx / v, uz = vz / v
      const rate = 1 - Math.exp(-dt * (7 + v * 130))
      let under = 0, room = 0
      disc(x, z, R, (o, d, dx, dz) => {
        const side = -dx * uz + dz * ux
        // Fingerprints and grit comb it into faint streaks.
        const want = (0.00066 - press * 0.0002) * (1 + 0.28 * noise2(side * R * 6 + x * 0.2 * uz, 3, 0.004, 8)) * (0.55 + 0.45 * (1 - d))
        const more = H[o] - want
        if (more > 0) { const q = more * rate * (1 - d * d); H[o] -= q; carry += q * cell; under += q } else if (W[o] > 0.4 || H[o] === 0) room += -more * (1 - d * d)
      })
      if (carry > 0 && room > 0) {
        const give = Math.min(carry, room * cell * rate * 1.4), k = give / (room * cell)
        disc(x, z, R, (o, d, dx, dz) => {
          const side = -dx * uz + dz * ux
          const want = (0.00066 - press * 0.0002) * (1 + 0.28 * noise2(side * R * 6 + x * 0.2 * uz, 3, 0.004, 8)) * (0.55 + 0.45 * (1 - d))
          const more = want - H[o]
          if (more > 0 && (W[o] > 0.4 || H[o] === 0)) { H[o] += more * (1 - d * d) * k; W[o] = 1 }
        })
        carry -= give
      }
      // What it cannot hold rides up in front.
      const spare = carry - 0.35e-6
      if (spare > 0) {
        let sum = 0
        disc(x + ux * R * 0.95, z + uz * R * 0.95, R * 0.8, (_o, d) => { sum += 1 - d })
        if (sum) { const k = (spare * 0.5) / cell / sum; disc(x + ux * R * 0.95, z + uz * R * 0.95, R * 0.8, (o, d) => { H[o] += (1 - d) * k; W[o] = 1 }); carry -= spare * 0.5 }
      }
      return Math.min(1, v * 6) * Math.min(1, under * 900 + 0.25)
    },
    /** Lifting the finger leaves its glue behind. */
    lift(x: number, z: number) {
      if (carry <= 0) return
      let sum = 0
      disc(x, z, 0.006, (_o, d) => { sum += 1 - d })
      if (sum) { const k = Math.min(carry, 0.25e-6) / cell / sum; disc(x, z, 0.006, (o, d) => { H[o] += (1 - d) * k; W[o] = 1 }) }
      carry = 0
    },
    /** `air` is ordinary drying, `blow` is breath at a map point. */
    step(dt: number, air: number, blow = 0, bx = 0, bz = 0) {
      if (x1 < x0) return
      const a0 = Math.max(1, x0 - 3), a1 = Math.min(GW - 2, x1 + 3), b0 = Math.max(1, z0 - 3), b1 = Math.min(GH - 2, z1 + 3)
      grow(a0, a1, b0, b1)
      wettest = 0; volume = 0
      // Thick glue slumps toward thin, thin glue barely moves, and it only wets new skin with some weight behind it.
      if (deepest > 0.0003) for (let it = 0; it < 6; it++) for (let j = b0; j < b1; j++) for (let i = a0; i < a1; i++) {
        const o = j * GW + i
        for (let k = 0; k < 2; k++) {
          const e = k ? o + GW : o + 1, h1 = H[o], h2 = H[e]
          if (h1 === h2 || !can[o] || !can[e]) continue
          const m = Math.max(h1, h2) * 1000
          if (m < 0.25 || (m < 0.9 && Math.min(h1, h2) < 4e-6)) continue
          const q = (h1 - h2) * Math.min(0.23, 0.006 + m * m * m * 0.011) * Math.max(W[o], W[e])
          H[o] = h1 - q; H[e] = h2 + q
          if (q > 0) { if (W[e] === 0) W[e] = 1 } else if (W[o] === 0) W[o] = 1
        }
      }
      deepest = 0
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const o = j * GW + i
        let h = H[o]
        if (h > deepest) deepest = h
        if (h < 4e-6) { H[o] = 0; W[o] = 0; continue }
        let w = W[o]
        if (w > 0) {
          const t = h / (NOMINAL * 2.1)
          let r = air / (0.32 + Math.min(3.2, t * t * 1.3))
          if (blow > 0) { const dx = (MAP.x0 + (i + 0.5) * CELL - bx) / 0.034, dz = (MAP.z0 + (j + 0.5) * CELL - bz) / 0.034; r *= 1 + blow * 9 * Math.exp(-(dx * dx + dz * dz)) }
          const nw = Math.max(0, w - r * dt)
          h *= 1 - (w - nw) * (1 - SOLIDS) / (1 - (1 - w) * (1 - SOLIDS))
          w = nw
        }
        H[o] = h; W[o] = w; volume += h
        if (w > wettest) wettest = w
      }
      volume *= cell * 1e6
      dirty = true
    },
    /** Thins a layer to nothing at the turn of the palm. */
    trim(g: Float32Array) { for (let o = 0; o < n; o++) g[o] *= brim[o]; return g },
    /** What it will be once dry, ready to cut. */
    dried() { const g = new Float32Array(n); for (let o = 0; o < n; o++) g[o] = H[o] * brim[o]; return g },
    clear() { H.fill(0); W.fill(0); carry = 0; volume = 0; wettest = 0; dirty = true; grow(0, GW - 1, 0, GH - 1); this.draw(); x0 = GW; x1 = 0; z0 = GH; z1 = 0; mesh.visible = false },
    draw() {
      if (dirty) {
        for (let j = Math.max(0, z0 - 2); j <= Math.min(GH - 1, z1 + 2); j++) for (let i = Math.max(0, x0 - 2); i <= Math.min(GW - 1, x1 + 2); i++) { const o = j * GW + i; data[o * 4] = half(H[o] * soft[o] * 1000); data[o * 4 + 1] = half(W[o]) }
        tex.needsUpdate = true
        dirty = false
      }
      if (!mesh.visible) return
      palm.follow(skin, give)
      pos.needsUpdate = nor.needsUpdate = true
    },
  }
}
