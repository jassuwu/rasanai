// Soft contact darkness between fingers and palm, from the hand's own capsules. Per vertex, so it is nearly free.
import * as THREE from 'three/webgpu'
import { Fn, Loop, dot, float, normalLocal, positionLocal, uniformArray, varying } from 'three/tsl'
import type { Asset } from './asset'

/** Hands drawn with another hand's material, and their own capsules. */
const own = new WeakMap<THREE.Object3D, THREE.Vector4[]>()

export function occluders(asset: Asset) {
  const n = asset.capsules.length, data = Array.from({ length: n * 2 }, () => new THREE.Vector4()), caps = uniformArray(data) as any
  const amount = varying(Fn(() => {
    const open = float(1).toVar(), p = positionLocal.toVar(), nn = normalLocal.normalize().toVar()
    Loop(n, ({ i }: any) => {
      const a = caps.element(i.mul(2)), b = caps.element(i.mul(2).add(1)), ab = b.xyz.sub(a.xyz)
      const t = dot(p.sub(a.xyz), ab).div(dot(ab, ab)).clamp(), v = a.xyz.add(ab.mul(t)).sub(p), d = v.length().max(1e-4)
      const h = d.div(a.w).max(1), nl = dot(nn, v).div(d)
      // the first tenth is only a bone shading the skin that lies over it
      const o = nl.mul(h).add(1).mul(0.5).sub(0.1).max(0).mul(1.11).div(h.mul(h)).clamp().pow(1.4)
      open.mulAssign(float(1).sub(o.mul(0.95)))
    })
    return open
  })(), 'handOpen') as any
  const follow = (asset: Asset, data: THREE.Vector4[]) => {
    const v = new THREE.Vector3()
    return (Q: THREE.Quaternion[], P: THREE.Vector3[]) => {
      asset.capsules.forEach((c, i) => {
        v.fromArray(c.a).applyQuaternion(Q[c.joint]).add(P[c.joint]); data[i * 2].set(v.x, v.y, v.z, c.r)
        v.fromArray(c.b).applyQuaternion(Q[c.to]).add(P[c.to]); data[i * 2 + 1].set(v.x, v.y, v.z, 0)
      })
    }
  }
  return {
    amount,
    update: follow(asset, data),
    /** For a second hand that wears this one's material: the numbers are looked up for whichever hand is being drawn. */
    lend(mesh: THREE.Object3D, theirs: Asset) {
      const mine = Array.from({ length: n * 2 }, () => new THREE.Vector4())
      own.set(mesh, mine)
      caps.onObjectUpdate((frame: any, self: any) => { self.array = own.get(frame.object) ?? data })
      return follow(theirs, mine)
    },
  }
}
