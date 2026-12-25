import * as THREE from 'three/webgpu'
import { float, mix, normalMap, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl'
import { clamp, smooth } from '@core/feel'
import type { Hand } from '@core/hand'

/** Metres from the wrist to the roll of the sleeve, and to the elbow. */
const ROLL_AT = 0.196
const ELBOW = 0.262

/** The middle of the borrowed forearm, which wanders off its own axis on the way up: x and y by every 2 cm from the wrist. */
const MIDDLE = [[-1, -2], [-4, -1], [-5, -2], [-6, -2], [-9, -3], [-13, -5], [-16, -6], [-19, -7], [-23, -8], [-25, -8], [-28, -9], [-33, -10], [-44, -11], [-56, -15], [-66, -16], [-74, -17], [-80, -16]]
const middle = (z: number, k: 0 | 1) => { const f = clamp(z / 0.02, 0, MIDDLE.length - 1.001), i = Math.floor(f); return (MIDDLE[i][k] + (MIDDLE[i + 1][k] - MIDDLE[i][k]) * (f - i)) / 1000 }
/** Straighter than it came. */
const kept = (z: number, k: 0 | 1) => middle(z, k) * (1 - 0.5 * smooth(z, 0.02, 0.14))

/** A slighter forearm, bare to the roll of the sleeve; what the cloth hides is not drawn, or the elbow would come through it. */
function bare(m: THREE.Mesh) {
  const from = m.geometry, idx = from.index!, g = new THREE.BufferGeometry(), keep: number[] = []
  Object.assign(g.attributes, from.attributes)
  const p = (from.attributes.position as THREE.BufferAttribute).clone(), z = p
  // Skin and nails are two materials on one mesh, so each keeps its own run of triangles.
  for (const part of from.groups.length ? from.groups : [{ start: 0, count: idx.count, materialIndex: 0 }]) {
    const start = keep.length
    for (let i = part.start; i < part.start + part.count; i += 3) if (Math.min(z.getZ(idx.getX(i)), z.getZ(idx.getX(i + 1)), z.getZ(idx.getX(i + 2))) < ROLL_AT + 0.024) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
    if (from.groups.length) g.addGroup(start, keep.length - start, part.materialIndex)
  }
  for (let i = 0; i < p.count; i++) {
    const d = p.getZ(i)
    if (d <= 0.02) continue
    const s = 1 - 0.13 * smooth(d, 0.02, 0.13)
    p.setX(i, kept(d, 0) + (p.getX(i) - middle(d, 0)) * s); p.setY(i, kept(d, 1) + (p.getY(i) - middle(d, 1)) * s)
  }
  g.setAttribute('position', p)
  g.morphAttributes = from.morphAttributes; g.morphTargetsRelative = from.morphTargetsRelative
  g.boundingSphere = from.boundingSphere; g.boundingBox = from.boundingBox
  g.setIndex(keep)
  m.geometry = g
}

/** Along the arm from the lip, how far out, both in mm: tucked under, round the lip, two turns of cloth, then the sleeve. */
const FOLD: [number, number][] = [[30, 41.5], [12, 42], [2, 43], [-1.2, 45], [-1.6, 47.6], [0.4, 50], [5, 51.8], [13, 52.6], [22, 52.2], [27, 51.2], [29.4, 49.4], [30.4, 48.4], [32, 49.6], [37, 51], [44, 51.2], [50, 50.2], [53, 48.2], [54, 47], [57, 47.2]]
const AROUND = 36, UP = 30, ROWS = FOLD.length + UP

const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
/** Smooth noise that closes on itself round the arm. */
const crumple = (a: number, s: number, turns: number) => {
  const x = a * turns, i = Math.floor(x), j = Math.floor(s), u = smooth(x - i), v = smooth(s - j), h = (p: number, q: number) => hash((((i + p) % turns) + turns) % turns + (j + q) * 41)
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v - 0.5
}

/** A bare arm in a shirt with its sleeves rolled: one tube of linen from the roll, round the elbow and up to a shoulder you never see. */
export function arm(h: Hand, weave: THREE.Texture, colour: string) {
  h.root.traverse((c) => { if ((c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry.index) bare(c as THREE.Mesh) })
  h.skin.dusting.value = 0.34
  h.skin.dustColor.value.set('#a09c94')

  const n = ROWS * (AROUND + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), at = new Float32Array(n * 2), rough = new Float32Array(n), idx: number[] = []
  const s = new Float32Array(ROWS), out = new Float32Array(ROWS), cos = new Float32Array(AROUND + 1), sin = new Float32Array(AROUND + 1)
  for (let j = 0; j <= AROUND; j++) { const a = ((j % AROUND) / AROUND) * Math.PI * 2; cos[j] = Math.cos(a); sin[j] = Math.sin(a) }
  let v = 0
  for (let i = 0; i < ROWS; i++) {
    const roll = i < FOLD.length, k = (i - FOLD.length + 1) / UP
    s[i] = roll ? FOLD[i][0] / 1000 : k; out[i] = roll ? FOLD[i][1] / 1000 : 0
    v += i ? (roll ? Math.hypot(FOLD[i][0] - FOLD[i - 1][0], FOLD[i][1] - FOLD[i - 1][1]) / 1000 : 0.016) : 0
    for (let j = 0; j <= AROUND; j++) {
      const w = j / AROUND, o = i * (AROUND + 1) + j
      // Turned-up cloth never lies even: the lip wanders and each turn sags where the hand did not pull it.
      rough[o] = roll ? crumple(w, 3.3, 5) * 0.0045 * smooth(i, 1, 6) + crumple(w + 0.2, i * 0.3, 9) * 0.0016 : crumple(w, k * 9 + Math.sin(w * 6.283) * 0.7, 5) * 0.013 + crumple(w + 0.3, k * 24 + Math.sin(w * 6.283) * 0.9, 8) * 0.0065
      at[o * 2] = w; at[o * 2 + 1] = v
      if (i < ROWS - 1 && j < AROUND) { const e = o + AROUND + 1; idx.push(o, o + 1, e, o + 1, e + 1, e) }
    }
  }
  const g = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(pos, 3), M = new THREE.BufferAttribute(nor, 3)
  P.setUsage(THREE.DynamicDrawUsage); M.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('position', P); g.setAttribute('normal', M); g.setAttribute('uv', new THREE.BufferAttribute(at, 2)); g.setIndex(idx)
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, sheen: 0.25, sheenRoughness: 0.7 })
  m.name = 'rolled sleeve'
  {
    const u = uv(), c = new THREE.Color(colour), t = texture(weave, vec2(u.x.mul(1.15), u.y.mul(3.7)))
    const fold = smoothstep(0.0035, 0.0005, u.y.sub(0.0668).abs()).max(smoothstep(0.003, 0.0005, u.y.sub(0.0925).abs()))
    const hem = smoothstep(0.0011, 0.0003, u.y.sub(0.058).abs()).mul(0.3)
    m.colorNode = vec3(c.r, c.g, c.b).mul(t.r.sub(0.5).mul(0.9).add(t.g.sub(0.5).mul(0.6)).add(1)).mul(float(1).sub(fold.mul(0.45)).sub(hem)).mul(mix(float(0.55), float(1), smoothstep(0.02, 0.034, u.y)))
    m.normalNode = normalMap(t, vec2(1.1))
    m.roughnessNode = float(0.92)
  }
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false

  const bones = h.mesh.skeleton, b = bones.bones.findIndex((x) => /forearm/.test(x.name)), W = new THREE.Matrix4()
  const start = new THREE.Vector3(), elbow = new THREE.Vector3(), along = new THREE.Vector3(), up = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3()
  const q = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0), a = new THREE.Vector3(), r = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
  return {
    mesh,
    /** Fits the cloth to where the forearm really is, after the hand has moved. */
    fit(shoulder: THREE.Vector3) {
      W.multiplyMatrices(bones.bones[b].matrixWorld, bones.boneInverses[b])
      start.set(kept(ROLL_AT, 0), kept(ROLL_AT, 1), ROLL_AT).applyMatrix4(W)
      along.set(kept(ROLL_AT + 0.03, 0), kept(ROLL_AT + 0.03, 1), ROLL_AT + 0.03).applyMatrix4(W).sub(start).normalize()
      elbow.copy(start).addScaledVector(along, ELBOW - ROLL_AT)
      up.copy(shoulder).sub(elbow).normalize()
      a.crossVectors(along, up)
      const bent = a.length()
      if (bent > 0.05) side.copy(a).divideScalar(bent)
      const flat = FOLD[FOLD.length - 1][0] / 1000
      c1.copy(start).addScaledVector(along, flat + 0.05); c2.copy(elbow).addScaledVector(up, 0.11)
      r.copy(start).addScaledVector(along, flat)
      for (let i = 0; i < ROWS; i++) {
        const roll = i < FOLD.length, k = roll ? 0 : s[i] ** 1.35, e = 1 - k
        if (roll) { q.copy(start).addScaledVector(along, s[i]); t.copy(along) } else {
          q.set(0, 0, 0).addScaledVector(r, e * e * e).addScaledVector(c1, 3 * e * e * k).addScaledVector(c2, 3 * e * k * k).addScaledVector(shoulder, k * k * k)
          t.set(0, 0, 0).addScaledVector(r, -3 * e * e).addScaledVector(c1, 3 * e * e - 6 * e * k).addScaledVector(c2, 6 * e * k - 3 * k * k).addScaledVector(shoulder, 3 * k * k).normalize()
        }
        a.crossVectors(t, side).normalize()
        const base = roll ? out[i] : 0.0472 + 0.0065 * smooth(k, 0, 0.2), loose = roll ? 1 : smooth(k, 0, 0.08), near = roll ? 0 : Math.exp(-(((k - 0.2) / 0.16) ** 2)) * (0.3 + bent)
        for (let j = 0; j <= AROUND; j++) {
          const o = i * (AROUND + 1) + j, w = roll ? 0 : near * Math.max(0, -cos[j]) * Math.sin(k * 62 + sin[j] * 1.8) * 0.0042
          const R = Math.max(roll ? 0.0405 : 0.04, base + rough[o] * loose + w), x = q.x + (a.x * cos[j] + side.x * sin[j]) * R, y = q.y + (a.y * cos[j] + side.y * sin[j]) * R, z = q.z + (a.z * cos[j] + side.z * sin[j]) * R
          // The lip is not cut straight either.
          const lip = roll ? rough[o] * 0.9 : 0
          pos[o * 3] = x + along.x * lip; pos[o * 3 + 1] = y + along.y * lip; pos[o * 3 + 2] = z + along.z * lip
        }
      }
      // Its own normals, closed over the seam.
      for (let i = 0; i < ROWS; i++) for (let j = 0; j <= AROUND; j++) {
        const o = i * (AROUND + 1) + j, up1 = (Math.min(ROWS - 1, i + 1) * (AROUND + 1) + j) * 3, dn = (Math.max(0, i - 1) * (AROUND + 1) + j) * 3
        const ne = (i * (AROUND + 1) + ((j + 1) % AROUND)) * 3, pr = (i * (AROUND + 1) + ((j + AROUND - 1) % AROUND)) * 3
        e1.set(pos[up1] - pos[dn], pos[up1 + 1] - pos[dn + 1], pos[up1 + 2] - pos[dn + 2]); e2.set(pos[ne] - pos[pr], pos[ne + 1] - pos[pr + 1], pos[ne + 2] - pos[pr + 2])
        e2.cross(e1).normalize()
        nor[o * 3] = e2.x; nor[o * 3 + 1] = e2.y; nor[o * 3 + 2] = e2.z
      }
      P.needsUpdate = M.needsUpdate = true
    },
  }
}
