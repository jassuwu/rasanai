import * as THREE from 'three/webgpu'
import { attribute, Fn, positionPrevious } from 'three/tsl'
import { clamp, lerp, random, smooth } from '@core/feel'

/**
 * A falling rope of liquid, as slugs that remember. Each slug is one future bead: it leaves the lip with the lip's own
 * velocity, stretches as it falls (volume stays, so it thins), and carries a ripple that surface tension feeds faster the
 * thinner it gets. When the ripple is as deep as the rope, the slug lets go and becomes a drop.
 */

const CAP = 256
const RINGS = 14
const SIDES = 14
const G = 9.81
/** Pulled tea carries air, so it is fatter than its weight says. */
const FULL = 1.5
/** Surface tension over density, m3/s2. */
const SIGMA = 5e-5

export interface Receiver {
  /** Middle of the mouth. */
  x: number; y: number; z: number
  radius: number
  /** World height of what is already inside. */
  level: number
  take(volume: number, speed: number, froth: number, x: number, z: number, broken: number): void
  rim(volume: number, x: number, y: number, z: number, vx: number, vy: number, vz: number): void
}

export interface JetHooks {
  receivers: Receiver[]
  ground: number
  land(volume: number, x: number, z: number, vx: number, vy: number, vz: number): void
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number): void
}

export interface Source {
  at: THREE.Vector3
  velocity: THREE.Vector3
  /** Which way it leaves, unit length. */
  out: THREE.Vector3
  speed: number
  /** m3/s */
  flow: number
  froth: number
  /** How roughly the hand moves, 0..1: rough hands seed deeper ripples. */
  rough: number
}

export function jet(material: THREE.MeshPhysicalNodeMaterial) {
  const rnd = random('jet')
  // edge arrays: edge n lies between slug n-1 (below) and slug n (above it)
  const x = new Float32Array(CAP), y = new Float32Array(CAP), z = new Float32Array(CAP)
  const vx = new Float32Array(CAP), vy = new Float32Array(CAP), vz = new Float32Array(CAP), age = new Float32Array(CAP)
  // slug arrays
  const vol = new Float32Array(CAP), amp = new Float32Array(CAP), rad = new Float32Array(CAP), froth = new Float32Array(CAP)
  const seed = new Float32Array(CAP)
  const where = new Int8Array(CAP), done = new Uint8Array(CAP), joined = new Uint8Array(CAP), floorY = new Float32Array(CAP), snapped = new Uint8Array(CAP)
  let head = 0
  let tail = 0
  let open = false
  let openFor = 0
  let openLasts = 0.01
  const m = (n: number) => ((n % CAP) + CAP) % CAP

  const rings = CAP * RINGS + 8
  const count = rings * SIDES
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), before = new Float32Array(count * 3), info = new Float32Array(count * 4)
  const index = new Uint32Array((rings - 1) * SIDES * 6)
  for (let r = 0, k = 0; r < rings - 1; r++) for (let s = 0; s < SIDES; s++) {
    const a = r * SIDES + s, b = r * SIDES + ((s + 1) % SIDES), c = a + SIDES, d = b + SIDES
    index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c
  }
  const geometry = new THREE.BufferGeometry()
  const pAttr = new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage)
  const nAttr = new THREE.BufferAttribute(normal, 3).setUsage(THREE.DynamicDrawUsage)
  const bAttr = new THREE.BufferAttribute(before, 3).setUsage(THREE.DynamicDrawUsage)
  const iAttr = new THREE.BufferAttribute(info, 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', pAttr)
  geometry.setAttribute('normal', nAttr)
  geometry.setAttribute('before', bAttr)
  geometry.setAttribute('info', iAttr)
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 3)
  material.positionNode = Fn(() => {
    // the rope only drifts sideways between frames; its falling pattern is far too fast to track
    positionPrevious.assign(attribute('before', 'vec3'))
    return attribute('position', 'vec3')
  })()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = false
  const cos = new Float32Array(SIDES), sin = new Float32Array(SIDES)
  for (let i = 0; i < SIDES; i++) { cos[i] = Math.cos((i / SIDES) * Math.PI * 2); sin[i] = Math.sin((i / SIDES) * Math.PI * 2) }

  // last frame's centre line, to know how far the rope drifted sideways
  const lastY = new Float32Array(CAP * 2), lastX = new Float32Array(CAP * 2), lastZ = new Float32Array(CAP * 2)
  let lastN = 0
  const lipBefore = new THREE.Vector3()
  const velBefore = new THREE.Vector3()
  let primed = false

  const report = { flying: 0, length: 0, thinnest: 1, broken: 0, landX: 0, landZ: 0, landSpeed: 0, top: 0 }

  function edge(sx: number, sy: number, sz: number, ux: number, uy: number, uz: number, fly: number) {
    const e = m(head)
    vx[e] = ux; vy[e] = uy - G * fly; vz[e] = uz
    x[e] = sx + ux * fly; y[e] = sy + uy * fly - 0.5 * G * fly * fly; z[e] = sz + uz * fly
    age[e] = fly
  }

  /** Tea leaves a lip like glass. The ripples are in it already, but they only show once it has fallen for a while. */
  const seen = (e: number) => amp[e] * Math.max(smooth(age[e], 0.03, 0.24), smooth(amp[e], 0.2, 0.5))

  function step(dt: number, src: Source, hooks: JetHooks) {
    if (dt <= 0) return report
    if (!primed) { lipBefore.copy(src.at); velBefore.copy(src.velocity); primed = true }

    // --- what is in the air falls
    for (let n = tail; n < head; n++) {
      const e = m(n)
      x[e] += vx[e] * dt; y[e] += vy[e] * dt - 0.5 * G * dt * dt; z[e] += vz[e] * dt
      vy[e] -= G * dt
      age[e] += dt
    }

    // --- new slugs leave the lip
    const pouring = src.flow > 1.2e-6
    if (pouring) {
      let left = dt
      while (left > 0) {
        if (!open) {
          open = true
          openFor = 0
          openLasts = 1 / rnd.range(95, 185)
          const k = 1 - left / dt
          const ux = velBefore.x + (src.velocity.x - velBefore.x) * k + src.out.x * src.speed
          const uy = velBefore.y + (src.velocity.y - velBefore.y) * k + src.out.y * src.speed
          const uz = velBefore.z + (src.velocity.z - velBefore.z) * k + src.out.z * src.speed
          edge(lerp(lipBefore.x, src.at.x, k), lerp(lipBefore.y, src.at.y, k), lerp(lipBefore.z, src.at.z, k),
            ux + rnd.range(-0.006, 0.006), uy + rnd.range(-0.012, 0.012), uz + rnd.range(-0.006, 0.006), left)
          const e = m(head)
          vol[e] = 0
          amp[e] = 0.03 * rnd.range(0.55, 1.6) * (1 + src.rough * 2.5)
          froth[e] = src.froth
          seed[e] = rnd()
          where[e] = -1
          done[e] = 0
          snapped[e] = 0
          joined[e] = head > tail && joined[m(head - 1)] !== 2 ? 1 : 0
          rad[e] = Math.sqrt(src.flow / (Math.PI * Math.max(0.05, src.speed)))
          head++
          if (head - tail > CAP - 4) tail++
        }
        const e = m(head - 1)
        const used = Math.min(left, openLasts - openFor)
        vol[e] += src.flow * used
        openFor += used
        left -= used
        if (openFor >= openLasts - 1e-6) open = false
      }
    } else if (open || (head > tail && joined[m(head - 1)] !== 2)) {
      // the pour is cut: the last slug keeps its own top edge from now on
      if (head > tail) {
        edge(src.at.x, src.at.y, src.at.z, src.velocity.x + src.out.x * src.speed * 0.5, src.velocity.y, src.velocity.z + src.out.z * src.speed * 0.5, 0)
        const e = m(head)
        vol[e] = 0
        joined[e] = 2
        where[e] = -1
        done[e] = 1
        head++
      }
      open = false
    }
    lipBefore.copy(src.at)
    velBefore.copy(src.velocity)

    // --- each slug: thickness from continuity, ripple from surface tension, then what it meets on the way down
    report.flying = 0; report.length = 0; report.thinnest = 1; report.broken = 0; report.top = 0
    for (let n = tail; n < head; n++) {
      const a = m(n)
      if (joined[a] === 2) continue
      const top = n + 1 < head
      const b = m(n + 1)
      const tx = top ? x[b] : src.at.x, ty = top ? y[b] : src.at.y, tz = top ? z[b] : src.at.z
      const long = Math.hypot(tx - x[a], ty - y[a], tz - z[a])
      if (top || !pouring) {
        const r = Math.sqrt(vol[a] / (Math.PI * Math.max(long, 1e-4)))
        rad[a] = Math.min(rad[a] * 1.02 + 1e-5, r)
      }
      const r = Math.max(rad[a], 2e-4)
      const kr = (2 * Math.PI * r) / Math.max(long, 1e-4)
      const cutEnd = top && joined[b] === 2 ? 2.4 : 1
      if (kr < 1) amp[a] *= Math.exp(1.25 * cutEnd * Math.sqrt(SIGMA / (r * r * r)) * Math.sqrt(Math.max(0, 0.5 * kr * kr * (1 - kr * kr))) * dt)
      if (amp[a] >= 1.25 && !snapped[a]) {
        snapped[a] = 1
        amp[a] = 1.25
        if (seed[a] > 0.35) hooks.drop(x[a], y[a], z[a], vx[a] + (seed[a] - 0.6) * 0.1, vy[a] + (seed[a] - 0.5) * 0.3, vz[a], Math.cbrt((3 * vol[a]) / (4 * Math.PI)) * lerp(0.18, 0.36, seed[a]))
      }
      if (amp[a] > 1.25) amp[a] = 1.25
      if (!done[a]) {
        report.flying++
        report.top = Math.max(report.top, ty)
        report.length = Math.max(report.length, src.at.y - y[a])
        report.thinnest = Math.min(report.thinnest, r)
        report.broken += snapped[a]
        const py = y[a] - vy[a] * dt
        if (where[a] < 0) for (let i = 0; i < hooks.receivers.length; i++) {
          const c = hooks.receivers[i]
          if (!(y[a] <= c.y && py > c.y)) continue
          const k = (py - c.y) / Math.max(1e-5, py - y[a])
          const hx = x[a] - vx[a] * dt * (1 - k), hz = z[a] - vz[a] * dt * (1 - k)
          const d = Math.hypot(hx - c.x, hz - c.z)
          if (d < c.radius - r * 0.6) { where[a] = i; report.landX = hx; report.landZ = hz }
          else if (d < c.radius + r + 0.002) {
            const part = vol[a] * 0.55
            c.rim(part, hx, c.y, hz, vx[a], vy[a], vz[a])
            vol[a] -= part
            where[a] = i
          }
        }
        const goal = where[a] >= 0 ? hooks.receivers[where[a]].level : hooks.ground
        if (y[a] <= goal) {
          done[a] = 1
          floorY[a] = goal
          const speed = Math.hypot(vx[a], vy[a], vz[a])
          report.landSpeed = speed
          if (where[a] >= 0) hooks.receivers[where[a]].take(vol[a], speed, froth[a], x[a], z[a], snapped[a])
          else hooks.land(vol[a], x[a], z[a], vx[a], vy[a], vz[a])
        }
      }
    }
    while (tail < head - 1 && done[m(tail)] && (done[m(tail + 1)] || joined[m(tail)] === 2)) tail++
    if (tail === head - 1 && done[m(tail)]) tail++
    build(src, pouring)
    return report
  }

  const T = new THREE.Vector3(), W = new THREE.Vector3(), B = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1)
  let ring = 0
  let cursor = 0
  let newN = 0
  const nextY = new Float32Array(CAP * 2), nextX = new Float32Array(CAP * 2), nextZ = new Float32Array(CAP * 2)

  function put(cx: number, cy: number, cz: number, r: number, slope: number, wide: number, turn: number, air: number, age: number) {
    if (ring >= rings) return
    r *= FULL
    // where was the rope at this height a frame ago
    while (cursor < lastN - 2 && lastY[cursor + 1] > cy) cursor++
    let dx = 0, dz = 0
    if (lastN > 2) {
      const a = lastY[cursor], b = lastY[cursor + 1]
      const k = clamp((a - cy) / Math.max(1e-5, a - b))
      dx = lerp(lastX[cursor], lastX[cursor + 1], k) - cx
      dz = lerp(lastZ[cursor], lastZ[cursor + 1], k) - cz
      if (Math.abs(dx) + Math.abs(dz) > 0.05) { dx = 0; dz = 0 }
    }
    const ea = Math.exp(wide * 0.5), eb = 1 / ea
    const ct = Math.cos(turn), st = Math.sin(turn)
    const ax = W.x * ct + B.x * st, ay = W.y * ct + B.y * st, az = W.z * ct + B.z * st
    const bx = B.x * ct - W.x * st, by = B.y * ct - W.y * st, bz = B.z * ct - W.z * st
    let i = ring * SIDES
    for (let s = 0; s < SIDES; s++, i++) {
      const c = cos[s], q = sin[s], j = i * 3, o = i * 4
      const px = cx + (ax * c * ea + bx * q * eb) * r, py = cy + (ay * c * ea + by * q * eb) * r, pz = cz + (az * c * ea + bz * q * eb) * r
      position[j] = px; position[j + 1] = py; position[j + 2] = pz
      before[j] = px + dx; before[j + 1] = py; before[j + 2] = pz + dz
      let nx = ax * c * eb + bx * q * ea, ny = ay * c * eb + by * q * ea, nz = az * c * eb + bz * q * ea
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
      nx = nx * l - T.x * slope; ny = ny * l - T.y * slope; nz = nz * l - T.z * slope
      const f = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz)
      normal[j] = nx * f; normal[j + 1] = ny * f; normal[j + 2] = nz * f
      info[o] = r; info[o + 1] = air; info[o + 2] = age; info[o + 3] = s / SIDES
    }
    ring++
  }

  function frame(dx: number, dy: number, dz: number) {
    T.set(dx, dy, dz).normalize()
    W.copy(Z).addScaledVector(T, -Z.dot(T))
    if (W.lengthSq() < 0.05) W.set(1, 0, 0).addScaledVector(T, -T.x)
    W.normalize()
    B.crossVectors(T, W)
  }

  const zs = new Float32Array(RINGS), rs = new Float32Array(RINGS)

  function build(src: Source, pouring: boolean) {
    ring = 0
    cursor = 0
    newN = 0
    const note = (px: number, py: number, pz: number) => { if (newN < nextY.length) { nextX[newN] = px; nextY[newN] = py; nextZ[newN] = pz; newN++ } }
    if (pouring) {
      // the tongue: tea slides from the pool to the lip, wide and shallow, before it is a rope
      const r = rad[m(head - 1)] || 0.004
      frame(src.out.x, src.out.y * 0.4, src.out.z)
      note(src.at.x, src.at.y, src.at.z)
      put(src.at.x - src.out.x * 0.03, src.at.y - 0.003, src.at.z - src.out.z * 0.03, r * 0.8, 0, 1.75, 0, src.froth, 0)
      put(src.at.x - src.out.x * 0.014, src.at.y + r * 0.12, src.at.z - src.out.z * 0.014, r * 0.98, 0, 1.6, 0, src.froth, 0)
      frame(src.out.x, src.out.y - 0.25, src.out.z)
      put(src.at.x - src.out.x * 0.004, src.at.y + r * 0.3, src.at.z - src.out.z * 0.004, r, 0, 1.45, 0, src.froth, 0)
    }
    for (let n = head - 1; n >= tail; n--) {
      const a = m(n)
      if (joined[a] === 2) continue
      const top = n + 1 < head
      const b = m(n + 1)
      let tx = top ? x[b] : src.at.x, ty = top ? y[b] : src.at.y, tz = top ? z[b] : src.at.z
      let bx = x[a], by = y[a], bz = z[a]
      if (done[a]) {
        const stop = floorY[a] - 0.006
        if (ty <= stop) continue
        if (by < stop) { const k = (ty - stop) / (ty - by); bx = lerp(tx, bx, k); bz = lerp(tz, bz, k); by = stop }
      }
      const dx = bx - tx, dy = by - ty, dz = bz - tz
      const long = Math.hypot(dx, dy, dz)
      if (long < 1e-5) continue
      note(tx, ty, tz)
      frame(dx, dy, dz)
      const below = n > tail && joined[a] ? m(n - 1) : a
      const above = top && joined[b] !== 2 ? b : a
      const rTop = above === a && top ? 0 : (rad[a] + rad[above]) * 0.5
      const rBot = below === a ? 0 : (rad[a] + rad[below]) * 0.5
      const cutTop = rTop === 0, cutBot = rBot === 0
      const A = Math.min(1, seen(a))
      const aTop = Math.min(1, (seen(a) + seen(above)) * 0.5), aBot = Math.min(1, (seen(a) + seen(below)) * 0.5)
      const k = smooth(amp[a], 0.3, 1.2)
      const R = Math.min(Math.cbrt((3 * vol[a]) / (4 * Math.PI)), long * 0.62)
      // wobbling drops: just let go, they still ring
      const ringing = snapped[a] ? 1 + 0.22 * Math.sin(age[a] * 55 + seed[a] * 9) * Math.exp(-Math.max(0, amp[a] - 1) * 4) : 1.12
      const half = Math.min(R * ringing, long * 0.5), wideR = R / Math.sqrt(ringing)
      for (let i = 0; i < RINGS; i++) {
        const even = i / (RINGS - 1)
        const cap = i === 0 ? 0 : i === RINGS - 1 ? 1 : 0.5 - (half / long) * Math.cos(((i - 1) / (RINGS - 3)) * Math.PI)
        const p = lerp(even, cap, k)
        zs[i] = p
        const q = (p - 0.5) * 2
        const base = p < 0.5 ? lerp(cutTop ? rad[a] : rTop, rad[a], p * 2) : lerp(rad[a], cutBot ? rad[a] : rBot, p * 2 - 1)
        const local = p < 0.5 ? lerp(aTop, A, p * 2) : lerp(A, aBot, p * 2 - 1)
        const ripple = base * Math.sqrt(Math.max(0, 1 + local * Math.cos(q * Math.PI) * 0.98))
        const h = ((p - 0.5) * long) / half
        const bead = wideR * Math.sqrt(Math.max(0, 1 - h * h))
        const neck = base * Math.max(0, 1 - local * 1.02) * (0.5 + 0.5 * q * q)
        let r = lerp(ripple, Math.max(bead, neck), k)
        if (cutTop) r *= Math.sqrt(clamp(p * 3.2))
        if (cutBot) r *= Math.sqrt(clamp((1 - p) * 3.2))
        rs[i] = r
      }
      const oa = top ? age[b] : 0, ob = age[a]
      for (let i = 0; i < RINGS; i++) {
        const p = zs[i]
        const u = Math.max(0, i - 1), v = Math.min(RINGS - 1, i + 1)
        const slope = clamp((rs[v] - rs[u]) / Math.max(1e-5, (zs[v] - zs[u]) * long), -6, 6)
        const t = lerp(oa, ob, p)
        // an oval jet turns itself inside out as it falls: the wide side becomes the narrow one and back
        const r0 = Math.max(rad[a], 0.002)
        const w = Math.sqrt((6 * SIGMA) / (r0 * r0 * r0))
        const oval = (1.15 * Math.exp(-t * 9) * Math.cos(Math.min(w, 62) * t) + 0.1 * Math.sin(t * 40 + seed[a] * 2)) * (1 - k)
        put(tx + dx * p, ty + dy * p, tz + dz * p, rs[i], slope, oval, t * 2.6, froth[a], t)
      }
      if (n === tail || (n > tail && joined[m(n - 1)] === 2)) note(bx, by, bz)
    }
    lastX.set(nextX); lastY.set(nextY); lastZ.set(nextZ); lastN = newN
    // an empty rope still draws one triangle of no size: a mesh that is never drawn is a mesh that stutters when it is
    if (ring < 2) { position.fill(0, 0, SIDES * 6); before.fill(0, 0, SIDES * 6) }
    geometry.setDrawRange(0, ring < 2 ? 3 : (ring - 1) * SIDES * 6)
    const used = Math.max(2, ring) * SIDES
    for (const [at, size] of [[pAttr, 3], [nAttr, 3], [bAttr, 3], [iAttr, 4]] as const) { at.clearUpdateRanges(); at.addUpdateRange(0, used * size); at.needsUpdate = true }
  }

  const spot = { x: 0, z: 0, ok: false }
  return {
    mesh, step, report,
    /** Where the tea now falling will cross this height, seen `ahead` seconds before it does: what a catching eye follows. */
    landing(height: number, ahead: number) {
      spot.ok = false
      let best = 1e9
      for (let n = tail; n < head; n++) {
        const e = m(n)
        if (done[e] || joined[e] === 2 || y[e] < height) continue
        const dy = y[e] - height
        const t = (vy[e] + Math.sqrt(vy[e] * vy[e] + 2 * G * dy)) / G
        const off = Math.abs(t - ahead)
        if (off < best) { best = off; spot.x = x[e] + vx[e] * t; spot.z = z[e] + vz[e] * t; spot.ok = true }
      }
      return spot
    },
    /** Nothing in the air, and whatever is poured next starts where it is poured, not where the last of it was. */
    clear() { tail = head; open = false; primed = false } }
}
export type Jet = ReturnType<typeof jet>
