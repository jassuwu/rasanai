import { mkdirSync, writeFileSync } from 'node:fs'
/** Where the half-done work lies: nothing in here is shipped. */
const WORK = new URL('../../../../.shots/chai/cloth/', import.meta.url).pathname
// the three men in the poses their shawls have to hang on, for cloth/drape.ts
// The first three were taken before `thinner()` in street.ts: put its `by` and its arm to zero before running this again.
export default async (s: any) => {
  await s.begin(); await s.wait(1)
  const got = await s.eval(`(() => {
    const t = window.__test, T = t.THREE, out = []
    for (const m of t.crew.men) {
      const p = m.p, root = p.root, h = p.height, v = new T.Vector3(), n = new T.Vector3()
      const L = new T.Vector3(), R = new T.Vector3()
      const body = p.parts.body, head = p.parts.head
      const man = { id: m.id, height: h, poses: [] }
      const dir = new T.Vector3(0.4, 0.6, 0.6).normalize(), at = new T.Vector3()
      const go = (clip, l, r, glass) => {
        p.play(clip, { fade: 0, at: 0 }); p.lookAt(null)
        root.localToWorld(L.set(...l)); root.localToWorld(R.set(...r))
        p.reach('L', L, 1); p.reach('R', R, 1); p.bone('armR').scale.setScalar(1); at.copy(R)
        // with a glass it is the glass that goes to the spot, as in men.ts
        for (let i = 0; i < 90; i++) { p.update(1 / 60); if (glass) { p.bone('handR').getWorldPosition(n); p.bone('forearmR').getWorldPosition(v); dir.lerp(v.subVectors(n, v).normalize(), 0.15).normalize(); R.copy(at).addScaledVector(dir, -0.088) } }
        const c = p.rig.curl('L', [0.5, 0.62, 0.68, 0.72, 0.74]); for (const k in c) p.bone(k).quaternion.copy(c[k])
        root.updateMatrixWorld(true)
        const bones = {}; for (const b of ['hips', 'chest', 'neck', 'head', 'armL', 'forearmL', 'handL', 'armR', 'forearmR', 'handR', 'middle1L', 'middle1R', 'index1L', 'little1L']) { p.bone(b).getWorldPosition(v); root.worldToLocal(v); bones[b] = [v.x, v.y, v.z] }
        const pts = (mesh) => { const c = mesh.geometry.attributes.position.count, a = []; mesh.updateMatrixWorld(); for (let i = 0; i < c; i++) { mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); root.worldToLocal(v); a.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)) } return a }
        man.poses.push({ clip, bones, body: pts(body), head: pts(head) })
      }
      const fist = [0.078, h * 0.718, 0.212]
      go(m.clip, fist, [-0.1, h * 0.61, 0.1])
      go('drink', fist, [-0.10, h * 0.70, 0.21])
      go('drink', fist, [-0.035, h * 0.8, 0.178])
      go('drink', fist, [-0.035, h * 0.785, 0.36], true)
      const names = body.skeleton.bones.map((b) => b.name)
      const owner = (mesh) => { const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, a = []; for (let i = 0; i < si.count; i++) { let k = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, k)) k = j; a.push(si.getComponent(i, k)) } return a }
      man.names = names; man.owner = owner(body); man.index = Array.from(body.geometry.index.array); man.headIndex = Array.from(head.geometry.index.array)
      out.push(man)
    }
    return JSON.stringify(out)
  })()`)
  mkdirSync(WORK, { recursive: true }); writeFileSync(WORK + 'bodies.json', got)
  const d = JSON.parse(got)
  for (const m of d) {
    console.log(m.id, m.height, 'verts', m.owner.length, 'head', m.poses[0].head.length / 3)
    for (const p of m.poses) {
      const at = (y0: number, y1: number) => { let zf = -9, zb = 9, xl = 9, xr = -9; for (let i = 0; i < p.body.length; i += 3) { const b = m.names[m.owner[i / 3]]; if (/arm|hand|[123][LR]/.test(b)) continue; if (p.body[i + 1] > y0 && p.body[i + 1] < y1) { zf = Math.max(zf, p.body[i + 2]); zb = Math.min(zb, p.body[i + 2]); xl = Math.min(xl, p.body[i]); xr = Math.max(xr, p.body[i]) } } return [zf, zb, xl, xr].map((x) => x.toFixed(3)).join(' ') }
      console.log(p.clip, JSON.stringify(Object.fromEntries(Object.entries(p.bones).map(([k, v]: any) => [k, v.map((x: number) => +x.toFixed(2))]))))
      console.log('  chest', at(1.3, 1.36), '| belly', at(1.05, 1.1), '| neck', at(1.5, 1.55))
    }
  }
}
