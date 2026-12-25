// A concrete stairwell somewhere. One exit sign, and your own shadow going down ahead of you.
import * as THREE from 'three/webgpu'
import { float, fract, mx_noise_float, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { model } from '@core/assets'
import { drift, random, smooth } from '@core/feel'
import type { Hold } from '../body.ts'
import { circle, coat, dress, slab, sweep, yard } from '../kit.ts'
import { aim, glow, once, toss, v, type Place, type Rail } from '../place.ts'

const H = 0.172
const D = 0.285
const W = 1.16

export const stuff = once(async () => {
  const [step, floor, upper, dado, steel, strip, pipe, sofit] = await Promise.all([
    coat('concrete_floor_worn_001', { tint: '#b9b6ae', rough: 0.8, normal: 1.3, scale: 1.3, age: 0.85 }),
    coat('concrete_floor_02', { tint: '#b4b0a6', rough: 0.75, normal: 0.8, age: 0.8 }),
    coat('painted_plaster_wall', { tint: '#c9cbbd', normal: 1.3, scale: 0.9, age: 0.75 }),
    coat('painted_plaster_wall', { tint: '#4f7a6c', rough: 0.36, normal: 1, scale: 0.9, age: 0.7 }),
    coat('blue_metal_plate', { tint: '#c9c4b8', rough: 0.7, normal: 0.5, age: 0.6 }),
    coat('rusty_metal_02', { tint: '#c8c4ba', rough: 0.5, scale: 2, normal: 0.6, age: 0.4 }),
    coat('rusty_metal_02', { tint: '#b04a38', rough: 0.8, age: 0.4 }),
    coat('white_plaster_02', { tint: '#aeb0a6', age: 0.7 }),
  ])
  strip.metalness = 0.75
  return { step, floor, upper, dado, steel, strip, pipe, sofit }
})

function sign() {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#0b7a43'; g.fillRect(0, 0, 512, 256)
  g.fillStyle = '#e9fff2'
  // the running figure, and a door for it
  g.fillRect(300, 40, 150, 176); g.fillStyle = '#0b7a43'; g.fillRect(322, 60, 106, 156)
  g.fillStyle = g.strokeStyle = '#e9fff2'; g.lineCap = g.lineJoin = 'round'
  g.beginPath(); g.arc(212, 62, 19, 0, 7); g.fill()
  const limb = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke() }
  limb(34, 196, 100, 182, 142); limb(17, 204, 94, 240, 112, 262, 94); limb(17, 188, 96, 152, 108, 138, 138); limb(20, 188, 150, 226, 172, 214, 214); limb(20, 178, 150, 156, 186, 112, 190)
  limb(14, 60, 128, 20, 128); limb(14, 40, 106, 18, 128, 40, 150)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function stencil(s: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.font = '700 230px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(s, 128, 140)
  g.clearRect(122, 0, 9, 256)
  return new THREE.CanvasTexture(c)
}

export async function stairwell(seed: number, trick: Place['trick'] = 'early'): Promise<Place> {
  const r = random(seed * 31 + 7)
  const m = await stuff()
  const group = new THREE.Group()
  const y = yard()
  const nA = r.int(7, 10), nB = r.int(8, 11)
  const YL = nB * H, YT = YL + nA * H
  const zL0 = -(nA - 1) * D, zL1 = zL0 - 1.3
  const x0 = -W / 2, x1 = W / 2, xw = 0.2, x2 = x1 + xw, x3 = x2 + W, xb = (x2 + x3) / 2
  const zE = zL0 + (nB - 1) * D
  const zEnd = zE + 4.4
  const zUp = 1.7
  const top = YT + 2.75
  const holds: Hold[] = []
  const add = (x: number, yy: number, z: number, yaw: number, half = 0.42, belief?: number) => holds.push({ x, y: yy, z, yaw, mat: 'concrete', creak: 0, half, belief })
  add(0, YT, 0.72, 0); add(0, YT, 0.14, 0)
  for (let i = 1; i < nA; i++) add(0, YT - i * H, -(i - 0.5) * D - 0.01, 0)
  add(0.06, YL, zL0 - 0.3, -0.5, 0.35); add(0.42, YL, zL0 - 0.72, -1.4, 0.3); add(0.98, YL, zL0 - 0.7, -2.4, 0.3)
  add(xb - 0.02, YL, zL0 - 0.28, -Math.PI, 0.35)
  for (let i = 1; i < nB; i++) add(xb, YL - i * H, zL0 + (i - 0.5) * D + 0.01, -Math.PI)
  add(xb, 0, zE + 0.2, -Math.PI)
  const at = holds.length
  add(xb, 0, zE + 0.56, -Math.PI, 0.42, trick === 'early' ? -H : undefined)
  for (let i = 1; i < 6; i++) add(xb, 0, zE + 0.56 + i * 0.55, -Math.PI)

  // --- cast steps: chipped edges, a dull metal strip let into each, hollows where everyone walks
  const flight = (n: number, xc: number, from: number, zs: number, dir: 1 | -1) => {
    for (let i = 1; i < n; i++) {
      const yy = from - i * H
      const zc = zs + dir * (i - 0.5) * D
      const chip = r() * 90
      y.add(m.step, slab(W, H + 0.1, D + 0.016, { r: 0.009, at: [xc, yy - (H + 0.1) / 2, zc + dir * 0.008], cuts: [26, 1, 3], still: false, tone: r.range(0.88, 1.06), warp: (p, h) => {
        if (p.y < 0) return
        const edge = dir * p.z > h.z - 0.012 ? 1 : 0
        const n2 = Math.sin(p.x * 37 + chip) * Math.sin(p.x * 91 + chip * 2) * Math.sin(p.x * 13 - chip)
        if (edge && n2 > 0.3) { p.y -= (n2 - 0.3) * 0.022; p.z -= dir * (n2 - 0.3) * 0.02 }
        p.y -= Math.exp(-((p.x / 0.26) ** 2)) * 0.004
      } }))
      y.add(m.strip, slab(W - 0.16, 0.006, 0.034, { r: 0.0018, at: [xc, yy - 0.0002, zc + dir * (D / 2 - 0.027)], tone: r.range(0.7, 1.1) }), slab(W - 0.16, 0.0075, 0.004, { r: 0.0015, at: [xc, yy, zc + dir * (D / 2 - 0.036)], tone: 0.8 }))
    }
  }
  flight(nA, 0, YT, 0, -1)
  flight(nB, xb, YL, zL0, 1)
  // landings
  y.add(m.floor, slab(W + 0.02, 0.18, zUp, { at: [0, YT - 0.09, zUp / 2 + 0.004], r: 0.008 }), slab(xw + W + 0.2, 0.18, zUp, { at: [x2 + W / 2 - 0.0, YT - 0.09, zUp / 2 + 0.004 + 0.4], r: 0.008 }))
  y.add(m.floor, slab(x3 - x0, 0.18, 1.3, { at: [(x0 + x3) / 2, YL - 0.09, (zL0 + zL1) / 2], r: 0.008 }))
  y.add(m.strip, slab(W - 0.16, 0.006, 0.034, { r: 0.0018, at: [0, YT + 0.0005, 0.035] }), slab(W - 0.16, 0.006, 0.034, { r: 0.0018, at: [xb, YL + 0.0005, zL0 - 0.03] }))
  y.add(m.floor, slab(x3 - x2 + 0.5, 0.1, zEnd - zE + 0.3, { at: [xb, -0.05, (zE + zEnd) / 2 - 0.12], r: 0.004 }))
  // raking undersides
  const under = (a: THREE.Vector3, b: THREE.Vector3) => { const g = slab(W, 0.02, a.distanceTo(b), { r: 0.002 }); g.applyMatrix4(new THREE.Matrix4().lookAt(a, b, v(0, 1, 0))); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); y.add(m.sofit, g) }
  under(v(0, YT - 0.25, 0.1), v(0, YL - 0.2, zL0 - 0.05)); under(v(xb, YL - 0.25, zL0 - 0.1), v(xb, -0.2, zE - 0.05))
  y.add(m.sofit, slab(0.02, 0.32, zL0 * -1 + 0.2, { at: [x1 + 0.002, 0, 0] , r: 0.002 }).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.atan2(YT - YL, -zL0)).setPosition(0, (YT + YL) / 2 - 0.2, zL0 / 2)))
  y.add(m.sofit, slab(0.02, 0.32, zE - zL0 + 0.2, { at: [x2 - 0.002, 0, 0], r: 0.002 }).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.atan2(YL, zE - zL0)).setPosition(0, YL / 2 - 0.2, (zL0 + zE) / 2)))

  // --- walls: two paints and the line between them, which follows the stairs
  const band = (p: [number, number, number, number, number, number][], face: (s: number, h: number) => THREE.Vector3) => {
    // each entry: distance along, floor, line, ceiling
    for (const [mat, lo, hi] of [[m.dado, 1, 2], [m.upper, 2, 3]] as const) {
      const pos: number[] = [], uvs: number[] = [], idx: number[] = []
      p.forEach((q, i) => {
        for (const k of [lo, hi]) { const w = face(q[0], q[k]); pos.push(w.x, w.y, w.z); uvs.push(q[0] * 1 + 3.3, q[k]) }
        if (i) { const c = i * 2; idx.push(c - 2, c, c - 1, c - 1, c, c + 1) }
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
      y.add(mat, dress(g, { tone: 1 }))
    }
  }
  const L = 1.32
  band([[-zUp, YT - 0.2, YT + L, top, 0, 0], [0, YT - 0.2, YT + L, top, 0, 0], [-zL0, YL - 0.3, YL + L, top, 0, 0], [-zL1, YL - 0.3, YL + L, top, 0, 0]], (s, h) => v(x0, h, -s))
  band([[x0, YL - 0.2, YL + L, top, 0, 0], [x3, YL - 0.2, YL + L, top, 0, 0]], (s, h) => v(s, h, zL1))
  band([[zL1, YL - 0.2, YL + L, top, 0, 0], [zL0, YL - 0.2, YL + L, top, 0, 0], [zE, -0.1, L, top, 0, 0], [zEnd, -0.1, L, top, 0, 0]], (s, h) => v(x3, h, s))
  // lower corridor
  band([[-zEnd, -0.1, L, YT, 0, 0], [-zE + 0.1, -0.1, L, YT, 0, 0]], (s, h) => v(x2 - 0.24, h, -s))
  y.add(m.upper, slab(4, 3.1, 0.05, { at: [0.6, YT + 1.35, zUp + 0.4] }))
  y.add(m.sofit, slab(x3 - x0 + 0.4, 0.05, zUp - zL1 + 1, { at: [(x0 + x3) / 2, top, (zUp + zL1) / 2] }))
  // the door at the bottom, with somebody's light still on behind it
  const dz = zEnd
  y.add(m.dado, slab(0.98, 2.08, 0.05, { at: [xb, 1.055, dz - 0.03], r: 0.006, grain: 'y' }))
  y.add(m.steel, slab(0.07, 2.16, 0.08, { at: [xb - 0.52, 1.08, dz - 0.03] }), slab(0.07, 2.16, 0.08, { at: [xb + 0.52, 1.08, dz - 0.03] }), slab(1.12, 0.07, 0.08, { at: [xb, 2.13, dz - 0.03] }), sweep(circle(0.013, 10), [v(xb - 0.4, 1.02, dz - 0.13), v(xb + 0.4, 1.02, dz - 0.13)]))
  y.add(m.upper, slab(0.8, YT, 0.04, { at: [xb - 0.95, YT / 2, dz] }), slab(0.6, YT, 0.04, { at: [xb + 0.85, YT / 2, dz] }), slab(1.6, YT - 2.1, 0.04, { at: [xb, 2.1 + (YT - 2.1) / 2, dz] }))
  const crack = new THREE.MeshBasicNodeMaterial()
  crack.colorNode = vec3(1, 0.62, 0.3).mul(0.42)
  // and a small wired pane in it, gone brown
  const pane = new THREE.MeshBasicNodeMaterial()
  const g: any = uv()
  const wire = smoothstep(0.06, 0.03, fract(g.x.mul(9)).sub(0.5).abs()).max(smoothstep(0.06, 0.03, fract(g.y.mul(20)).sub(0.5).abs()))
  pane.colorNode = vec3(1, 0.6, 0.28).mul(smoothstep(0.75, 0.05, g.sub(vec2(0.6, 0.75)).length()).mul(0.8).add(0.1)).mul(wire.mul(0.6).oneMinus()).mul(mx_noise_float(g.mul(vec2(5, 11))).mul(0.25).add(0.8)).mul(0.7)
  const look = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.52), pane)
  look.position.set(xb + 0.22, 1.5, dz - 0.0565)
  look.rotation.y = Math.PI
  group.add(look)
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.012, 0.01), crack)
  line.position.set(xb, 0.007, dz - 0.03)
  group.add(line)

  // --- the rail: one bent tube from the top to the bottom, on flat bars
  const rh = 0.95, sA = H / D
  const xa = x1 + 0.035, xc = x2 - 0.035
  const railPts = [v(xa, YT + rh, 0.5), v(xa, YT + rh, 0.06), v(xa, YL + rh + H * 0.5, zL0 - 0.02), v(xa, YL + rh + 0.02, zL0 - 0.15), v(xa + 0.03, YL + rh, zL0 - 0.21), v((xa + xc) / 2, YL + rh, zL0 - 0.235), v(xc - 0.03, YL + rh, zL0 - 0.21), v(xc, YL + rh - 0.01, zL0 - 0.15), v(xc, YL + rh - 0.06, zL0 - 0.02), v(xc, rh + H * 0.5, zE + 0.02), v(xc, rh + 0.02, zE + 0.16), v(xc, rh, zE + 0.3), v(xc, rh, zE + 1.02)]
  y.add(m.steel, sweep(circle(0.021, 16), railPts))
  // the bars stop inside the tube, wherever it is by then
  const inTube = (a: THREE.Vector3, b: THREE.Vector3, z: number) => a.y + (b.y - a.y) * Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z))) - 0.008
  const bar = (x: number, z: number, y0: number, y1: number) => y.add(m.steel, slab(0.012, y1 - y0, 0.032, { r: 0.002, at: [x, (y0 + y1) / 2, z], grain: 'y', tone: r.range(0.8, 1) }))
  for (let z = -0.12; z > zL0 + 0.02; z -= 0.142) bar(xa, z, YT + z * sA - 0.2, inTube(railPts[1], railPts[2], z))
  for (let z = zL0 + 0.1; z < zE; z += 0.142) bar(xc, z, YL - (z - zL0) * sA - 0.2, inTube(railPts[8], railPts[9], z))
  for (const z of [zE + 0.35, zE + 0.68, zE + 1.0]) bar(xc, z, 0, rh - 0.008)
  for (const z of [0.16, 0.44]) bar(xa, z, YT, YT + rh - 0.008)
  const rails: Rail[] = [{ points: railPts, mat: 'metal', radius: 0.021 }]

  // riser pipe, conduit, a box for the wires
  y.add(m.pipe, sweep(circle(0.045, 16), [v(x0 + 0.1, YL - 0.1, zL1 + 0.11), v(x0 + 0.1, top, zL1 + 0.11)]), sweep(circle(0.058, 16), [v(x0 + 0.1, YL + 1.7, zL1 + 0.11), v(x0 + 0.1, YL + 1.78, zL1 + 0.11)]), sweep(circle(0.058, 16), [v(x0 + 0.1, YL + 0.4, zL1 + 0.11), v(x0 + 0.1, YL + 0.46, zL1 + 0.11)]))
  const sx = 0.86, sy = YL + 2.12
  y.add(m.steel, sweep(circle(0.009, 8), [v(sx, sy + 0.1, zL1 + 0.02), v(sx, top, zL1 + 0.02)]), sweep(circle(0.009, 8), [v(sx - 0.05, sy + 0.1, zL1 + 0.02), v(sx - 0.05, sy + 0.36, zL1 + 0.02), v(x3 - 0.02, sy + 0.36, zL1 + 0.02)]))
  y.add(m.steel, slab(0.44, 0.24, 0.075, { r: 0.008, at: [sx, sy, zL1 + 0.04] }))

  const power = uniform(1)
  const face = new THREE.MeshBasicNodeMaterial()
  const pic = texture(sign(), uv())
  const uneven = smoothstep(0.9, 0.1, uv().sub(vec2(0.3, 0.55)).length()).mul(0.6).add(0.5)
  face.colorNode = pic.rgb.mul(uneven).mul(power).mul(2.6)
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), face)
  panel.position.set(sx, sy, zL1 + 0.0785)
  group.add(panel)

  const number = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.7, alphaTest: 0.5 })
  number.colorNode = vec3(0.05, 0.07, 0.065).mul(mx_noise_float(uv().mul(20)).mul(0.3).add(1))
  number.opacityNode = texture(stencil(String(r.int(2, 6))), uv()).a.mul(smoothstep(-0.75, -0.2, mx_noise_float(uv().mul(vec2(14, 14)))).mul(0.9).add(0.1)).mul(float(1))
  const num = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), number)
  num.position.set(x0 + 0.004, YL + 1.86, zL0 - 0.52)
  num.rotation.y = Math.PI / 2
  num.receiveShadow = true
  group.add(num)

  y.build(group)
  const put = async (id: string, x: number, yy: number, z: number, ry = 0, s = 1) => { const g = await model(id); g.position.set(x, yy, z); g.rotation.y = ry; g.scale.setScalar(s); g.traverse((c) => { c.userData.own = false }); group.add(g); return g }
  await Promise.all([
    put('cardboard_box_01', x0 + 0.3, YL, zL1 + 0.32, 0.5, 0.8), put('plastic_broom', x3 - 0.2, YL, zL1 + 0.2, 0.4), put('can_rusted', x3 - 0.22, YL, zL0 - 0.34, 1, 1),
    put('utility_box_01', x3 - 0.16, 0, zE + 2.2, -Math.PI / 2, 0.9).catch(() => null),
  ])

  const first = v(0.3, YL + 0.6, zL0 - 0.3)
  const lamp = v(sx, sy - 0.02, zL1 + 0.12)
  const g2 = '#8dffc0'
  return {
    name: 'stairwell', group, holds, rails, trick, at,
    look: { exposure: 2.35, contrast: 1.1, saturation: 0.74, warmth: 0, shadows: '#7c827f', highlights: '#81827f', vignette: 0.4, grain: 0.055, bloom: 0.5, bloomThreshold: 0.8 },
    env: 0.02,
    room: { seconds: 2.9, damp: 0.42, level: 0.95, early: 0.8, pre: 0.014 },
    sources: { exit: lamp, door: v(xb, 1, dz) },
    light(rig) {
      aim(rig.key, lamp, v(0.75, YL - 0.4, zL0 + 1.6), { color: g2, lux: 0.85, angle: 1.25, soft: 0.5, near: 0.06, far: 9, blur: 4 })
      aim(rig.second, v(xb - 0.22, 1.5, dz - 0.09), v(xb, 0.0, dz - 2.6), { color: '#ffb070', lux: 0.8, angle: 0.85, soft: 0.9, near: 0.05, far: 7, blur: 5 })
      rig.room.color.set('#6fb596'); rig.room.groundColor.set('#28332f'); rig.room.intensity = 0.62
      glow(rig.fill[0], v(0.2, YL + 0.8, zL0 - 0.4), g2, 0.16, 5)
      glow(rig.fill[1], v(sx, sy + 0.25, zL1 + 0.45), g2, 0.2, 5)
      glow(rig.fill[2], v(xb, 0.8, dz - 0.7), '#ff9a55', 0.2, 6)
    },
    live(rig, l) {
      // a tired ballast: it sags and recovers, slower than three times a second
      const sag = Math.max(0, drift(l.t * 1.3, 40) - 0.35) * 1.1
      const k = 1 - sag * 0.6 + drift(l.t * 2.6, 41) * 0.04
      power.value = k
      rig.key.intensity = rig.key.userData.base * k
      rig.fill[1].intensity = 0.2 * k
    },
    gaze(along, out) { out.lerp(first, 1 - smooth(along, 1.2, 3.2)) },
    dispose: () => toss(group),
  }
}
