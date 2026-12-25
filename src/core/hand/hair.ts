// Fine hair on the forearm, the back of the hand and the first finger bones. One ribbon per hair, skinned like the
// arm it grows from, never thinner than a pixel so it fades instead of crawling.
import * as THREE from 'three/webgpu'
import {
  attribute, cameraProjectionMatrix, cross, float, mix, modelViewMatrix, normalLocal, normalize, positionGeometry, positionLocal, positionViewDirection, screenSize, smoothstep, step,
  tangentLocal, transformNormalToView, varying, vec4,
} from 'three/tsl'
import type { Asset } from './asset'
import type { Side, SkinTone, SkinUniforms } from './types'

type N = any
const SEGMENTS = 5
const COLOR: Record<SkinTone, string> = { porcelain: '#6b4a2e', fair: '#4a3220', olive: '#2a1c13', brown: '#1a110c', deep: '#120c09' }

/** repeatable numbers: every hand grows the same hair */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

function grow(asset: Asset, side: Side) {
  const g = asset.geometry, P = g.attributes.position.array, Nn = g.attributes.normal.array, S = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, I = g.index!.array
  const skin = asset.header.groups.find((x) => x.name === 'skin')!, s = side === 'left' ? -1 : 1, rnd = dice(11)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3(), comb = new THREE.Vector3(), p = new THREE.Vector3()
  const pos: number[] = [], nor: number[] = [], tan: number[] = [], strand: number[] = [], si: number[] = [], sw: number[] = [], tri: number[] = []
  // hairs per square metre: thick up the arm and on the little-finger side, a few on the hand and fingers
  const density = (x: number, y: number, z: number, ny: number) => {
    const back = Math.min(1, Math.max(0, (ny + 0.35) / 0.8)), out = 0.5 + 0.5 * Math.tanh((x * s) / 0.018)
    if (z > 0.012) return 210000 * back * (0.45 + 0.55 * out) * Math.min(1, 0.35 + z / 0.09)
    if (z > -0.072) return ny > 0.35 ? 62000 * (0.12 + 0.88 * out) * Math.min(1, Math.max(0.25, (z + 0.072) / 0.05)) : 0
    if (z > -0.118 && z < -0.094 && x * s > -0.034) return ny > 0.72 ? 60000 : 0
    return 0
  }
  for (let i = skin.start; i < skin.start + skin.count; i += 3) {
    const [i0, i1, i2] = [I[i], I[i + 1], I[i + 2]]
    a.fromArray(P, i0 * 3); b.fromArray(P, i1 * 3); c.fromArray(P, i2 * 3)
    if (a.z > 0.26) continue
    const area = e.subVectors(b, a).cross(p.subVectors(c, a)).length() / 2
    let want = density(a.x, a.y, a.z, Nn[i0 * 3 + 1]) * area
    for (want += rnd(); want >= 1; want--) {
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v }
      p.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v)
      n.fromArray(Nn, i0 * 3).multiplyScalar(1 - u - v).addScaledVector(e.fromArray(Nn, i1 * 3), u).addScaledVector(e.fromArray(Nn, i2 * 3), v).normalize()
      const arm = p.z > 0.012, whirl = (rnd() - 0.5) * 0.9 + Math.sin(p.z * 60 + p.x * 90) * 0.25
      comb.set(s * (0.75 + whirl * 0.5), -0.15, -0.8 + whirl * 0.4).addScaledVector(n, -comb.dot(n)).normalize()
      const size = (arm ? 0.0055 + 0.0085 * rnd() ** 1.5 : p.z > -0.072 ? 0.003 + 0.004 * rnd() : 0.0025 + 0.003 * rnd()), base = pos.length / 3, r = rnd(), thick = (arm ? 0.000034 : 0.000026) * (0.6 + 0.8 * rnd())
      const near = u + v < 0.5 ? i0 : u > v ? i1 : i2
      for (let k = 0; k <= SEGMENTS; k++) for (const w of [-1, 1]) {
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); tan.push(comb.x, comb.y, comb.z, r); strand.push(k / SEGMENTS, w * thick, size)
        for (let q = 0; q < 4; q++) { si.push(S[near * 4 + q]); sw.push(W[near * 4 + q]) }
      }
      for (let k = 0; k < SEGMENTS; k++) { const o = base + k * 2; tri.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
    }
  }
  const h = new THREE.BufferGeometry()
  h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); h.setAttribute('tangent', new THREE.Float32BufferAttribute(tan, 4))
  h.setAttribute('strand', new THREE.Float32BufferAttribute(strand, 3)); h.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); h.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  h.setIndex(tri); h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox
  return h
}

function hairMaterial(tone: SkinTone, u: SkinUniforms, covered: N) {
  const m = new THREE.MeshStandardNodeMaterial({ color: COLOR[tone], roughness: 0.62, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const strand = attribute('strand', 'vec3') as N, t = strand.x, size = strand.z.mul(step((positionGeometry as N).z, covered.add(0.003))), dice4 = attribute('tangent', 'vec4') as N, r = dice4.w
  const up = (u.hair as N).max((u.goosebumps as N).mul(0.45)).toVar()
  const n = (normalLocal as N).normalize(), comb = (tangentLocal as N).normalize()
  const lie = mix(r.mul(0.22).add(0.2), r.mul(0.3).add(1.18), up), away = cross(n, comb).mul(r.mul(7).fract().sub(0.5).mul(0.55))
  // leaves the skin at an angle, then settles back toward it unless it is standing
  const dir = (k: N): N => normalize(comb.mul(lie.cos()).add(n.mul(lie.sin().mul(float(1).sub(k.mul(mix(1.15, 0.25, up)))))).add(away.mul(k)))
  const at = (k: N) => (positionLocal as N).add(dir(k.mul(0.5)).mul(size).mul(k)).add(n.mul(0.00005))
  const p = at(t).toVar() as N, next = at(t.add(0.05)).toVar() as N
  const vp = (modelViewMatrix as N).mul(vec4(p, 1)).xyz.toVar(), along = (modelViewMatrix as N).mul(vec4(next.sub(p), 0)).xyz.normalize().toVar()
  const across = (cross(along, vp.normalize()) as N).normalize(), pixel = vp.z.negate().mul(2).div((cameraProjectionMatrix as N).element(1).element(1)).div(screenSize.y)
  const half = strand.y.abs().mul(float(1).sub(t.mul(0.75))), drawn = half.max(pixel.mul(0.55))
  m.vertexNode = (cameraProjectionMatrix as N).mul(vec4(vp.add(across.mul(strand.y.sign()).mul(drawn)), 1))
  const cover = varying(half.div(drawn), 'hairCover') as N, T = varying(along, 'hairAlong') as N, k = varying(t, 'hairAt') as N
  m.opacityNode = cover.mul(smoothstep(1.02, 0.55, k)).mul(0.95)
  const V = positionViewDirection as N
  m.normalNode = normalize(V.sub(T.mul(V.dot(T))).add((transformNormalToView(normalLocal) as N).mul(0.6)))
  return m
}

export function hairMesh(asset: Asset, side: Side, tone: SkinTone, u: SkinUniforms, covered: N, skeleton: THREE.Skeleton, like?: THREE.Material) {
  const mesh = new THREE.SkinnedMesh(grow(asset, side), like ?? hairMaterial(tone, u, covered))
  mesh.name = 'hair'; mesh.receiveShadow = true; mesh.renderOrder = 1
  mesh.bind(skeleton, new THREE.Matrix4())
  return mesh
}
