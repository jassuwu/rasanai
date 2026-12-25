// A bench for looking at borrowed models and at the hand, and for baking the palm print.
import { FLAT, FLAT_ROLL, FLAT_TILT } from '../hands.ts'
import * as THREE from 'three/webgpu'
import { model, part, hdri } from '@core/assets'
import { hand } from '@core/hand'
import { stage } from '@core/stage'
const st = await stage({ slug: 'cement-study', fov: 36, gi: false, far: 200, look: { fade: 0, vignette: 0, grain: 0 } })
const env = await hdri('kloofendal_43d_clear_puresky')
st.scene.environment = env; st.scene.environmentIntensity = 0.45; st.scene.background = new THREE.Color('#7d8790')
const sun = new THREE.DirectionalLight('#ffe2bd', 4); sun.position.set(6, 5, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048)
st.scene.add(sun)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#8a8781', roughness: 1 }))
floor.receiveShadow = true; st.scene.add(floor)
let now: THREE.Object3D | null = null
const box = new THREE.Box3(), c = new THREE.Vector3(), z = new THREE.Vector3()
function frame(o: THREE.Object3D, yaw: number, pitch: number, zoom: number) {
  box.setFromObject(o); box.getCenter(c); box.getSize(z)
  const r = z.length() * 0.5 / Math.tan(0.31) * zoom * 0.62
  st.camera.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * r, c.y + Math.sin(pitch) * r, c.z + Math.cos(yaw) * Math.cos(pitch) * r)
  st.camera.lookAt(c)
  const s = Math.max(z.x, z.y, z.z) * 0.8
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: s * 8 }); sun.shadow.camera.updateProjectionMatrix()
  sun.position.set(c.x + s * 2, c.y + s * 1.6, c.z + s * 1.4); sun.target.position.copy(c); sun.target.updateMatrixWorld()
}
const bench = {
  async show(id: string, o: { part?: string; yaw?: number; pitch?: number; zoom?: number } = {}) {
    now?.removeFromParent()
    now = o.part ? await part(id, o.part) : await model(id)
    st.scene.add(now); frame(now, o.yaw ?? 0.6, o.pitch ?? 0.2, o.zoom ?? 1)
    return [z.x, z.y, z.z].map((v) => +v.toFixed(2))
  },
  async hand(pose: any, yaw: number, pitch: number, zoom = 1) {
    now?.removeFromParent()
    const h = await hand({ side: 'right', skin: 'brown', sleeve: 'shirt' })
    h.pose(pose, 0); h.root.position.y = 0.2; h.life = 0; h.snap(); now = h.root; st.scene.add(now); h.update(0)
    c.set(0, 0.2, -0.06)
    const r = 0.42 * zoom
    st.camera.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * r, c.y + Math.sin(pitch) * r, c.z + Math.cos(yaw) * Math.cos(pitch) * r); st.camera.lookAt(c)
    sun.position.set(0.6, 0.9, 0.4); sun.target.position.copy(c); sun.target.updateMatrixWorld()
    Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 3 }); sun.shadow.camera.updateProjectionMatrix()
    const j: any = {}
    for (const n of ['wrist', 'index-finger-tip', 'index-finger-phalanx-proximal', 'index-finger-phalanx-distal', 'thumb-tip', 'thumb-phalanx-distal', 'thumb-metacarpal', 'middle-finger-tip', 'middle-finger-phalanx-distal'] as const) { const v = h.joint(n as any).getWorldPosition(new THREE.Vector3()); h.root.worldToLocal(v); j[n] = v.toArray().map((q) => +q.toFixed(4)) }
    return j
  },
  /** Underside of the flat right hand as a height map: 0 lowest .. 254, 255 nothing. */
  async palm() {
    const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none' })
    h.life = 0
    h.pose({ index: { mcp: 0, pip: 4, dip: 1, spread: 7 }, middle: { mcp: 0, pip: 4, dip: 1, spread: 1 }, ring: { mcp: 0, pip: 4, dip: 1, spread: -6 }, pinky: { mcp: 0, pip: 5, dip: 2, spread: -15 }, thumb: { out: 46, drop: 6, roll: 26, mcp: 2, ip: 0 }, cup: 0.05, wrist: 0 } as any, 0)
    h.snap(); h.root.updateMatrixWorld(true)
    const g = h.mesh.geometry, n = g.attributes.position.count, idx = g.index!, P = new Float32Array(n * 3), v = new THREE.Vector3()
    for (let i = 0; i < n; i++) { h.mesh.getVertexPosition(i, v); P.set([v.x, v.y, v.z], i * 3) }
    const cell = 0.0006, x0 = -0.105, z0 = -0.205, W = 340, H = 372, Z = new Float32Array(W * H).fill(9)
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t) * 3, b = idx.getX(t + 1) * 3, d = idx.getX(t + 2) * 3
      const ax = (P[a] - x0) / cell, ay = (P[a + 2] - z0) / cell, bx = (P[b] - x0) / cell, by = (P[b + 2] - z0) / cell, dx = (P[d] - x0) / cell, dy = (P[d + 2] - z0) / cell
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay)
      if (Math.abs(area) < 1e-9) continue
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, dy))); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by, dy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, dx))); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, dx))); x++) {
        const u = ((bx - x) * (dy - y) - (dx - x) * (by - y)) / area, w = ((dx - x) * (ay - y) - (ax - x) * (dy - y)) / area, q = 1 - u - w
        if (u < -0.01 || w < -0.01 || q < -0.01) continue
        const h2 = u * P[a + 1] + w * P[b + 1] + q * P[d + 1]
        if (h2 < Z[y * W + x]) Z[y * W + x] = h2
      }
    }
    h.dispose()
    let lo = 9
    for (const q of Z) if (q < lo) lo = q
    // A pressed hand gives: every stretch of it finds the ground, so height is counted from the lowest skin in its own row.
    const row = new Float32Array(H).fill(9)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) row[y] = Math.min(row[y], Z[y * W + x])
    for (let y = 1; y < H; y++) if (row[y] > 8) row[y] = row[y - 1]
    for (let y = H - 2; y >= 0; y--) if (row[y] > 8) row[y] = row[y + 1]
    const base = row.map((_, y) => { let a = 0, n = 0; for (let k = -14; k <= 14; k++) { const v = row[Math.min(H - 1, Math.max(0, y + k))]; a += v; n++ } return a / n })
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Z[y * W + x] < 8) Z[y * W + x] = lo + Math.max(0, Z[y * W + x] - base[y])
    const out: number[] = []
    // Leaves out the arm: only what lies ahead of the wrist crease touches the ground.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = (Z[y * W + x] - lo) * 620, zz = z0 + y * cell; out.push(q > 16 || zz > -0.004 ? 255 : Math.min(254, Math.round((q / 16) * 254))) }
    return { W, H, lo, out }
  },
  /**
   * The same hand as a print worth keeping: pressed flesh gives, so the hollows come down to the ground and only a third of their height is left; the
   * creases of palm and fingers stay, twice as deep as life; the heel ends round. 0.3 mm cells, 1/25 mm steps, 255 is outside.
   */
  async flat(tries: { pose: any; tilt: number; roll?: number }[]) {
    const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none' }), out: string[] = []
    h.life = 0
    for (const { pose, tilt, roll = 0 } of tries) {
      h.pose(pose, 0); h.snap(); h.root.rotation.set(-tilt * Math.PI / 180, 0, roll * Math.PI / 180); h.root.updateMatrixWorld(true)
      const n = h.mesh.geometry.attributes.position.count, v = new THREE.Vector3(), w = new THREE.Vector3(), P: number[][] = []
      for (let i = 0; i < n; i++) { h.mesh.getVertexPosition(i, v); v.applyMatrix4(h.mesh.matrixWorld); P.push([v.x, v.y, v.z]) }
      h.joint('wrist').getWorldPosition(w); const heel = w.z - 0.02, lo = Math.min(...P.filter((q) => q[2] < heel).map((q) => q[1])), at = (name: string) => { h.joint(name as any).getWorldPosition(w); let m = 9; for (const q of P) if (Math.hypot(q[0] - w.x, q[2] - w.z) < 0.005) m = Math.min(m, q[1]); return ((m - lo) * 1000).toFixed(1) }
      out.push(['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].map((f) => f.slice(0, 5) + ' ' + [`${f}-tip`, `${f}-phalanx-distal`, ...(f === 'thumb' ? [] : [`${f}-phalanx-intermediate`]), `${f}-phalanx-proximal`, `${f}-metacarpal`].map(at).join(' ')).join(' | ') + ' | wrist ' + at('wrist'))
    }
    h.dispose()
    return out
  },
  async print() {
    const h = await hand({ side: 'right', skin: 'brown', sleeve: 'none' })
    h.life = 0
    h.pose(FLAT, 0)
    h.snap(); h.root.rotation.set(-FLAT_TILT, 0, FLAT_ROLL); h.root.updateMatrixWorld(true)
    const tip = h.joint('index-finger-tip').getWorldPosition(new THREE.Vector3())
    const img = await createImageBitmap(await (await fetch('/lib/hand/relief.webp')).blob()), cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext('2d')!
    cx.drawImage(img, 0, 0)
    const px = cx.getImageData(0, 0, img.width, img.height).data, iw = img.width, ih = img.height
    const g = h.mesh.geometry, n = g.attributes.position.count, idx = g.index!, T = g.attributes.uv, P = new Float32Array(n * 3), v = new THREE.Vector3(), nails = g.groups[1]
    for (let i = 0; i < n; i++) { h.mesh.getVertexPosition(i, v); v.applyMatrix4(h.mesh.matrixWorld); P.set([v.x, v.y, v.z], i * 3) }
    const cell = 0.0003, x0 = -0.105, z0 = -0.205, W = 680, H = 744, Z = new Float32Array(W * H).fill(9), crease = new Float32Array(W * H)
    for (let t = 0; t < idx.count; t += 3) {
      if (nails && t >= nails.start && t < nails.start + nails.count) continue
      const ia = idx.getX(t), ib = idx.getX(t + 1), id = idx.getX(t + 2), a = ia * 3, b = ib * 3, d = id * 3
      const ax = (P[a] - x0) / cell, ay = (P[a + 2] - z0) / cell, bx = (P[b] - x0) / cell, by = (P[b + 2] - z0) / cell, dx = (P[d] - x0) / cell, dy = (P[d + 2] - z0) / cell
      const area = (bx - ax) * (dy - ay) - (dx - ax) * (by - ay)
      if (Math.abs(area) < 1e-9) continue
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, dy))); y <= Math.min(H - 1, Math.ceil(Math.max(ay, by, dy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, dx))); x <= Math.min(W - 1, Math.ceil(Math.max(ax, bx, dx))); x++) {
        const u = ((bx - x) * (dy - y) - (dx - x) * (by - y)) / area, w = ((dx - x) * (ay - y) - (ax - x) * (dy - y)) / area, q = 1 - u - w
        if (u < -0.01 || w < -0.01 || q < -0.01) continue
        const h2 = u * P[a + 1] + w * P[b + 1] + q * P[d + 1], at = y * W + x
        if (h2 >= Z[at]) continue
        Z[at] = h2
        const tu = Math.min(iw - 1, Math.max(0, Math.round((u * T.getX(ia) + w * T.getX(ib) + q * T.getX(id)) * iw))), tv = Math.min(ih - 1, Math.max(0, Math.round((u * T.getY(ia) + w * T.getY(ib) + q * T.getY(id)) * ih)))
        crease[at] = (0.9 - px[(tv * iw + tu) * 4] / 255) * 0.7
      }
    }
    h.dispose()
    let low = 9
    for (let i = 0; i < n; i++) if (P[i * 3 + 2] < -0.03) low = Math.min(low, P[i * 3 + 1])
    return { W, H, low, tip: [tip.x, tip.z], z: Array.from(Z, (q) => (q > 8 ? 0 : Math.round(q * 1e6))), crease: Array.from(crease, (q) => Math.round(q * 1000)) }
  },
}
;(window as any).bench = bench
await st.ready()
st.look({ fade: 0 })
