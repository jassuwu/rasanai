// The pot of dal: a thick surface that ripples, takes the oil in and boils where it lands. Its lid. And the thread of
// oil itself, on its way there.
import * as THREE from 'three/webgpu'
import {
  abs, cameraPosition, cameraWorldMatrix, cos, dot, exp, float, floor, Fn, fract, length, max, mix, modelWorldMatrixInverse, normalize, positionLocal, positionWorld, reflect, sin, sqrt, step, texture,
  transformNormalToView, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { clamp, random } from '@core/feel'
import { DAL_R, DAL_Y, POT, POT_H, POT_R, SUN } from './dims'
import { turned } from './geo'
import { steel } from './kitchen'
import { fbm2, fresnel, gloss, hash21, noise2, roomAlong, smoothstep, soft, sunThrough, u, bump, perlin, worley } from './optics'
import type { Stage } from '@core/stage'

const N = 64
const SIZE = DAL_R * 2.1
const DX = SIZE / N
const CELLS = N * N
const rnd = random('dal')

const h = new Float32Array(CELLS), v = new Float32Array(CELLS), slick = new Float32Array(CELLS), next = new Float32Array(CELLS), foam = new Float32Array(CELLS)
const inside = new Uint8Array(CELLS)
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) inside[j * N + i] = Math.hypot((i + 0.5) * DX - SIZE / 2, (j + 0.5) * DX - SIZE / 2) < DAL_R + DX ? 1 : 0
const data = new Uint16Array(CELLS * 4)
const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType)
tex.minFilter = tex.magFilter = THREE.LinearFilter
tex.needsUpdate = true

/** Turmeric yellow, a little brown where it caught at the bottom of the pot yesterday. */
export const dal = {
  /** How furiously it is boiling, 0..1. Sound and steam read this. */
  roar: 0,
  /** Heat it still has to get rid of. */
  energy: 0,
  /** Oil on it, cubic metres. */
  oil: 0,
  hitX: 0, hitZ: 0,
}

function each(x: number, z: number, r: number, f: (k: number, w: number) => void) {
  const i0 = Math.max(1, Math.floor((x + SIZE / 2 - r * 2) / DX)), i1 = Math.min(N - 2, Math.ceil((x + SIZE / 2 + r * 2) / DX))
  const j0 = Math.max(1, Math.floor((z + SIZE / 2 - r * 2) / DX)), j1 = Math.min(N - 2, Math.ceil((z + SIZE / 2 + r * 2) / DX))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i
    if (!inside[k]) continue
    const dx = (i + 0.5) * DX - SIZE / 2 - x, dz = (j + 0.5) * DX - SIZE / 2 - z
    f(k, Math.exp(-(dx * dx + dz * dz) / (r * r)))
  }
}
export function dalPoke(x: number, z: number, amount: number, r = 0.006) { asleep = 0; each(x, z, r, (k, w) => { v[k] += amount * w }) }
/** Oil arrives. World coordinates. */
export function receive(wx: number, wz: number, volume: number, temperature: number) {
  const x = wx - POT.x, z = wz - POT.z
  if (Math.hypot(x, z) > DAL_R) return
  each(x, z, 0.012, (k, w) => { slick[k] = Math.min(8, slick[k] + volume * 2.4e5 * w); foam[k] = Math.min(1.5, foam[k] + volume * 7e4 * w * clamp((temperature - 95) / 90)) })
  dalPoke(x, z, -volume * 9e4, 0.009)
  dal.energy += (volume / 6.5e-5) * clamp((temperature - 98) / 85, 0, 1.6)
  dal.oil += volume
  dal.hitX = wx; dal.hitZ = wz
}

const crossing = (c: number, q: number) => (inside[q] ? (slick[q] - c) * (clamp((Math.max(c, slick[q]) - 0.2) * 1.2) * 0.2 + dal.roar * 0.02) : 0)

const half = THREE.DataUtils.toHalfFloat
let asleep = 0
export function stepDal(dt: number) {
  dal.roar = clamp(dal.energy * 1.7)
  dal.energy *= Math.exp(-dt * (0.55 + 0.75 * dal.roar))
  if (dal.energy < 0.004) dal.energy = 0
  if (asleep > 90 && !dal.energy) return
  // Where hot oil meets water the surface tears open again and again.
  let kicks = dal.roar * 1400 * dt
  while (kicks > rnd()) {
    kicks--
    const a = rnd() * 6.283, d = Math.sqrt(rnd()) * (0.024 + (DAL_R - 0.03) * clamp(dal.oil / 4e-5) * 0.95)
    const cx = clamp(dal.hitX - POT.x, -0.05, 0.05) * dal.roar, cz = clamp(dal.hitZ - POT.z, -0.05, 0.05) * dal.roar
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d
    dalPoke(x, z, (rnd() - 0.35) * 0.26, 0.0032 + rnd() * 0.0035)
    each(x, z, 0.006, (k, w) => { if (slick[k] > 0.05) foam[k] = Math.min(1.3, foam[k] + 0.5 * w * dal.roar) })
  }
  let moving = 0
  const c2 = 0.045 / (DX * DX), fade = Math.exp(-dt * 5.5), thin = Math.exp(-dt * 2.6)
  const n = 2, s = Math.min(dt, 1 / 40) / n, stiff = Math.min(c2, 0.2 / (s * s)), slow = Math.sqrt(fade)
  for (let q = 0; q < n; q++) {
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i
      if (!inside[k]) continue
      const c = h[k]
      const l = inside[k - 1] ? h[k - 1] : c, r = inside[k + 1] ? h[k + 1] : c, b = inside[k - N] ? h[k - N] : c, f = inside[k + N] ? h[k + N] : c
      v[k] += (stiff * (l + r + b + f - 4 * c) - c * 60) * s
    }
    for (let k = 0; k < CELLS; k++) { v[k] *= slow; h[k] = clamp(h[k] + v[k] * s, -0.006, 0.006); moving += Math.abs(v[k]) }
  }
  if (moving > 0.02 || dal.energy > 0) asleep = 0
  else if (++asleep > 90) return
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i
    if (!inside[k]) { next[k] = 0; continue }
    // Oil spreads until it is thin, then it stops and sits there in eyes.
    const c = slick[k]
    next[k] = c + crossing(c, k - 1) + crossing(c, k + 1) + crossing(c, k - N) + crossing(c, k + N)
  }
  slick.set(next)
  const d = 0.5 / DX
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i, o = k * 4
    foam[k] *= thin
    data[o] = half(clamp((h[k + 1] - h[k - 1]) * d, -2, 2)); data[o + 1] = half(clamp((h[k + N] - h[k - N]) * d, -2, 2))
    data[o + 2] = half(slick[k]); data[o + 3] = half(foam[k])
  }
  tex.needsUpdate = true
}
export function forgetDal() { slick.fill(0); foam.fill(0); dal.oil = 0; asleep = 0 }

export function brass(dirt = 0.5, spun = false) {
  const m = steel({ brush: 'none', rough: 0.24, dirt, tint: [0.78, 0.5, 0.2] })
  const p = positionLocal
  const dents = worley(p.mul(74))
  const age = smoothstep(0.35, 0.8, fbm2(vec2(p.x.add(p.z), p.y.mul(1.6)).mul(26)))
  m.colorNode = mix(vec3(0.74, 0.46, 0.175), vec3(0.17, 0.085, 0.032), age.mul(dirt))
  m.roughnessNode = float(0.22).add(age.mul(0.24)).add(noise2(p.xy.mul(300)).mul(0.05))
  // A lid is turned on a wheel, and the wheel leaves rings that smear every highlight into a bow tie.
  const r = length(p.xz)
  if (spun) {
    const half: any = (normalize as any)((normalize as any)(cameraPosition.sub(positionWorld)).add(normalize(vec3(SUN.x, SUN.y + 1.1, SUN.z + 0.4))))
    const across: any = (modelWorldMatrixInverse as any).mul(vec4(half, 0)).xz
    const bow: any = abs(dot(normalize(p.xz.add(1e-5)), normalize(across.add(1e-5)))).pow(22)
    const groove = smoothstep(0.0009, 0.0, abs(r.sub(0.052))).add(smoothstep(0.0009, 0.0, abs(r.sub(0.055)))).add(smoothstep(0.0011, 0.0, abs(r.sub(0.086)))).add(smoothstep(0.62, 0.9, noise2(vec2(r.mul(900), 1.5))).mul(0.2)).min(1)
    m.colorNode = (m.colorNode as any).mul(float(0.86).add(bow.mul(1.1)).sub(groove.mul(0.34)))
    m.roughnessNode = (m.roughnessNode as any).add(groove.mul(0.14))
  }
  m.normalNode = bump(dents.mul(spun ? 0.00006 : 0.00026))
  return m
}

export function pot(st: Stage) {
  const group = new THREE.Group()
  group.position.copy(POT)
  const r = POT_R, t = 0.0022
  const shell = new THREE.Mesh(turned([
    [0, -0.0035], [0.062, -0.0035], [0.084, 0.006], [r + 0.001, 0.03], [r + 0.0015, 0.05], [r - 0.004, 0.072], [r - 0.005, 0.079], [r + 0.006, POT_H - 0.001], [r + 0.0066, POT_H + 0.0008],
    [r + 0.004, POT_H + 0.0014], [r - 0.0068, 0.0805], [r - 0.0064, 0.072], [r - t, 0.05], [r - t - 0.0005, 0.03], [0.082, 0.008], [0.06, -0.0005], [0, -0.0005],
  ], 128, 0.004), brass(0.62))
  group.add(shell)
  // Fire blackens the bottom, always.
  const surface = new THREE.Mesh(new THREE.CircleGeometry(DAL_R, 96).rotateX(-Math.PI / 2), daal())
  surface.position.y = DAL_Y - POT.y
  group.add(surface)
  group.traverse((o) => { o.castShadow = o.receiveShadow = true })
  surface.castShadow = false

  const lid = new THREE.Group()
  const lidMat = brass(0.3, true)
  lid.add(new THREE.Mesh(turned([[0, 0.0262], [0.024, 0.025], [0.05, 0.0202], [0.072, 0.0128], [0.086, 0.0052], [0.092, 0.003], [0.0935, -0.0052], [0.0952, -0.0052], [0.0955, 0.003], [0.1065, 0.0036], [0.107, 0.0046], [0.094, 0.0056], [0.0885, 0.0068], [0.074, 0.0144], [0.052, 0.022], [0.025, 0.0269], [0, 0.028]], 128, 0.0016), lidMat))
  lid.add(new THREE.Mesh(turned([[0.004, 0.0265], [0.0045, 0.0335], [0.0105, 0.038], [0.0125, 0.043], [0.0085, 0.048], [0, 0.0491]], 40, 0.002), lidMat))
  lid.traverse((o) => { o.castShadow = o.receiveShadow = true })
  void st
  return { group, surface, lid }
}

const dalWaves = soft(tex, N)
/** Things lying half under a thick surface: xy is the way each one slopes, z how far it stands clear, w which one it is. */
const sunk: any = Fn(([p, size, share, long]: any) => {
  const q = p.div(size), c = floor(q), f = fract(q)
  const best: any = vec4(0, 0, 0, 0).toVar(), put = mix as any
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const o = vec2(i, j), id = c.add(o)
    const a = hash21(id), b = hash21(id.add(19.7)), k = hash21(id.add(41.3)).mul(6.283)
    const d = f.sub(o).sub(vec2(a, b).mul(0.8).add(0.1))
    const e = vec2(d.x.mul(cos(k)).add(d.y.mul(sin(k))), (d.y.mul(cos(k)).sub(d.x.mul(sin(k))) as any).mul(long)).div(0.44)
    const up = float(1).sub(dot(e, e)).mul(step(hash21(id.add(77.1)), share)).mul(b.mul(0.5).add(0.5))
    best.assign(put(best, (vec4 as any)(d.div(0.44), up, a), (step as any)(best.z, up)))
  }
  return best
})
function daal() {
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0 })
  const p = positionLocal.xz
  const w: any = dalWaves(p.div(SIZE).add(0.5))
  // Split lentils boiled until they have almost given up, and a little coriander from this morning.
  const crowd = smoothstep(0.36, 0.66, fbm2(p.mul(31).add(4)))
  const seeds: any = sunk(p.add(vec2(noise2(p.mul(150)), noise2(p.mul(150).add(5))).mul(0.0052)), float(0.0058), crowd.mul(0.62).add(0.16), float(1.4))
  const small: any = sunk(p.mul(1.0).add(3.3), float(0.0034), float(0.5), float(1.4))
  const green: any = sunk(p.add(vec2(noise2(p.mul(420)), noise2(p.mul(420).add(5))).mul(0.0042)).add(1.7), float(0.021), float(0.62), float(1.4))
  const lentil = smoothstep(0.03, 0.4, seeds.z), bit = smoothstep(0.05, 0.5, small.z).mul(lentil.oneMinus()), leaf = smoothstep(0.66, 0.74, green.z)
  const cloudy = fbm2(p.mul(46))
  // Oil on dal draws itself together: round eyes of every size, and where there is plenty they run into one another.
  // A little slick makes small eyes, more makes them swell until they touch.
  const plenty = smoothstep(0.0, 0.46, w.z).oneMinus(), wander = vec2(noise2(p.mul(60)), noise2(p.mul(60).add(5))).mul(0.006)
  const wide: any = sunk(p.add(wander).add(0.7), float(0.0155), float(0.8), float(1.08)), middling: any = sunk(p.add(wander.mul(0.5)).add(2.1), float(0.0082), float(0.75), float(1.05)), tiny: any = sunk(p.add(4.4), float(0.0037), float(0.6), float(1))
  const sheet = w.z.sub(0.3).mul(1.1).min(0.95).sub(noise2(p.mul(52)).sub(0.35).mul(1.5)).sub(noise2(p.mul(140)).sub(0.5).mul(0.4)).min(1)
  const oil = max(max(wide.z.sub(plenty), middling.z.sub(plenty).mul(0.62)), max(tiny.z.sub(plenty.mul(1.05)).mul(0.36), sheet)).clamp(0, 1).toVar()
  const pool = smoothstep(0.0, 0.055, oil), deep = sqrt(oil)
  const rim = smoothstep(DAL_R - 0.007, DAL_R, length(p).add((noise2(p.mul(300)) as any).mul(0.003)))
  const soup = mix(vec3(0.62, 0.33, 0.001), vec3(0.86, 0.55, 0.004), cloudy)
  const grains = mix(mix(soup, vec3(0.86, 0.56, 0.035), bit.mul(0.5)), mix(vec3(0.84, 0.5, 0.02), vec3(0.95, 0.68, 0.09), seeds.w), lentil.mul(0.62))
  const base = mix(grains, mix(vec3(0.05, 0.11, 0.012), vec3(0.1, 0.19, 0.02), green.w), leaf)
  const froth = smoothstep(0.1, 0.9, w.w)
  const cells = worley(vec3(p.x.mul(330), p.y.mul(330), uTime.mul(6)))
  // Thin oil only gilds what it lies on. It takes depth to turn amber, and red has to fade with the rest or a deep pool goes pink.
  const gilt = (base as any).mul(exp((vec3(0.3, 0.62, 3.4) as any).mul(deep.mul(0.85).add(0.12)).mul(u.brown.mul(1.2).add(1)).negate())).mul(1.12)
  m.colorNode = mix(mix(mix(base, gilt, pool), vec3(0.9, 0.66, 0.22), froth.mul(cells.oneMinus()).mul(0.6)), vec3(0.46, 0.22, 0.012), rim.mul(0.7))
  m.roughnessNode = mix(float(0.24).add(lentil.mul(0.1)), float(0.07), pool)
  // Every grain lifts the surface a little and the soup climbs up its side.
  const rough = pool.mul(-0.7).add(1)
  const bumps: any = seeds.xy.mul(smoothstep(0, 0.4, seeds.z)).mul(0.44).add(small.xy.mul(bit).mul(0.34)).mul(rough)
  const n: any = (normalize as any)((vec3(w.x.negate(), 1, w.y.negate()) as any).add((vec3 as any)(bumps.x, 0, bumps.y))
    .add((vec3 as any)(perlin(vec3(p.x.mul(105), p.y.mul(105), uTime.mul(0.12))), 0, perlin(vec3(p.x.mul(105), p.y.mul(105), uTime.mul(0.12).add(8)))).mul((mix as any)(float(0.09), float(0.012), pool)))
    .add((vec3 as any)(cells.sub(0.4).mul(froth).mul(0.8), 0, cells.sub(0.5).mul(froth).mul(0.8))))
  // Each eye is a lens with a steep edge, and the edge is what catches the window.
  const lens = bump(deep.mul(0.0011), normalize(transformNormalToView(n))).toVar(), up: any = (cameraWorldMatrix as any).mul(vec4(lens, 0)).xyz
  m.normalNode = lens
  // The window lies on it, broken where it is soup and whole where it is oil.
  m.specularIntensity = 0.55
  // A flat film would only fog itself with sky, so most of the window goes to the rounded edges.
  const steep = smoothstep(0.12, 0.42, length(up.xz))
  m.emissiveNode = gloss(normalize(up), cameraPosition, mix(float(0.16), float(0.012), pool), mix(float(0.026), float(0.045), pool)).mul(mix(float(0.42), mix(float(0.03), float(3.2), steep), pool))
  return m
}
const uTime: any = uniform(0)
export const setDalTime = (t: number) => { uTime.value = t }

/** A falling thread of oil. Breaks into beads when it runs thin. */
export function thread() {
  const MAX = 46
  const p = new Float32Array(MAX * 3), pv = new Float32Array(MAX * 3), vol = new Float32Array(MAX), alive = new Uint8Array(MAX)
  let head = 0, count = 0
  const pos = new Float32Array(MAX * 2 * 3), side = new Float32Array(MAX * 2 * 3), across = new Float32Array(MAX * 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('normal', new THREE.BufferAttribute(side, 3).setUsage(THREE.DynamicDrawUsage))
  for (let i = 0; i < MAX; i++) { across[i * 2] = -1; across[i * 2 + 1] = 1 }
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: MAX * 4 }, (_, k) => (k % 2 ? Math.floor(k / 4) / MAX : (k / 2) % 2)), 2))
  const index: number[] = []
  for (let i = 0; i < MAX - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  g.setIndex(index)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })
  const shade = Fn(() => {
    const x = uv().x.mul(2).sub(1)
    const e = normalize(positionWorld.sub(cameraPosition))
    const s = normalize(positionLocalNormal)
    const bulge = sqrt(float(1).sub(x.mul(x)).max(0.02))
    const n = normalize(s.mul(x).sub(e.mul(bulge)))
    const f = fresnel(dot(n, e).negate(), float(0.04))
    const out = reflect(e, n)
    const lit = sunThrough(positionWorld).mul(u.sun)
    const gold = mix(vec3(0.8, 0.3, 0.012), vec3(0.24, 0.08, 0.01), u.brown).mul(float(0.1).add(lit.mul(0.5).mul(float(0.3).add(x.mul(x).mul(0.9))))).mul(noise2(vec2(x.mul(2), positionWorld.y.mul(90).add(uTime.mul(140)))).mul(0.5).add(0.75))
    const glint = smoothstep(0.985, 0.998, dot(out, vec3(SUN.x, SUN.y, SUN.z))).mul(16).mul(lit)
    return mix(gold, roomAlong(positionWorld, out, float(0.02)), f).add(u.sunColor.mul(glint).mul(0.3))
  })
  m.colorNode = shade()
  m.opacityNode = float(0.8)
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.visible = false
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3()
  return {
    mesh,
    get falling() { return count },
    emit(at: THREE.Vector3, vel: THREE.Vector3, volume: number) {
      const k = head * 3
      p[k] = at.x; p[k + 1] = at.y; p[k + 2] = at.z; pv[k] = vel.x; pv[k + 1] = vel.y; pv[k + 2] = vel.z
      vol[head] = volume; alive[head] = 1
      head = (head + 1) % MAX
    },
    /** `land` returns true when the bead has arrived somewhere. */
    update(dt: number, eye: THREE.Vector3, land: (x: number, y: number, z: number, volume: number) => boolean) {
      count = 0
      for (let i = 0; i < MAX; i++) {
        if (!alive[i]) continue
        const k = i * 3
        pv[k + 1] -= 9.81 * dt
        p[k] += pv[k] * dt; p[k + 1] += pv[k + 1] * dt; p[k + 2] += pv[k + 2] * dt
        if (land(p[k], p[k + 1], p[k + 2], vol[i])) { alive[i] = 0; continue }
        count++
      }
      // Oldest first, so the strip runs from the bottom of the fall to the lip.
      let o = 0, w0 = 0
      for (let n = 0; n < MAX; n++) {
        const i = (head + n) % MAX, k = i * 3
        if (!alive[i]) continue
        const j = (i + 1) % MAX
        a.set(p[k], p[k + 1], p[k + 2])
        if (alive[j] && j !== head) b.set(p[j * 3], p[j * 3 + 1], p[j * 3 + 2]).sub(a); else b.set(-pv[k], -pv[k + 1], -pv[k + 2])
        const speed = Math.max(0.12, Math.hypot(pv[k], pv[k + 1], pv[k + 2]))
        // Same oil, faster: a thinner thread. Volume per frame over speed is the cross section.
        const w = clamp(Math.sqrt(vol[i] / Math.max(dt, 1e-3) / (Math.PI * speed)), 0, 0.007)
        c.crossVectors(b, d.copy(eye).sub(a)).normalize()
        const q = o * 6
        w0 = w
        pos[q] = a.x - c.x * w; pos[q + 1] = a.y - c.y * w; pos[q + 2] = a.z - c.z * w; pos[q + 3] = a.x + c.x * w; pos[q + 4] = a.y + c.y * w; pos[q + 5] = a.z + c.z * w
        side[q] = side[q + 3] = c.x; side[q + 1] = side[q + 4] = c.y; side[q + 2] = side[q + 5] = c.z
        o++
      }
      mesh.visible = o > 1
      g.setDrawRange(0, Math.max(0, o - 1) * 6)
      g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true
      void [w0, across]
    },
  }
}
import { normalLocal as positionLocalNormal } from 'three/tsl'
void [texture]
