import * as THREE from 'three/webgpu'
import type { Bump, Hit, Landing } from './curtain'
import type { Film } from './film'
import { throughDrop, U } from './mood'
import { lens } from './optics'
import { ahead, behindStreet, clipOf } from './rain'
import { attribute, cameraPosition, cameraProjectionMatrix, clamp, cross, Discard, float, Fn, max, mix, mrt, normalize, positionGeometry, select, smoothstep, sqrt, varying, vec3, vec4, viewportSize } from './tsl'

const FALLING = 560
const G = 9.81
/** Seconds between a drop starting to go and its neck giving way. */
const NECK = 0.055

/**
 * Drops you can count. One hangs from every place where the water is too little for a rope: it slides to the low point,
 * swells, stretches its neck, lets go, and leaves a smaller one behind.
 */
export function beads(film: Film, count: number) {
  const MAX = count + FALLING
  const body = new Float32Array(MAX * 4), form = new Float32Array(MAX * 4)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  const aBody = new THREE.InstancedBufferAttribute(body, 4), aForm = new THREE.InstancedBufferAttribute(form, 4)
  aBody.setUsage(THREE.DynamicDrawUsage); aForm.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('body', aBody); g.setAttribute('form', aForm)

  const m = new THREE.NodeMaterial()
  m.side = THREE.DoubleSide
  {
    // form: metres above the middle, metres below it, how wide the neck still is, 0..1 of being there at all
    const b = attribute('body', 'vec4'), f = attribute('form', 'vec4')
    const x = positionGeometry.x, y = positionGeometry.y
    const off = b.xyz.sub(cameraPosition), dist = off.length(), eye = off.div(dist)
    const across = normalize(cross(vec3(0, 1, 0), eye)), along = normalize(cross(eye, across))
    const pixel = dist.mul(2).div(cameraProjectionMatrix.element(1).y).div(viewportSize.y)
    const r = max(b.w, pixel.mul(0.55))
    const half = r.mul(1.1).add(pixel)
    const tall = select(y.greaterThan(0), f.x, f.y).add(pixel)
    m.vertexNode = clipOf(b.xyz.add(across.mul(half).mul(x)).add(vec3(0, 1, 0).mul(tall).mul(y)))
    const vX = varying(x.mul(half).div(r)), vY = varying(y.mul(tall)), vWide = varying(r.div(pixel)), vP = varying(b.xyz), vAcross = varying(across), vAlong = varying(along)
    const vSpark = varying(throughDrop(b.xyz, eye, float(2.2)).mul(0.9).add(vec3(U.sky).mul(0.3)))
    const vF = varying(f), vCover = varying(clamp(b.w.div(pixel.mul(0.55)), 0, 1))
    const k = select(vY.greaterThan(0), vY.div(vF.x), vY.div(vF.y)).clamp(-1, 1)
    const round = sqrt(max(k.mul(k).oneMinus(), 0)).mul(select(k.greaterThan(0), k.mul(0.3).oneMinus(), 1))
    const hung = mix(1, vF.z, smoothstep(0.05, 1, k))
    const width = select(vF.z.greaterThan(0.001).and(k.greaterThan(0)), hung, round)
    const nx = vX.div(max(width, 0.05)).clamp(-0.92, 0.92), ny = k.mul(0.8)
    const ray = normalize(vP.sub(cameraPosition))
    const l = lens({ nx, ny, p: vP, ray, across: vAcross, along: vAlong, wide: vWide, hunt: 5, loose: float(1), spark: vSpark })
    const inside = width.sub(vX.abs()).mul(vWide).add(0.5).clamp(0, 1).mul(smoothstep(0.02, 0.2, width)).mul(vF.w).mul(vCover)
    const shade = Fn(() => {
      Discard(inside.lessThan(0.02))
      return vec4(l.light, inside.mul(behindStreet(film, ahead(vP), 0.012)))
    })
    m.fragmentNode = mrt({ output: shade(), bend: vec4(l.shift, mix(1.4, 3.6, l.len.pow(3)), l.dim) })
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  film.sheet.add(mesh)

  // --- what hangs
  const vol = new Float32Array(count), going = new Float32Array(count).fill(-1), slide = new Float32Array(count), quirk = new Float32Array(count), rung = new Float32Array(count).fill(9)
  for (let i = 0; i < count; i++) quirk[i] = Math.random()
  // --- what falls
  const px = new Float32Array(FALLING), py = new Float32Array(FALLING), pz = new Float32Array(FALLING), vx = new Float32Array(FALLING), vy = new Float32Array(FALLING), vz = new Float32Array(FALLING), pr = new Float32Array(FALLING), age = new Float32Array(FALLING)
  let live = 0
  const drip = (x: number, y: number, z: number, ax: number, ay: number, az: number, r: number) => {
    if (live >= FALLING) return
    px[live] = x; py[live] = y; pz[live] = z; vx[live] = ax; vy[live] = ay; vz[live] = az; pr[live] = r; age[live++] = 0
  }
  const drop = (i: number) => {
    live--
    px[i] = px[live]; py[i] = py[live]; pz[i] = pz[live]; vx[i] = vx[live]; vy[i] = vy[live]; vz[i] = vz[live]; pr[i] = pr[live]; age[i] = age[live]
  }

  let shown = 0
  const put = (x: number, y: number, z: number, r: number, up: number, down: number, neck: number, there: number) => {
    const o = shown++ * 4
    body[o] = x; body[o + 1] = y; body[o + 2] = z; body[o + 3] = r
    form[o] = up; form[o + 1] = down; form[o + 2] = neck; form[o + 3] = there
  }

  return {
    drip,
    /** As if it had been raining for a while, or never. */
    fill(wet: boolean) { for (let i = 0; i < count; i++) vol[i] = wet ? Math.random() * 0.8 : 0; if (!wet) live = 0 },
    /** The place has begun to pour. */
    empty(i: number) { vol[i] = 0.1; going[i] = -1 },
    get live() { return live },
    /** One place on an edge: how much reaches it, where it is, where along the hem the water would rather be. */
    hang(i: number, dt: number, q: number, x: number, y: number, z: number, lean: number, low: (x: number) => number) {
      if (q <= 0 && vol[i] < 0.02) return
      if (going[i] < 0) {
        vol[i] += q * 26 * (0.7 + quirk[i] * 0.6) * dt
        slide[i] = Math.min(0.85, slide[i] + dt * vol[i] * 0.9)
        if (vol[i] >= 1) going[i] = 0
      } else going[i] += dt
      // what stays behind springs back up and shivers. Written out rather than stepped: at a low frame rate a stiff spring runs away.
      rung[i] += dt
      const wob = 0.35 * Math.exp(-8 * rung[i]) * Math.cos(50 * rung[i])
      const v = Math.min(1, vol[i]), r = 0.0043 * (0.8 + quirk[i] * 0.35) * Math.cbrt(v)
      const at = x + lean * slide[i], top = y + low(at)
      if (going[i] < 0) {
        const sag = v * v * v, long = 1 + wob
        const up = r * (0.95 + 0.7 * sag) * long
        put(at, top - up * 0.86, z, r * (1 - wob * 0.5), up, r * (1 + 0.3 * sag) * long, 1.02 - 0.42 * sag, 1)
        return
      }
      const t = Math.min(going[i], NECK), k = t / NECK
      const fell = 0.22 * t + 0.5 * G * t * t, mid = top - r * 1.65 * 0.86 - fell
      if (going[i] < NECK) { put(at, mid, z, r, top - mid, r * (1.3 - 0.25 * k), 0.6 * Math.pow(1 - k, 1.4) + 0.05, 1); return }
      drip(at, mid, z, (Math.random() - 0.5) * 0.03, -(0.22 + G * NECK), 0, r)
      drip(at, mid + r * 2.6, z, 0, -(0.22 + G * NECK) * 0.6, 0, r * 0.38)
      going[i] = -1; vol[i] = 0.07 + quirk[i] * 0.05; slide[i] = Math.random() * 0.5; quirk[i] = (quirk[i] * 7.13 + 0.317) % 1
      rung[i] = 0
    },
    fall(dt: number, windX: number, windZ: number, bumps: Bump[], box: THREE.Box3 | null, ground: (x: number, z: number) => number, hit: (h: Hit) => void, landed: (l: Landing) => void, slot: () => Hit, spot: () => Landing) {
      for (let i = live - 1; i >= 0; i--) {
        age[i] += dt
        vy[i] -= G * dt; vx[i] += windX * dt; vz[i] += windZ * dt
        const was = py[i]
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt
        let gone = false
        if (box && age[i] > 0.04 && px[i] > box.min.x && px[i] < box.max.x && pz[i] > box.min.z && pz[i] < box.max.z && py[i] < box.max.y && was > box.min.y) {
          const parts = Math.min(6, Math.max(1, Math.ceil((was - py[i]) / 0.014)))
          for (let s = 1; s <= parts && !gone; s++) {
            const y = was + ((py[i] - was) * s) / parts
            for (let b = 0; b < bumps.length; b++) {
              const c = bumps[b], dx = c.bx - c.ax, dy = c.by - c.ay, dz = c.bz - c.az, wx = px[i] - c.ax, wy = y - c.ay, wz = pz[i] - c.az
              const n = dx * dx + dy * dy + dz * dz, h = n > 0 ? Math.max(0, Math.min(1, (wx * dx + wy * dy + wz * dz) / n)) : 0
              const nx = wx - dx * h, ny = wy - dy * h, nz = wz - dz * h, d2 = nx * nx + ny * ny + nz * nz, R = c.r + pr[i] * 0.6
              if (d2 > R * R) continue
              const d = Math.sqrt(d2) || 1e-4, e = slot()
              e.x = px[i]; e.y = y; e.z = pz[i]; e.nx = nx / d; e.ny = ny / d; e.nz = nz / d; e.q = 0.55 * (pr[i] / 0.0043); e.speed = -vy[i]; e.which = b; e.rope = -1
              hit(e); gone = true
              break
            }
          }
        }
        if (!gone && py[i] < ground(px[i], pz[i])) { const l = spot(); l.x = px[i]; l.z = pz[i]; l.q = 0.5; l.vy = vy[i]; if (pr[i] > 0.002) landed(l); gone = true }
        if (gone) { drop(i); continue }
        // a freed drop rings like a bell, long and flat by turns
        const ring = Math.sin(age[i] * 150) * Math.exp(-age[i] * 9) * 0.3, speed = -vy[i], r = pr[i]
        put(px[i], py[i], pz[i], r * (1 - ring * 0.5), r * (1.2 + ring) + speed * 0.0014, r * (1 + ring * 0.6) + speed * 0.0008, 0, 1)
      }
    },
    begin() { shown = 0 },
    end() {
      // never hidden, or its shader would be built the moment the first drop is due
      if (!shown) put(0, -9, 0, 0, 0, 0, 0, 0)
      g.instanceCount = shown
      aBody.clearUpdateRanges(); aBody.addUpdateRange(0, shown * 4); aBody.needsUpdate = true
      aForm.clearUpdateRanges(); aForm.addUpdateRange(0, shown * 4); aForm.needsUpdate = true
    },
  }
}
