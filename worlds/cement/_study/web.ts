import type { Shot } from '../../../tools/shot'
import { point } from './kit.ts'
/** Which way can a stick leave the finger pads without going through the hand? Searches all directions near the web of the thumb. */
export default async (s: Shot) => {
  await s.begin(); await s.wait(3); await point(s, 700, 700, 0.3); await s.wait(1.2)
  const r = await s.page.evaluate(() => {
    const t = (window as any).__test, h = t.hand.hand, V = t.hand.tip.constructor, root = h.root
    root.updateWorldMatrix(true, true)
    const f = (v: any) => { root.worldToLocal(v); return [v.x, v.y, v.z] }
    const pts: number[] = [], P = h.mesh.geometry.attributes.position, v = new V()
    for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k); h.mesh.applyBoneTransform(k, v); h.mesh.localToWorld(v); pts.push(...f(v)) }
    const J = (n: string) => f(h.joint(n).getWorldPosition(new V()))
    return { pts, index: f(h.tip('index', new V())), thumb: f(h.tip('thumb', new V())), k1: J('index-finger-phalanx-proximal'), t1: J('thumb-phalanx-proximal'), t2: J('thumb-phalanx-distal'), i2: J('index-finger-phalanx-intermediate'), i3: J('index-finger-phalanx-distal') }
  })
  await Bun.write(new URL('../../../.shots/cement/hand.json', import.meta.url).pathname, JSON.stringify(r))
}
