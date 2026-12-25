import * as THREE from 'three/webgpu'
import { clamp, random } from '@core/feel'
import type { BookSpec, library } from './books.ts'
import { BACK, END, LEFT, TABLES, TABLE_W, TABLE_Y } from './room.ts'
import { WALL } from './sun.ts'

interface Body { spec: BookSpec; p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; half: THREE.Vector3; awake: boolean; still: number; inCase: boolean; slipAt: number; local: THREE.Matrix4; at: number; loud: boolean; from: number }

/** Books that leave their shelves, and the bookcase that has second thoughts. */
export function fall(scene: THREE.Scene, lib: ReturnType<typeof library>, wall: { mesh: THREE.InstancedMesh; books: BookSpec[] }, loose: { group: THREE.Group; books: BookSpec[] }) {
  const rnd = random(90)
  const bodies: Body[] = []
  const size = new THREE.Vector3(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3()
  const make = (spec: BookSpec, world: THREE.Matrix4, inCase: boolean, from: number): Body => {
    world.decompose(pos, quat, size)
    const p = pos.clone().add(up.set(0, size.y / 2, 0).applyQuaternion(quat))
    return { spec, p, q: quat.clone(), v: new THREE.Vector3(), w: new THREE.Vector3(), half: size.clone().multiplyScalar(0.5), awake: false, still: 0, inCase, slipAt: 0, local: spec.matrix, at: -1, loud: true, from }
  }
  // the shelves nearest the blast lose the books that were already sticking out
  const shaken: number[] = []
  wall.books.forEach((b, i) => {
    b.matrix.decompose(pos, quat, size)
    const reach = pos.y > 0.5 && pos.z < -1.2 && pos.z > -12
    if (reach && rnd.chance(pos.y > 2.6 ? 0.034 : 0.016)) shaken.push(i)
  })
  shaken.sort((a, b) => wall.books[b].matrix.elements[14] - wall.books[a].matrix.elements[14])
  for (const i of shaken.slice(0, 96)) bodies.push(make(wall.books[i], wall.books[i].matrix, false, i))
  loose.group.updateMatrixWorld(true)
  const M = new THREE.Matrix4()
  for (const b of loose.books) { const o = make(b, M.multiplyMatrices(loose.group.matrixWorld, b.matrix), true, -1); o.slipAt = rnd.range(0.36, 0.72) + (b.matrix.elements[13] > 1.6 ? -0.08 : 0.05); bodies.push(o) }

  const mesh = lib.mesh(bodies.map((b) => b.spec), true)
  scene.add(mesh)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  const write = (b: Body, i: number) => {
    pos.set(0, -b.half.y, 0).applyQuaternion(b.q).add(b.p)
    mesh.setMatrixAt(i, M.compose(pos, b.q, size.copy(b.half).multiplyScalar(2)))
  }
  bodies.forEach((b, i) => { if (b.inCase) mesh.setMatrixAt(i, M.multiplyMatrices(loose.group.matrixWorld, b.local)); else mesh.setMatrixAt(i, zero) })
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

  // how high the heap already is, in ten centimetre squares
  const gx = Math.ceil((WALL - LEFT) * 10), gz = Math.ceil((BACK - END) * 10)
  const heap = new Float32Array(gx * gz)
  const cell = (x: number, z: number) => clamp(Math.floor((x - LEFT) * 10), 0, gx - 1) + clamp(Math.floor((z - END) * 10), 0, gz - 1) * gx
  const ground = (x: number, y: number, z: number) => {
    let g = heap[cell(x, z)]
    if (y > TABLE_Y - 0.12) for (const t of TABLES) if (Math.abs(x - t.x) < TABLE_W / 2 && z < t.z0 && z > t.z1) g = Math.max(g, TABLE_Y)
    return g
  }

  const tilt = { a: 0, v: 0, mode: 'still' as 'still' | 'rock' | 'think' | 'go' | 'down', t: 0 }
  const pivot = new THREE.Vector3(), axis = new THREE.Vector3(), basePos = loose.group.position.clone(), baseQ = loose.group.quaternion.clone(), tq = new THREE.Quaternion()
  axis.set(1, 0, 0).applyQuaternion(baseQ)
  pivot.set(0, 0, 0).applyQuaternion(baseQ).add(basePos)
  const HC = 2.35, CRIT = Math.atan(0.36 / HC)
  const c = new THREE.Vector3(), r = new THREE.Vector3(), vc = new THREE.Vector3(), imp = new THREE.Vector3(), tmp = new THREE.Vector3(), dq = new THREE.Quaternion(), iq = new THREE.Quaternion()
  let clock = 0, dirty = false
  const api = {
    tilt, count: bodies.length,
    onHit: (_p: THREE.Vector3, _g: number) => {},
    onCreak: (_k: number) => {},
    onCrash: (_p: THREE.Vector3) => {},
    blast(from: THREE.Vector3, speed: number) {
      for (const b of bodies) if (!b.inCase && !b.awake && b.at < 0) b.at = clock + b.p.distanceTo(from) / speed + rnd.range(0, 0.25) + (rnd.chance(0.12) ? rnd.range(0.6, 2.4) : 0)
      if (tilt.mode === 'still') { tilt.mode = 'rock'; tilt.t = -basePos.distanceTo(from) / speed; tilt.v = 0 }
    },
    letGo() { if (tilt.mode === 'think' || tilt.mode === 'rock') { tilt.mode = 'go'; tilt.v = Math.max(tilt.v, 0.035); tilt.t = 0; api.onCreak(0.75) } },
    step(dt: number) {
      clock += dt
      if (dt <= 0) return
      // --- the bookcase
      if (tilt.mode !== 'still' && tilt.mode !== 'down') {
        const n = 4, h = dt / n
        for (let i = 0; i < n; i++) {
          const before = tilt.t
          tilt.t += h
          if (tilt.mode === 'rock') {
            if (before < 0 && tilt.t >= 0) tilt.v = 0.345
            if (tilt.t < 0) continue
            // rocking on its front edge: slow at the top because it nearly balances there
            const g = 1.5 * 9.81 / HC * Math.sin(tilt.a - CRIT)
            tilt.v += (tilt.a > 0 ? g : 0) * h
            tilt.a += tilt.v * h
            if (tilt.a < 0) { if (tilt.v < -0.05) api.onHit(basePos, 0.9 * Math.min(1, -tilt.v * 2)); tilt.a = 0; tilt.v = tilt.v < -0.02 ? -tilt.v * 0.66 : 0 }
            if (tilt.t > 2.1 && tilt.a > CRIT * 0.8 && tilt.v < 0.14) { tilt.mode = 'think'; tilt.t = 0; api.onCreak(0.35) }
            // the wind has not finished with it, and this one is almost enough
            if (tilt.t > 1.9 && tilt.a < 0.004) tilt.v = 0.3785
          } else if (tilt.mode === 'think') {
            // it stands there on two feet and considers its position
            const want = CRIT * (0.9 + 0.045 * Math.sin(tilt.t * 1.1) + 0.02 * Math.sin(tilt.t * 2.7))
            tilt.v += ((want - tilt.a) * 14 - tilt.v * 5) * h
            tilt.a += tilt.v * h
          } else if (tilt.mode === 'go') {
            tilt.v += (1.5 * 9.81 / HC * Math.sin(Math.max(0.012, tilt.a - CRIT * 0.985))) * h
            tilt.a += tilt.v * h
            const stop = Math.PI / 2 - 0.085
            if (tilt.a > stop) {
              tilt.a = stop
              if (tilt.v > 0.5) { c.set(0, HC * 0.55, 0).applyAxisAngle(axis, tilt.a).add(pivot); if (tilt.v > 1.6) api.onCrash(c); tilt.v *= -0.13 } else { tilt.v = 0; tilt.mode = 'down' }
            }
          }
        }
        tq.setFromAxisAngle(axis, tilt.a)
        loose.group.quaternion.copy(tq).multiply(baseQ)
        loose.group.updateMatrixWorld(true)
        dirty = true
      }
      // --- the books
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i]
        if (b.inCase) {
          if (tilt.mode === 'still') continue
          if (tilt.a < b.slipAt) { mesh.setMatrixAt(i, M.multiplyMatrices(loose.group.matrixWorld, b.local)); dirty = true; continue }
          M.multiplyMatrices(loose.group.matrixWorld, b.local).decompose(pos, b.q, size)
          b.p.copy(pos).add(up.set(0, b.half.y, 0).applyQuaternion(b.q))
          b.v.crossVectors(tmp.copy(axis).multiplyScalar(tilt.v), r.copy(b.p).sub(pivot)); b.v.addScaledVector(tmp.set(0, 0, 1).applyQuaternion(loose.group.quaternion), rnd.range(0.2, 0.9))
          b.w.copy(axis).multiplyScalar(tilt.v).add(tmp.set(rnd.range(-1.5, 1.5), rnd.range(-1.5, 1.5), rnd.range(-1.5, 1.5)))
          b.inCase = false; b.awake = true; b.loud = rnd.chance(0.12)
        } else if (b.at >= 0 && clock >= b.at) {
          b.at = -1; b.awake = true
          wall.mesh.setMatrixAt(b.from, zero); wall.mesh.instanceMatrix.needsUpdate = true
          tmp.set(0, 0, 1).applyQuaternion(b.q)
          b.v.copy(tmp).multiplyScalar(rnd.range(0.7, 2.3)); b.v.y += rnd.range(-0.1, 0.9)
          b.w.set(rnd.range(-3, 3), rnd.range(-2, 2), rnd.range(-3, 3))
          b.p.addScaledVector(tmp, 0.09)
        }
        if (!b.awake) continue
        dirty = true
        const n = 3, h = dt / n
        for (let s = 0; s < n; s++) {
          b.v.y -= 9.81 * h
          b.p.addScaledVector(b.v, h)
          const wl = b.w.length()
          if (wl > 1e-5) { dq.setFromAxisAngle(tmp.copy(b.w).multiplyScalar(1 / wl), wl * h); b.q.premultiply(dq).normalize() }
          const inertia = (b.half.y * b.half.y + b.half.z * b.half.z) * 0.38 + 0.0006
          let touching = 0, hit = 0
          for (let k = 0; k < 8; k++) {
            r.set(k & 1 ? b.half.x : -b.half.x, k & 2 ? b.half.y : -b.half.y, k & 4 ? b.half.z : -b.half.z).applyQuaternion(b.q)
            c.copy(b.p).add(r)
            const g = ground(c.x, b.p.y, c.z)
            if (c.y >= g) continue
            touching++
            vc.crossVectors(b.w, r).add(b.v)
            hit = Math.max(hit, -vc.y)
            const rn = r.x * r.x + r.z * r.z
            const jn = Math.max(0, -(1 + (vc.y < -0.8 ? 0.16 : 0)) * vc.y) / (1 + rn / inertia)
            const vt = Math.hypot(vc.x, vc.z)
            const jt = Math.min(0.5 * jn, vt / (1 + (r.y * r.y) / inertia)) / Math.max(vt, 1e-5)
            imp.set(-vc.x * jt, jn, -vc.z * jt)
            b.v.add(imp); b.w.addScaledVector(tmp.crossVectors(r, imp), 1 / inertia)
            b.p.y += (g - c.y) * 0.34
          }
          if (hit > 0.9 && b.loud) { api.onHit(b.p, clamp(hit / 6, 0.12, 1)); b.loud = false }
          if (touching) { b.v.multiplyScalar(Math.exp(-1.5 * h)); b.w.multiplyScalar(Math.exp(-5 * h)) }
          b.still = touching && b.v.lengthSq() < 0.02 && b.w.lengthSq() < 0.35 ? b.still + h : 0
        }
        if (b.p.x < LEFT + 0.15) { b.p.x = LEFT + 0.15; b.v.x *= -0.2 } else if (b.p.x > WALL - 0.15) { b.p.x = WALL - 0.15; b.v.x *= -0.2 }
        if (b.p.z < END + 0.2) { b.p.z = END + 0.2; b.v.z *= -0.2 }
        if (b.still > 0.22) {
          b.awake = false
          // what lies down becomes ground for the next one
          const lie = Math.max(Math.abs(tmp.set(0, 1, 0).applyQuaternion(iq.copy(b.q).invert()).x) * b.half.x, Math.abs(tmp.y) * b.half.y * 0.4, Math.abs(tmp.z) * b.half.z * 0.4) * 2
          for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) { const o = r.set(0, u * b.half.y * 0.6, w * b.half.z * 0.6).applyQuaternion(b.q); const g = cell(b.p.x + o.x, b.p.z + o.z); if (b.p.y < TABLE_Y - 0.1) heap[g] = Math.min(0.34, Math.max(heap[g], b.p.y + lie * 0.5)) }
        }
        write(b, i)
      }
      if (dirty) { mesh.instanceMatrix.needsUpdate = true; dirty = false }
    },
  }
  return api
}
