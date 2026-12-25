import * as THREE from 'three/webgpu'
import { abs, attribute, cross, dot, fract, mix, mx_noise_float, positionView, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { person, type PersonId } from '@core/people'

/**
 * A head from the shared cast, carried by us. The body underneath is ours (it wears a coat), so all we keep is the
 * face, the neck and everything the face knows how to do.
 */
export interface Head {
  person: Awaited<ReturnType<typeof person>>
  /** World. Middle of the skull, and its turn away from "upright, facing -z". */
  place(centre: THREE.Vector3, turn: THREE.Quaternion, chest: THREE.Quaternion): void
  /** After place(): both eyes on a point in the world, as far round as eyes go. Without it they wander. */
  watch(at: THREE.Vector3, weight: number): void
  /** The head bone: hang hair and hats here. Local frame: y up through the crown, -z out of the face. */
  crown: THREE.Object3D
  /** Everything of theirs that should be drawn. */
  meshes: THREE.Object3D[]
  /** 0..1, the cheek they slept on: warm, and printed with whatever they slept on. */
  mark: { value: number }
  update(dt: number): void
}
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const BACK = TURN.clone().invert()

export async function headOf(id: PersonId, o: { trim?: boolean } = {}): Promise<Head> {
  const p = await person(id, { seed: 7 })
  const sk = p.mesh.skeleton
  const rest = new Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>()
  const s = new THREE.Vector3()
  sk.bones.forEach((b, i) => {
    const q = new THREE.Quaternion(), v = new THREE.Vector3()
    sk.boneInverses[i].clone().invert().decompose(v, q, s)
    rest.set(b.name, { q, p: v })
  })
  const chain = ['root', 'hips', 'spine', 'spine1', 'chest', 'neck', 'head'].filter((n) => { try { return !!p.bone(n as any) } catch { return false } })
  const eyes = p.parts.eyes.geometry
  eyes.computeBoundingBox()
  const mid = eyes.boundingBox!.getCenter(new THREE.Vector3())
  const headRest = rest.get('head')!.p
  // body space is +z ahead; the skull's middle is a hand's width behind the eyes
  const offset = new THREE.Vector3(0, mid.y + 0.022, mid.z - 0.092).sub(headRest)
  p.mesh.visible = false
  if (o.trim) {
    // The shared head wears its long hair as a solid shape. We grow our own, so what hangs below the ears goes.
    const h = p.parts.head, g = h.geometry, at = g.getAttribute('position'), ix = g.index!, keep: number[] = []
    const c = offset.clone().add(headRest)
    const v0 = new THREE.Vector3(), beyond = (X: number, Y: number, Z: number) => {
      const x = X - c.x, y = Y - c.y, z = Z - c.z
      return y < -0.045 && Math.hypot(x, z + 0.012) > (z < 0 ? 0.068 : 0.066 + z * 0.35) && (z < 0.035 || Math.abs(x) > 0.066)
    }
    const out = (i: number) => beyond(at.getX(i), at.getY(i), at.getZ(i))
    // What would stick out of the scarf at the bottom goes as well.
    const bust = (i: number) => at.getY(i) - c.y < -0.175
    const own = new THREE.BufferGeometry()
    for (const k of Object.keys(g.attributes)) own.setAttribute(k, k === 'position' ? g.attributes[k].clone() : g.attributes[k])
    const p2 = own.getAttribute('position'), from = new THREE.Vector3(), to = new THREE.Vector3(), done = new Set<number>()
    for (let i = 0; i < ix.count; i += 3) {
      const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)], gone = t.filter(out)
      if (gone.length === 3 || t.every(bust)) continue
      keep.push(...t)
      // The last corners outside are pulled in to the line, so the edge is a line and not a row of teeth.
      for (const o of gone) {
        if (done.has(o)) continue
        done.add(o)
        const inside = t.find((k) => !gone.includes(k))!
        from.fromBufferAttribute(g.getAttribute('position') as any, inside); to.fromBufferAttribute(g.getAttribute('position') as any, o)
        let lo = 0, hi = 1
        for (let s = 0; s < 8; s++) { const m = (lo + hi) / 2; v0.lerpVectors(from, to, m); if (beyond(v0.x, v0.y, v0.z)) hi = m; else lo = m }
        v0.lerpVectors(from, to, lo); p2.setXYZ(o, v0.x, v0.y, v0.z)
      }
    }
    // Points that nobody uses any more would still be carried through every expression of the face.
    const used = [...new Set(keep)].sort((a, b) => a - b), to2 = new Map(used.map((o, i) => [o, i]))
    const pick = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      const k = a.itemSize, out = new ((a as THREE.BufferAttribute).isBufferAttribute ? a.array.constructor as Float32ArrayConstructor : Float32Array)(used.length * k), raw = (a as any).isInterleavedBufferAttribute ? null : a.array
      for (let i = 0; i < used.length; i++) for (let c = 0; c < k; c++) out[i * k + c] = raw ? raw[used[i] * k + c] : a.getComponent(used[i], c)
      return new THREE.BufferAttribute(out, k, raw ? a.normalized : false)
    }
    for (const k of Object.keys(own.attributes)) own.setAttribute(k, pick(own.attributes[k]))
    for (const k of Object.keys(g.morphAttributes)) (own.morphAttributes as any)[k] = (g.morphAttributes as any)[k].map(pick)
    own.morphTargetsRelative = g.morphTargetsRelative
    own.boundingSphere = g.boundingSphere; own.boundingBox = g.boundingBox
    own.setIndex(keep.map((i) => to2.get(i)!))
    h.geometry = own; h.userData.whole = g
  }
  const mark = uniform(0)
  if (o.trim) {
    // Their left cheek lay on your knitting. Blood comes back to it slowly, and the stitches stay longest.
    const m = p.parts.head.material as any, was = m.colorNode, at = attribute('position', 'vec3') as any, c = vec3(0, mid.y, mid.z), q = at.sub(c) as any
    const near = q.sub(vec3(0.041, -0.036, 0.001)).div(vec3(0.026, 0.031, 0.04)), blot = mx_noise_float(q.mul(75)).mul(0.42).add(mx_noise_float(q.mul(230)).mul(0.16))
    const patch = smoothstep(1.3, 0.35, near.length().add(blot)).mul(mark) as any
    // Round the cheek and down it, a little askew: columns of stitches, two slanted legs to each.
    const along = q.z.negate().mul(0.75).add(q.x.mul(0.7)), a = along.add(q.y.mul(0.25)).div(0.0096), b = q.y.sub(along.mul(0.25)).div(0.0066)
    const out = abs(fract(a).sub(0.5)).mul(2), leg = fract(b.sub(out.mul(0.95))).sub(0.5).div(0.36), wide = out.sub(0.5).div(0.44)
    const deep = mx_noise_float(q.mul(55)).mul(0.5).add(0.85).clamp(0, 1)
    const print: any = smoothstep(1.05, 0.45, leg.mul(leg).add(wide.mul(wide))).mul(deep).mul(patch).toVar()
    m.colorNode = vec4(was.rgb.mul(mix(vec3(1), vec3(1.1, 0.86, 0.92), patch)).mul(mix(vec3(1), vec3(0.93, 0.69, 0.72), print)), was.a)
    const flat: any = m.normalNode, high = print.mul(-0.0009), dx = positionView.dFdx(), dy = positionView.dFdy()
    const r1 = cross(dy, flat), r2 = cross(flat, dx), det = dot(dx, r1), lift = r1.mul(high.dFdx()).add(r2.mul(high.dFdy())).mul(det.sign())
    m.normalNode = flat.mul(abs(det)).sub(lift).normalize()
  }
  p.root.quaternion.copy(TURN)
  const crown = new THREE.Object3D()
  const q = new THREE.Quaternion(), qc = new THREE.Quaternion(), qn = new THREE.Quaternion(), qh = new THREE.Quaternion(), up = new THREE.Quaternion(), v = new THREE.Vector3()
  const now: Record<string, THREE.Quaternion> = {}
  // The eyes are drawn by their own shader, which has to be told how the head is turned and where they look.
  const sockets = p.parts.eyes.userData as { gazeL: THREE.Vector4; gazeR: THREE.Vector4; eyeFrame: THREE.Vector4 }
  const at = new THREE.Vector3(), aim = new THREE.Quaternion(), gaze = new THREE.Quaternion(), side = new THREE.Vector3(1, 0, 0), up1 = new THREE.Vector3(0, 1, 0), q1 = new THREE.Quaternion()
  const apart = (eyes.boundingBox!.max.x - eyes.boundingBox!.min.x) / 2 - 0.012
  for (const n of chain) now[n] = new THREE.Quaternion()
  return {
    person: p, crown, mark,
    meshes: [p.parts.head, p.parts.eyes, p.parts.lashes, p.parts.hair].filter(Boolean) as THREE.Object3D[],
    place(centre, turn, chest) {
      crown.position.copy(centre)
      crown.quaternion.copy(turn)
      crown.updateMatrixWorld(true)
      // world turns, spoken in the body's own frame
      qh.copy(BACK).multiply(turn).multiply(TURN)
      qc.copy(BACK).multiply(chest).multiply(TURN)
      qn.copy(qc).slerp(qh, 0.55)
      up.identity()
      for (const n of chain) {
        const b = p.bone(n as any)
        q.copy(n === 'head' ? qh : n === 'neck' ? qn : qc).multiply(rest.get(n)?.q ?? q.identity())
        now[n].copy(q)
        b.quaternion.copy(up.invert()).multiply(q)
        up.copy(now[n])
      }
      // then slide the whole person so that the skull lands where it was asked to
      p.root.position.set(0, 0, 0)
      p.root.updateMatrixWorld(true)
      p.bone('head').getWorldPosition(v)
      v.add(crown.position.copy(offset).applyQuaternion(TURN).applyQuaternion(turn))
      p.root.position.copy(centre).sub(v)
      crown.position.copy(centre)
      crown.updateMatrixWorld(true)
      p.root.updateMatrixWorld(true)
      sockets.eyeFrame.set(qh.x, qh.y, qh.z, qh.w)
    },
    watch(point, weight) {
      if (weight < 0.002) return
      for (const [g, s] of [[sockets.gazeL, -1], [sockets.gazeR, 1]] as const) {
        // from this eye, in the head's own frame: -z out of the face, their left is -x
        at.copy(point).sub(crown.position).applyQuaternion(q1.copy(crown.quaternion).invert())
        // Someone this near would have them cross their eyes. People look past you a little, and so do these.
        at.x -= s * apart * 0.45; at.y += 0.022; at.z += 0.092
        const yaw = THREE.MathUtils.clamp(Math.atan2(-at.x, -at.z), -0.52, 0.52), pitch = THREE.MathUtils.clamp(Math.atan2(at.y, Math.hypot(at.x, at.z)), -0.45, 0.35)
        aim.setFromAxisAngle(up1, yaw).multiply(q1.setFromAxisAngle(side, -pitch))
        gaze.set(g.x, g.y, g.z, g.w).slerp(aim, weight)
        g.set(gaze.x, gaze.y, gaze.z, gaze.w)
      }
    },
    update(dt) { p.update(dt) },
  }
}
