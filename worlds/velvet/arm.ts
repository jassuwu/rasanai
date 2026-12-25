import * as THREE from 'three/webgpu'
import { clamp, damp, smooth } from '@core/feel'
import type { Hand } from '@core/hand'
import { noise2 } from './sofa'

const UPPER = 0.29, FORE = 0.285
const SIDES = 48, BENT = 30, TAIL = 12, RINGS = BENT + TAIL, TUCK = 5
/** Above the elbow the arm is twice as far round, so in the crease the ribs start again, twice as many. */
const SEAM = 11
/** How far behind the wrist there is still skin to be seen, looking up the cuff. */
const SKIN = 0.1

/**
 * The rest of the arm. The hand ends at the elbow, but you look down your own sleeve all the way to the shoulder, so
 * the knitting carries on from the last row of the hand's sleeve, round the elbow and up out of sight.
 */
export function arm(h: Hand, camera: THREE.Camera) {
  const sleeve = h.root.getObjectByName('sleeve') as THREE.SkinnedMesh | undefined
  short(h.mesh)
  // Dark wool: what light its fluff catches is dark too, and nobody can see it. Without it the shader is a good deal shorter.
  const wool = sleeve?.material as THREE.MeshPhysicalNodeMaterial | undefined
  if (wool) wool.sheen = 0
  const shoulder = new THREE.Vector3(), own = new THREE.Vector3(), behind = new THREE.Vector3(), hip = new THREE.Vector3(), elbow = new THREE.Vector3(0.62, 0.74, -0.1), want = new THREE.Vector3()
  const f = new THREE.Vector3(), r = new THREE.Vector3(), d = new THREE.Vector3(), pole = new THREE.Vector3(), wrist = new THREE.Vector3()
  h.elbow = elbow
  let first = true

  /** Where the elbow has to be for this hand to be on this shoulder. */
  function bend(dt: number) {
    camera.getWorldDirection(f); f.y = 0; f.normalize()
    r.set(-f.z, 0, f.x)
    shoulder.copy(camera.position).addScaledVector(r, 0.34).addScaledVector(f, -0.1); shoulder.y -= 0.3
    // a long reach takes the shoulder into the picture, so the cloth goes on from there to a place behind your eye
    behind.copy(camera.position).addScaledVector(r, 0.38).addScaledVector(f, -0.35); behind.y -= 0.42
    h.root.getWorldPosition(wrist)
    d.copy(wrist).sub(own.copy(shoulder))
    // past arm's length you lean into it
    const over = d.length() - (UPPER + FORE) * 0.94
    if (over > 0) { shoulder.addScaledVector(d.normalize(), over); d.copy(wrist).sub(shoulder) }
    const l = Math.max(d.length(), 0.12), a = clamp((UPPER * UPPER - FORE * FORE + l * l) / (2 * l), -UPPER, UPPER), out = Math.sqrt(Math.max(UPPER * UPPER - a * a, 0))
    d.normalize()
    pole.copy(r).multiplyScalar(0.55); pole.y -= 0.8; pole.addScaledVector(d, -pole.dot(d)).normalize()
    want.copy(shoulder).addScaledVector(d, a).addScaledVector(pole, out)
    want.y = Math.max(want.y, 0.56)
    want.z = Math.max(want.z, -0.12)
    if (first) { elbow.copy(want); first = false } else for (const k of ['x', 'y', 'z'] as const) elbow[k] = damp(elbow[k], want[k], 13, dt)
    // That decides the elbow. The sleeve still comes from beside you: a shoulder that went along would lie across the drawing.
    shoulder.lerp(own, 0.9)
  }
  if (!sleeve) return { bend, follow() {}, shoulder }

  // ---------- the shared sleeve's last rows, in the forearm's own space
  const src = sleeve.geometry.attributes.position, AROUND = 97, rows = src.count / AROUND
  const joint = (sleeve.geometry.attributes.skinIndex as THREE.BufferAttribute).getX(src.count - 1)
  const bone = sleeve.skeleton.bones[joint], inverse = sleeve.skeleton.boneInverses[joint]
  const edge: THREE.Vector3[][] = [], mids: THREE.Vector3[] = []
  for (let i = 0; i < TUCK; i++) {
    const row = rows - 1 - (TUCK - 1 - i) * 3, ring: THREE.Vector3[] = [], mid = new THREE.Vector3()
    for (let k = 0; k <= SIDES; k++) { const v = new THREE.Vector3().fromBufferAttribute(src, row * AROUND + ((k * 2) % 96)).applyMatrix4(inverse); ring.push(v); if (k < SIDES) mid.addScaledVector(v, 1 / SIDES) }
    edge.push(ring); mids.push(mid)
  }

  const count = RINGS * (SIDES + 1)
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), cloth = new Float32Array(count * 3)
  const index: number[] = []
  for (let j = 0; j < RINGS; j++) for (let k = 0; k <= SIDES; k++) {
    const e = j * (SIDES + 1) + k
    cloth[e * 3] = (k / SIDES) * (j > SEAM ? 0.34 : 0.19); cloth[e * 3 + 1] = 0.235 + j * 0.0125 + Math.max(0, j - BENT) * 0.02; cloth[e * 3 + 2] = 2
    if (j < RINGS - 1 && k < SIDES) index.push(e, e + SIDES + 1, e + 1, e + 1, e + SIDES + 1, e + SIDES + 2)
  }
  const g = new THREE.BufferGeometry()
  const P = new THREE.BufferAttribute(pos, 3), N = new THREE.BufferAttribute(nor, 3)
  P.setUsage(THREE.DynamicDrawUsage); N.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('cloth', new THREE.BufferAttribute(cloth, 3)); g.setIndex(index)
  // Nothing here bends by bones, but with the same attributes and as many bones, all of them at rest, it is the same shader as the
  // sleeve on the hand, and that is one of the longest in the room.
  const none = new Uint16Array(count * 4), whole = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) whole[i * 4] = 1
  g.setAttribute('skinIndex', new THREE.BufferAttribute(none, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(whole, 4))
  const mesh = new THREE.SkinnedMesh(g, sleeve.material as THREE.Material), rest = sleeve.skeleton.bones.map(() => new THREE.Bone())
  mesh.bind(new THREE.Skeleton(rest, rest.map(() => new THREE.Matrix4())), new THREE.Matrix4())
  mesh.name = 'upper sleeve'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true
  h.root.parent!.add(mesh)

  const v = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3(), t = new THREE.Vector3(), t0 = new THREE.Vector3(), c0 = new THREE.Vector3(), knee = new THREE.Vector3(), q = new THREE.Quaternion(), prev = new THREE.Vector3()
  const spokes = Array.from({ length: SIDES + 1 }, () => new THREE.Vector3())
  const radius = new Float32Array(SIDES + 1)

  /** After the hand has moved: knits the rest of the sleeve on. */
  function follow() {
    mesh.visible = h.root.visible
    if (!mesh.visible) return
    for (let i = 0; i < TUCK; i++) {
      c.copy(mids[i]).applyMatrix4(bone.matrixWorld)
      if (i === TUCK - 1) { c0.copy(c); t0.copy(c).sub(prev).normalize() } else prev.copy(c)
      const puff = i === 0 ? -0.004 : 0.0012 + i * 0.0004
      for (let k = 0; k <= SIDES; k++) {
        v.copy(edge[i][k]).applyMatrix4(bone.matrixWorld)
        o.copy(v).sub(c); const l = o.length(); o.divideScalar(l)
        v.addScaledVector(o, puff).toArray(pos, (i * (SIDES + 1) + k) * 3)
        if (i === TUCK - 1) { spokes[k].copy(o); radius[k] = l + puff }
      }
    }
    // then a soft corner at the elbow and away to the shoulder
    knee.copy(c0).addScaledVector(t0, 0.12)
    prev.copy(t0)
    const bentness = 1 - clamp(t0.dot(t.copy(shoulder).sub(knee).normalize()))
    hip.copy(shoulder).sub(knee).normalize().multiplyScalar(shoulder.distanceTo(behind) * 0.45).add(shoulder)
    for (let j = TUCK; j < RINGS; j++) {
      const upper = j < BENT, a = upper ? c0 : shoulder, b = upper ? knee : hip, z = upper ? shoulder : behind
      const k0 = upper ? (j - TUCK + (j > SEAM ? 0 : 1)) / (BENT - TUCK - 1) : (j - BENT + 1) / TAIL, e = 1 - k0, s = upper ? k0 : 1
      c.copy(a).multiplyScalar(e * e).addScaledVector(b, 2 * e * k0).addScaledVector(z, k0 * k0)
      t.copy(b).sub(a).multiplyScalar(e).addScaledVector(o.copy(z).sub(b), k0).normalize()
      q.setFromUnitVectors(prev, t); prev.copy(t)
      const blend = smooth(s, 0, 0.4), R = 0.046 - 0.004 * s + (upper ? 0 : 0.006 * k0), creased = Math.exp(-((s - 0.22) ** 2) / 0.035) * (0.3 + bentness * 0.7)
      for (let k = 0; k <= SIDES; k++) {
        const x = (k % SIDES) / SIDES
        spokes[k].applyQuaternion(q)
        const wave = noise2(Math.cos(x * 6.2832) * 1.6 + 9, Math.sin(x * 6.2832) * 1.6 + s * 9) * 0.005 + Math.sin(s * 54 + Math.cos(x * 6.2832) * 2.4) * 0.0022 * creased
        v.copy(c).addScaledVector(spokes[k], radius[k] * (1 - blend) + R * blend + wave * smooth(s, 0, 0.12)).toArray(pos, (j * (SIDES + 1) + k) * 3)
      }
    }
    const w = SIDES + 1
    for (let j = 0; j < RINGS; j++) for (let k = 0; k <= SIDES; k++) {
      const u0 = (j * w + ((k - 1 + SIDES) % SIDES)) * 3, u1 = (j * w + ((k + 1) % SIDES)) * 3, a0 = (Math.max(0, j - 1) * w + k) * 3, a1 = (Math.min(RINGS - 1, j + 1) * w + k) * 3
      const ax = pos[u1] - pos[u0], ay = pos[u1 + 1] - pos[u0 + 1], az = pos[u1 + 2] - pos[u0 + 2], bx = pos[a1] - pos[a0], by = pos[a1 + 1] - pos[a0 + 1], bz = pos[a1 + 2] - pos[a0 + 2]
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = turn / (Math.hypot(nx, ny, nz) || 1), n = (j * w + k) * 3
      nor[n] = nx * l; nor[n + 1] = ny * l; nor[n + 2] = nz * l
    }
    P.needsUpdate = N.needsUpdate = true
  }
  // which way round the rows were knitted decides which side is out
  let turn = 1
  {
    const a = edge[2][0], b = edge[2][1], m = mids[2], along = new THREE.Vector3().copy(mids[3]).sub(m)
    const n = new THREE.Vector3().copy(b).sub(a).cross(along)
    if (n.dot(v.copy(a).sub(m)) < 0) { turn = -1; for (let i = 0; i < index.length; i += 3) { const x = index[i]; index[i] = index[i + 1]; index[i + 1] = x } g.setIndex(index) }
  }
  return { bend, follow, shoulder }
}

/** Nobody sees an arm inside a sleeve, except where it comes through the knitting. */
function short(mesh: THREE.SkinnedMesh) {
  const from = mesh.geometry, z = from.attributes.position, idx = from.index!, keep: number[] = []
  const g = new THREE.BufferGeometry()
  // skin and nails are two materials on one mesh, so each keeps its own run of triangles
  for (const part of from.groups.length ? from.groups : [{ start: 0, count: idx.count, materialIndex: 0 }]) {
    const start = keep.length
    for (let i = part.start; i < part.start + part.count; i += 3) if (Math.min(z.getZ(idx.getX(i)), z.getZ(idx.getX(i + 1)), z.getZ(idx.getX(i + 2))) < SKIN) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
    if (from.groups.length) g.addGroup(start, keep.length - start, part.materialIndex)
  }
  Object.assign(g.attributes, from.attributes)
  g.morphAttributes = from.morphAttributes; g.morphTargetsRelative = from.morphTargetsRelative
  g.boundingSphere = from.boundingSphere; g.boundingBox = from.boundingBox
  g.setIndex(keep)
  mesh.geometry = g
}
