import * as THREE from 'three/webgpu'
import { clamp } from '@core/feel'
import type { Hand } from '@core/hand'
import type { Film } from './film'
import { U } from './mood'
import { P } from './place'
import { ahead, behindStreet, clipOf } from './rain'
import { attribute, cameraPosition, cameraViewMatrix, cross, dot, float, Fn, max, mix, mrt, normalize, positionGeometry, smoothstep, varying, vec2, vec3, vec4 } from './tsl'

const STILL = 84, RUN = 26, TRAIL = 60, MAX = STILL + RUN + TRAIL
const ROWS = 30, AROUND = 26
/** Metres along the forearm, from the heel of the hand to where the sleeve starts. */
const FROM = 0.004, TO = 0.162
const DOWN = new THREE.Vector3(0, -1, 0)

/**
 * What stays on the skin. Small drops sit where they landed; a big one lets go, runs downhill over the arm, swallows
 * what is in its way and leaves a string of small ones behind it, and drips from the lowest place it can find.
 */
export function trickle(h: Hand, film: Film, drip: (x: number, y: number, z: number, r: number) => void) {
  const mesh = h.mesh, rest = mesh.geometry.attributes.position as THREE.BufferAttribute, idx = mesh.geometry.index!
  const skinPart = mesh.geometry.groups[0] ?? { start: 0, count: idx.count }

  // --- places to sit: triangles, picked evenly by area
  const seats = new Uint32Array(STILL)
  {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = skinPart.count / 3, sum = new Float32Array(n)
    let all = 0
    for (let i = 0; i < n; i++) {
      const o = skinPart.start + i * 3
      a.fromBufferAttribute(rest, idx.getX(o)); b.fromBufferAttribute(rest, idx.getX(o + 1)); c.fromBufferAttribute(rest, idx.getX(o + 2))
      all += a.z > TO ? 0 : b.sub(a).cross(c.sub(a)).length()
      sum[i] = all
    }
    for (let k = 0; k < STILL; k++) {
      const want = ((k + 0.5) / STILL) * all
      let lo = 0, hi = n - 1
      while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m }
      seats[k] = skinPart.start + lo * 3
    }
  }

  // --- somewhere to run: the forearm as a grid of its own vertices, along and around
  const grid = new Int32Array(ROWS * AROUND).fill(-1)
  {
    const mx = new Float32Array(ROWS), my = new Float32Array(ROWS), many = new Float32Array(ROWS), near = new Float32Array(ROWS * AROUND).fill(9)
    const row = (z: number) => ((z - FROM) / (TO - FROM)) * (ROWS - 1)
    for (let i = 0; i < rest.count; i++) { const r = Math.round(row(rest.getZ(i))); if (r >= 0 && r < ROWS) { mx[r] += rest.getX(i); my[r] += rest.getY(i); many[r]++ } }
    for (let i = 0; i < rest.count; i++) {
      const at = row(rest.getZ(i)), r = Math.round(at)
      if (r < 0 || r >= ROWS || !many[r]) continue
      const turn = ((Math.atan2(rest.getY(i) - my[r] / many[r], rest.getX(i) - mx[r] / many[r]) / (Math.PI * 2) + 1) % 1) * AROUND, c = Math.round(turn) % AROUND
      const off = (at - r) ** 2 + (turn - Math.round(turn)) ** 2
      if (off < near[r * AROUND + c]) { near[r * AROUND + c] = off; grid[r * AROUND + c] = i }
    }
    // a hole borrows from its neighbours
    for (let turn = 0; turn < AROUND; turn++) for (let r = 0; r < ROWS; r++) for (let c = 0; c < AROUND; c++) if (grid[r * AROUND + c] < 0) {
      const o = [r * AROUND + ((c + 1) % AROUND), r * AROUND + ((c + AROUND - 1) % AROUND), Math.max(0, r - 1) * AROUND + c, Math.min(ROWS - 1, r + 1) * AROUND + c].find((k) => grid[k] >= 0)
      if (o !== undefined) grid[r * AROUND + c] = grid[o]
    }
  }

  // --- drawing
  const at = new Float32Array(MAX * 4), face = new Float32Array(MAX * 4), flow = new Float32Array(MAX * 4)
  const dome = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', dome.attributes.position); g.setIndex(dome.index)
  const aAt = new THREE.InstancedBufferAttribute(at, 4), aFace = new THREE.InstancedBufferAttribute(face, 4), aFlow = new THREE.InstancedBufferAttribute(flow, 4)
  for (const [n, a] of [['at', aAt], ['face', aFace], ['flow', aFlow]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a) }
  g.instanceCount = MAX
  const m = new THREE.NodeMaterial()
  {
    // at: where, half width. face: which way the skin looks, height. flow: downhill, how much longer than wide
    const o = attribute('at', 'vec4'), f = attribute('face', 'vec4'), w = attribute('flow', 'vec4'), q = positionGeometry
    const side = cross(f.xyz, w.xyz)
    // fuller at the lower end, drawn out behind
    const belly = q.z.mul(0.28).add(0.86)
    const p = o.xyz.add(side.mul(q.x).mul(o.w).mul(belly)).add(w.xyz.mul(q.z).mul(o.w).mul(w.w)).add(f.xyz.mul(q.y).mul(o.w).mul(f.w).mul(belly))
    m.vertexNode = clipOf(p)
    const vP = varying(p), n = varying(normalize(side.mul(q.x).add(w.xyz.mul(q.z).div(w.w)).add(f.xyz.mul(q.y).div(f.w).max(0.02))))
    const up = varying(q.y), low = varying(q.z)
    const shade = Fn(() => {
      const eye = normalize(vP.sub(cameraPosition)), nn = normalize(n), r = eye.sub(nn.mul(dot(eye, nn).mul(2)))
      const f0 = float(0.03).add(float(1).sub(dot(nn, eye).abs()).pow(4).mul(0.7))
      const sum = vec3(0).toVar()
      for (const i of [0, 1, 5]) {
        const to = U.lampP.element(i).xyz.sub(vP), d2 = dot(to, to), dir = to.div(d2.sqrt()), c = U.lampC.element(i).xyz.div(d2)
        // one hard point on the near side, and the same lamp gathered on the skin at the far side
        sum.addAssign(c.mul(dot(dir, r).max(0).pow(160).mul(i === 5 ? 2.2 : 9)).add(c.mul(dot(nn, dir).negate().max(0).pow(2)).mul(0.16)))
      }
      const sky = vec3(U.sky).mul(f0).mul(smoothstep(-0.2, 0.7, r.y)).mul(mix(1.1, 3.2, smoothstep(P.edgeZ + 0.5, P.edgeZ - 0.1, vP.z)))
      return vec4(sum.add(sky).add(vec3(U.horizon).mul(0.05).mul(smoothstep(0, 1, low))), smoothstep(0, 0.22, up).mul(behindStreet(film, ahead(vP).sub(0.003), 0.002)))
    })
    const view = cameraViewMatrix.mul(vec4(n, 0)).xyz
    m.fragmentNode = mrt({ output: shade(), bend: vec4(vec2(view.x.negate(), view.y).mul(0.004), 0, smoothstep(0.75, 0.1, up).mul(max(low.negate(), 0).mul(0.3).add(0.08)).oneMinus()) })
  }
  const all = new THREE.Mesh(g, m)
  all.frustumCulled = false
  all.renderOrder = 1
  film.sheet.add(all)

  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), C = new THREE.Vector3(), S = new THREE.Vector3(), A = new THREE.Vector3()
  const skinned = (i: number, out: THREE.Vector3) => mesh.getVertexPosition(i, out).applyMatrix4(mesh.matrixWorld)
  const put = (i: number, r: number, high: number, long: number) => {
    const o = i * 4
    at[o] = C.x; at[o + 1] = C.y; at[o + 2] = C.z; at[o + 3] = r
    face[o] = N.x; face[o + 1] = N.y; face[o + 2] = N.z; face[o + 3] = high
    // downhill along the skin, or any way at all where the skin is level
    T.copy(DOWN).addScaledVector(N, N.y)
    if (T.lengthSq() < 1e-4) T.set(1, 0, 0).addScaledVector(N, -N.x)
    T.normalize()
    flow[o] = T.x; flow[o + 1] = T.y; flow[o + 2] = T.z; flow[o + 3] = long
  }
  const gone = (i: number) => { at[i * 4 + 3] = 0; at[i * 4 + 1] = -9 }
  /** Position and normal at a place on the grid, and what a step along or around it is worth in metres. */
  const place = (s: number, a: number) => {
    const r = Math.min(ROWS - 2, Math.max(0, Math.floor(s))), c = ((Math.floor(a) % AROUND) + AROUND) % AROUND, u = clamp(s - r), v = a - Math.floor(a), d = (c + 1) % AROUND
    skinned(grid[r * AROUND + c], p0); skinned(grid[(r + 1) * AROUND + c], p1); skinned(grid[r * AROUND + d], p2); skinned(grid[(r + 1) * AROUND + d], p3)
    C.copy(p0).multiplyScalar((1 - u) * (1 - v)).addScaledVector(p1, u * (1 - v)).addScaledVector(p2, (1 - u) * v).addScaledVector(p3, u * v)
    S.copy(p1).sub(p0).multiplyScalar(1 - v).addScaledVector(p3.sub(p2), v)
    A.copy(p2).sub(p0)
    N.crossVectors(A, S).normalize()
  }

  const size = new Float32Array(STILL), full = new Float32Array(STILL)
  for (let i = 0; i < STILL; i++) full[i] = 0.0008 + Math.random() ** 2 * 0.0014
  const rs = new Float32Array(RUN), ra = new Float32Array(RUN), rr = new Float32Array(RUN), vs = new Float32Array(RUN), va = new Float32Array(RUN), stuck = new Float32Array(RUN), left = new Float32Array(RUN)
  const ts = new Float32Array(TRAIL), ta = new Float32Array(TRAIL), tr = new Float32Array(TRAIL)
  let next = 0, owed = 0
  /** Which way round is out, worked out once from the arm itself. */
  let sign = 0

  return {
    update(dt: number, load: number, soaked: number) {
      if (!h.root.visible) { for (let i = 0; i < MAX; i++) gone(i); aAt.needsUpdate = true; return }
      if (!sign) { place(ROWS / 2, 0); const n = N.clone(), c = C.clone(); place(ROWS / 2, AROUND / 2); sign = c.sub(C).dot(n) > 0 ? 1 : -1 }

      // where the water strikes, some of it stays
      owed += Math.min(1.5, load) * dt * 9
      while (owed > 1) {
        owed--
        const i = rr.findIndex((r) => r <= 0)
        if (i < 0) break
        rs[i] = Math.random() ** 1.6 * (ROWS - 6); ra[i] = Math.random() * AROUND; rr[i] = 0.0015 + Math.random() * 0.0012; vs[i] = va[i] = 0; stuck[i] = Math.random() * 1.2; left[i] = 0
      }

      for (let i = 0; i < STILL; i++) {
        const want = soaked > (i % 17) / 18 + 0.03 ? full[i] : 0
        size[i] += (want - size[i]) * Math.min(1, dt * (want > size[i] ? 0.4 + load * 3 : 0.05))
        if (size[i] < 0.0002) { gone(i); continue }
        const o = seats[i]
        skinned(idx.getX(o), p0); skinned(idx.getX(o + 1), p1); skinned(idx.getX(o + 2), p2)
        C.copy(p0).add(p1).add(p2).divideScalar(3)
        N.crossVectors(p1.sub(p0), p2.sub(p0)).normalize()
        put(i, size[i], 0.62, 1.12)
      }

      for (let i = 0; i < RUN; i++) {
        const k = STILL + i
        if (rr[i] <= 0) { gone(k); continue }
        place(rs[i], ra[i])
        N.multiplyScalar(sign)
        const along = Math.max(1e-4, S.length()), round = Math.max(1e-4, A.length())
        S.divideScalar(along); A.divideScalar(round)
        // a drop holds on until it is heavy enough for the slope, then goes, slower the smaller it is
        const pull = Math.hypot(S.y, A.y), grip = 0.0013 / rr[i]
        stuck[i] -= dt * (1 + load)
        const go = stuck[i] < 0 && pull > grip * 0.55 ? 30 * rr[i] * (0.7 + 0.6 * Math.sin(rs[i] * 2.1 + i)) : 0
        vs[i] += (-S.y * go - vs[i]) * Math.min(1, dt * 7); va[i] += (-A.y * go - va[i]) * Math.min(1, dt * 7)
        rs[i] += (vs[i] * dt) / along; ra[i] += (va[i] * dt) / round
        const v = Math.hypot(vs[i], va[i])
        left[i] += v * dt
        if (left[i] > 0.006 && v > 0.012) {
          left[i] = 0
          ts[next] = rs[i]; ta[next] = ra[i] + (Math.random() - 0.5) * 0.12; tr[next] = 0.0006 + Math.random() * 0.0006
          next = (next + 1) % TRAIL
          rr[i] -= 0.00005
        }
        rr[i] += load * dt * 0.0002 - dt * 0.00001
        for (let j = 0; j < i; j++) if (rr[j] > 0) {
          let da = Math.abs(ra[j] - ra[i]) % AROUND; da = Math.min(da, AROUND - da) * round
          const ds = (rs[j] - rs[i]) * along, reach = (rr[i] + rr[j]) * 0.95
          if (ds * ds + da * da < reach * reach) { rr[i] = Math.min(0.0036, Math.cbrt(rr[i] ** 3 + rr[j] ** 3)); rr[j] = 0; stuck[i] = -1 }
        }
        // over the edge into the sleeve, or hanging from the underside until it falls
        if (rs[i] > ROWS - 1.5 || rs[i] < 0) { rr[i] = 0; gone(k); continue }
        if (N.y < -0.86 && rr[i] > 0.0018) { drip(C.x, C.y - rr[i], C.z, rr[i] * 0.95); rr[i] = 0; gone(k); continue }
        put(k, rr[i], 0.66 + 0.2 * Math.max(0, -N.y), 1.15 + Math.min(0.9, v * 9))
      }
      for (let i = 0; i < TRAIL; i++) {
        const k = STILL + RUN + i
        if (tr[i] < 0.0002) { gone(k); continue }
        tr[i] -= dt * 0.00009
        place(ts[i], ta[i]); N.multiplyScalar(sign)
        put(k, tr[i], 0.6, 1.25)
      }
      aAt.needsUpdate = aFace.needsUpdate = aFlow.needsUpdate = true
    },
  }
}
