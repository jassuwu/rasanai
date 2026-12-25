// Stone steps down to a temple tank, an hour after rain. The last step is under the water.
import * as THREE from 'three/webgpu'
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, floor, fract, hash, instanceIndex, mix, mx_fractal_noise_float, mx_noise_float, normalize, normalWorld, normalWorldGeometry, positionLocal, positionWorld, reflect, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { drift, random, smooth } from '@core/feel'
import type { Hold } from '../body.ts'
import { circle, coat, lathe, slab, sweep, yard } from '../kit.ts'
import { aim, glow, once, toss, v, type Place, type Rail } from '../place.ts'

/** Three on the steps, one on the last stone, two on the pillars, the rest on the water. */
const BOATS = [[-0.72, -1.15], [1.1, -1.25], [-1.7, -2.5], [0.3, -3.1]]
const AFLOAT = 6
const LAMPS = AFLOAT + BOATS.length
const lamps = Array.from({ length: LAMPS }, () => uniform(new THREE.Vector3(0, -99, 0)))
const burn = Array.from({ length: LAMPS }, () => uniform(1))
const splash = uniform(new THREE.Vector4(0, 0, -99, 1))
const rings = Array.from({ length: 4 }, () => uniform(new THREE.Vector4(0, 0, -99, 0)))
const clock = uniform(0)
const WARM = [0.95, 0.6, 0.4]

/** Small flames seen in wet things. Few enough to add up by hand, and the streaks are what makes stone look wet. */
const mirror = (n: any, tight: any) => {
  const look = normalize(positionWorld.sub(cameraPosition))
  const back = (reflect as any)(look, n)
  let sum: any = vec3(0)
  lamps.forEach((l, i) => {
    const to: any = (l as any).sub(positionWorld)
    const a = back.dot(normalize(to)).clamp(0, 1)
    sum = sum.add(vec3(1, 0.5, 0.16).mul(a.pow(tight)).mul(burn[i]).div(to.length().mul(0.25).add(0.7)))
  })
  return sum
}

/** The same stars overhead and in the water. */
const stars = (d: any) => {
  const p: any = d.xz.div(d.y.max(0.2)).mul(15)
  const c: any = floor(p), h: any = hash(c.x.mul(57).add(c.y.mul(113)).add(4000))
  return smoothstep(0.075, 0, fract(p).sub(0.5).sub(vec2(h.mul(7.3).fract().sub(0.5), h.mul(13.7).fract().sub(0.5)).mul(0.7)).length()).mul(step(0.62, h)).mul(h.mul(29.1).fract().pow(3).mul(0.9).add(0.12))
}

export const stuff = once(async () => {
  const wet = (m: THREE.MeshPhysicalNodeMaterial, amount: number) => {
    const w: any = positionWorld
    // puddles lie on the steps, never up on the walls: there they threw the whole moon at you
    const steps: any = smoothstep(2.72, 2.6, w.x.abs())
    const upward: any = (normalWorldGeometry as any).y
    const pool: any = smoothstep(0.02, 0.26, (mx_fractal_noise_float as any)(vec3(w.x.mul(1.9), w.y.mul(6), w.z.mul(2.3)), 3).add(0.06)).mul(smoothstep(0.86, 0.97, upward)).mul(steps).mul(amount)
    const film: any = float(0.55).add(pool.mul(0.45))
    m.colorNode = (m.colorNode as any).mul(mix(float(0.62), float(0.34), pool))
    m.roughnessNode = mix((m.roughnessNode as any).mul(steps.mul(-0.6).add(1.1)).min(1), float(0.045), pool)
    m.emissiveNode = mirror(normalize(mix(normalWorld, vec3(0, 1, 0), pool.mul(0.9))), mix(float(26), float(900), pool)).mul(film).mul(mix(float(0.035), float(0.5), pool))
    return m
  }
  const [stone, block, metal, clay] = await Promise.all([
    coat('concrete_floor_02', { tint: '#b7b2ab', rough: 0.85, normal: 1.5, scale: 1.3, age: 0.8 }),
    coat('granite_tile', { tint: '#c9c2b8', rough: 0.9, normal: 1.4, scale: 0.5, age: 0.8 }),
    coat('blue_metal_plate', { tint: '#b8babd', rough: 0.35, normal: 0.2, age: 0.2 }),
    coat('red_plaster_weathered', { tint: '#b0674a', age: 0.5, scale: 3 }),
  ])
  metal.metalness = 0.95
  const leaf = new THREE.MeshPhysicalNodeMaterial({ color: '#4d6b2c', roughness: 0.6, side: THREE.DoubleSide })
  const petal = new THREE.MeshPhysicalNodeMaterial({ color: '#d9781a', roughness: 0.8 })
  // lit from a hand's width away by the flame they carry
  leaf.emissive = new THREE.Color(0.05, 0.055, 0.008)
  petal.emissive = new THREE.Color(0.42, 0.13, 0.008)
  wet(stone, 1); wet(block, 0.3)

  const water = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.035, metalness: 0, ior: 1.33 })
  const w: any = positionWorld
  const t: any = clock
  // slope of the surface: a breath of wind, and circles from whatever falls in
  let sx: any = mx_noise_float(vec3(w.x.mul(2.1), w.z.mul(3.1), t.mul(0.35))).mul(0.016).add(mx_noise_float(vec3(w.x.mul(9), w.z.mul(13), t.mul(0.8))).mul(0.006))
  let sz: any = mx_noise_float(vec3(w.x.mul(2.1).add(40), w.z.mul(3.1), t.mul(0.35))).mul(0.02).add(mx_noise_float(vec3(w.x.mul(9), w.z.mul(13).add(20), t.mul(0.8))).mul(0.008))
  let crest: any = float(0)
  for (const g of rings as any[]) {
    const d = w.xz.sub(g.xy)
    const far = d.length().add(0.02)
    const age = t.sub(g.z).max(0)
    const front = age.mul(1.15)
    const wave = sin(far.mul(34).sub(age.mul(36))).mul(smoothstep(0.34, 0, far.sub(front.mul(0.62)).abs())).mul(float(1).div(age.mul(1.5).add(1))).mul(g.w).mul(smoothstep(7, 3, age))
    crest = crest.add(wave.max(0).pow(2))
    sx = sx.add(d.x.div(far).mul(wave)); sz = sz.add(d.y.div(far).mul(wave))
  }
  const n = normalize(vec3(sx, 1, sz))
  const look = normalize(w.sub(cameraPosition))
  const back: any = (reflect as any)(look, n)
  const graze = float(1).sub(look.negate().dot(n).clamp(0, 1)).pow(5).mul(0.96).add(0.03)
  // the moon in moving water is a road, not a disc
  const road = back.sub(normalize(vec3(-0.42, 0.5, -1)))
  const fine: any = smoothstep(7, 2, w.sub(cameraPosition).length())
  const lick: any = smoothstep(-0.45, 0.85, mx_noise_float(vec3(w.x.mul(6), w.z.mul(17), t.mul(0.7))).mul(0.8).add(mx_noise_float(vec3(w.x.mul(19), w.z.mul(52), t.mul(1.3))).mul(0.75)).add(mx_noise_float(vec3(w.x.mul(47), w.z.mul(110), t.mul(2.1))).mul(fine).mul(0.6)))
  const moonlit = float(0.0105).div(vec3(road.x, road.y.mul(0.22), road.z.mul(0.3)).length().pow(2).add(0.012)).mul(lick.pow(2).mul(1.9).add(0.1))
  const skyish = mix(vec3(0.06, 0.085, 0.13), vec3(0.034, 0.056, 0.112), smoothstep(0, 0.6, back.y)).mul(lick.mul(0.5).add(0.72)).add(vec3(0.5, 0.62, 0.85).mul(moonlit)).add(vec3(0.8, 0.9, 1.1).mul(stars(back))).mul(smoothstep(0.05, 0.1, back.y).mul(0.85).add(0.15))
  water.colorNode = vec3(0.004, 0.007, 0.008)
  // everything it mirrors is worked out below, so the lamps must not add their own dots
  water.specularIntensity = 0
  // more mirror than water has any right to be: straight down it would show you nothing at all
  water.emissiveNode = skyish.mul(graze.mul(0.86).add(0.14)).add(mirror(n, float(520)).mul(graze.mul(1.2).add(0.6)))
  // a flame this low draws a line across the ripples to whoever is looking, and warms what is right beside it
  let warm: any = vec3(0)
  for (const i of [3, ...BOATS.map((_, k) => AFLOAT + k)]) {
    const l: any = lamps[i], o: any = w.xz.sub(l.xz), to: any = normalize((cameraPosition as any).xz.sub(l.xz))
    const along = o.dot(to), aside = o.x.mul(to.y).sub(o.y.mul(to.x)).add(sx.mul(1.6))
    const streak = smoothstep(along.max(0).mul(0.07).add(0.05), 0, aside.abs()).mul(smoothstep(-0.02, 0.07, along)).mul(float(0.16).div(along.max(0).mul(along.max(0)).mul(9).add(0.2))).mul(lick.pow(2).mul(1.6).add(0.05))
    warm = warm.add(vec3(1, 0.47, 0.14).mul(burn[i]).mul(streak.add(float(0.0032).div(o.dot(o).add(0.022)).mul(smoothstep(0.62, 0.1, o.length())).mul(lick.add(0.35)))))
  }
  water.emissiveNode = (water.emissiveNode as any).add(warm).add(vec3(0.62, 0.78, 1).mul(crest.mul(lick.mul(1.3).add(0.12))))

  const flame = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const q: any = uv().sub(vec2(0.5, 0.32))
  const wide = mix(float(0.19), float(0.03), smoothstep(-0.2, 0.62, q.y))
  const body = smoothstep(wide, wide.mul(0.25), q.x.abs()).mul(smoothstep(-0.24, -0.08, q.y)).mul(smoothstep(0.66, 0.1, q.y))
  flame.colorNode = mix(vec3(1, 0.42, 0.08), vec3(1, 0.86, 0.5), body).mul(body.mul(9)).add(vec3(1, 0.42, 0.1).mul(float(0.018).div(q.length().pow(2).add(0.03))).mul(smoothstep(0.5, 0.1, q.length())).mul(0.9))
  // what a foot throws up. Each drop knows where it left from and when.
  const drops = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const a1: any = hash(instanceIndex), a2: any = hash(instanceIndex.add(97)), a3: any = hash(instanceIndex.add(311))
  const age: any = t.sub((splash as any).z).max(0), hard: any = (splash as any).w
  const round = a1.mul(Math.PI * 2), out: any = a2.mul(0.75).add(0.35).mul(hard), high: any = a3.mul(1.5).add(0.8).mul(hard)
  const at = vec3((splash as any).x.add(round.cos().mul(out.mul(age).add(0.07))), high.mul(age).sub(age.mul(age).mul(4.9)), (splash as any).y.add(round.sin().mul(out.mul(age).add(0.09))))
  drops.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)).add(vec4((positionLocal as any).xy.mul(a2.mul(0.009).add(0.005)).mul(step(0, at.y)).mul(step(age, 1.2)), 0, 0)))
  drops.colorNode = vec3(0.75, 0.82, 1).mul(smoothstep(0.5, 0.1, uv().sub(0.5).length())).mul(a3.mul(0.7).add(0.25))
  return { stone, block, metal, clay, water, flame, leaf, petal, drops }
})

export async function temple(seed: number, trick: Place['trick'] = 'extra'): Promise<Place> {
  const r = random(seed * 17 + 3)
  const m = await stuff()
  const group = new THREE.Group()
  const y = yard()
  const n = r.int(12, 16)
  const D = 0.37
  const rises = Array.from({ length: n }, () => r.range(0.168, 0.196))
  const deep = 0.185
  const YT = rises.reduce((a, b) => a + b, 0)
  const holds: Hold[] = []
  const add = (yy: number, z: number, mat: string, x = 0, belief?: number) => holds.push({ x, y: yy, z, yaw: 0, mat, creak: 0, half: 0.42, belief })
  add(YT, 0.66, 'wet'); add(YT, 0.12, 'wet')
  let yy = YT
  const row = (h: number, z0: number, z1: number, lean = 0) => {
    // long blocks, cut by hand, sunk by different amounts
    let x = -2.75
    while (x < 2.72) {
      const w = Math.min(2.75 - x, r.range(0.75, 1.9))
      const sink = r.range(-0.006, 0.004), q = r() * 50
      y.add(m.stone, slab(w - 0.008, 0.3, z0 - z1, { r: 0.016, at: [x + w / 2, h - 0.15 + sink, (z0 + z1) / 2], rot: [lean + (r() - 0.5) * 0.008, (r() - 0.5) * 0.006, (r() - 0.5) * 0.008], cuts: [Math.ceil(w / 0.045), 2, 4], tone: r.range(0.78, 1.12), warp: (p, half) => {
        const wx = p.x + x + w / 2
        if (p.y > 0) p.y -= Math.exp(-(((wx - 0.05) / 0.55) ** 2)) * 0.011 * (0.5 - p.z / half.z * 0.5) + (Math.sin(wx * 23 + q) * Math.sin(p.z * 31 + q) + Math.sin(wx * 7 - q)) * 0.0018
        const chip = Math.sin(wx * 19 + q) * Math.sin(wx * 47 - q) * Math.sin(wx * 5 + q)
        if (p.y > half.y - 0.04 && p.z < -half.z + 0.03 && chip > 0.2) { const c = THREE.MathUtils.smoothstep(chip, 0.2, 0.75); p.z += c * 0.014; p.y -= c * 0.009 }
      } }))
      x += w
    }
  }
  row(YT, 1.6, 0.8); row(YT, 0.8, 0)
  rises.forEach((h, i) => { yy -= h; if (i < n - 1) { row(yy, -i * D + 0.03, -(i + 1) * D); add(yy, -(i + 0.5) * D - 0.02, 'wet', drift(i, 3) * 0.03) } })
  const zp = -(n - 1) * D
  const pave = 0.62
  row(0, zp + 0.03, zp - pave)
  add(0, zp - 0.24, 'wet')
  const at = holds.length
  // the paving seems to go on. It is water, flush with the stone, and the next step is under it.
  add(-deep, zp - pave - 0.14, 'splash', 0, trick === 'extra' ? 0 : undefined)
  row(-deep, zp - pave + 0.03, zp - pave - 3.4)
  for (let i = 1; i < 6; i++) add(-deep, zp - pave - 0.14 - i * 0.44, 'splash')

  // stepped walls on both sides, laid in courses
  const courses = (s: number, high: number, z0: number, len: number) => {
    for (let k = 0; k < 6; k++) {
      let from = k % 2 ? -0.28 : 0
      while (from < len - 0.02) {
        const l = r.range(0.42, 0.7), a = Math.max(0, from), b = Math.min(len, from + l)
        if (b - a > 0.05) y.add(m.stone, slab(0.5, 0.252, b - a - 0.009, { r: 0.014, at: [s * (3.0 + r.range(-0.012, 0.012)), high - 0.13 - k * 0.26, z0 - (a + b) / 2], tone: r.range(0.7, 1.1) }))
        from += l
      }
    }
  }
  for (const s of [-1, 1]) {
    let h = YT
    for (let i = 0; i < n; i += 3) {
      const z = -i * D
      const len = Math.min(3, n - i) * D
      courses(s, h + 0.675, z + 0.1, len + 0.01)
      y.add(m.block, slab(0.6, 0.13, len + 0.05, { r: 0.022, at: [s * 2.99, h + 0.74, z - len / 2 + 0.1], grain: 'z', tone: r.range(0.8, 1) }))
      for (let k = i; k < Math.min(n, i + 3); k++) h -= rises[k]
    }
    courses(s, YT + 0.9, 2.3, 2.2)
    y.add(m.block, slab(0.74, 2.7, 0.74, { r: 0.03, at: [s * 3.0, -0.3, zp - 0.35], grain: 'y' }))
    y.add(m.stone, slab(0.9, 0.12, 0.9, { r: 0.03, at: [s * 3.0, 1.1, zp - 0.35] }), slab(0.6, 0.16, 0.6, { r: 0.05, at: [s * 3.0, 1.22, zp - 0.35] }))
  }

  // a steel rail down the middle, put in for the old people
  const xr = 0.44, rh = 0.93
  const railPts = [v(xr, YT + rh, 0.55), v(xr, YT + rh, 0.1), v(xr, rh + 0.09, zp + 0.05), v(xr, rh, zp - 0.12), v(xr, rh, zp - pave - 0.42), ...[0.4, 0.8, 1.2, 1.57].map((a) => v(xr, rh - 0.075 * (1 - Math.cos(a)), zp - pave - 0.42 - 0.075 * Math.sin(a))), v(xr, rh - 0.16, zp - pave - 0.495)]
  y.add(m.metal, sweep(circle(0.024, 18), railPts))
  const heightAt = (z: number) => { let h = YT; rises.forEach((q, i) => { if (-z > i * D - 0.02) h -= q }); return h }
  for (let i = 0; i < n; i += 3) { const z = -(i + 0.62) * D; const h0 = heightAt(z), h1 = YT + rh + (rh + 0.09 - YT - rh) * ((0.1 - z) / (0.1 - zp - 0.05)); y.add(m.metal, sweep(circle(0.019, 14), [v(xr, h0 - 0.05, z), v(xr, h1 - 0.01, z)]), lathe([[0, 0.012], [0.036, 0.01], [0.044, 0]].reverse() as [number, number][], { at: [xr, h0, z] })) }
  y.add(m.metal, sweep(circle(0.019, 14), [v(xr, -deep - 0.1, zp - pave - 0.4), v(xr, rh, zp - pave - 0.4)]), sweep(circle(0.019, 14), [v(xr, YT - 0.05, 0.4), v(xr, YT + rh, 0.4)]))
  const rails: Rail[] = [{ points: railPts.slice(0, 5), mat: 'metal', radius: 0.024 }]

  // clay lamps somebody lit before the rain, and sheltered
  const spots: THREE.Vector3[] = []
  const CLAY = ([[0, 0.006], [0.028, 0.006], [0.04, 0.02], [0.043, 0.027], [0.046, 0.026], [0.043, 0.012], [0.026, 0], [0, 0]] as [number, number][]).reverse()
  const lampOn = (x: number, z: number) => {
    const h = heightAt(z)
    y.add(m.clay, lathe(CLAY, { at: [x, h, z], rot: [0, r() * 6, 0], seg: 24, tone: 1 }))
    spots.push(v(x, h + 0.052, z))
  }
  for (let i = 0; i < 3; i++) lampOn((i % 2 ? 1 : -1) * r.range(1.3, 2.2), -(1.55 + i * (n - 3.2) / 3) * D - 0.02)
  // one on the very last stone
  lampOn(-0.78, zp - pave + 0.13)
  spots.push(v(-3.0, 1.36, zp - 0.35), v(3.0, 1.36, zp - 0.35))
  for (const s of [-1, 1]) y.add(m.clay, lathe(CLAY, { at: [s * 3.0, 1.305, zp - 0.35], seg: 24 }))
  const boats = BOATS.map(([bx, bz], i) => {
    const p = v(bx, 0, zp - pave + bz)
    const hull = yard(), g = new THREE.Group()
    const leaf: [number, number][] = [[0, 0.004], [0.05, 0.006], [0.078, 0.02], [0.094, 0.043], [0.097, 0.042], [0.082, 0.016], [0.052, 0], [0, 0]]
    hull.add(m.leaf, lathe(leaf, { at: [0, -0.004, 0], seg: 26, tone: 1 }))
    hull.add(m.clay, lathe(CLAY, { at: [0, 0.004, 0], seg: 20, tone: 1 }))
    // three marigolds, because it is that kind of night
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + i; hull.add(m.petal, lathe([[0, 0.02], [0.01, 0.0195], [0.017, 0.014], [0.019, 0.007], [0.013, 0], [0, 0]].reverse() as [number, number][], { at: [Math.cos(a) * 0.062, 0.012, Math.sin(a) * 0.062], seg: 12, tone: r.range(0.8, 1.2) })) }
    hull.build(g)
    g.position.copy(p)
    g.scale.setScalar(1.3)
    group.add(g)
    spots.push(v(p.x, 0.075, p.z))
    return { g, home: p.clone(), vx: 0, vz: 0, rock: 0, rockV: 0 }
  })
  const spray = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m.drops, 90)
  spray.frustumCulled = false
  spray.position.set(0, 0, 0)
  group.add(spray)
  const wicks = spots.map((p) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), m.flame); f.position.copy(p).y += 0.012; group.add(f); return f })

  // the tank, and the far side of it
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), m.water)
  sheet.rotation.x = -Math.PI / 2
  sheet.position.set(0, -0.006, zp - pave - 20)
  sheet.receiveShadow = true
  group.add(sheet)
  const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false })
  const d: any = normalize(positionLocal)
  const flat = d.xz.div(d.y.max(0).add(0.16))
  const cloud = mx_fractal_noise_float(vec3(flat.x.mul(0.85), flat.y.mul(1.5), 2.2), 5).mul(0.85).add(0.5).clamp(0, 1.4)
  const off = d.sub(normalize(vec3(-0.42, 0.5, -1))).length()
  sky.colorNode = mix(vec3(0.036, 0.048, 0.07), vec3(0.007, 0.012, 0.025), smoothstep(0.02, 0.7, d.y)).mul(cloud.mul(0.6).add(0.6))
    .add(vec3(0.5, 0.56, 0.7).mul(stars(d)).mul(cloud.oneMinus().clamp(0, 1)))
    .add(vec3(0.4, 0.5, 0.7).mul(float(0.012).div(off.mul(off).add(0.03))).mul(cloud.add(0.15)))
    .add(vec3(0.95, 1, 1.1).mul(smoothstep(0.021, 0.0185, off)).mul(3.2).mul(cloud.oneMinus().mul(0.4).add(0.7)))
    .mul(smoothstep(-0.06, 0, d.y))
  const back = new THREE.Mesh(new THREE.SphereGeometry(62, 48, 32), sky)
  back.position.set(0, 1, zp / 2)
  back.renderOrder = -1
  group.add(back)
  const ink = new THREE.MeshBasicNodeMaterial({ color: '#04060a', side: THREE.DoubleSide })
  const shape = new THREE.Shape()
  const outline: [number, number][] = [[-45, -2], [-45, 2.1]]
  // a colonnade, a tower in tiers, palms
  for (let x = -44; x < 3; x += 1) outline.push([x, 2.1 + r.range(-0.03, 0.03)], [x + 0.5, 2.1])
  let tw = 4.2, th = 2.4
  outline.push([4, 2.2], [4, th])
  const towerL: [number, number][] = [], towerR: [number, number][] = []
  for (let k = 0; k < 8; k++) { towerL.push([8.2 - tw, th], [8.2 - tw, th + 0.9]); towerR.unshift([8.2 + tw, th + 0.9], [8.2 + tw, th]); th += 0.98; tw *= 0.865 }
  outline.push(...towerL, [8.2 - 0.8, th + 0.1], [8.2 - 0.35, th + 0.7], [8.2 + 0.35, th + 0.7], [8.2 + 0.8, th + 0.1], ...towerR, [12.6, 2.3], [45, 2.1], [45, -2])
  outline.forEach(([x, h], i) => (i ? shape.lineTo(x, h) : shape.moveTo(x, h)))
  const town = new THREE.Mesh(new THREE.ShapeGeometry(shape), ink)
  town.position.set(-1.5, 0, zp - 27)
  group.add(town)
  const palm = (x: number, z: number, h: number) => {
    const pos: number[] = []
    const tri = (...a: number[]) => pos.push(...a)
    const bend = r.range(-0.6, 0.6)
    for (let i = 0; i < 10; i++) { const a = i / 10, b = (i + 1) / 10; const xa = bend * a * a, xb = bend * b * b; tri(xa - 0.09, a * h, 0, xa + 0.09, a * h, 0, xb + 0.08, b * h, 0, xa - 0.09, a * h, 0, xb + 0.08, b * h, 0, xb - 0.08, b * h, 0) }
    for (let f = 0; f < 17; f++) {
      const a = (f / 17) * Math.PI * 2 + r() * 0.3, L = r.range(1.6, 2.3), up = r.range(0.2, 0.9)
      const N = 34
      const on = (t: number) => [bend + Math.cos(a) * L * t, h + up * t - 1.5 * t * t * L * 0.6]
      for (let k = 1; k <= N; k++) {
        const [x0, y0] = on((k - 1) / N), [x1, y1] = on(k / N), t = k / N
        tri(x0, y0, 0, x1, y1, 0, x1, y1 + 0.03 * (1 - t), 0)
        // leaflets, combed outward and hanging
        const w = 0.42 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.7 * r.range(0.75, 1.1), out = Math.cos(a) * w * 0.45
        tri(x0, y0, 0, x0 + 0.035, y0, 0, x0 + out, y0 - w, 0)
        if (k % 2) tri(x0, y0, 0, x0 + 0.03, y0, 0, x0 + out * 1.3, y0 + w * 0.35, 0)
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
    const p = new THREE.Mesh(g, ink); p.position.set(x, -0.3, z); group.add(p)
  }
  palm(-9.5, zp - 26, 8.6); palm(-11.6, zp - 26.4, 10); palm(17, zp - 26, 9.2); palm(-3.6, zp - 26.2, 7.4); palm(-21, zp - 25, 9); palm(24, zp - 25.6, 7.8)
  // a few people on the far side are awake too
  const ember = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const eu: any = uv().sub(0.5)
  ember.colorNode = vec3(1, 0.5, 0.17).mul(float(0.006).div(eu.length().pow(2).add(0.004))).mul(smoothstep(0.5, 0.2, eu.length()))
  const trail = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const tu: any = uv(), tw2: any = positionWorld
  trail.colorNode = vec3(1, 0.46, 0.15).mul(smoothstep(0.5, 0, tu.x.sub(0.5).abs()).pow(2)).mul(tu.y.pow(1.5)).mul(smoothstep(-0.2, 0.5, mx_noise_float(vec3(tw2.x.mul(3), tw2.z.mul(5), (clock as any).mul(1.1))))).mul(0.42)
  for (const x of [-15.5, -7.2, -6.5, 1.2, 14.6, 19]) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), ember), q2 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 7), trail)
    const hh = r.range(0.35, 1.5)
    e.position.set(x, hh, zp - 26.7)
    q2.rotation.x = -Math.PI / 2
    q2.position.set(x * 0.94, 0.004, zp - 22)
    group.add(e, q2)
  }
  // the steps go on along the bank, and trees stand behind them
  for (const s of [-1, 1]) {
    let h = YT
    for (let i = 0; i < n; i++) {
      for (const [a, b] of [[3.26, 7.4], [7.4, 11.2], [11.2, 17]]) y.add(m.stone, slab(b - a - 0.01, 0.3, D + 0.04, { r: 0.018, at: [(s * (a + b)) / 2, h - 0.15 + r.range(-0.006, 0.006), -(i - 0.5) * D], tone: r.range(0.7, 1.05) }))
      h -= rises[i]
    }
    y.add(m.stone, slab(14, 0.3, 1.3, { at: [s * 10.2, YT - 0.15, 1.0], r: 0.02 }), slab(14, 0.4, pave + 0.05, { at: [s * 10.2, -0.2, zp - pave / 2], r: 0.02 }))
    const line = new THREE.Shape()
    line.moveTo(-26, -3)
    const crowns = Array.from({ length: 26 }, () => ({ x: r.range(-26, 26), h: r.range(1.6, 3.6), r: r.range(1.3, 3) }))
    for (let x = -26; x <= 26; x += 0.16) {
      let h2 = 2.1
      for (const c of crowns) { const d2 = 1 - ((x - c.x) / c.r) ** 2; if (d2 > 0) h2 = Math.max(h2, c.h + Math.sqrt(d2) * c.r * 0.8) }
      line.lineTo(x, h2 + r() * 0.16)
    }
    line.lineTo(26, -3)
    const trees = new THREE.Mesh(new THREE.ShapeGeometry(line), ink)
    trees.position.set(s * 25, 0, zp - 8)
    trees.rotation.y = -s * Math.PI / 2
    group.add(trees)
  }

  y.build(group)
  const first = v(-0.5, YT * 0.55, zp * 1.1)
  const moon = v(-13, 16, zp - 26), edge = v(-0.12, 0, zp - pave - 0.75)
  let near: THREE.Vector3[] = []
  let ring = 0
  return {
    name: 'temple', group, holds, rails, trick: trick === 'early' ? 'none' : trick, at,
    look: { exposure: 2.0, contrast: 1.12, saturation: 0.95, warmth: -0.05, shadows: '#7c8087', highlights: '#83817e', vignette: 0.4, grain: 0.05, bloom: 0.42, bloomThreshold: 0.85 },
    env: 0.1,
    room: { seconds: 0.9, damp: 0.5, level: 0.24, early: 0.35, pre: 0.03 },
    sources: { tank: v(0, 0, zp - 3) },
    light(rig) {
      // the last stone, the nearer boat, and one on the way there
      near = [spots[3], spots[AFLOAT], spots[1]]
      aim(rig.key, moon, v(0, 0.6, zp / 2), { color: '#a8bee8', lux: 2.1, angle: 0.3, soft: 0.6, near: 14, far: 44, blur: 3 })
      aim(rig.second, v(-1.2, 7, 5), v(0, 0, zp), { color: '#7f93c0', lux: 0.05, angle: 0.8, soft: 1, near: 1, far: 20, blur: 6 })
      rig.room.color.set('#6d84b4'); rig.room.groundColor.set('#1a1d24'); rig.room.intensity = 0.85
      spots.forEach((p, i) => { ;(lamps[i].value as THREE.Vector3).copy(p) })
      near.slice(0, 3).forEach((p, i) => glow(rig.fill[i], v(p.x, p.y + 0.12, p.z), '#ff9a48', WARM[i], 5, 0.2))
      for (const q2 of rings) (q2.value as THREE.Vector4).set(0, 0, -99, 0)
    },
    live(rig, l) {
      clock.value = l.t
      spots.forEach((p, i) => {
        const k = 0.86 + drift(l.t * 2.2 + i * 9, 60 + i) * 0.2
        burn[i].value = k
        const f = wicks[i]
        f.lookAt(l.eye.x, f.position.y, l.eye.z)
        f.scale.set(1, 0.92 + k * 0.12, 1)
        f.rotateZ(drift(l.t * 1.7 + i * 5, 80 + i) * 0.16)
      })
      boats.forEach((o, i) => {
        // tethered to nothing, but the tank is small and the air is still
        o.vx += ((o.home.x - o.g.position.x) * 0.09 - o.vx * 0.42 + drift(l.t * 0.2 + i * 7, 90) * 0.012) * l.dt
        o.vz += ((o.home.z - o.g.position.z) * 0.09 - o.vz * 0.42 + drift(l.t * 0.2 + i * 7, 91) * 0.012) * l.dt
        o.rockV += (-46 * o.rock - 1.5 * o.rockV) * l.dt
        o.rock += o.rockV * l.dt
        o.g.position.x += o.vx * l.dt; o.g.position.z += o.vz * l.dt
        o.g.position.y = Math.sin(l.t * 0.9 + i * 2) * 0.002 + Math.abs(o.rock) * 0.03
        o.g.rotation.set(o.rock + Math.sin(l.t * 0.8 + i) * 0.02, i * 2 + l.t * 0.03, o.rock * 0.6)
        const s = spots[AFLOAT + i]
        s.set(o.g.position.x, o.g.position.y + 0.075, o.g.position.z)
        ;(lamps[AFLOAT + i].value as THREE.Vector3).copy(s)
        wicks[AFLOAT + i].position.set(s.x + o.rock * 0.05, s.y + 0.012, s.z)
      })
      for (let i = 0; i < 3; i++) { const p = near[i]; const j = spots.indexOf(p); rig.fill[i].intensity = WARM[i] * burn[j].value; if (i === 1) rig.fill[i].position.set(p.x, p.y + 0.12, p.z) }
    },
    touch(hold, power, t) {
      if (holds[hold].mat !== 'splash') return
      // the water you pushed reaches them too
      for (const o of boats) { const dx = o.g.position.x - holds[hold].x, dz = o.g.position.z - holds[hold].z, d2 = Math.hypot(dx, dz) + 0.25; o.vx += (dx / d2) * power * 0.09 / d2; o.vz += (dz / d2) * power * 0.09 / d2; o.rockV += power * 0.9 / d2 }
      ;(splash.value as THREE.Vector4).set(holds[hold].x, holds[hold].z, t, Math.min(1.35, 0.35 + power * 0.6))
      ring = (ring + 1) % rings.length
      ;(rings[ring].value as THREE.Vector4).set(holds[hold].x, holds[hold].z, t, Math.min(0.5, 0.1 + power * 0.22))
    },
    gaze(along, out) {
      out.lerp(first, 1 - smooth(along, 1.2, 3.2))
      // the last of the paving, and how shiny it is
      out.lerp(edge, 0.92 * smooth(along, at - 4, at - 2) * (1 - smooth(along, at + 0.2, at + 1.6)))
    },
    dispose: () => toss(group),
  }
}
