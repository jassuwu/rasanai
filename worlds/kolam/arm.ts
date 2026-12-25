// The rest of the arm: where the elbow has to be for this hand and this pair of eyes, and a cotton sleeve over it.
import * as THREE from 'three/webgpu'
import { attribute, float, mix, smoothstep, vec2, vec3 } from 'three/tsl'
import { clamp } from '@core/feel'
import type { Hand } from '@core/hand'
import { vnoise } from './flour'

/** The upper sleeve is longer than an arm, so that however far the hand goes its end stays behind the eyes. */
const UPPER = 0.27, HEM = -0.066, END = 0.85
const ROUND = 56, RINGS = 64

export interface Arm {
  mesh: THREE.SkinnedMesh
  /** where the elbow goes. Call before the hand updates; the shoulder hangs from the camera */
  aim(camera: THREE.Camera, away: number): void
  /** pulls the cloth over the arm. Call after the hand has updated, or a quick hand leaves its sleeve behind */
  dress(): void
}

/** The forearm's own bone, and the matrix that takes the resting skin into it. Things tied to an arm hang from this. */
export function forearm(h: Hand) {
  const name = h.capsules().find((c) => c.finger === 'arm')!.joint
  const i = h.mesh.skeleton.bones.findIndex((b) => b.name === name)
  return { bone: h.mesh.skeleton.bones[i], rest: h.mesh.skeleton.boneInverses[i] }
}

/** The outline of the skin `at` metres up the forearm, the way it is bent now: a middle, and the distance out from it all
 * the way round. In the forearm's resting space. */
export function outline(h: Hand, at: number, n = 40) {
  h.root.updateWorldMatrix(true, true)
  const { bone, rest } = forearm(h), skin = h.mesh.geometry.attributes.position, v = new THREE.Vector3()
  const back = bone.matrixWorld.clone().multiply(rest).invert().multiply(h.mesh.matrixWorld)
  const xs: number[] = [], ys: number[] = []
  for (let i = 0; i < skin.count; i++) {
    v.fromBufferAttribute(skin, i)
    if (Math.abs(v.z - at) > 0.03) continue
    h.mesh.applyBoneTransform(i, v).applyMatrix4(back)
    if (Math.abs(v.z - at) < 0.007) { xs.push(v.x); ys.push(v.y) }
  }
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2
  let r = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let far = 0; for (let i = 0; i < xs.length; i++) { const dx = xs[i] - x, dy = ys[i] - y, l = Math.hypot(dx, dy); if ((dx * c + dy * s) / l > 0.965) far = Math.max(far, l) } return far })
  for (let pass = 0; pass < 2; pass++) r = r.map((q, k) => (r[(k + n - 1) % n] + q * 2 + r[(k + 1) % n]) / 4)
  return { x, y, r }
}

export function makeArm(h: Hand): Arm {
  // how thick this arm is where the sleeve begins, measured on the arm itself
  h.root.updateWorldMatrix(true, true)
  const cap = () => h.capsules().find((c) => c.finger === 'arm')!
  const skin = h.mesh.geometry.attributes.position
  let tail = 0
  for (let i = 0; i < skin.count; i++) tail = Math.max(tail, skin.getZ(i))
  const fore = tail - 0.005
  // the skin stops a little way inside the sleeve; at the bend it would come out through the cloth
  const tri = h.mesh.geometry.index
  if (tri) {
    const cutAt = fore + HEM + 0.012
    for (let i = 0; i < tri.count; i += 3) if (Math.min(skin.getZ(tri.getX(i)), skin.getZ(tri.getX(i + 1)), skin.getZ(tri.getX(i + 2))) > cutAt) { tri.setX(i + 1, tri.getX(i)); tri.setX(i + 2, tri.getX(i)) }
    tri.needsUpdate = true
  }
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9
  for (let i = 0; i < skin.count; i++) {
    const z = skin.getZ(i)
    if (z < fore + HEM - 0.02 || z > fore + HEM + 0.035) continue
    x0 = Math.min(x0, skin.getX(i)); x1 = Math.max(x1, skin.getX(i)); y0 = Math.min(y0, skin.getY(i)); y1 = Math.max(y1, skin.getY(i))
  }
  const rx = x1 > x0 ? clamp((x1 - x0) / 2, 0.03, 0.06) : 0.045, ry = Math.max(rx * 0.9, y1 > y0 ? clamp((y1 - y0) / 2, 0.028, 0.056) : 0.042)
  // the skin's middle at the hem, seen from the line that runs through the arm
  const bone = forearm(h), F = new THREE.Matrix4(), I = new THREE.Matrix4()
  const pose = () => F.multiplyMatrices(bone.bone.matrixWorld, bone.rest)
  pose(); I.copy(F).invert()
  const a0 = cap().a.clone().applyMatrix4(I), b0 = cap().b.clone().applyMatrix4(I), k0 = (fore + HEM - a0.z) / (b0.z - a0.z || 1)
  const cx = (x0 + x1) / 2 - (a0.x + (b0.x - a0.x) * k0), cy = (y0 + y1) / 2 - (a0.y + (b0.y - a0.y) * k0)

  const pos: number[] = [], cloth: number[] = [], at: number[] = [], w: number[] = [], ix: number[] = []
  const row = (z: number, inside: number) => {
    const deep = z - HEM
    for (let i = 0; i <= ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
      // cotton stands away from the arm at the hem, hangs from the top of it, and gathers in the bend of the elbow
      const slack = 0.0052 + 0.005 * Math.max(0, -s) + 0.004 * Math.exp(-((deep / 0.02) ** 2))
      const bend = Math.exp(-((z / 0.055) ** 2)), inner = Math.max(0, -c * 0.4 + 0.6)
      const fold = Math.sin(z * 165 + Math.sin(a) * 1.3 + Math.sin(a * 2 + 1) * 0.7) * 0.0032 * bend * inner
        + Math.sin(a * 5 + z * 21 + Math.sin(z * 31) * 1.2) * 0.0019 * clamp(deep / 0.05) + Math.sin(a * 3 - z * 34 + 2) * 0.0021 * clamp(deep / 0.08)
      const more = clamp((z + 0.02) / 0.3) * 0.004
      const r = slack + fold + more - inside
      pos.push(c * (rx + r), s * (ry + r) - 0.002, z)
      cloth.push(i / ROUND, deep, inside > 0 ? 1 : 0)
      const u = clamp((z + 0.05) / 0.1)
      if (u < 0.5) { at.push(0, 1, 0, 0); w.push(1 - u * 2, u * 2, 0, 0) } else { at.push(1, 2, 0, 0); w.push(2 - u * 2, u * 2 - 1, 0, 0) }
    }
  }
  row(HEM + 0.03, 0.0018); row(HEM + 0.003, 0.0016); row(HEM, 0.0008)
  for (let j = 0; j <= RINGS; j++) row(HEM + 0.0006 + (END - HEM) * (j / RINGS) ** 1.7, 0)
  const rows = RINGS + 4
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < ROUND; i++) { const o = j * (ROUND + 1) + i, n = o + ROUND + 1; ix.push(o, n, o + 1, o + 1, n, n + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('cloth', new THREE.Float32BufferAttribute(cloth, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(at, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4))
  g.setIndex(ix); g.computeVertexNormals()
  const n = g.attributes.normal
  for (let j = 0; j < rows; j++) { const a = j * (ROUND + 1), b = a + ROUND, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l) }

  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.92, sheen: 0.7, sheenRoughness: 0.5, side: THREE.DoubleSide, specularIntensity: 0.3 })
  m.sheenColor.set('#6d8a84')
  const q: any = attribute('cloth', 'vec3')
  const thread = vnoise(vec2(q.x.mul(900), q.y.mul(420))).mul(0.5).add(vnoise(vec2(q.x.mul(240), q.y.mul(2600))).mul(0.5))
  const worn = vnoise(vec2(q.x.mul(9), q.y.mul(24)))
  const line = (y: number) => smoothstep(0.0007, 0.0003, q.y.sub(y).abs()).mul(smoothstep(0.2, 0.4, q.x.mul(150).fract().sub(0.5).abs()))
  // handloom, dyed once and washed a hundred times
  m.colorNode = mix(vec3(0.028, 0.082, 0.082), vec3(0.075, 0.15, 0.142), thread.mul(0.6).add(worn.mul(0.4))).mul(mix(float(1), float(0.35), q.z)).add(line(0.0165).mul(0.07))
  const mesh = new THREE.SkinnedMesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  const bones = [new THREE.Bone(), new THREE.Bone(), new THREE.Bone()]
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()))
  mesh.add(...bones)
  mesh.bind(skeleton, new THREE.Matrix4())

  const S = new THREE.Vector3(), joint = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), d = new THREE.Vector3(), pole = new THREE.Vector3(), right = new THREE.Vector3(), ahead = new THREE.Vector3(), over = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4()
  h.elbow = E
  return {
    mesh,
    aim(camera, away) {
      right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize()
      ahead.crossVectors(up, right)
      const c = cap()
      W.copy(c.a)
      S.copy(camera.position).addScaledVector(right, 0.25)
      S.y -= 0.29
      // on its way out the whole arm is drawn back past the ear, or the sleeve would sweep across the eyes
      S.addScaledVector(right, away * 0.55).addScaledVector(ahead, away * -0.75)
      joint.copy(S)
      d.copy(W).sub(S)
      let L = d.length()
      const most = (fore + UPPER) * 0.965
      // the shoulder goes along when the arm is not long enough
      if (L > most) { S.addScaledVector(d, (L - most) / L); L = most; d.copy(W).sub(S) }
      d.divideScalar(L)
      const along = clamp((UPPER * UPPER - fore * fore + L * L) / (2 * L), -UPPER, UPPER), off = Math.sqrt(Math.max(0, UPPER * UPPER - along * along))
      pole.copy(right).multiplyScalar(1).addScaledVector(up, -0.35).addScaledVector(ahead, -0.25)
      pole.addScaledVector(d, -pole.dot(d)).normalize()
      E.copy(S).addScaledVector(d, along).addScaledVector(pole, off)
      E.y = Math.max(E.y, 0.075)
    },
    dress() {
      // forearm, bend, upper arm
      const c = cap()
      W.copy(c.a)
      d.copy(c.b).sub(W).normalize()
      const at = pole.copy(W).addScaledVector(d, fore)
      // the cloth turns with the arm inside it
      over.setFromMatrixColumn(pose(), 1)
      bones[0].quaternion.setFromRotationMatrix(M.lookAt(d, S0, over))
      at.add(over.set(cx, cy, 0).applyQuaternion(bones[0].quaternion))
      bones[0].position.copy(at)
      d.copy(joint).sub(at).normalize()
      bones[2].position.copy(at); bones[2].quaternion.setFromRotationMatrix(M.lookAt(d, S0, up))
      bones[1].position.copy(at); bones[1].quaternion.copy(bones[0].quaternion).slerp(bones[2].quaternion, 0.5)
    },
  }
}
const S0 = new THREE.Vector3()
