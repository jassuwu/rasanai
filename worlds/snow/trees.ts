// The firs around the field, each bough bent under its load, and one bare old tree standing alone.
import * as THREE from 'three/webgpu'
import {
  Fn, attribute, cameraPosition, dot, float, fract, frontFacing, mix, normalWorldGeometry, normalize, positionWorld, pow,
  sin, smoothstep, texture, uv, varying, vec2, vec3, vec4, looks,
} from './tsl.ts'
import { maps } from '@core/assets'
import { random } from '@core/feel'
import { picture } from '@core/picture'
import type { Stage } from '@core/stage'
import { DOOR, FIELD, POND, SUN_AZIMUTH, TREE, solids, surface } from './land.ts'
import type { Light } from './light.ts'

interface Bough { h: number; yaw: number; len: number; rise: number; droop: number; load: number; seed: number }

function plan(seed: number, height: number, tiers: number, per: number): Bough[] {
  const r = random(seed), out: Bough[] = []
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers, h = height * (0.05 + 0.93 * Math.pow(k, 0.92))
    const n = Math.max(3, Math.round(per * (1 - k * 0.45)))
    const spread = height * 0.205 * Math.pow(1 - k, 0.82) + 0.16
    const turn = r() * 6.28
    for (let j = 0; j < n; j++) {
      if (k < 0.12 && r() < 0.3) continue
      out.push({
        h: h + r.range(-0.08, 0.08) * (height / tiers), yaw: turn + ((j + r.range(-0.3, 0.3)) / n) * 6.283, len: spread * r.range(0.78, 1.16),
        rise: mixN(0.12, 0.75, k * k) + r.range(-0.08, 0.08), droop: mixN(0.62, 0.22, k) * r.range(0.7, 1.3), load: r.range(0.55, 1.25), seed: r(),
      })
    }
  }
  return out
}
const mixN = (a: number, b: number, k: number) => a + (b - a) * k

class Build {
  p: number[] = []; n: number[] = []; t: number[] = []; k: number[] = []; i: number[] = []
  get at() { return this.p.length / 3 }
  /** k: x snow, y how deep inside the tree, z a random number, w height along the tree. */
  v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, a: number, b: number, c: number, d: number) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.t.push(u, v); this.k.push(a, b, c, d) }
  quads(from: number, nu: number, nv: number) { for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const o = from + a * (nv + 1) + b; this.i.push(o, o + 1, o + nv + 1, o + 1, o + nv + 2, o + nv + 1) } }
  done() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2))
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 4))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}

const P = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3(), Nn = new THREE.Vector3()

/** The centre line of a bough: out, a little up, then down under the weight. */
function spine(b: Bough, k: number, out: THREE.Vector3) {
  const x = b.len * (k - 0.07 * k * k), y = b.len * (b.rise * k - (b.droop + 0.35 * b.load * b.droop) * k * k * 0.95)
  return out.set(Math.sin(b.yaw) * x, b.h + y, Math.cos(b.yaw) * x)
}

function fir(seed: number, height: number, detail: 0 | 1 | 2) {
  const tiers = Math.round(height * [2.5, 1.75, 1.15][detail]), per = [7, 6, 5][detail]
  const boughs = plan(seed, height, tiers, per)
  const g = new Build(), r = random(seed + 9), nu = [5, 3, 2][detail], nv = [4, 2, 2][detail]
  // trunk
  const sides = [9, 6, 4][detail], base = g.at, rings = 5
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
    const k = i / rings, a = (j / sides) * 6.283, rad = (0.011 * height + 0.03) * (1 - k * 0.93) * (1 + 0.5 * Math.exp(-k * 26))
    Nn.set(Math.cos(a), 0.05, Math.sin(a))
    g.v(P.set(Nn.x * rad, k * height * 0.97 - 0.5 * (1 - k), Nn.z * rad), Nn, (j / sides) * 2, k * height * 0.55, -1, 0.25, 0.5, k)
  }
  g.quads(base, rings, sides)
  const width = [0.52, 0.6, 0.74][detail]
  for (const b of boughs) {
    const across = new THREE.Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw))
    const card = (lift: number, snow: number) => {
      const o = g.at, from = snow ? 0.14 : 0, to = snow ? 0.94 : 1
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const k = from + (to - from) * (i / nu), s = (j / nv) * 2 - 1
        spine(b, k, P); spine(b, Math.min(1, k + 0.05), Q); spine(b, Math.max(0, k - 0.05), R)
        Q.sub(R).normalize()
        const w = b.len * width * (snow ? 0.4 * Math.sqrt(Math.max(0, 1 - k)) + 0.17 : 0.5)
        const edge = Math.abs(s)
        P.addScaledVector(across, s * w)
        P.y -= edge * edge * b.len * (0.1 + 0.11 * b.load)
        const up = Nn.crossVectors(Q, across).normalize()
        if (up.y < 0) up.negate()
        up.addScaledVector(across, s * (snow ? 1.15 : 0.7)).normalize()
        if (snow) P.y += lift * (1 - Math.pow(edge, 2.4)) * Math.pow(Math.sin(Math.min(1, (i / nu) * 0.9 + 0.12) * Math.PI), 0.55) * (0.75 + 0.5 * Math.sin(k * 17 + b.seed * 40 + s * 2.4)) - (edge > 0.98 ? 0.03 : 0)
        else up.lerp(R.set(Math.sin(b.yaw) * 0.7, 0.6, Math.cos(b.yaw) * 0.7), 0.35).normalize()
        // which part of the photograph: mirrored for half of them
        g.v(P, up, k, 0.5 + (b.seed > 0.5 ? s : -s) * 0.5, snow, k, b.seed, b.h / height)
      }
      g.quads(o, nu, nv)
    }
    card(0, 0)
    const thick = Math.min(0.17, b.len * 0.095) * b.load
    if (detail < 2 || b.load > 0.6) card(thick, 1)
  }
  // a crooked top with its own small cap
  const tip = g.at
  for (let j = 0; j < 4; j++) { const a = (j / 4) * 6.283; Nn.set(Math.cos(a), 0.4, Math.sin(a)); g.v(P.set(Nn.x * 0.05, height * 0.93, Nn.z * 0.05), Nn, 0.4, 0.5, 1, 1, r(), 1) }
  g.v(P.set(0.02, height * 1.01, 0.01), Nn.set(0, 1, 0), 0.5, 0.5, 1, 1, 0.5, 1)
  for (let j = 0; j < 4; j++) g.i.push(tip + j, tip + 4, tip + ((j + 1) % 4))
  return g.done()
}

// ---------- the lone tree: grown, not modelled

function bareTree(seed: number) {
  const r = random(seed), g = new Build()
  const tube = (pts: THREE.Vector3[], radii: number[], sides: number) => {
    const base = g.at
    let x = new THREE.Vector3(1, 0, 0)
    pts.forEach((p, i) => {
      const d = Q.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize()
      x = x.clone().addScaledVector(d, -x.dot(d)).normalize()
      const y = R.crossVectors(d, x)
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * 6.283
        Nn.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).normalize()
        P.copy(p).addScaledVector(Nn, radii[i] * (1 + 0.09 * Math.sin(a * 3 + i)))
        g.v(P, Nn, (j / sides) * Math.max(1, Math.round(radii[i] * 9)), i * 0.4, 2, 1, radii[i], i / pts.length)
      }
    })
    g.quads(base, pts.length - 1, sides)
  }
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const n = depth === 0 ? 9 : Math.max(3, Math.round(len / 0.24)), pts = [from.clone()], radii = [rad]
    const p = from.clone(), d = dir.clone()
    const kinks: { p: THREE.Vector3; d: THREE.Vector3; r: number; k: number }[] = []
    for (let i = 1; i <= n; i++) {
      const k = i / n
      d.x += r.range(-1, 1) * (depth === 0 ? 0.13 : 0.24); d.z += r.range(-1, 1) * (depth === 0 ? 0.13 : 0.24)
      d.y += r.range(-0.16, 0.16) + (depth > 1 ? 0.045 : 0.0) - (depth === 1 ? 0.03 : 0)
      d.normalize()
      p.addScaledVector(d, len / n)
      const rr = rad * (1 - k * (depth === 0 ? 0.52 : 0.72))
      pts.push(p.clone()); radii.push(rr)
      kinks.push({ p: p.clone(), d: d.clone(), r: rr, k })
    }
    if (depth === 0) radii[0] *= 1.75
    tube(pts, radii, [11, 8, 6, 4, 3][depth])
    if (depth >= 4) return
    const kids = [8, 6, 5, 4][depth]
    for (let i = 0; i < kids; i++) {
      const k = depth === 0 ? mixN(0.42, 1, i / (kids - 1)) : mixN(0.28, 1, (i + r()) / kids)
      const at = kinks[Math.min(kinks.length - 1, Math.floor(k * kinks.length))]
      const turn = i * 2.4 + r() * 0.9
      const side = new THREE.Vector3(Math.cos(turn), depth === 0 ? r.range(0.2, 0.6) : r.range(-0.1, 0.6), Math.sin(turn))
      const nd = at.d.clone().multiplyScalar(i === kids - 1 ? 0.9 : 0.55).addScaledVector(side, i === kids - 1 ? 0.4 : 0.9).normalize()
      grow(at.p, nd, len * (depth === 0 ? r.range(0.62, 0.86) : r.range(0.42, 0.68)), at.r * r.range(0.55, 0.78), depth + 1)
    }
  }
  grow(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0.09, 1, 0.05).normalize(), 3.6, 0.27, 0)
  return g.done()
}

// ---------- light on trees: one material, no surprises

export async function trees(st: Stage, li: Light) {
  const { u } = li
  const [bough, bark] = await Promise.all([picture('/worlds/snow/bough.webp'), maps('bark_brown_02').catch(() => maps('brown_mud_02'))])
  bough.colorSpace = THREE.SRGBColorSpace
  bough.anisotropy = 8
  const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))
  const noise = Fn(([p]: any) => {
    const i = p.floor(), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3))
    return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y)
  })

  const kind: any = varying(attribute('kind', 'vec4'))
  const make = (shadowOnly: boolean) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    const snowy = kind.x.greaterThan(0.5).and(kind.x.lessThan(1.5))
    const wood = kind.x.lessThan(-0.5).or(kind.x.greaterThan(1.5))
    const card: any = texture(bough, uv())
    const ragged = noise(uv().mul(vec2(26, 13)).add(kind.z.mul(37))).mul(0.62).add(noise(uv().mul(vec2(60, 34)).add(kind.z.mul(11))).mul(0.38))
    const rim = uv().y.sub(0.5).abs().mul(2)
    const cover = float(1).sub(smoothstep(0.35, 1, rim)).mul(smoothstep(0.1, 0.2, uv().x)).mul(smoothstep(0.96, 0.8, uv().x)).add(0.12)
    const alpha = wood.select(float(1), snowy.select(smoothstep(0.34, 0.5, ragged.mul(0.75).add(cover.mul(0.62)).sub(0.16)), card.a))
    m.alphaTest = 0.42
    m.opacityNode = alpha
    if (shadowOnly) { m.colorNode = vec4(1); return m }
    m.colorNode = looks(() => {
      const p = positionWorld
      const V = normalize(cameraPosition.sub(p))
      const n0 = normalize(normalWorldGeometry).toVar()
      const n = snowy.or(wood).select(n0, n0.mul(frontFacing.select(1, -1)).add(vec3(0, 0.25, 0)).normalize()).toVar()
      const bump = vec2(noise(p.xz.mul(15).add(p.y.mul(9))), noise(p.zx.mul(17).add(p.y.mul(8)).add(31))).sub(0.5)
      n.assign(snowy.select(n.add(vec3(bump.x, 0, bump.y).mul(0.75)).normalize(), n))
      const wd: any = texture(bark.map, uv())
      // snow that stuck to the weather side of the trunk and to the top of every limb
      const stuck = wood.select(kind.x.greaterThan(1.5).select(
        smoothstep(0.3, 0.55, n0.y.add(bump.x.mul(0.5))),
        smoothstep(0.62, 0.86, dot(n0.xz, vec2(-0.75, 0.66)).add(bump.y.mul(0.9)))), snowy.select(1, smoothstep(0.62, 0.9, n0.y.mul(0.5).add(ragged.mul(0.75))).mul(0.85)))
      const needles = card.rgb.mul(vec3(0.5, 0.62, 0.62)).mul(kind.y.mul(0.75).add(0.35))
      const base = wood.select(wd.rgb.mul(vec3(0.5, 0.48, 0.5)), needles)
      const albedo = mix(base, vec3(0.86, 0.905, 0.955), stuck).toVar()
      // the inside of a fir is dark
      const inner = wood.select(kind.x.greaterThan(1.5).select(1, 0.3), kind.y.mul(0.62).add(0.38)).mul(kind.w.mul(0.35).add(0.65))
      const facing = dot(n, u.sun)
      const lit = li.sunlitSoft(p)
      const sun = max0(facing.mul(0.75).add(stuck.mul(0.2))).add(snowy.or(wood).select(0, pow(dot(V, u.sun.negate()).max(0), 4).mul(0.5)))
      const glow = pow(dot(V, u.sun.negate()).max(0), 6).mul(stuck).mul(0.4)
      const c = albedo.mul(li.skyLight(n).mul(inner).add(u.sunColor.mul(lit).mul(sun.mul(inner.mul(0.6).add(0.4)).add(glow))))
      const toLamp = u.lamp.sub(p), dl = dot(toLamp, toLamp)
      c.addAssign(albedo.mul(u.lampColor).mul(dot(n, normalize(toLamp)).mul(0.6).add(0.25).max(0)).div(dl.add(0.4)))
      const air = li.airNode(p, cameraPosition)
      return vec4(mix(c, air.rgb, air.a), 1)
    })
    return m
  }
  const max0 = (x: any) => x.max(0)
  const mat = make(false), dark = make(true)

  // ---------- who stands where

  const r = random('firs'), heights = [13.5, 11, 15.5, 8.6]
  const shapes = heights.map((h, i) => [fir(40 + i, h, 0), fir(40 + i, h, 1), fir(40 + i, h, 2)])
  const spots: { x: number; z: number; s: number; yaw: number; v: number; row: number }[] = []
  const gapAt = (x: number, z: number) => {
    // A ride cut through the wood, straight toward the winter sunrise.
    const dx = x - POND.x, dz = z - POND.z, sx = Math.sin(SUN_AZIMUTH), sz = -Math.cos(SUN_AZIMUTH)
    const along = dx * sx + dz * sz, off = Math.abs(dx * -sz + dz * sx)
    return along > 0 ? off - 7.5 - along * 0.02 : 99
  }
  const place = (x: number, z: number, row: number, scale = r.range(0.72, 1.18)) => {
    if (gapAt(x, z) < 0) return
    if (Math.hypot(x - 2.6, z - 54) < 8.5 || Math.hypot(x - DOOR.x, z - DOOR.z) < 7) return
    const t = { x, z, s: scale, yaw: r() * 6.283, v: r.int(0, 3), row }
    spots.push(t)
    if (row < 2) solids.push({ x, z, r: 0.42 * scale, skirt: heights[t.v] * scale * 0.235 })
  }
  for (let row = 0; row < 5; row++) {
    const rad = FIELD.r + [2, 5.5, 9.5, 14.5, 20.5][row], n = Math.round((6.283 * rad) / [4.6, 3.9, 3.7, 4, 4.4][row])
    for (let i = 0; i < n; i++) {
      const a = ((i + r.range(-0.42, 0.42)) / n) * 6.283
      const wob = Math.sin(a * 3 + 1) * 3.4 + Math.sin(a * 7 + 2) * 1.9 + r.range(-1.5, 1.5)
      if (row === 0 && r() < 0.34) continue
      place(FIELD.x + Math.cos(a) * (rad + wob), FIELD.z + Math.sin(a) * (rad + wob), row)
    }
  }
  // A few that came out into the field on their own. None where your shadow falls when you look back at the house.
  for (const [x, z, s] of [[-39, 22, 0.62], [-42.5, 19.5, 0.4], [37, 31, 0.7], [40, 27.5, 0.45], [-26, -47, 0.55], [9, -56, 0.8], [12.4, -53, 0.42], [-7.7, 47.6, 0.5], [-16.4, 40.6, 0.74], [12.6, 47.2, 0.66], [15, 43.6, 0.36]]) place(x, z, 0, s)

  const dummy = new THREE.Object3D()
  const group = new THREE.Group()
  group.name = 'firs'
  const SECTORS = 14
  const near: { mesh: THREE.InstancedMesh; list: typeof spots; full: THREE.InstancedMesh }[] = []
  const matrixOf = (t: (typeof spots)[number]) => {
    dummy.position.set(t.x, surface(t.x, t.z) - 0.12, t.z)
    dummy.rotation.set(Math.sin(t.yaw * 5) * 0.03, t.yaw, Math.cos(t.yaw * 3) * 0.03)
    dummy.scale.setScalar(t.s)
    dummy.updateMatrix()
    return dummy.matrix
  }
  for (let v = 0; v < 4; v++) for (let k = 0; k < SECTORS; k++) {
    const list = spots.filter((t) => t.v === v && Math.floor(((Math.atan2(t.z - FIELD.z, t.x - FIELD.x) / 6.28319 + 1) % 1) * SECTORS) === k)
    for (const [level, sub] of [[1, list.filter((t) => t.row < 2)], [2, list.filter((t) => t.row >= 2)]] as const) {
      if (!sub.length) continue
      const mesh = new THREE.InstancedMesh(shapes[v][level], mat, sub.length)
      sub.forEach((t, i) => mesh.setMatrixAt(i, matrixOf(t)))
      mesh.computeBoundingSphere()
      group.add(mesh)
      const cast = new THREE.InstancedMesh(shapes[v][2], dark, sub.length)
      cast.instanceMatrix = new THREE.InstancedBufferAttribute((mesh.instanceMatrix.array as Float32Array).slice(), 16)
      cast.boundingSphere = mesh.boundingSphere
      li.casters.add(cast)
      if (level === 1) {
        const full = new THREE.InstancedMesh(shapes[v][0], mat, sub.length)
        full.count = 0
        full.frustumCulled = false
        group.add(full)
        near.push({ mesh, list: sub, full })
      }
    }
  }

  const lone = new THREE.Mesh(bareTree(11), mat)
  lone.position.set(TREE.x, surface(TREE.x, TREE.z) - 0.05, TREE.z)
  lone.rotation.y = 0.7
  lone.scale.setScalar(1.12)
  group.add(lone)
  const loneShadow = new THREE.Mesh(lone.geometry, dark)
  lone.updateMatrixWorld()
  loneShadow.matrixAutoUpdate = false
  loneShadow.matrix.copy(lone.matrixWorld)
  li.casters.add(loneShadow)
  solids.push({ x: TREE.x, z: TREE.z, r: 0.42 })
  st.scene.add(group)

  let lx = 1e9, lz = 1e9
  return {
    group, lone, spots, material: mat, shadow: dark,
    /** Trees within reach of the eye get all their boughs. */
    update(x: number, z: number) {
      if (Math.hypot(x - lx, z - lz) < 1.5) return
      lx = x; lz = z
      for (const c of near) {
        let a = 0, b = 0
        for (const t of c.list) { const close = Math.hypot(t.x - x, t.z - z) < 21; if (close) c.full.setMatrixAt(a++, matrixOf(t)); else c.mesh.setMatrixAt(b++, matrixOf(t)) }
        if (a !== c.full.count || b !== c.mesh.count) { c.full.count = a; c.mesh.count = b; c.full.instanceMatrix.needsUpdate = c.mesh.instanceMatrix.needsUpdate = true }
      }
    },
  }
}
