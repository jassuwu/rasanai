// Swept, sprinkled red earth with rice flour on it. One material does both: the flour is a height field with real
// relief, its own grain, and shadows thrown by its own ridges in the raking light.
import * as THREE from 'three/webgpu'
import {
  Fn, If, Loop, abs, atan, cameraPosition, cameraViewMatrix, clamp, dot, float, fract, int, max, mix, normalize, positionWorld, property,
  screenCoordinate, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { maps } from '@core/assets'
import { random } from '@core/feel'
import { NEST } from './ants'
import type { Course } from './course'
import { SIZE, hash2, vnoise, type Flour } from './flour'
import type { Wet } from './wet'

/** Millimetres of ground one tile of grains covers. */
const GRAIN_TILE = 0.048

/** Rice grains a third of a millimetre across. rg: normal, b: dome, a: which grain lands first. */
function grainTexture() {
  const N = 512, C = 116, rnd = random('rice')
  const px = new Float32Array(C * C), py = new Float32Array(C * C), pr = new Float32Array(C * C), rank = new Float32Array(C * C)
  for (let i = 0; i < C * C; i++) { px[i] = rnd(); py[i] = rnd(); pr[i] = rnd.range(0.42, 0.78); rank[i] = rnd() }
  const data = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * C, v = (y / N) * C, ci = Math.floor(u), cj = Math.floor(v)
    let top = 0, nx = 0, ny = 0, first = 1
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((cj + j + C) % C) * C + ((ci + i + C) % C)
      const dx = u - (ci + i + px[k]), dy = v - (cj + j + py[k]), r = pr[k], d2 = (dx * dx + dy * dy) / (r * r)
      if (d2 >= 1) continue
      const h = Math.sqrt(1 - d2) * (0.6 + 0.4 * rank[k])
      if (h > top) { top = h; nx = dx / r; ny = dy / r; first = rank[k] }
    }
    const o = (y * N + x) * 4
    data[o] = 128 + nx * 110; data[o + 1] = 128 + ny * 110; data[o + 2] = top * 255; data[o + 3] = 255 * Math.min(1, first * 0.75 + (1 - top) * 0.3)
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

export interface Ground {
  mesh: THREE.Mesh
  damp: { value: number }
  /** unit vector to the sun or the bright band, and the lamp flame in world space */
  toKey: { value: THREE.Vector3 }
  lamp: { value: THREE.Vector3 }
  /** light running out over the flour when a loop closes: where from, how far it has got, how strong */
  wave: { value: THREE.Vector4 }
  /** Wraps a light's colour so that ridges shade themselves in it. Every other material gets the plain colour. */
  shadedKey(color: any): any
  /** spot lights want a function of the light's own coordinates */
  shadedLamp(color: any): any
}

export async function makeGround(flour: Flour, water: Wet, course: Course): Promise<Ground> {
  const [clay, mud] = await Promise.all([maps('clay_floor_001'), maps('red_mud_stones')])
  const grains = grainTexture()
  const uDamp = uniform(1), toKey = uniform(new THREE.Vector3(0, 0.2, -1)), lamp = uniform(new THREE.Vector3(-1, 0.4, -0.7)), wave = uniform(new THREE.Vector4(0, 0, 0, 0))
  const N: any = property('vec3', 'groundNormal'), R: any = property('float', 'groundRough'), A: any = property('float', 'groundAO'), G: any = property('float', 'groundGlow'), M: any = property('vec3', 'groundMirror')
  const sKey: any = property('float', 'ridgeKey'), sLamp: any = property('float', 'ridgeLamp')
  const field: any = texture(flour.view)
  const inField = (uv: any) => { const e: any = abs(uv.sub(0.5)) as any; return smoothstep(0.5, 0.485, max(e.x, e.y)) }

  const m = new THREE.MeshPhysicalNodeMaterial()
  m.colorNode = Fn(() => {
    const p: any = (positionWorld as any).xz.toVar()
    const V: any = normalize(cameraPosition.sub(positionWorld)).toVar()
    const far = cameraPosition.sub(positionWorld).length().toVar()
    const uv: any = p.div(SIZE).add(0.5).toVar()
    const mask: any = inField(uv).toVar()
    const height = (at: any) => field.sample(at).level(0).r

    // --- relief: walk down the view ray until it meets the flour
    const lean: any = V.xz.div(max(V.y, 0.12)).mul(0.001 / SIZE).toVar() // uv per mm of height
    // is there any within reach of a view ray or a shadow? Bare ground needs neither
    const about: any = field.sample(uv).level(6).r.mul(mask).toVar()
    If(about.greaterThan(1e-4).and(far.lessThan(2.2)), () => {
      const level: any = float(3.2).toVar()
      const last: any = float(3.2).toVar()
      Loop({ start: int(0), end: int(8), condition: '<' } as any, () => {
        If(height(uv.add(lean.mul(level))).lessThan(level), () => { last.assign(level); level.subAssign(0.4) })
      })
      const a = height(uv.add(lean.mul(level))).sub(level)
      const b = last.sub(height(uv.add(lean.mul(last))))
      level.assign(mix(level, last, clamp(a.div(max(a.add(b), 0.001)), 0, 1)).max(0))
      uv.addAssign(lean.mul(level))
      p.addAssign(lean.mul(level).mul(SIZE))
    })
    const f: any = field.sample(uv).mul(mask).toVar()
    const h: any = f.r

    // --- the earth
    const a1: any = texture(clay.map, p.mul(0.62)).rgb
    const a2: any = texture(clay.map, p.yx.mul(0.41).add(0.37)).rgb
    const m1: any = texture(mud.map, p.mul(0.66)).rgb
    const n1: any = texture(clay.normalMap, p.mul(0.62)).xyz.mul(2).sub(1)
    const n2: any = texture(mud.normalMap, p.mul(0.66)).xyz.mul(2).sub(1)
    const wide = vnoise(p.mul(1.3)).mul(0.6).add(vnoise(p.mul(4.1)).mul(0.4)).toVar()
    const fine = vnoise(p.mul(17)).mul(0.6).add(vnoise(p.mul(61)).mul(0.4)).toVar()
    // the part in front of the step is plastered smooth by hand; the street beyond is trodden earth with stones in it
    const street: any = smoothstep(0.95, 1.5, max(p.x, p.y.negate().sub(0.15)).add(wide.sub(0.5).mul(0.7))).toVar()
    const plaster = dot(mix(a1, a2, wide) as any, vec3(0.33)).mul(5.2)
    const earth: any = mix(vec3(0.222, 0.121, 0.066).mul(plaster).mul(fine.mul(0.35).add(0.82)), m1.mul(vec3(1.25, 1.02, 0.92)), street).toVar()

    // broom marks: fine arcs in the damp skin of the ground
    const eps = 0.0011
    const swept: any = vec2(0).toVar()
    const broom = (c: any, freq: number, seed: number) => {
      const q: any = p.sub(c).toVar(), r: any = q.length().toVar()
      const there: any = smoothstep(0.42, 0.7, vnoise(p.mul(3.1).add(seed))).toVar()
      If(there.greaterThan(0), () => { there.mulAssign(smoothstep(0.25, 0.6, vnoise(vec2(r.mul(26), seed)))) })
      If(there.greaterThan(0.01), () => {
        const turn: any = atan(q.y, q.x).add(vnoise(q.mul(6)).mul(0.05)).toVar()
        // each rib of the broom draws its own line for a hand's length, then lifts
        const ribs = (at: any) => vnoise(vec2(at.mul(freq), turn.mul(4).add(seed))).mul(0.6).add(vnoise(vec2(at.mul(freq * 2.7), turn.mul(9).add(seed))).mul(0.4))
        swept.addAssign(q.div(r).mul(ribs(r).sub(ribs(r.add(eps)))).mul(there))
      })
    }
    If(street.lessThan(1), () => {
      broom(vec2(-0.9, 0.9), 310, 3); broom(vec2(0.8, 1.2), 270, 11); broom(vec2(-0.3, 1.5), 340, 23)
      swept.mulAssign(street.oneMinus())
    })

    // --- water: soaked, drying in patches, a little of it still standing in the low places
    const patchy = wide.mul(0.55).add(fine.mul(0.2)).add(vnoise(p.mul(9)).mul(0.25))
    // the bucket reached this far and no further: a dark edge, and outside it the dust has only drunk a little
    const thrown = max(p.x, p.y.negate().sub(0.15)).add(wide.sub(0.5).mul(0.5)).add(fine.sub(0.5).mul(0.1)).toVar()
    const reached = max(smoothstep(1.17, 1.13, thrown), smoothstep(1.34, 1.14, thrown).mul(0.4))
    const wet: any = smoothstep(patchy.sub(0.16), patchy.add(0.12), uDamp.mul(1.3).sub(0.24)).mul(reached).toVar()
    // thrown from the fingers, so round the edge of the swept part there are still single drops
    const cellAt: any = p.div(0.052).toVar()
    const cell: any = cellAt.floor().toVar()
    const dropR = hash2(cell.add(7.7)).pow(2).mul(0.24).add(0.07)
    const spot = cellAt.sub(cell).sub(vec2(hash2(cell), hash2(cell.add(3.1))).mul(0.5).add(0.25)).length().add(fine.sub(0.5).mul(0.05))
    const drops = smoothstep(dropR, dropR.mul(0.86), spot).mul(step(0.42, hash2(cell.add(1.3)))).mul(smoothstep(0.55, 0.85, p.length())).mul(smoothstep(2.4, 1.5, p.length()))
    wet.assign(max(wet, drops.mul(smoothstep(0.55, 0.9, uDamp)).mul(0.5)))
    // a floor smoothed by hand has shallow places a hand wide, and the water has gone there
    const shallow = vnoise(p.mul(2.7).add(5.3)).mul(0.5).add(vnoise(p.mul(7.1)).mul(0.3)).add(fine.mul(0.12)).add(plaster.mul(-0.1))
    const pool: any = smoothstep(0.02, 0.13, shallow.sub(float(1.02).sub(uDamp.mul(0.72)))).mul(wet).mul(smoothstep(1.2, 1.1, thrown)).toVar()
    earth.mulAssign(mix(vec3(1), vec3(0.27, 0.235, 0.225), wet))
    const slope: any = n1.xy.mul(mix(0.9, 0.35, pool)).mul(street.oneMinus()).add(n2.xy.mul(street).mul(0.9)).add(swept.mul(mix(0.19, 0.07, pool))).toVar()
    R.assign(mix(mix(float(0.94), float(0.4), wet), float(0.14), pool).add(fine.mul(0.1)))

    // --- flour
    const px = 1.1 / flour.res
    const reach = clamp(far.mul(0.9), 0.7, 2.6)
    const dx: any = field.sample(uv.add(vec2(reach.mul(px), 0))).r.sub(field.sample(uv.sub(vec2(reach.mul(px), 0))).r)
    const dy = field.sample(uv.add(vec2(0, reach.mul(px)))).r.sub(field.sample(uv.sub(vec2(0, reach.mul(px)))).r)
    const grad: any = vec2(dx, dy).div(reach.mul(px * 2 * SIZE * 1000)).mul(mask).toVar()
    const g: any = texture(grains, p.div(GRAIN_TILE)).toVar()
    const g2: any = texture(grains, p.yx.div(GRAIN_TILE * 1.73).add(0.31)).toVar()
    const rank = g.a.mul(0.6).add(g2.a.mul(0.4)).toVar()
    const cover: any = smoothstep(rank.mul(0.2), rank.mul(0.2).add(0.035), h).toVar()
    // what is left on the ground at night, and the haze a foot leaves
    const pores = smoothstep(0.2, 0.85, fine.mul(0.6).add(g.a.mul(0.6)))
    const film: any = clamp(f.g.mul(0.34).mul(pores.mul(0.7).add(0.35)).add(f.b.mul(0.75).mul(smoothstep(0.35, 0.7, rank.add(f.b.mul(0.35))))), 0, 0.85).toVar()
    earth.assign(mix(earth, mix(vec3(0.62, 0.56, 0.5), earth, 0.25).mul(mix(float(1), float(0.62), wet)), film))
    R.assign(mix(R, float(0.9), film))
    const body = smoothstep(0.02, 0.5, h)
    // thin flour drinks the wet ground and greys; a thick line stays white
    const white: any = mix(vec3(0.6, 0.53, 0.46), vec3(0.9, 0.87, 0.81), max(body, wet.oneMinus().mul(0.7))).mul(g.b.mul(0.16).add(0.88)).toVar()
    white.mulAssign(mix(vec3(1), vec3(0.78, 0.68, 0.6), f.a.mul(0.7)))
    // sharp in front, a long tail behind, the way light goes through a room when a door is opened
    const front: any = p.sub((wave as any).xy).length().sub((wave as any).z).toVar()
    G.assign(smoothstep(0.012, -0.004, front).mul(front.min(0).mul(9).exp()).mul((wave as any).w).mul(cover.mul(g.b.mul(0.5).add(0.6)).add(0.022)))
    G.addAssign(course.glow(uv).mul(cover.mul(g.b.mul(0.7).add(0.8)).add(0.05)).mul(mask).mul(1.6))
    const lumps: any = g.rg.sub(0.5).mul(1.7).add(g2.rg.sub(0.5).mul(0.9)).toVar()
    // with a cheek to the ground every grain is a thing: the flour's, and the grit of the earth itself
    const close: any = smoothstep(0.5, 0.13, far).toVar()
    const grit: any = close.mul(cover.oneMinus()).toVar()
    If(grit.greaterThan(0), () => { slope.addAssign(lumps.mul(grit).mul(vnoise(p.mul(420)).mul(0.3).add(0.05))) })
    earth.mulAssign(mix(float(1), g.b.mul(0.5).add(g2.b.mul(0.3)).add(0.6), grit))
    white.mulAssign(mix(float(1), g.b.mul(0.62).add(0.52), close))
    const total: any = mix(slope, grad.negate().mul(1.15).add(lumps.mul(clamp(float(0.75).div(far.mul(1.6)), 0.16, 1.25))), cover)
    // where the ground has pulled away from the step there is a crack, and in it a door for somebody small
    const hole: any = float(0).toVar(), run: any = p.y.sub(NEST.z).toVar()
    If(abs(run).lessThan(0.27).and(abs(p.x.sub(NEST.x)).lessThan(0.06)), () => {
      const wob = vnoise(vec2(p.y.mul(23), 1.5)).sub(0.5).mul(0.02).add(vnoise(vec2(p.y.mul(90), 8)).sub(0.5).mul(0.005))
      const split: any = abs(p.x.sub(NEST.x).sub(wob).sub(vnoise(vec2(NEST.z * 23, 1.5)).sub(0.5).mul(-0.02))).div(smoothstep(0.24, 0.02, abs(run)).mul(0.0021).add(1e-4)).toVar()
      const mouth = p.sub(vec2(NEST.x, NEST.z)).length().div(0.0042)
      hole.assign(max(smoothstep(1, 0.45, split).mul(smoothstep(0.26, 0.2, abs(run))), smoothstep(1.15, 0.7, mouth)))
      const crumbs = smoothstep(0.55, 0.8, g.b.mul(0.5).add(vnoise(p.mul(700)).mul(0.6))).mul(smoothstep(0.034, 0.006, p.sub(vec2(NEST.x + 0.012, NEST.z)).length()))
      earth.assign(mix(mix(earth, vec3(0.2, 0.11, 0.07), crumbs.mul(0.8)), vec3(0.008, 0.005, 0.004), hole))
    })
    const n: any = normalize(vec3(total.x, 1, total.y)).toVar()
    N.assign(cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize())
    R.assign(mix(R, float(0.95), cover))
    // water on it is a mirror, and more of one the lower you look; but flour stays the whitest thing down there
    const glance = float(1).sub(max(V.y, 0)).pow(5).mul(0.36).add(0.03)
    const skin: any = wet.mul(mix(float(0.3), float(1), pool)).mul(reached.pow(2)).mul(film.oneMinus()).mul(cover.oneMinus()).mul(hole.oneMinus()).toVar()
    M.assign(vec3(0))
    If(skin.greaterThan(0.002), () => { M.assign(water.seen(n.xz.mul(vec2(-0.09, 0.14)), mix(float(1), float(0.14), pool)).mul(glance.mul(skin).mul(1.5))) })

    // --- light that the ridges keep from each other
    const wideH = field.sample(uv).level(4).r.mul(mask)
    A.assign(clamp(float(1).sub(max(wideH.sub(h), 0).mul(0.75)).add(0.0), 0.35, 1))
    const jitter: any = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453))
    // the sun is let stand lower for a ridge of flour than for a house, so that a line one millimetre high has a shadow one can see
    const march = (L: any, soft: number, low = 1) => {
      const dir: any = L.xz.div(max(L.xz.length(), 1e-3)).mul(0.001 / SIZE)
      const rise = L.y.div(max(L.xz.length(), 1e-3)).mul(low)
      const dark: any = float(0).toVar()
      const t: any = jitter.mul(0.35).add(0.45).toVar()
      Loop({ start: int(0), end: int(9), condition: '<' } as any, () => {
        const over = height(uv.add(dir.mul(t))).sub(h.add(t.mul(rise)))
        dark.assign(max(dark, over.div(t.mul(soft).add(0.05))))
        t.mulAssign(1.42)
      })
      return clamp(dark, 0, 1).oneMinus()
    }
    sKey.assign(1)
    sLamp.assign(1)
    If(about.greaterThan(1e-4), () => {
      sKey.assign(mix(float(1), march(toKey, 0.05, 0.3), mask))
      sLamp.assign(mix(float(1), march(normalize(lamp.sub(positionWorld)), 0.07), mask))
    })
    return mix(earth, white, cover)
  })()
  m.normalNode = N
  m.roughnessNode = R
  m.aoNode = A
  m.emissiveNode = vec3(1, 0.45, 0.13).mul(G).add(M)
  m.metalness = 0
  m.specularIntensity = 0.9

  const g = new THREE.PlaneGeometry(60, 60)
  g.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(g, m)
  mesh.receiveShadow = true
  mesh.name = 'ground'
  return {
    mesh, damp: uDamp as any, toKey: toKey as any, lamp: lamp as any, wave: wave as any,
    shadedKey: (color) => Fn((builder: any) => (builder.material === m ? color.mul(sKey) : color))(),
    shadedLamp: (color) => Fn(([, ]: any, builder: any) => (builder.material === m ? color.mul(sLamp) : color)),
  }
}
