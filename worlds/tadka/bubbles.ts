// Bubbles, spat droplets and the spots they leave. Bubbles are born in food.ts where water meets oil; here they only
// rise, ride the oil, push each other and burst.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, dot, float, Fn, instanceIndex, mix, normalize, normalWorld, positionLocal, positionWorld, reflect, varying, vec3, vec4 } from 'three/tsl'
import { clamp, random } from '@core/feel'
import { births, events } from './food'
import { COUNTER, pan, R, STOVE, SUN, WALL_Z } from './dims'
import { send } from './geo'
import { oil, poke, sampleOil, type OilSample } from './oil'
import { fresnel, roomAlong, smoothstep, sunThrough, u } from './optics'

const MAX = 760
const rnd = random('bubbles')
const x = new Float32Array(MAX), z = new Float32Array(MAX), rr = new Float32Array(MAX), age = new Float32Array(MAX), life = new Float32Array(MAX), vx = new Float32Array(MAX), vz = new Float32Array(MAX)
let head = 0

const DROPS = 140
const dp = new Float32Array(DROPS * 3), dv = new Float32Array(DROPS * 3), ds = new Float32Array(DROPS), dl = new Float32Array(DROPS)
let dHead = 0
const SPOTS = 260
let sHead = 0

export const live = { bubbles: 0, bursts: 0, burstSize: 0, x: 0, z: 0, landed: 0, landX: 0, landZ: 0, sting: 0 }
const s: OilSample = { level: 0, depth: 0, u: 0, v: 0, t: 0 }
const v = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0)

export function spit(px: number, py: number, pz: number, n: number, power: number, size = 0.0006) {
  for (let i = 0; i < n; i++) {
    const k = dHead * 3
    const a = rnd() * 6.283, out = power * (0.15 + rnd() * 0.5), up = power * (0.55 + rnd() * 0.75)
    dp[k] = px; dp[k + 1] = py + 0.001; dp[k + 2] = pz
    dv[k] = Math.cos(a) * out; dv[k + 1] = up; dv[k + 2] = Math.sin(a) * out
    ds[dHead] = size * Math.exp(rnd.normal() * 0.42); dl[dHead] = 1
    dHead = (dHead + 1) % DROPS
  }
}

export function bubbles() {
  const group = new THREE.Group()
  const dome = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.52)
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const look = Fn(() => {
    const n = normalize(normalWorld), e = normalize(positionWorld.sub(cameraPosition))
    const c = dot(n, e).negate().clamp(0, 1)
    const f = fresnel(c, float(0.04))
    const out = reflect(e, n)
    const lit = sunThrough(positionWorld).mul(u.sun)
    const h = dot(out, vec3(SUN.x, SUN.y, SUN.z))
    const spark = smoothstep(0.975, 0.997, h).mul(9)
    // Light entering the back of a bubble leaves on the far side as a small bright crescent.
    const back = dot(n, vec3(SUN.x, 0, SUN.z).normalize()).negate()
    const crescent = smoothstep(0.25, 0.85, back).mul(smoothstep(0.75, 0.2, c)).mul(0.55)
    const col = roomAlong(positionWorld, out, float(0.02)).mul(f.mul(2.6)).add(u.sunColor.mul(spark.mul(0.6).add(crescent.mul(1.5))).mul(lit)).add(vec3(0.09, 0.055, 0.016).mul(lit.mul(1.6).add(0.4)))
    // Edge-on you look through a lot of film: a dark line with a bright one inside it.
    const rim = smoothstep(0.62, 0.3, c), line = smoothstep(0.3, 0.06, c)
    return vec4(mix(col, vec3(0.03, 0.017, 0.006), line.mul(0.55)), f.mul(0.8).add(rim.mul(0.36)).add(line.mul(0.3)).add(crescent.mul(lit).mul(0.7)).add(spark.mul(lit).mul(0.5)).add(0.07).clamp(0, 0.95))
  })()
  mat.colorNode = look.rgb
  mat.opacityNode = look.a
  const mesh = new THREE.InstancedMesh(dome, mat, MAX)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.renderOrder = 3

  const wetMat = new THREE.MeshPhysicalNodeMaterial({ color: '#8a5a14', roughness: 0.08, metalness: 0 })
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), wetMat, DROPS)
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  drops.frustumCulled = false
  drops.castShadow = true

  const spotGeo = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  const spotMat = new THREE.MeshPhysicalNodeMaterial({ color: '#2a1a07', roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 })
  const spots = new THREE.InstancedMesh(spotGeo, spotMat, SPOTS)
  spots.frustumCulled = false
  spots.receiveShadow = true
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < SPOTS; i++) spots.setMatrixAt(i, zero)
  for (let i = 0; i < DROPS; i++) drops.setMatrixAt(i, zero)
  for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, zero)
  spots.count = 1
  group.add(mesh, drops, spots)

  function mark(px: number, py: number, pz: number, size: number) {
    const k = 1.6 + rnd() * 1.4
    one.set(size * k, size * 0.34, size * k * (0.75 + rnd() * 0.5))
    spots.setMatrixAt(sHead, m4.compose(v.set(px, py, pz), q.setFromAxisAngle(UP, rnd() * 6), one))
    spots.count = Math.max(spots.count, sHead + 1)
    sHead = (sHead + 1) % SPOTS
    spots.instanceMatrix.needsUpdate = true
  }

  return {
    group,
    update(dt: number) {
      live.bursts = live.burstSize = live.x = live.z = live.landed = live.landX = live.landZ = live.sting = 0
      let free = 0
      for (const b of births) {
        while (free < MAX && life[free] > 0) free++
        const i = free < MAX ? free : (head = (head + 1) % MAX)
        x[i] = b.x; z[i] = b.z; rr[i] = Math.min(0.0034, b.r); age[i] = -rnd() * 0.016
        life[i] = (0.05 + rnd() * 0.16) * (1 + b.r * 420) * (b.kind === 'patta' ? 1.15 : 1)
        const a = rnd() * 6.283, w = 0.012 + rnd() * 0.03
        vx[i] = Math.cos(a) * w; vz[i] = Math.sin(a) * w
      }
      for (const e of events) {
        if (e.what === 'pop') spit(e.x, e.y, e.z, 1 + Math.floor(e.power * 3), 0.45 + e.power * 0.7, 0.00042)
        if (e.what === 'spit') spit(e.x, e.y, e.z, 1 + Math.floor(e.power * 5), 0.5 + e.power * 1.25, 0.00045 + e.power * 0.0002)
        if (e.what === 'drop' && oil.t > 60 && e.power > 0.5) spit(e.x, e.y, e.z, 1, 0.35, 0.0004)
      }
      live.bubbles = 0
      let last = -1, touched = -1
      // All of them turn with the pan, so its rotation is worked out once.
      const T = m4.makeRotationFromQuaternion(pan.q).elements, M = mesh.instanceMatrix.array
      for (let i = 0; i < MAX; i++) {
        if (life[i] <= 0) continue
        touched = i
        age[i] += dt
        const k = age[i] / life[i]
        if (k >= 1) {
          life[i] = 0
          mesh.setMatrixAt(i, zero)
          live.bursts++; live.burstSize += rr[i]; live.x += x[i]; live.z += z[i]
          if (rr[i] > 0.0009) poke(x[i], z[i], -rr[i] * 0.07, 0.0036)
          continue
        }
        sampleOil(x[i], z[i], s)
        if (s.depth < 0.0002) { life[i] = 0; mesh.setMatrixAt(i, zero); continue }
        live.bubbles++; last = i
        vx[i] += (s.u - vx[i]) * Math.min(1, dt * 9); vz[i] += (s.v - vz[i]) * Math.min(1, dt * 9)
        x[i] += vx[i] * dt; z[i] += vz[i] * dt
        const grow = clamp(k * 5) * (0.7 + 0.45 * k)
        const r = rr[i] * grow
        const px = x[i], py = s.level - r * 0.22, pz = z[i], o = i * 16, flat = r * 0.82
        M[o] = T[0] * r; M[o + 1] = T[1] * r; M[o + 2] = T[2] * r; M[o + 3] = 0
        M[o + 4] = T[4] * flat; M[o + 5] = T[5] * flat; M[o + 6] = T[6] * flat; M[o + 7] = 0
        M[o + 8] = T[8] * r; M[o + 9] = T[9] * r; M[o + 10] = T[10] * r; M[o + 11] = 0
        M[o + 12] = T[0] * px + T[4] * py + T[8] * pz + pan.pos.x
        M[o + 13] = T[1] * px + T[5] * py + T[9] * pz + pan.pos.y
        M[o + 14] = T[2] * px + T[6] * py + T[10] * pz + pan.pos.z; M[o + 15] = 1
      }
      mesh.count = Math.max(1, last + 1)
      if (touched >= 0) send(mesh.instanceMatrix, (touched + 1) * 16)

      let far = -1
      for (let i = 0; i < DROPS; i++) {
        if (dl[i] <= 0) continue
        far = i
        const k = i * 3
        dv[k + 1] -= 9.81 * dt
        dp[k] += dv[k] * dt; dp[k + 1] += dv[k + 1] * dt; dp[k + 2] += dv[k + 2] * dt
        v.set(dp[k] - pan.pos.x, dp[k + 1] - pan.pos.y, dp[k + 2] - pan.pos.z).applyQuaternion(pan.inv)
        const r = Math.hypot(v.x, v.z)
        let gone = false
        if (r < R && v.y < 0.056) {
          sampleOil(v.x, v.z, s)
          if (s.depth > 0 && v.y < s.level) { poke(v.x, v.z, -ds[i] * 0.9, 0.0032); gone = true } else if (s.depth <= 0 && v.y < s.level - s.depth) gone = true
        } else {
          const on = dp[k] > STOVE.x0 && dp[k] < STOVE.x1 && dp[k + 2] > STOVE.z0 && dp[k + 2] < STOVE.z1
          const floor = on ? 0.0004 : COUNTER + 0.0002
          if (dp[k + 1] < floor && dv[k + 1] < 0) {
            gone = true
            if (dp[k + 2] < 0.4 && !(on && r < 0.108)) mark(dp[k], floor, dp[k + 2], ds[i])
            live.landed++; live.landX += dp[k]; live.landZ += dp[k + 2]
          }
          if (dp[k + 2] < WALL_Z + 0.004) gone = true
        }
        if (gone) { dl[i] = 0; drops.setMatrixAt(i, zero); continue }
        const w = Math.hypot(dv[k], dv[k + 1], dv[k + 2])
        q.setFromUnitVectors(UP, v.set(dv[k] / w, dv[k + 1] / w, dv[k + 2] / w))
        const long = 1 + Math.min(2.4, w * 1.5)
        one.set(ds[i] / Math.sqrt(long), ds[i] * long, ds[i] / Math.sqrt(long))
        drops.setMatrixAt(i, m4.compose(v.set(dp[k], dp[k + 1], dp[k + 2]), q, one))
      }
      if (far >= 0) { drops.count = far + 1; send(drops.instanceMatrix, (far + 1) * 16) } else drops.count = 1
    },
    /** Droplets near a point, moving: what a hand would feel. */
    near(at: THREE.Vector3, reach: number) {
      let n = 0
      for (let i = 0; i < DROPS; i++) if (dl[i] > 0 && Math.hypot(dp[i * 3] - at.x, dp[i * 3 + 1] - at.y, dp[i * 3 + 2] - at.z) < reach) n++
      return n
    },
  }
}
void [attribute, instanceIndex, mix, positionLocal, varying]
