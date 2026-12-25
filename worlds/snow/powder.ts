// Everything snow does in the air: what a boot throws, what a bough drops, your own breath, and the last few flakes.
import * as THREE from 'three/webgpu'
import { drift, random } from '@core/feel'
import type { Stage } from '@core/stage'
import { Fn, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, floor, fract, length, mix, normalize, positionGeometry, positionPrevious, positionWorld, pow, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4, looks } from './tsl.ts'
import { surface } from './land.ts'
import type { Light } from './light.ts'

const MAX = 1500
const quad = () => new THREE.PlaneGeometry(1, 1)

export type Powder = ReturnType<typeof powder>

export function powder(st: Stage, li: Light) {
  const rnd = random('powder')
  const g = new THREE.InstancedBufferGeometry().copy(quad() as any)
  const place = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  place.setUsage(THREE.DynamicDrawUsage); look.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('place', place); g.setAttribute('look', look)
  g.instanceCount = 0
  const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453))
  const noise = (p: any) => { const i = floor(p), f = fract(p), s = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(hash(i), hash(i.add(vec2(1, 0))), s.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x), s.y) }
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const camRight = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), camUp = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y)
  const L = varying(attribute('look', 'vec4')) // alpha, softness, seed, how much it catches the sun
  m.positionNode = Fn(() => {
    const p = attribute('place', 'vec4'), a = attribute('look', 'vec4').z.mul(6.283), q = positionGeometry.xy
    const r = vec2(q.x.mul(a.cos()).sub(q.y.mul(a.sin())), q.x.mul(a.sin()).add(q.y.mul(a.cos()))).mul(p.w)
    return p.xyz.add(camRight.mul(r.x)).add(camUp.mul(r.y))
  })()
  const sunAt = varying(li.sunlitFast(attribute('place', 'vec4').xyz))
  m.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2), P = positionWorld
    const V = normalize(P.sub(cameraPosition))
    // Torn, not round: two sizes of noise eat into it from the edge.
    const at = uv().add(L.z.mul(47)), rag = noise(at.mul(3.1)).mul(0.62).add(noise(at.mul(8.3)).mul(0.38))
    const puff = exp(d.mul(d).mul(-2.6)).sub(0.075).max(0).mul(smoothstep(d.mul(0.42).add(0.1), d.mul(0.3).add(0.72), rag)).mul(1.5)
    const alpha = puff.mul(L.x)
    const forward = pow(dot(V, li.u.sun).max(0), 5).mul(2.2).add(0.35)
    const c = li.skyLight(vec3(0, 0.6, 0)).mul(0.95).add(li.u.sunColor.mul(sunAt).mul(L.w.min(1.6)).mul(forward).mul(0.5)).toVar()
    const toLamp = li.u.lamp.sub(P)
    // Dust thrown up on purpose has to be seen in the shade too, where snow in the air is hardly lighter than snow.
    c.mulAssign(L.w.sub(1).max(0).mul(0.45).add(1))
    return vec4(c.add(li.u.lampColor.mul(0.5).div(dot(toLamp, toLamp).add(0.6))), alpha)
  })()
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  st.scene.add(mesh)

  // Crumbs are solid and say how they move. As thin air, anything this small and quick is smoothed away by the picture's
  // own memory; and flat, it would vanish against the snow it came from, so each is a lump with a top and a bottom.
  const cg = new THREE.InstancedBufferGeometry().copy(quad() as any)
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), was = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  spot.setUsage(THREE.DynamicDrawUsage); was.setUsage(THREE.DynamicDrawUsage)
  cg.setAttribute('spot', spot); cg.setAttribute('was', was)
  cg.instanceCount = 0
  const cm = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5 })
  const born = attribute('was', 'vec4').w
  cm.positionNode = Fn(() => {
    const p = attribute('spot', 'vec4'), a = born.mul(6.283), q = positionGeometry.xy
    const r = vec2(q.x.mul(a.cos()).sub(q.y.mul(a.sin())), q.x.mul(a.sin()).add(q.y.mul(a.cos()))).mul(p.w), off = camRight.mul(r.x).add(camUp.mul(r.y)).toVar()
    positionPrevious.assign(attribute('was', 'vec4').xyz.add(off))
    return p.xyz.add(off)
  })()
  const seedOf = varying(born), litAt = varying(li.sunlitFast(attribute('spot', 'vec4').xyz))
  cm.opacityNode = smoothstep(0.95, 0.6, length(uv().sub(0.5)).mul(2).add(noise(uv().mul(3.5).add(seedOf.mul(31))).mul(0.42)))
  cm.colorNode = looks(() => {
    const q = uv().sub(0.5).mul(2), a = seedOf.mul(6.283), x = q.x.mul(a.cos()).sub(q.y.mul(a.sin())), y = q.x.mul(a.sin()).add(q.y.mul(a.cos()))
    const n = normalize(camRight.mul(x).add(camUp.mul(y)).add(normalize(cameraPosition.sub(positionWorld)).mul(float(1).sub(dot(q, q)).max(0.02).sqrt())))
    const toLamp = li.u.lamp.sub(positionWorld)
    return vec4(li.skyLight(n).add(li.skyLight(vec3(0, 1, 0)).mul(0.22)).add(li.u.sunColor.mul(litAt).mul(dot(n, li.u.sun).mul(0.75).add(0.25).max(0))).add(li.u.lampColor.mul(0.5).div(dot(toLamp, toLamp).add(0.6))).mul(mix(1.3, 0.62, dot(q, q).min(1))), 1)
  })
  const crumbs = new THREE.Mesh(cg, cm)
  crumbs.frustumCulled = false
  st.scene.add(crumbs)

  // x y z vx vy vz age life size grow drag gravity alpha soft seed sun
  const S = 16, d = new Float32Array(MAX * S)
  let n = 0
  function spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, drag: number, gravity: number, alpha: number, soft: number, sun = 1) {
    if (n >= MAX) return
    const o = n++ * S
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = size; d[o + 9] = grow; d[o + 10] = drag; d[o + 11] = gravity
    d[o + 12] = alpha; d[o + 13] = soft; d[o + 14] = rnd(); d[o + 15] = sun
  }

  // ---------- the last flakes of the night, turning over as they come down

  const FLAKES = 1100, BOX = 15
  const fg = new THREE.InstancedBufferGeometry().copy(quad() as any)
  const seeds = new Float32Array(FLAKES * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd()
  fg.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  fg.instanceCount = FLAKES
  const fall = uniform(0), amount = uniform(0.5), big = uniform(1), wide = uniform(1)
  const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const seed = attribute('seed', 'vec4')
  const fpos = Fn(() => {
    const t = fall
    const home = seed.xyz.mul(BOX)
    const p = home.add(vec3(t.mul(0.11).add(sin(t.mul(0.5).add(seed.w.mul(40))).mul(0.25)), t.mul(seed.w.mul(0.22).add(0.2)).negate(), t.mul(0.05).add(sin(t.mul(0.4).add(seed.x.mul(50))).mul(0.25))))
    const rel = fract(p.sub(cameraPosition).div(BOX).add(0.5)).sub(0.5).mul(wide.mul(BOX))
    return cameraPosition.add(rel)
  })()
  fm.positionNode = Fn(() => {
    const near = length(fpos.sub(cameraPosition))
    const s = seed.w.mul(0.0035).add(0.0022).mul(smoothstep(0.35, 0.9, near)).mul(fract(seed.y.mul(37.3)).lessThan(amount).select(1, 0)).max(near.mul(0.0007).mul(fract(seed.y.mul(37.3)).lessThan(amount).select(1, 0)))
    return fpos.add(camRight.mul(positionGeometry.x.mul(s).mul(big))).add(camUp.mul(positionGeometry.y.mul(s).mul(big)))
  })()
  const fSun = varying(li.sunlitFast(fpos)), fSeed = varying(seed), fDist = varying(length(fpos.sub(cameraPosition)))
  fm.colorNode = Fn(() => {
    const dd = length(uv().sub(0.5)).mul(2), V = normalize(positionWorld.sub(cameraPosition))
    const turn = sin(st.uTime.mul(fSeed.x.mul(5).add(2)).add(fSeed.z.mul(60)))
    const flash = pow(turn.abs(), 14).mul(4).add(0.5)
    const c = li.skyLight(vec3(0, 1, 0)).mul(1.1).add(li.u.sunColor.mul(fSun).mul(flash).mul(pow(dot(V, li.u.sun).max(0), 3).mul(1.6).add(0.3)))
    return vec4(c, smoothstep(1, 0.35, dd).mul(0.62).mul(smoothstep(wide.mul(BOX * 0.5), wide.mul(BOX * 0.36), fDist)))
  })()
  const flakes = new THREE.Mesh(fg, fm)
  flakes.frustumCulled = false
  flakes.renderOrder = 4
  st.scene.add(flakes)

  const send = (k: number, ...list: THREE.InstancedBufferAttribute[]) => { for (const a of list) { a.clearUpdateRanges(); a.addUpdateRange(0, k * 4); a.needsUpdate = true } }

  return {
    spawn, amount,
    /** On your back you see each flake come all the way down. */
    lying(k: number) { big.value = 1 + 0.9 * k; wide.value = 1 - 0.5 * k; amount.value = 0.5 + 0.5 * k },
    get count() { return n },
    /** A boot going in: a low skirt of powder forced out sideways, a few crumbs. */
    stomp(x: number, y: number, z: number, yaw: number, force: number, vx: number, vz: number) {
      const k = Math.round(9 + force * 22)
      for (let i = 0; i < k; i++) {
        const a = rnd() * 6.283, along = Math.cos(a) * 0.16, side = Math.sin(a) * 0.065
        const px = x - Math.sin(yaw) * along + Math.cos(yaw) * side, pz = z - Math.cos(yaw) * along - Math.sin(yaw) * side
        const out = (0.14 + rnd() * 0.5) * force, ox = (px - x) * 5, oz = (pz - z) * 5
        spawn(px, y + 0.004, pz, ox * out + vx * 0.3, (0.25 + rnd() * 0.65) * force, oz * out + vz * 0.3, 0.35 + rnd() * 0.35, 0.0022 + rnd() * rnd() * 0.009, 0, 0.8, 9.8, 0.95, 0)
      }
      for (let i = 0; i < 5; i++) {
        const a = rnd() * 6.283
        spawn(x + Math.cos(a) * 0.1, y + 0.01, z + Math.sin(a) * 0.12, Math.cos(a) * 0.32 * force + vx * 0.15, 0.1 + rnd() * 0.16, Math.sin(a) * 0.32 * force + vz * 0.15, 0.7 + rnd() * 0.8, 0.05, 0.2, 3.2, 0.12, 0.15 * force, 1)
      }
    },
    /** Somebody in a hurry: each boot throws a wave ahead of it. */
    plough(x: number, y: number, z: number, yaw: number, k: number) {
      const sx = -Math.sin(yaw), sz = -Math.cos(yaw)
      for (let i = 0; i < 54 * k; i++) {
        const side = (rnd() - 0.5) * 1.5, go = 0.9 + 2.1 * rnd()
        spawn(x + sx * 0.1 - sz * side * 0.1, y + 0.005, z + sz * 0.1 + sx * side * 0.1, sx * go - sz * side * 0.8, 0.6 + 2.2 * rnd() * rnd(), sz * go + sx * side * 0.8, 0.5 + rnd() * 0.4, 0.004 + rnd() * rnd() * 0.024, 0, 0.7, 9.8, 0.95, 0)
      }
      for (let i = 0; i < 26 * k; i++) { const side = (rnd() - 0.5) * 2.4; spawn(x + sx * 0.12, y + 0.03, z + sz * 0.12, sx * (0.9 + 1.6 * rnd()) - sz * side, 0.4 + rnd() * 1.1, sz * (0.9 + 1.6 * rnd()) + sx * side, 0.4 + rnd() * 0.8, 0.07 + rnd() * 0.1, 0.45, 2.4, 0.9, 0.34, 1, 1.9) }
    },
    /** Snow running off a toe as it lifts. */
    shed(x: number, y: number, z: number, vx: number, vz: number, k: number) {
      for (let i = 0; i < k; i++) spawn(x + (rnd() - 0.5) * 0.1, y + rnd() * 0.02, z + (rnd() - 0.5) * 0.1, vx * (0.4 + rnd() * 0.7), 0.1 + rnd() * 0.5, vz * (0.4 + rnd() * 0.7), 0.4 + rnd() * 0.3, 0.002 + rnd() * rnd() * 0.008, 0, 0.6, 9.8, 0.95, 0)
    },
    puff(x: number, y: number, z: number, spread: number, k: number, up = 0.2, alpha = 0.2) {
      for (let i = 0; i < k; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * spread; spawn(x + Math.cos(a) * r, y + rnd() * 0.05, z + Math.sin(a) * r, Math.cos(a) * 0.5 * (0.3 + rnd()), up * (0.4 + rnd()), Math.sin(a) * 0.5 * (0.3 + rnd()), 0.9 + rnd() * 1.4, 0.08 + rnd() * 0.12, 0.3, 2.6, 0.16, alpha, 1) }
    },
    /** The end of a snowball. It goes on the way it was going, as crumbs in a fan, and leaves its dust behind. */
    burst(p: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3, size: number) {
      const into = -Math.min(0, v.dot(n)), s = Math.min(1.3, v.length() / 11) * (0.6 + 0.4 * size)
      const sx = v.x + n.x * into, sy = v.y + n.y * into, sz = v.z + n.z * into // what is left along the surface
      const x = p.x + n.x * 0.02, y = p.y + n.y * 0.02, z = p.z + n.z * 0.02
      for (let i = 0; i < 90; i++) {
        const a = rnd() * 6.283, c = rnd() * 2 - 1, q = Math.sqrt(1 - c * c), w = (0.3 + 1.5 * rnd() * rnd()) * s, k = 0.06 + 0.42 * rnd() * rnd(), up = (0.5 + 3.6 * rnd() * rnd()) * s
        spawn(x, y, z, sx * k + n.x * up + Math.cos(a) * q * w, sy * k + n.y * up + c * w * 0.7, sz * k + n.z * up + Math.sin(a) * q * w, 0.6 + rnd() * 0.6, 0.005 + rnd() * rnd() * 0.026, 0, 0.7, 9.8, 0.96, 0, 2)
      }
      for (let i = 0; i < 26; i++) {
        const a = rnd() * 6.283, w = 2.2 * rnd() * s, k = 0.05 + 0.4 * rnd(), up = (0.4 + 3.4 * rnd() * rnd()) * s
        spawn(x, y, z, sx * k + n.x * up + Math.cos(a) * w, sy * k + n.y * up, sz * k + n.z * up + Math.sin(a) * w, 0.6 + rnd() * 1.4, 0.12 + rnd() * 0.16, 0.6, 3.2, 0.5, 0.5, 1, 2.4)
      }
      for (let i = 0; i < 2; i++) spawn(x, y + 0.03, z, sx * 0.05, 0.5 * s, sz * 0.05, 0.3, 0.2, 2.2, 3, 0, 0.7, 1, 2.4)
      // It does not go up as a ball but in tongues, and each of those is fastest at its tip.
      for (let j = 0; j < 7; j++) {
        const a = rnd() * 6.283, w = (0.4 + 1.5 * rnd()) * s, up = (1 + 3.2 * rnd()) * s, k = 0.1 + 0.25 * rnd()
        for (let i = 1; i <= 5; i++) { const g = i / 5; spawn(x, y, z, (sx * k + n.x * up + Math.cos(a) * w) * g, (sy * k + n.y * up) * g, (sz * k + n.z * up + Math.sin(a) * w) * g, 0.4 + rnd() * 0.45, 0.13 - 0.06 * g, 0.5, 1.9, 5, 0.7, 1, 2.4) }
      }
    },
    /** thick: your own is right before your eyes and may be thin; one seen from ten metres may not. */
    breath(p: THREE.Vector3, dir: THREE.Vector3, force: number, thick = 1, sun = 0.3 + 0.15 * thick) {
      const s = 0.55 + rnd() * 0.3
      spawn(p.x + (rnd() - 0.5) * 0.01, p.y, p.z + (rnd() - 0.5) * 0.01, dir.x * s * force, dir.y * s * force + 0.03, dir.z * s * force, 1.6 + rnd() * 1.2, 0.03, 0.24, 2.2, -0.045, 0.042 * force * thick, 1, sun)
    },
    /** A bough empties itself. */
    unload(x: number, y: number, z: number, size: number) {
      for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, r = rnd() * size; spawn(x + Math.cos(a) * r, y - rnd() * 0.5, z + Math.sin(a) * r, (rnd() - 0.5) * 0.4, -rnd() * 1.6, (rnd() - 0.5) * 0.4, 1.4 + rnd(), 0.015 + rnd() * rnd() * 0.085, 0, 0.35, 7.5, 0.9, 0) }
      for (let i = 0; i < 40; i++) { const a = rnd() * 6.283, r = rnd() * size; spawn(x + Math.cos(a) * r, y - rnd() * 1.6, z + Math.sin(a) * r, (rnd() - 0.4) * 0.3, -0.3 - rnd() * 0.9, (rnd() - 0.5) * 0.3, 3 + rnd() * 4, 0.3, 0.22, 0.8, 0.5, 0.2, 1) }
    },
    update(dt: number, t: number) {
      fall.value += dt
      const wx = 0.06 + 0.05 * drift(t * 0.2, 3), wz = 0.03 * drift(t * 0.17, 5)
      const A = place.array as Float32Array, B = look.array as Float32Array, C = spot.array as Float32Array, D = was.array as Float32Array
      let soft = 0, hard = 0
      for (let i = 0; i < n;) {
        const o = i * S
        d[o + 6] += dt
        if (d[o + 6] >= d[o + 7]) { n--; if (i !== n) d.copyWithin(o, n * S, (n + 1) * S); continue }
        const k = Math.exp(-d[o + 10] * dt), ox = d[o], oy = d[o + 1], oz = d[o + 2]
        d[o + 3] = wx + (d[o + 3] - wx) * k; d[o + 5] = wz + (d[o + 5] - wz) * k; d[o + 4] = d[o + 4] * k - d[o + 11] * dt
        d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt
        d[o + 8] += d[o + 9] * dt
        if (d[o + 13] < 0.5 && d[o + 4] < 0) { const s = surface(d[o], d[o + 2]); if (d[o + 1] < s) { n--; if (i !== n) d.copyWithin(o, n * S, (n + 1) * S); continue } }
        i++
        if (d[o + 13] < 0.5) {
          const q = hard++ * 4, end = Math.min(1, (d[o + 7] - d[o + 6]) * 8)
          C[q] = d[o]; C[q + 1] = d[o + 1]; C[q + 2] = d[o + 2]; C[q + 3] = d[o + 8] * end; D[q] = ox; D[q + 1] = oy; D[q + 2] = oz; D[q + 3] = d[o + 14]
          continue
        }
        const age = d[o + 6] / d[o + 7], q = soft++ * 4
        A[q] = d[o]; A[q + 1] = d[o + 1]; A[q + 2] = d[o + 2]; A[q + 3] = d[o + 8]
        B[q] = d[o + 12] * (d[o + 13] > 0.5 ? Math.min(1, age * 7) * (1 - age) ** 1.4 : 1); B[q + 1] = d[o + 13]; B[q + 2] = d[o + 14]; B[q + 3] = d[o + 15]
      }
      g.instanceCount = soft; cg.instanceCount = hard
      mesh.visible = soft > 0; crumbs.visible = hard > 0
      if (soft) send(soft, place, look)
      if (hard) send(hard, spot, was)
    },
  }
}
