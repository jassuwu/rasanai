import * as THREE from 'three/webgpu'
import {
  attribute, atan, bumpMap, cameraPosition, clamp, cos, dot, exp, float, Fn, If, length, max, mix, modelWorldMatrix, modelWorldMatrixInverse, mx_fractal_noise_float,
  mx_noise_float, normalGeometry, normalize, positionGeometry, positionWorld, pow, reflect, refract, sin, smoothstep, sqrt, uniform, vec2, vec3, vec4,
} from 'three/tsl'
import { airOf, headOf, own, surfaceOf, type Head } from './foam.ts'
import { BACK, beam, GOLD, light, SHADE, SUN, TOP } from './place.ts'
import type { Probe } from './probe.ts'
import { bodyColor, tea } from './tea.ts'
import { pool } from './tumbler.ts'
import type { Shape } from './vessel.ts'
import { vessel } from './vessel.ts'

/** The small pressed glass of every tea stall: thick in the foot, fluted to the shoulder, plain where the mouth goes. */
export const CUTTING = { bottom: 0.0205, top: 0.0278, height: 0.072, wall: 0.0023, floor: 0.0078, ribs: 14, rib: 0.00095, shoulder: 0.052 }
/** What is inside it, for volumes. */
export const INNER: Shape = { bottom: CUTTING.bottom - CUTTING.wall + 0.0009, top: CUTTING.top - CUTTING.wall, height: CUTTING.height - CUTTING.floor }

const G = CUTTING
const slope = (G.top - G.bottom) / G.height
const IOR = 1.5

function ribAt(a: number, y: number) {
  const fade = 1 - THREE.MathUtils.smoothstep(y, G.shoulder - 0.006, G.shoulder + 0.002)
  const foot = THREE.MathUtils.smoothstep(y, 0.0015, 0.006)
  return (Math.pow(Math.abs(Math.cos((a * G.ribs) / 2)), 0.7) - 0.62) * G.rib * 1.6 * fade * foot
}

let shell: THREE.BufferGeometry | null = null
function geometry() {
  if (shell) return shell
  const around = G.ribs * 10
  const rows: { r: number; y: number; part: number }[] = []
  rows.push({ r: 0, y: 0.0016, part: 0 }, { r: G.bottom * 0.72, y: 0.0014, part: 0 }, { r: G.bottom * 0.86, y: 0, part: 0 })
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2) * 0.95; rows.push({ r: G.bottom - 0.0022 + Math.cos(a) * 0.0022, y: 0.0022 + Math.sin(a) * 0.0022, part: 0 }) }
  for (let i = 1; i <= 26; i++) { const y = 0.0022 + (i / 27) * (G.height - 0.0034); rows.push({ r: G.bottom + slope * y, y, part: 0 }) }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; rows.push({ r: G.top - G.wall / 2 + Math.cos(a) * (G.wall / 2), y: G.height - 0.0012 + Math.sin(a) * 0.0012, part: i < 5 ? 0.5 : 1 }) }
  for (let i = 1; i <= 14; i++) { const y = G.height - 0.0012 - (i / 14) * (G.height - G.floor - 0.0012); rows.push({ r: G.bottom + slope * y - G.wall, y, part: 1 }) }
  rows.push({ r: 0, y: G.floor, part: 1 })
  const position: number[] = [], part: number[] = [], index: number[] = []
  for (const row of rows) for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2
    const r = row.r + (row.part === 0 && row.r > 0.01 ? ribAt(a, row.y) : 0)
    position.push(Math.cos(a) * r, row.y, Math.sin(a) * r)
    part.push(row.part)
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + 1, c = a + around + 1, d = c + 1; index.push(a, c, b, b, c, d) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  // the seam must not show
  const n = g.attributes.normal as THREE.BufferAttribute
  for (let j = 0; j < rows.length; j++) { const a = j * (around + 1), b = a + around; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l) }
  return (shell = g)
}

export interface Glass {
  root: THREE.Group
  head: Head
  volume: number
  froth: number
  air: number
  heat: number
  level: number
  /** Breath and steam on the cold upper band, 0..1. */
  mist: { value: number }
  settle(dt: number): void
  fullness: number
  shell: THREE.Mesh
}

/** Each pixel follows its own ray: into the glass, to the tea or across the hollow, and out again toward whatever is there. */
let shared: THREE.MeshStandardNodeMaterial | null = null
function material(p: Probe) {
  if (shared) return shared
  const level = own('level') as any, handed = own('handed') as any, foamDeep = own('foamDeep') as any, mist = own('mist') as any, seed = own('seed') as any
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.035, metalness: 0 })
  const part = attribute('part', 'float') as any
  const inverse = modelWorldMatrixInverse as any
  const rib = (q: any) => {
    const a = atan(q.z, q.x)
    const fade = smoothstep(G.shoulder + 0.002, G.shoulder - 0.006, q.y)
    // slope of the flutes round the glass, as a push of the normal along the tangent
    const s = sin(a.mul(G.ribs)).mul(0.4).mul(fade)
    return vec3(sin(a).negate(), 0, cos(a)).mul(s)
  }
  const world = (d: any) => normalize((modelWorldMatrix as any).mul(vec4(d, 0)).xyz)

  const traced = Fn(() => {
    const o = positionGeometry.toVar()
    const eye = inverse.mul(vec4(cameraPosition, 1)).xyz
    const bulb = inverse.mul(vec4(light.bulbAt, 1)).xyz.toVar()
    const sun = normalize(inverse.mul(vec4(SUN.x, SUN.y, SUN.z, 0)).xyz).toVar(), first = GOLD.mul(beam(positionWorld)).toVar()
    const d = normalize(o.sub(eye)).toVar()
    // the flutes bend what is seen through them; at full strength the tea behind them turns into flames, and the less
    // tea there is the sooner it looks like a paper crown
    const thin = smoothstep(G.floor + 0.021, G.floor + 0.004, level).mul(level.greaterThan(G.floor + 0.0004).select(float(1), float(0))).toVar()
    const calm = mix(float(0.5), float(0.88), thin)
    const n = normalize(mix(normalGeometry, normalize(vec3(o.x, 0, o.z)), smoothstep(0.004, 0.008, o.y).mul(part.lessThan(0.25).select(calm, float(0))))).toVar()
    const out = vec3(0).toVar()
    const a0 = G.bottom - G.wall
    const empty = level.lessThan(G.floor + 0.0004)
    const floor = max(level, G.floor + 0.0004)
    const lit = light.power
    const lamp = light.bulb as any

    // the picture was taken from one spot; anything that lands on the counter is looked up where it really lands
    const outside = (dir: any, rough: any = float(0.1)) => {
      const w = world(dir).toVar()
      const t = max((positionWorld as any).y.sub(TOP), 0.003).div(max(w.y.negate(), 0.03))
      const land = (positionWorld as any).add(w.mul(t)).toVar()
      const on = smoothstep(BACK - 0.004, BACK + 0.004, land.z).mul(smoothstep(-0.02, -0.05, w.y))
      return p.see(normalize(mix(w, normalize(land.sub(p.at)), on)), rough)
    }

    const inTea = (q: any) => {
      const r = length(q.xz)
      const nq = vec3(q.x.div(r), float(-slope), q.z.div(r))
      const to = bulb.sub(q)
      const far = dot(to, to)
      const l = normalize(to)
      const ndl = dot(nq, l)
      const ang = atan(q.z, q.x)
      const wavy = mx_noise_float(vec2(ang.mul(5), seed)).mul(0.0016).add(mx_noise_float(vec2(ang.mul(19), seed.add(4))).mul(0.0007))
      const under = level.sub(q.y)
      const inFoam = smoothstep(0.0012, -0.0006, under.sub(foamDeep.add(wavy.mul(smoothstep(0, 0.004, foamDeep)).mul(thin.mul(-0.75).add(1)))))
      const face = vec2(ang.mul(0.026), q.y)
      const side = surfaceOf(face.mul(1.0).add(vec2(0.2, 0.31)), float(0.6))
      const body = (bodyColor(airOf as any) as any).mul(mx_fractal_noise_float(vec3(ang.mul(1.4), q.y.mul(46), seed), 3).mul(0.16).add(0.98)).mul(mix(1, 1.18, smoothstep(0.03, 0.0, under)))
      const albedo = mix(body, mix(body, side.color as any, 0.62), inFoam)
      const wrap = pow(clamp(ndl.add(0.45).div(1.45), 0, 1), 1.6)
      const direct = albedo.mul(lamp).mul(lit).div(far).mul(wrap).mul(0.24)
      // the bulb behind: near the edges and near the top the way through is short, and it glows
      const chord = max(ndl.negate(), 0).mul(2).mul(r)
      const toTop = under.max(0.0004).div(max(l.y, 0.08))
      const way = chord.min(toTop.mul(1.25)).add(0.001)
      const through = exp((tea.sigma as any).mul(way).mul(0.34).negate())
      const glow = lamp.mul(lit).div(far).mul(through).mul(smoothstep(-0.25, 0.5, ndl.negate())).mul(mix(0.17, 0.12, inFoam))
      const around = p.see(world(nq), float(0.95)).mul(albedo).mul(0.9)
      // the same for the sun in the morning, which stands behind the whole row
      const early = vec3(0).toVar()
      If((light.sun as any).greaterThan(0.004), () => {
        const ns = dot(nq, sun), slant = max(ns.negate(), 0).mul(2).mul(r).min(under.max(0.0004).mul(5)).add(0.001)
        early.assign(first.mul(exp((tea.sigma as any).mul(slant).mul(0.3).negate()).mul(smoothstep(-0.25, 0.6, ns.negate())).mul(0.5).add(albedo.mul(max(ns, 0)).mul(0.6))))
      })
      // the plain light in here has lost less blue than the light in the falling rope; the two have to be the same tea
      const c = direct.add(glow).add(around).add(early).mul(mix(vec3(1, 0.78, 0.55), vec3(1, 0.86, 0.7), inFoam)).toVar()
      // and milk takes the edge off any orange
      const milky = mix(c, dot(c, vec3(0.3, 0.6, 0.1)).mul(vec3(1.22, 0.94, 0.58)), 0.24).mul(0.96) as any
      // held up beyond the bulb it has the light in its face and the lit shops through its back
      return milky.mul(mix(vec3(1), vec3(1.95, 1.72, 1.3), handed))
    }

    // where a ray crosses the cone of the inner wall
    const cone = (q: any, v: any, far: any) => {
      const A = v.x.mul(v.x).add(v.z.mul(v.z)).sub(v.y.mul(v.y).mul(slope * slope))
      const k = q.y.mul(slope).add(a0)
      const B = q.x.mul(v.x).add(q.z.mul(v.z)).sub(k.mul(v.y).mul(slope))
      const C = q.x.mul(q.x).add(q.z.mul(q.z)).sub(k.mul(k))
      const D = B.mul(B).sub(A.mul(C))
      return vec2(B.negate().add(sqrt(max(D, 0)).mul(far)).div(A), D)
    }

    const hollow = (q: any, v: any) => {
      // through the air inside: onto the tea, or across to the other wall and out
      const res = vec3(0).toVar()
      const tl = floor.sub(q.y).div(v.y.min(-1e-4)).toVar()
      const hit = q.add(v.mul(tl)).toVar()
      const rl = floor.mul(slope).add(a0)
      If(v.y.lessThan(-0.001).and(length(hit.xz).lessThan(rl)).and(tl.greaterThan(0)), () => {
        const s = surfaceOf(hit.xz, float(1).sub(length(hit.xz).div(rl)))
        const to = bulb.sub(hit)
        const nd = clamp(normalize(to).y.add(0.3).div(1.3), 0, 1)
        // nothing in it: the thick bottom, and the counter through that
        If(empty, () => { res.assign(outside(normalize(v.add(vec3(hit.x, 0, hit.z).mul(14))), float(0.2)).mul(vec3(0.86, 0.92, 0.89))) }).Else(() => { res.assign((s.color as any).mul(lamp).mul(lit).div(dot(to, to)).mul(nd).mul(0.34).add(p.see(vec3(0, 1, 0), float(0.9)).mul(s.color))) })
      }).Else(() => {
        const t2 = cone(q, v, float(1)).x
        const w = q.add(v.mul(t2)).toVar()
        const bent = normalize(v.sub(rib(w).mul(0.36))).toVar()
        const nw = normalize(vec3(w.x, 0, w.z)).negate()
        const f = pow(float(1).sub(clamp(dot(v.negate(), nw), 0, 1)), 5).mul(0.9).add(0.07)
        res.assign(mix(outside(bent), outside(reflect(v, normalize(nw.add(rib(w)))), float(0.06)), clamp(f, 0, 1)).mul(vec3(0.93, 0.96, 0.94)))
      })
      return res
    }

    If(part.greaterThan(0.75), () => {
      // we are looking at the inside of the far wall, through the open mouth
      const v = refract(d, n, float(1 / IOR)).toVar()
      const w = o.add(v.mul(G.wall * 1.2))
      const bent = normalize(d.sub(rib(w).mul(0.5)).add(v.mul(0.2)))
      out.assign(outside(bent).mul(vec3(0.92, 0.95, 0.93)))
    }).Else(() => {
      const v = refract(d, n, float(1 / IOR)).toVar()
      const c = cone(o, v, float(-1)).toVar()
      const q = o.add(v.mul(c.x)).toVar()
      If(c.y.greaterThan(0).and(c.x.greaterThan(0)).and(q.y.greaterThan(G.floor)).and(q.y.lessThan(G.height)), () => {
        // the wall just over the tea is full of its colour
        const near = empty.select(float(0), smoothstep(0.015, 0, q.y.sub(level))).toVar()
        const soaked = vec3(0).toVar()
        If(near.greaterThan(0), () => { soaked.assign(inTea(vec3(q.x, q.y.min(level.sub(0.0012)), q.z))) })
        If(q.y.lessThan(level), () => { out.assign(soaked) }).Else(() => {
          const nq = normalize(vec3(q.x, float(-slope).mul(length(q.xz)), q.z))
          // past a certain angle the inner wall is a mirror; it comes on over a few degrees, or a thin glass is all shards
          const facing = dot(v, nq)
          const k = float(1).sub(float(1).sub(facing.mul(facing)).mul(IOR * IOR)).toVar()
          If(k.lessThan(0.12), () => { out.assign(mix(outside(reflect(v, nq)).mul(empty.select(float(0.9), float(0.42))), soaked.mul(0.85), near)) })
          If(k.greaterThan(0), () => { out.assign(mix(out, hollow(q, normalize(refract(v, nq, float(IOR)))), smoothstep(0, 0.12, k))) })
        })
      }).Else(() => {
        // the thick foot: a lens. Tea above it is seen in its floor, the street at its edges
        const up = v.y.greaterThan(0.02)
        const tf = float(G.floor).sub(o.y).div(v.y.max(0.02))
        const qf = o.add(v.mul(tf))
        If(up.and(length(qf.xz).lessThan(a0 + slope * G.floor)), () => { out.assign(inTea(vec3(qf.x, G.floor + 0.001, qf.z)).mul(0.8)) }).Else(() => {
          const t2 = cone(o, v, float(1)).x.add(G.wall)
          const w = o.add(v.mul(t2)).toVar()
          const nw = normalize(vec3(w.x, 0, w.z).div(max(length(w.xz), 1e-4)).add(rib(w))).toVar()
          const u = refract(v, nw.negate(), float(IOR)).toVar()
          const inner = reflect(v, nw.negate())
          // warm light piped down the wall from the tea
          const piped = lamp.mul(lit).mul(smoothstep(0.02, 0.0, o.y)).mul(mix(vec3(0.034, 0.036, 0.034), vec3(0.05, 0.021, 0.006), smoothstep(0.012, 0.03, level)))
          If(dot(u, u).lessThan(0.1), () => { out.assign(outside(inner).mul(0.85).add(piped)) }).Else(() => { out.assign(outside(normalize(u)).mul(0.9).add(piped)) })
        })
      })
    })
    const edge = float(1).sub(clamp(dot(d.negate(), n), 0, 1))
    const F = pow(edge, 5).mul(0.96).add(0.04)
    const green = exp(vec3(10, 4, 6).mul(edge.mul(0.012).add(part.equal(0.5).select(float(0.03), float(0.002)))).negate())
    // cold glass over hot tea: the band above the tea fogs
    const band = smoothstep(0.0, 0.006, o.y.sub(level)).mul(smoothstep(G.height, G.height - 0.02, o.y))
    const fog = band.mul(mist).mul(mx_fractal_noise_float(o.mul(130).add(seed), 3).mul(0.4).add(0.6)).mul(0.42)
    const to = bulb.sub(o)
    const fogLit = lamp.mul(lit).div(dot(to, to)).mul(0.1).add(p.see(vec3(0, 0.5, 0.86), float(1)).mul(0.5))
    // a rim gathers light from all round the glass
    const lipLit = lamp.mul(lit).div(dot(to, to)).mul(0.055).mul(smoothstep(G.height - 0.0016, G.height - 0.0002, o.y)).add(first.mul(0.2).mul(smoothstep(G.height - 0.0016, G.height - 0.0002, o.y)))
    return mix(out.mul(green), fogLit, fog).mul(F.oneMinus()).add(lipLit)
  })()

  m.colorNode = vec3(0)
  m.emissiveNode = traced
  m.roughnessNode = float(0.03).add(smoothstep(0.1, 0.6, mx_fractal_noise_float(positionGeometry.mul(70).add(seed), 3)).mul(0.09))
  m.normalNode = bumpMap(mx_noise_float(positionGeometry.mul(95).add(seed)).mul(0.00012), float(1))
  return (shared = m)
}

const inner = vessel(INNER)

export function glass(p: Probe, seed: number): FullGlass {
  const head = headOf()
  head.radius.value = INNER.top
  const level = { value: 0 }, handed = { value: 0 }, foamDeep = { value: 0 }, mist = { value: 0 }
  const root = new THREE.Group()
  const mesh = new THREE.Mesh(geometry(), material(p))
  Object.assign(mesh.userData, { head, level, handed, foamDeep, mist, seed: { value: seed } })
  mesh.receiveShadow = false
  root.add(mesh)
  const top = pool(INNER, head)
  // the tea itself throws the shadow; it stands inside the opaque shell and is never seen
  const core = new THREE.Mesh(new THREE.CylinderGeometry(INNER.top * 0.97, INNER.bottom * 0.97, INNER.height, 28).translate(0, INNER.height / 2, 0), new THREE.MeshBasicNodeMaterial({ color: 0 }))
  core.position.y = G.floor
  core.castShadow = true
  root.add(core)
  const foot = new THREE.Mesh(new THREE.TorusGeometry(G.bottom - 0.004, 0.0016, 8, 40).rotateX(Math.PI / 2).translate(0, 0.0035, 0), core.material)
  foot.castShadow = true
  core.layers.set(SHADE); foot.layers.set(SHADE)
  root.add(foot)
  const at = new THREE.Vector3(), q = new THREE.Quaternion(), holder = new THREE.Group()
  holder.add(top.mesh)
  let shownFoam = 0
  let settled = NaN
  const upward = new THREE.Vector3()
  const g: FullGlass = {
    brim: () => inner.onset(Math.max(2e-7, g.volume + g.froth)),
    root, head, volume: 0, froth: 0, air: 0, heat: 80, level: 0, mist, fullness: 0, shell: mesh, surface: top.mesh,
    settle(dt) {
      const full = g.volume + g.froth
      shownFoam += (Math.min(1, g.froth / 7e-6) - shownFoam) * Math.min(1, dt * 5)
      head.foam.value = shownFoam
      head.air.value = g.air
      // six glasses standing still cost nothing
      const now = full * 3e6 + g.froth * 2e6 + root.position.x * 7e3 + root.position.y * 9e3 + root.position.z * 8e3 + root.quaternion.x * 900 + root.quaternion.z * 1100 + (root.visible ? 50 : 0)
      if (Math.abs(now - settled) < 0.02) return
      settled = now
      root.updateMatrixWorld()
      root.getWorldPosition(at)
      root.getWorldQuaternion(q)
      handed.value = Math.max(0, Math.min(1, (-0.42 - at.z) / 0.2))
      at.addScaledVector(upward.set(0, 1, 0).applyQuaternion(q), G.floor)
      const tip = Math.acos(Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))
      const c = full > 2e-7 ? inner.level(tip, Math.min(full, inner.capacity * 1.03)) : 0
      g.level = at.y + c
      g.fullness = c / INNER.height
      level.value = full > 2e-7 ? G.floor + c : 0
      const deep = full > 2e-7 ? c - inner.level(0, Math.max(1e-8, g.volume)) : 0
      foamDeep.value = Math.max(0, deep)
      top.mesh.visible = root.visible && full > 4e-7
      if (top.mesh.visible) top.set(at, q, c, Math.min(0.005, g.froth * 330))
      // tipped, it has to stay under the low side of the tea
      const under = c - INNER.top * Math.sin(tip)
      core.visible = under > 0.004
      const deepK = Math.max(0.05, Math.min(1, under / INNER.height)), fit = (INNER.bottom + (INNER.top - INNER.bottom) * deepK) / INNER.top
      core.scale.set(fit * 0.97, deepK, fit * 0.97)
    },
  }
  return g
}
export type FullGlass = Glass & {
  surface: THREE.Mesh
  /** How far it can be tipped, in radians, before the tea is at the rim. */
  brim(): number
}
