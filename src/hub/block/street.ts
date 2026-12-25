import * as THREE from 'three/webgpu'
import { cameraViewMatrix, exp, float, Fn, fract, Loop, max, mix, mx_noise_float, positionWorld, smoothstep, step, texture, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl'
import { uEye, type Glow } from './light.ts'
import type { Layout } from './layout.ts'

export const KERB = 2.9

/** The road has just been rained on. It keeps a long soft copy of every colour above it. */
export function street(L: Layout, light: Glow, t: { road: THREE.Texture; roadN: THREE.Texture; kerb: THREE.Texture; kerbN: THREE.Texture; peeled: THREE.Texture }, lamp: THREE.Vector3, uTime: any, sheet: { atlas: THREE.Texture; tile: (slug: string) => [number, number, number, number] }, height: (p: any, lod: any) => any) {
  // Where each window's picture is on the sheet, so that the water can show what is going on in there and not only its colour.
  const uTile: any = uniformArray(light.lit.map((o) => new THREE.Vector4(...(o.slug ? sheet.tile(o.slug) : [0, 0, 0, 0] as const))), 'vec4')
  const rain: any = uniform(0)
  const lampOn: any = uniform(1)
  const g = new THREE.BufferGeometry()
  const pts: number[] = [], nor: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => { for (const v of [a, b, c, a, c, d]) { pts.push(...v); nor.push(...n) } }
  const X = 60
  quad([-X, 0, KERB], [X, 0, KERB], [X, 0, -14], [-X, 0, -14], [0, 1, 0])
  quad([-X, -0.15, KERB], [X, -0.15, KERB], [X, 0, KERB], [-X, 0, KERB], [0, 0, 1])
  quad([-X, -0.15, 24], [X, -0.15, 24], [X, -0.15, KERB], [-X, -0.15, KERB], [0, 1, 0])
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 })
  const P: any = positionWorld
  const road = smoothstep(KERB - 0.01, KERB + 0.005, P.z)
  const lip = smoothstep(KERB - 0.2, KERB - 0.17, P.z).mul(road.oneMinus())
  const at = P.xz
  const slab = texture(t.kerb, at.div(1.7)).rgb as any
  const tar = texture(t.road, at.div(3.6)).rgb as any
  const nA = texture(t.kerbN, at.div(1.7)).xy.mul(2).sub(1) as any
  const nB = texture(t.roadN, vec2(at.x.mul(0.8).add(at.y.mul(0.6)), at.y.mul(0.8).sub(at.x.mul(0.6))).div(2.7)).xy.mul(2).sub(1) as any
  const gutter = smoothstep(1.1, 0.1, P.z.sub(KERB + 0.1)).mul(road)
  // How far each spot lies below the water. Rain gathers in a few broad dips with smooth shores, and only the last centimetres
  // of a shore follow the stones. The pavement drains, so it keeps less.
  const dip = (mx_noise_float(at.mul(vec2(0.24, 0.4)).add(3.7)) as any).mul(0.62).add((mx_noise_float(at.mul(vec2(0.74, 1.05)).add(11.3)) as any).mul(0.3)).add((mx_noise_float(at.mul(2.9)) as any).mul(0.05))
  const stones = (mix(slab.g.sub(0.3), tar.g.sub(0.21), road) as any).mul(0.22)
  const depth = dip.sub(stones).sub(road.oneMinus().mul(0.16)).add(gutter.mul(0.3)).add(rain.mul(0.14)).sub(0.1).toVar()
  const puddle = smoothstep(0, 0.035, depth).mul(mix(float(0.8), float(1), road)).toVar()
  // Around the water the ground is dark and shiny before it is only damp.
  const damp = smoothstep(-0.26, 0.01, depth).toVar()

  // Rings where drops land. Each square metre has its own clock.
  const ring = Fn(([p, seed]: any[]) => {
    const c = p.floor()
    const h = c.add(seed).dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract()
    const h2 = c.add(seed).dot(vec2(269.5, 183.3)).sin().mul(43758.5453).fract()
    const life = fract(uTime.mul(h.mul(0.5).add(1.1)).add(h2))
    const d = p.fract().sub(vec2(h, h2).mul(0.6).add(0.2))
    const r = d.length()
    const wave = r.sub(life.mul(0.42)).mul(46).sin().mul(smoothstep(0.06, 0, r.sub(life.mul(0.42)).abs())).mul(life.oneMinus())
    return d.div(r.add(0.001)).mul(wave)
  })
  const drops = ring(at.mul(2.3), float(1.7)).add(ring(at.mul(3.1).add(0.5), float(9.2))).mul(rain).mul(0.32)
  const swell = vec2(P.x.mul(5.1).add(P.z.mul(2.3)).add(uTime.mul(1.3)).sin(), P.z.mul(6.7).sub(uTime.mul(1.1)).add(P.x.mul(1.7)).sin()).mul(0.005)
  const dents = (texture(t.roadN, at.mul(vec2(0.21, 0.34))).xy.mul(2).sub(1) as any)
  const rough = mix(nA.mul(0.3), nB.mul(0.42), road).add(dents.mul(0.5))
  const tilt = mix(rough, swell.add(dents.mul(0.05)), puddle).add(drops.mul(puddle.mul(0.7).add(0.3)))
  const N = vec3(tilt.x, 1, tilt.y).normalize().toVar()
  // Which grains of the road happen to be wet and facing you.
  const turned = vec2(at.x.mul(0.83).sub(at.y.mul(0.56)), at.x.mul(0.56).add(at.y.mul(0.83)))
  const grit = smoothstep(0.17, 0.4, (texture(t.road, turned.mul(0.61)).g as any).mul(0.75).add((texture(t.peeled, turned.mul(0.29)).g as any).mul(0.26)).add((texture(t.road, turned.mul(vec2(0.13, 0.19))).g as any).sub(0.216).mul(0.8)))

  const slabs = slab.mul(vec3(0.62, 0.58, 0.55))
  const base = mix(slabs, tar.mul(0.34), road)
  const face = smoothstep(-0.149, -0.13, P.y).mul(road)
  const edge = lip.add(face.mul(smoothstep(KERB + 0.02, KERB, P.z))).clamp(0, 1)
  const albedo = mix(base, vec3(0.46, 0.43, 0.38).mul(slab.g.mul(2.2)), edge.mul(0.75)).mul(mix(float(0.62), float(0.4), road)).mul(mix(float(1), float(0.62), damp)).mul(mix(float(1), float(0.56), puddle)).toVar()
  m.colorNode = albedo
  m.roughnessNode = mix(mix(float(0.6), float(0.4), damp), float(0.16), puddle)
  m.normalNode = cameraViewMatrix.mul(vec4(N, 0)).xyz.normalize()

  const mirror = Fn(() => {
    const V = P.sub(uEye).normalize()
    const R = V.sub(N.mul(V.dot(N).mul(2))).toVar()
    R.assign(vec3(R.x, max(R.y, 0.02), R.z.min(-0.05)).normalize())
    const still = vec3(0).toVar(), smeared = vec3(0).toVar(), best = float(0.02).toVar(), pic = vec3(0).toVar()
    // The rough part of the road throws every light straight at your feet, so it is measured without the bumps.
    const flat = V.mul(vec3(1, -1, 1)).toVar()
    const flatK = P.z.div(flat.z.negate())
    const spot = P.add(flat.mul(flatK)).add(vec3(tilt.x.mul(1.1), 0, 0)).toVar()
    const reach = flatK.mul(0.07).add(0.24).toVar()
    Loop(light.count, ({ i }: any) => {
      const a = light.uAt.element(i)
      const s = light.uSize.element(i)
      const w = light.uPower.element(i)
      const k = a.z.sub(P.z).div(R.z)
      const hit = P.add(R.mul(k))
      const dx = max(hit.x.sub(a.x).abs().sub(s.x), 0)
      const dy = max(hit.y.sub(a.y).abs().sub(s.y), 0)
      const near = k.mul(0.012).add(0.03)
      const seen = exp(dx.div(near).pow2().negate()).mul(exp(dy.div(near.mul(2.2)).pow2().negate())).toVar()
      still.addAssign(w.xyz.mul(seen))
      // A picture is 1.6 times as wide as it is high and fills its window.
      const tile = uTile.element(i)
      const in01 = vec2(hit.x.sub(a.x).div(max(s.x, s.y.mul(1.6))), hit.y.sub(a.y).div(max(s.y, s.x.div(1.6)))).mul(0.5).add(0.5).clamp(0.01, 0.99)
      const closer = seen.greaterThan(best).toVar()
      pic.assign(closer.select(vec3(mix(tile.xy, tile.zw, in01), step(0.001, tile.z)), pic))
      best.assign(max(best, seen))
      const sx = max(spot.x.sub(a.x).abs().sub(s.x.mul(0.78)), 0)
      const sy = max(spot.y.sub(a.y).abs().sub(s.y), 0)
      smeared.addAssign(w.xyz.mul(exp(sx.div(reach).pow2().negate()).mul(exp(sy.mul(-0.42)))))
      const lx = spot.x.sub(a.x.add(s.x).add(0.27))
      const ly = max(spot.y.sub(a.y.add(s.y)).abs().sub(0.1), 0)
      smeared.addAssign(vec3(1, 0.6, 0.27).mul(w.w).mul(exp(lx.div(reach.mul(0.7)).pow2().negate()).mul(exp(ly.mul(-0.5))).mul(1.2)))
    })
    const sharp = (texture(sheet.atlas, pic.xy) as any).level(1.7).rgb, plain = (texture(sheet.atlas, pic.xy) as any).level(6.4).rgb
    still.mulAssign(mix(vec3(1), sharp.add(0.015).div(plain.add(0.015)).clamp(0, 3), pic.z.mul(best).mul(0.9)))
    // Between the windows the water shows the wall: dark holes where nobody is home, the lamp's patch of warm plaster, and over the roof the sky.
    const far = P.z.div(R.z.negate()), up = vec2(P.x.add(R.x.mul(far)), P.y.add(R.y.mul(far))).toVar()
    const warm = exp(up.x.sub(lamp.x).div(5.5).pow2().negate()).mul(exp(up.y.sub(4.6).div(3.6).pow2().negate())).mul(lampOn)
    const wall = mix(vec3(0.011, 0.017, 0.034), vec3(0.15, 0.078, 0.034), warm).mul((texture(t.peeled, up.mul(0.061).add(0.37)) as any).level(2).g.mul(1.5).add(0.25)).mul(smoothstep(-0.26, -0.03, height(vec3(up, 0), float(2.2))).mul(0.85).add(0.15))
    still.addAssign(mix(wall, vec3(0.02, 0.034, 0.072), smoothstep(L.roof - 0.1, L.roof + 0.25, up.y)))
    const e = vec3(lamp.x, lamp.y, lamp.z).sub(P)
    const wide = e.x.sub(flat.x.mul(e.z.div(flat.z.min(-0.05))))
    const lampK = e.y.div(flat.y.max(0.02))
    const miss = e.sub(flat.mul(lampK))
    void wide
    smeared.addAssign(vec3(1, 0.52, 0.2).mul(lampOn).mul(exp(miss.x.add(tilt.x.mul(0.8)).div(0.42).pow2().negate())).mul(exp(miss.z.abs().mul(-0.26))).mul(3.2))
    const cos = V.y.negate().clamp(0, 1)
    const fresnel = cos.oneMinus().pow(5).mul(0.98).add(0.02)
    const film = grit.mul(mix(float(0.2), float(0.62), road)).add(0.05).mul(damp.mul(0.9).add(0.45))
    return mix(smeared.mul(film), still.mul(1.25).add(smeared.mul(0.1)), puddle).mul(fresnel).mul(2.3).mul(edge.mul(0.8).oneMinus())
  })
  const sky = light.uSky.mul(0.5)
  const contact = smoothstep(-0.1, 1.2, P.z).mul(0.6).add(0.4)
  m.emissiveNode = albedo.mul(light.irradiance(P, vec3(0, edge.mul(face).oneMinus(), edge.mul(face).negate().mul(0.2))).mul(2.6).add(sky)).mul(contact).add(mirror())
  const mesh = new THREE.Mesh(g, m)
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  return { mesh, rain, lampOn }
}

/** Behind the roof: a city that is mostly asleep, under cloud lit from below. */
export function sky(t: { peeled: THREE.Texture; plaster: THREE.Texture }, uTime: any) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false })
  const P: any = positionWorld
  const h = P.y.div(46)
  const drift = uTime.mul(0.0009)
  const cloud = (texture(t.plaster, vec2(P.x.mul(0.006).add(drift), P.y.mul(0.014))) as any).level(3.5).g.mul(1.5).add((texture(t.peeled, vec2(P.x.mul(0.0032).add(drift.mul(1.6)), P.y.mul(0.0085).add(0.4))) as any).level(4.2).g.mul(0.55)).sub(1.06)
  const base = mix(vec3(0.052, 0.046, 0.058), vec3(0.008, 0.014, 0.036), smoothstep(0.15, 0.95, h))
  const lit = mix(vec3(0.075, 0.056, 0.055), vec3(0.026, 0.036, 0.066), smoothstep(0.2, 0.8, h))
  const cover = smoothstep(-0.43, -0.1, cloud)
  const c = P.xy.mul(1.35)
  const id = c.floor().dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract()
  const star = smoothstep(0.09, 0.0, c.fract().sub(0.5).length()).mul(step(0.985, id)).mul(cover.oneMinus())
  m.colorNode = mix(base, lit, cover).add(vec3(0.5, 0.6, 0.8).mul(star).mul(0.6))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 110), m)
  mesh.position.set(0, 30, -46)

  const far = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5 })
  const col = P.x.div(4.6).floor()
  const tall = col.mul(12.9898).sin().mul(43758.5453).fract()
  const top = tall.mul(9).add(12)
  far.opacityNode = step(P.y, top)
  const cell = vec2(P.x.div(4.6).fract().mul(5), P.y.div(1.5))
  const on = cell.floor().add(vec2(col.mul(7), 0)).dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract()
  const q = cell.fract().sub(0.5).abs()
  const win = smoothstep(0.3, 0.2, q.x).mul(smoothstep(0.32, 0.22, q.y)).mul(step(0.86, on))
  far.colorNode = vec3(0.011, 0.014, 0.024).add(mix(vec3(0.5, 0.27, 0.11), vec3(0.3, 0.36, 0.42), step(0.955, on)).mul(win).mul(0.32))
  const line = new THREE.Mesh(new THREE.PlaneGeometry(200, 34), far)
  line.position.set(0, 12, -30)
  const group = new THREE.Group()
  group.add(mesh, line)
  return group
}
