// Small joinery: bevelled boards, turned profiles, box mapping in real metres.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** Lays a texture on by the direction each face looks, `metres` of world per tile, so grain never stretches. */
export function boxUV(g: THREE.BufferGeometry, metres: number | [number, number] = 1, turn = false, slide = 0): THREE.BufferGeometry {
  const [mx, my] = typeof metres === 'number' ? [metres, metres] : metres
  const p = g.attributes.position, n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    let u = x, v = y
    if (ay >= ax && ay >= az) { u = x; v = -z } else if (ax >= az) { u = z; v = y }
    if (turn) { const t = u; u = v; v = -t }
    uv[i * 2] = u / mx + slide
    uv[i * 2 + 1] = v / my + slide * 0.37
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** A board with softened edges, centred on its own middle. */
export function board(w: number, h: number, d: number, r = 0.004) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
  return g.index ? g.toNonIndexed() : g
}
export const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
  return g.translate(x, y, z)
}
export function join(...list: THREE.BufferGeometry[]) {
  const flat = list.map((g) => {
    const f = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'uv'].includes(k)) f.deleteAttribute(k)
    return f
  })
  return mergeGeometries(flat, false)!
}

/** A moulding: a profile (outwards, up) swept along a straight run in x, facing +z. */
export function moulding(length: number, profile: [number, number][]) {
  const shape = new THREE.Shape(profile.map(([a, b]) => new THREE.Vector2(a, b)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 })
  // extruded along z with the profile in xy: turn so length runs along x and outwards is +z
  g.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)))
  g.translate(length / 2, 0, 0)
  return g
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], cast = true) {
  const o = new THREE.Mesh(g, m as any)
  o.castShadow = cast
  o.receiveShadow = true
  return o
}

/** A picture drawn by code: labels, chalk, paper. */
export function draw(w: number, h: number, f: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  f(canvas.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}
