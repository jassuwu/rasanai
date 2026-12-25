import * as THREE from 'three/webgpu'
import { random, wander } from '@core/feel'
import { beads } from './beads'
import type { Film } from './film'
import { throughDrop, U } from './mood'
import { lampsThrough, lens } from './optics'
import { P } from './place'
import { ahead, behindStreet } from './rain'
import {
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, cross, Discard, exp, float, floor, Fn, fract, hash, int, ivec2, max, min, mix, mrt, mx_noise_float,
  normalize, positionGeometry, select, smoothstep, step, textureLoad, varying, vec2, vec3, vec4, viewportSize,
} from './tsl'

/** Rows of water leave the edge this often. */
const BEAT = 1 / 96
const ROWS = 72
export const SCALLOP = 0.26
const PER = 8
export const SCALLOPS = Math.round((P.awnR - P.awnL) / SCALLOP)
const EDGE = SCALLOPS * PER
/** Extra ropes that hang from whatever is in the water: fingertips, the heel of a hand. */
export const EXTRA = 9
const ROPES = EDGE + EXTRA
const G = 9.81

/** The lower edge of the valance: a row of scallops, each a little different. */
export function hem(x: number) {
  const k = (x - P.awnL) / SCALLOP
  const n = Math.floor(k)
  const u = (k - n) * 2 - 1
  const wob = Math.sin(n * 12.9898) * 0.5
  return P.tipY + 0.075 * Math.pow(Math.abs(u), 2.4) + wob * 0.014
}

export interface Bump { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }
/** Water meeting something: where, which way that surface faces, how much, how fast. */
export interface Hit { x: number; y: number; z: number; nx: number; ny: number; nz: number; q: number; speed: number; which: number; rope: number }
export interface Landing { x: number; z: number; q: number; vy: number }
/** More than this runs as a rope, less than that hangs and drips. In between it stays what it was. */
const POURS = 0.36, DRIPS = 0.24

/**
 * The water off the edge, as it really comes: ropes at the low points, a skin between them when there is enough, and
 * everything pulling itself into drops as it falls. Each rope is a string of parcels released one after another. A parcel
 * remembers the moment it left, so any detail painted in that time falls exactly as fast as the water does.
 */
export function curtain(film: Film) {
  const N = ROPES * ROWS
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N)
  const vx = new Float32Array(N), vy = new Float32Array(N), vz = new Float32Array(N)
  const rad = new Float32Array(N), born = new Float32Array(N), flow = new Float32Array(N)
  py.fill(-9)
  const seed = new Float32Array(ROPES), hx = new Float32Array(ROPES), hy = new Float32Array(ROPES), hz = new Float32Array(ROPES), weight = new Float32Array(ROPES)
  /** Flux now, 0..about 3. 1 is a proper rope. */
  const flux = new Float32Array(ROPES)
  const ox = new Float32Array(ROPES), oy = new Float32Array(ROPES), oz = new Float32Array(ROPES)
  /** Water let go by the canvas on top of what the rain sends, per edge rope. */
  const surge = new Float32Array(EDGE)
  const r = random('curtain')
  const spots = [-0.44, -0.3, -0.17, -0.06, 0.03, 0.13, 0.27, 0.4], share = [0.2, 0.32, 0.6, 0.92, 1, 0.62, 0.34, 0.2]
  // The canvas does not shed evenly: folds send most of it to a few tips, and their neighbours only drip.
  const vigour = Array.from({ length: SCALLOPS }, () => Math.exp((r() + r() - 1) * 1.15) * 0.95)
  const tipX = new Float32Array(ROPES)
  for (let i = 0; i < ROPES; i++) {
    seed[i] = r()
    if (i >= EDGE) continue
    const s = Math.floor(i / PER), k = i % PER
    hx[i] = P.awnL + (s + 0.5 + spots[k] + r.range(-0.03, 0.03)) * SCALLOP
    // born behind the lip, so that it is already falling when you first see it
    hy[i] = hem(hx[i]) + 0.014
    hz[i] = P.edgeZ + r.range(-0.006, 0.006)
    tipX[i] = P.awnL + (s + 0.5) * SCALLOP
    weight[i] = share[k] * vigour[s] * r.range(0.55, 1.35) * (r.chance(0.16) ? 0.3 : 1)
  }

  const A = new Float32Array(N * 4), B = new Float32Array(N * 4)
  const tex = (data: Float32Array) => { const t = new THREE.DataTexture(data, ROWS, ROPES, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t }
  const tA = tex(A), tB = tex(B)
  let head = 0
  let clock = 0
  let owed = 0

  // --- drawing the ropes
  const strip = (count: number, sides: number) => {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(count * ROWS * sides * 3), idx: number[] = []
    for (let c = 0; c < count; c++) for (let j = 0; j < ROWS; j++) for (let s = 0; s < sides; s++) {
      const v = c * ROWS * sides + j * sides + s
      pos[v * 3] = sides === 2 ? s * 2 - 1 : s / (sides - 1); pos[v * 3 + 1] = j; pos[v * 3 + 2] = c
      if (j < ROWS - 1 && s < sides - 1) idx.push(v, v + sides, v + 1, v + 1, v + sides, v + sides + 1)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setIndex(idx)
    return g
  }
  const at = (t: THREE.Texture, rope: any, row: any) => textureLoad(t, ivec2(int(clamp(row, 0, ROWS - 1)), int(rope)), int(0))
  const clip = (p: any) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)))

  const ropeMat = new THREE.NodeMaterial()
  {
    ropeMat.side = THREE.DoubleSide
    const side = positionGeometry.x, row = positionGeometry.y, rope = positionGeometry.z
    const a = at(tA, rope, row), b = at(tB, rope, row)
    const before = at(tA, rope, row.sub(1)), after = at(tA, rope, row.add(1))
    const along = normalize(before.xyz.sub(after.xyz).add(vec3(0, 1e-5, 0)))
    const eye = normalize(a.xyz.sub(cameraPosition))
    const across = normalize(cross(along, eye))
    const dist = a.xyz.sub(cameraPosition).length()
    const pixel = dist.mul(2).div(cameraProjectionMatrix.element(1).y).div(viewportSize.y)
    // falling faster means thinner: the same water has to pass every height
    const thin = float(0.36).div(b.y.mul(9.81).add(0.36)).pow(0.31)
    const true_ = a.w.mul(thin)
    // Two parcels let go far apart were never one rope. Judged from above, because falling pulls them apart as well.
    const apart = select(rope.lessThan(EDGE), 0.02, 0.009)
    const joined = step(before.xz.sub(a.xz).length(), apart).mul(step(after.xz.sub(a.xz).length(), apart))
    const there = step(1e-5, a.w).mul(joined)
    const wide = max(true_, pixel.mul(0.55)).mul(there)
    // room for a drop to be fatter than the rope it came from, and a pixel for its edge to fade in
    const half = wide.mul(1.9).add(pixel.mul(there))
    ropeMat.vertexNode = clip(a.xyz.add(across.mul(half).mul(side)))
    const vPix = varying(wide.div(pixel)), vWide = varying(wide)
    const vU = varying(side.mul(half).div(max(wide, 1e-6))), vAcross = varying(across), vAlong = varying(along), vP = varying(a.xyz)
    const vB = varying(b), vCover = varying(min(true_.div(pixel.mul(0.55)), 1))

    const vSpark = varying(throughDrop(a.xyz, eye, float(2.2)).mul(0.9).add(vec3(U.sky).mul(0.3)))

    // Everything below is in widths of the rope. A drop belongs to a moment of leaving, so it falls exactly as the water does.
    const left = vB.x, age = vB.y, q = vB.z, id = vB.w
    const speed = age.mul(9.81).add(0.35)
    const rate = id.mul(14).add(25)
    const cell = left.mul(rate), n = floor(cell), u = fract(cell)
    const dice = (k: number) => hash(n.mul(7).add(floor(id.mul(4096)).mul(131)).add(k))
    const size = dice(1), centre = dice(2).sub(0.5).mul(0.4).add(0.5)
    const metres = speed.div(rate), blur = speed.mul(dice(4).mul(0.0018).add(0.0017))
    /** Half width of one drop at a height above its own middle, and how far along itself that is. No two are the same shape. */
    const one = (y: any, r: any, up: any, down: any, tail: any) => {
      const k = select(y.greaterThan(0), y.div(up), y.div(down)).clamp(-1, 1)
      return { k, w: r.mul(max(k.mul(k).oneMinus(), 0).pow(0.42)).mul(select(k.greaterThan(0), k.mul(tail).oneMinus(), 1)) }
    }
    // water that falls free is never wider than about a centimetre, whatever it came off
    const fat = min(size.mul(size).mul(size).mul(0.7).add(0.72), float(0.0054).div(max(vWide, 1e-4)).max(0.6)), fatM = fat.mul(vWide)
    const main = one(u.sub(centre).mul(metres), fat, fatM.mul(1.1).add(blur.mul(0.6)), fatM.mul(0.95).add(blur.mul(0.4)), dice(5).mul(0.4))
    const slim = dice(3).mul(0.55).add(0.32), slimM = slim.mul(vWide)
    const small = one(fract(u.sub(centre).add(dice(6).mul(0.3).add(1.36))).sub(0.5).mul(metres), slim, slimM.mul(1.1).add(blur.mul(0.55)), slimM.add(blur.mul(0.35)), float(0.15))
    // A thread of water is a row of pearls that has not decided yet. The swellings grow until what is between them gives way:
    // a full rope holds together to your waist, a thin one is drops before it reaches your eyes.
    const from = mix(0.03, 0.15, smoothstep(0.4, 1.8, q)).add(dice(7).mul(0.05))
    const form = smoothstep(from, from.add(0.17), age)
    const link = cos(age.mul(38).add(id.mul(3))).mul(exp(age.mul(-9))).mul(0.4)
    const quiver = mx_noise_float(vec2(left.mul(31), id.mul(91.7))).mul(smoothstep(0.02, 0.12, age)).mul(0.5)
    const holds = smoothstep(1.2, 2.8, q).mul(0.5).mul(smoothstep(0.55, 0.3, age))
    const pearls = cos(u.sub(centre).mul(6.2832)).mul(form.mul(0.95).add(0.12)).mul(holds.mul(0.8).oneMinus())
    const thread = float(1).add(link).add(quiver).add(pearls).sub(form.mul(0.45)).add(exp(age.mul(-24)).mul(0.7)).max(0).mul(smoothstep(0.74, 0.36, form).max(holds)).mul(smoothstep(0, 0.02, age).mul(0.5).add(0.5))
    const drop = max(main.w.mul(smoothstep(0.2, 0.55, form)), small.w.mul(smoothstep(0.45, 0.9, form)))
    const body = max(thread, drop)
    const inside = body.sub(vU.abs()).mul(vPix).add(0.5).clamp(0, 1).mul(smoothstep(0.06, 0.24, body))
    const lone = step(thread, drop)
    const l = lens({
      nx: vU.div(max(body, 0.05)).clamp(-0.92, 0.92), ny: select(main.w.greaterThan(small.w), main.k, small.k).mul(0.62).mul(lone),
      p: vP, ray: normalize(vP.sub(cameraPosition)), across: vAcross, along: vAlong, wide: vPix, hunt: mix(2.4, 4.6, lone), loose: max(lone, form), spark: vSpark,
    })
    const shade = Fn(() => {
      Discard(inside.lessThan(0.02))
      return vec4(l.light, inside.mul(vCover).mul(behindStreet(film, ahead(vP), 0.015)))
    })
    ropeMat.fragmentNode = mrt({ output: shade(), bend: vec4(l.shift, mix(1.6, 4.5, l.len.pow(3)), l.dim) })
  }
  const ropes = new THREE.Mesh(strip(ROPES, 2), ropeMat)
  ropes.frustumCulled = false
  film.sheet.add(ropes)

  // --- the skin between ropes: only there when the canvas lets a lot go at once
  const webMat = new THREE.NodeMaterial()
  {
    webMat.side = THREE.DoubleSide
    const x = positionGeometry.x, row = positionGeometry.y, rope = positionGeometry.z
    const a0 = at(tA, rope, row), a1 = at(tA, rope.add(1), row), b0 = at(tB, rope, row), b1 = at(tB, rope.add(1), row)
    const joined = step(1e-5, a0.w).mul(step(1e-5, a1.w)).mul(step(a0.xyz.sub(a1.xyz).length(), 0.075))
    const p = mix(a0.xyz, a1.xyz, x)
    webMat.vertexNode = clip(p)
    const vX = varying(x), vQ = varying(mix(b0.z, b1.z, x).mul(joined)), vE = varying(b0.x), vAge = varying(b0.y), vId = varying(rope), vP = varying(p), vJ = varying(joined)
    const thick = Fn(() => {
      const s = vId.add(vX)
      const tear = mx_noise_float(vec2(s.mul(1.3), vE.mul(17))).mul(0.55).add(mx_noise_float(vec2(s.mul(3.1), vE.mul(39))).mul(0.4))
      // it thins as it stretches and pulls itself into the ropes from the middle outward
      const middle = float(1).sub(vX.sub(0.5).abs().mul(2))
      return vQ.mul(0.95).sub(0.36).sub(vAge.mul(mix(3.4, 1.6, smoothstep(1, 2.6, vQ)))).sub(middle.mul(0.25)).add(tear.mul(vAge.mul(1.6).add(0.25)))
    })
    const shade = Fn(() => {
      const t = thick().toVar()
      const inside = smoothstep(0, 0.05, t)
      Discard(inside.lessThan(0.02).or(vJ.lessThan(0.99)))
      const ray = normalize(vP.sub(cameraPosition))
      const s = vId.add(vX)
      const nx = mx_noise_float(vec2(s.mul(2.3), vE.mul(24)).add(7)).mul(0.5).add(mx_noise_float(vec2(s.mul(6), vE.mul(60))).mul(0.3))
      const rim = smoothstep(0.24, 0.02, t)
      const bent = normalize(ray.add(vec3(nx.mul(rim.mul(0.9).add(0.35)), nx.mul(0.2), 0)))
      const light = lampsThrough(vP, bent, vec3(1, 0, 0), float(26), float(2.4)).mul(rim.mul(0.55).add(0.1))
      return vec4(light.add(vec3(U.sky).mul(rim.mul(0.12).add(0.04))), inside.mul(behindStreet(film, ahead(vP), 0.015)).mul(rim.mul(0.35).add(0.6)))
    })
    const look = Fn(() => {
      const s = vId.add(vX)
      const nx = mx_noise_float(vec2(s.mul(2.3), vE.mul(24)).add(7)), ny = mx_noise_float(vec2(s.mul(2.9), vE.mul(20)).add(31))
      const t = thick()
      const rim = smoothstep(0.24, 0.02, t)
      return vec4(vec2(nx, ny).mul(rim.mul(0.12).add(0.022)), 1.2, 0.96)
    })
    webMat.fragmentNode = mrt({ output: shade(), bend: look() })
  }
  const webs = new THREE.Mesh(strip(EDGE - 1, 4), webMat)
  webs.frustumCulled = false
  webs.renderOrder = 1
  film.sheet.add(webs)

  // --- physics
  const bead = beads(film, ROPES)
  const pours = new Uint8Array(ROPES), taper = new Float32Array(ROWS)
  const release = (t: number) => {
    head = (head + ROWS - 1) % ROWS
    for (let i = 0; i < ROPES; i++) {
      const k = i * ROWS + head
      const q = flux[i]
      px[k] = ox[i]; py[k] = oy[i]; pz[k] = oz[i]
      const w = wander(t * 5.5, i * 3 + 1)
      // surface tension: what leaves one tip together falls together
      vx[k] = w * 0.04 + (i < EDGE ? (tipX[i] - hx[i]) * (0.75 + 0.55 * wander(t * 0.7, (i / PER) | 0)) : 0); vy[k] = -(0.22 + 0.24 * Math.min(q, 2.5)); vz[k] = i < EDGE ? -0.05 - 0.16 * Math.max(0, q - 0.8) + wander(t * 4, i * 3 + 2) * 0.03 : 0
      rad[k] = pours[i] ? (0.0024 + 0.0041 * Math.sqrt(Math.min(q, 3))) * (i < EDGE ? 1 : 0.68) : -1; born[k] = t; flow[k] = q
    }
  }
  const spareHits = Array.from({ length: 400 }, (): Hit => ({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, q: 0, speed: 0, which: 0, rope: 0 })), spareLandings = Array.from({ length: 400 }, (): Landing => ({ x: 0, z: 0, q: 0, vy: 0 }))
  const slot = () => spareHits[Math.min(self.hits.length, 399)], spot = () => spareLandings[Math.min(self.landed.length, 399)]
  const hit = (h: Hit) => { if (self.hits.length < 400) self.hits.push(h) }, land = (l: Landing) => { if (self.landed.length < 400) self.landed.push(l) }
  const lowest = [0, 0]
  /** How far the hem is, along the cloth at x, below where the water of rope i leaves it. */
  const lip = (x: number) => hem(x) - lowest[0] + lowest[1]
  const level = () => 0

  const self = {
    ROPES, EDGE, hx, flux, surge, SCALLOPS,
    ox, oy, oz,
    /** What the falling water met this frame. */
    hits: [] as Hit[],
    /** Water reaching the ground this frame, by rope. */
    landed: [] as Landing[],
    /** Beads that have left their rope this frame. */
    shed: [] as { x: number; y: number; z: number; vy: number }[],
    bead,
    /** Air pushing the whole curtain about, m/s². */
    wind: { x: 0, z: 0 },
    /** Total flux over the edge, for sound. */
    total: 0,
    /** Current flux per edge rope from rain alone. */
    feed(time: number, rain: number) {
      let sum = 0
      const base = rain * rain * 1.9 + rain * 0.2
      for (let i = 0; i < EDGE; i++) {
        const w = wander(time * 0.23, i * 5) * 0.5 + wander(time * 0.9, i * 5 + 1) * 0.28
        const q = Math.max(0, base * weight[i] * (1 + w) - 0.02) + surge[i]
        flux[i] += (q - flux[i]) * 0.2
        sum += flux[i]
      }
      self.total = sum
    },
    /** Hem of the valance moves; ropes start where it is now. */
    origin(i: number, dy: number, dz: number) { ox[i] = hx[i]; oy[i] = hy[i] + dy; oz[i] = hz[i] + dz },
    update(dt: number, bumps: Bump[], box: THREE.Box3 | null, ground: (x: number, z: number) => number) {
      self.hits.length = 0
      self.landed.length = 0
      clock += dt
      owed += dt
      const blowX = self.wind.x * dt, blowZ = self.wind.z * dt
      // parcels move first, then the edge lets new ones go, each with the head start it has earned
      for (let k = 0; k < N; k++) {
        // A parcel that has hit something keeps falling as a ghost, so the living one above it ends in a point.
        const wasY = py[k]
        vy[k] -= G * dt; vx[k] += blowX; vz[k] += blowZ
        px[k] += vx[k] * dt; py[k] += vy[k] * dt; pz[k] += vz[k] * dt
        if (rad[k] <= 0) continue
        const rope = (k / ROWS) | 0
        // what runs off a hand starts inside its skin and must not be stopped by it
        if (box && (rope < EDGE || py[k] < oy[rope] - 0.06) && px[k] > box.min.x && px[k] < box.max.x && pz[k] > box.min.z && pz[k] < box.max.z && py[k] < box.max.y && wasY > box.min.y) {
          // walk the step in pieces no longer than a finger is thick
          const steps = Math.min(8, Math.max(1, Math.ceil((wasY - py[k]) / 0.012)))
          let done = false
          for (let s = 1; s <= steps && !done; s++) {
            const y = wasY + ((py[k] - wasY) * s) / steps
            for (let b = 0; b < bumps.length; b++) {
              const c = bumps[b]
              const dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az
              const wx = px[k] - c.ax, wy = y - c.ay, wz = pz[k] - c.az
              const len = dx * dx + dy * dy + dz * dz
              let h = len > 0 ? (wx * dx + wy * dy + wz * dz) / len : 0
              h = h < 0 ? 0 : h > 1 ? 1 : h
              const nx = wx - dx * h, ny = wy - dy * h, nz = wz - dz * h
              const d2 = nx * nx + ny * ny + nz * nz
              const R = c.r + 0.002
              if (d2 > R * R) continue
              const d = Math.sqrt(d2) || 1e-4
              const steep = ny / d
              if (steep < 0.42 && rad[k] > 0) {
                // a glancing blow: the rope slides off the side of the finger and carries on, bent
                const f = R / d
                px[k] = c.ax + dx * h + nx * f; pz[k] = c.az + dz * h + nz * f; py[k] = y
                const vn = (vx[k] * nx + vy[k] * ny + vz[k] * nz) / d
                vx[k] += (-1.15 * vn * nx) / d + (nx / d) * 0.12; vy[k] += (-1.05 * vn * ny) / d; vz[k] += (-1.15 * vn * nz) / d + (nz / d) * 0.12
                vy[k] *= 0.86; rad[k] *= 0.86
              } else rad[k] = 0
              const e = slot()
              e.x = px[k]; e.y = y + 0.002; e.z = pz[k]; e.nx = nx / d; e.ny = steep; e.nz = nz / d; e.q = rad[k] > 0 ? flow[k] * 0.35 : flow[k]; e.speed = -vy[k]; e.which = b; e.rope = rope
              hit(e)
              done = true
              break
            }
          }
          if (rad[k] <= 0) continue
        }
        const g = ground(px[k], pz[k])
        if (py[k] < g) { const l = spot(); l.x = px[k]; l.z = pz[k]; l.q = flow[k]; l.vy = vy[k]; land(l); rad[k] = 0 }
      }
      bead.begin()
      for (let i = 0; i < ROPES; i++) {
        pours[i] = flux[i] > POURS || (pours[i] && flux[i] > DRIPS) ? 1 : 0
        if (pours[i]) { bead.empty(i); continue }
        if (i < EDGE) { lowest[0] = hy[i]; lowest[1] = 0.001; bead.hang(i, dt, flux[i], ox[i], oy[i], oz[i] + 0.006, tipX[i] - hx[i], lip) } else bead.hang(i, dt, flux[i], ox[i], oy[i], oz[i], 0, level)
      }
      bead.fall(dt, self.wind.x, self.wind.z, bumps, box, ground, hit, land, slot, spot)
      bead.end()
      while (owed >= BEAT) {
        owed -= BEAT
        release(clock - owed)
        for (let i = 0; i < ROPES; i++) {
          const k = i * ROWS + head
          py[k] += vy[k] * owed - 0.5 * G * owed * owed; vy[k] -= G * owed
          px[k] += vx[k] * owed; pz[k] += vz[k] * owed
        }
      }
      // newest first, so that row 0 is always the edge itself
      for (let i = 0; i < ROPES; i++) {
        const base = i * ROWS, apart = i < EDGE ? 0.0004 : 0.00008
        // Where a rope has come apart, both ends draw out to a point. Where it was stopped by a hand it ends as thick as it was.
        let last = -1, whole = 1
        for (let j = 0; j < ROWS; j++) {
          const k = base + ((head + j) % ROWS)
          const torn = last >= 0 && (rad[k] < 0 || rad[last] < 0 || (px[k] - px[last]) ** 2 + (pz[k] - pz[last]) ** 2 > apart)
          whole = torn ? 0 : Math.min(1, whole + 0.22)
          taper[j] = whole
          last = k
        }
        whole = 1
        for (let j = ROWS - 1; j >= 0; j--) { whole = Math.min(taper[j], whole + 0.22); taper[j] = whole }
        for (let j = 0; j < ROWS; j++) {
          const k = base + ((head + j) % ROWS), o = (base + j) * 4
          A[o] = px[k]; A[o + 1] = py[k]; A[o + 2] = pz[k]; A[o + 3] = rad[k] > 0 ? rad[k] * Math.sqrt(taper[j]) : 0
          B[o] = born[k] % 512; B[o + 1] = clock - born[k]; B[o + 2] = flow[k]; B[o + 3] = seed[i]
        }
      }
      self.shed.length = 0
      for (let n = Math.min(9, self.total * dt * 9 + Math.random()) | 0; n > 0; n--) {
        const k = (Math.random() * EDGE * ROWS) | 0
        if (rad[k] > 0 && vy[k] < -1.6) self.shed.push({ x: px[k], y: py[k], z: pz[k], vy: vy[k] })
      }
      tA.needsUpdate = true
      tB.needsUpdate = true
    },
  }
  for (let i = 0; i < EDGE; i++) self.origin(i, 0, 0)
  return self
}
export type Curtain = ReturnType<typeof curtain>
