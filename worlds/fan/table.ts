// The top of the nightstand: a tumbler of water that shivers with the motor, and a letter it is holding down.
import * as THREE from 'three/webgpu'
import {
  Fn, abs, cameraPosition, color, dot, float, length, max, mix, mx_noise_float, normalView, normalWorld, normalize, positionLocal, positionWorld, pow, screenUV, sin, smoothstep,
  texture, uniform, uv, vec2, vec3, vec4, viewportSharedTexture,
} from 'three/tsl'
import { Cloth } from './cloth.ts'
import { V, drawn, lathe, mesh } from './make.ts'
import type { Air } from './wind.ts'

/** `sun` says how much of the lamp gets through the window to a place. */
export function tumbler(key: { dir: any; color: any; fill: any }, uTime: any, sun: (p: any) => any) {
  const root = new THREE.Group()
  const outer = (y: number) => 0.0285 + 0.0065 * (y / 0.108)
  const g = lathe([[0, 0], [0.026, 0], [0.0285, 0.0016], [outer(0.03), 0.03], [outer(0.07), 0.07], [outer(0.108), 0.108], [outer(0.108) - 0.0006, 0.1092], [outer(0.108) - 0.0014, 0.1086]], 64)
  /** Shiver from the motor, how strongly the water sings, and how many rings the note makes in it. */
  const buzz = uniform(0), song = uniform(0), rings = uniform(3)
  // One pane, two jobs: what is behind a full glass is squeezed and turned left to right, what is behind the empty part is only bent.
  const LEVEL = 0.071
  const n: any = normalWorld, view: any = normalize(cameraPosition.sub(positionWorld))
  const rimward = float(1).sub(abs(dot(n, view)))
  const wet = smoothstep(LEVEL + 0.0006, LEVEL - 0.0006, positionLocal.y)
  const base = smoothstep(0.0095, 0.0075, positionLocal.y)
  const bend = vec2(normalView.x, normalView.y.negate())
  const through = viewportSharedTexture(screenUV.add(bend.mul(mix(float(0.012), float(-0.085), wet)).add(vec2(0, base.mul(0.02))))).rgb
  const half: any = normalize(key.dir.add(view))
  const glint = pow(max(dot(n, half), 0), float(900)).mul(9).add(pow(max(dot(n, half), 0), float(60)).mul(0.25))
  // The lamp comes in one side and gathers on the other.
  const gather = pow(max(dot(n.xz.normalize(), key.dir.xz.normalize().negate()), 0), float(7)).mul(wet)
  const beads = smoothstep(0.42, 0.6, mx_noise_float(positionLocal.mul(vec3(520, 420, 520)))).mul(smoothstep(0.095, 0.05, positionLocal.y))
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true })
  const body = through.mul(mix(vec3(0.93, 0.95, 0.93), vec3(0.84, 0.9, 0.87), wet)).mul(float(1).sub(pow(rimward, float(3)).mul(0.72)))
  m.colorNode = body.add(vec3(key.color).mul(glint.add(gather.mul(0.42)).add(pow(rimward, float(5)).mul(0.12)).add(beads.mul(0.07)))).add(vec3(key.fill).mul(pow(rimward, float(2)).mul(1.2).add(base.mul(0.5))))
  const glass = new THREE.Mesh(g, m)
  glass.renderOrder = 6
  root.add(glass)
  const top = new THREE.CircleGeometry(outer(LEVEL) - 0.0017, 64)
  top.rotateX(-Math.PI / 2)
  const w = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  /** Standing rings, as many as the note asks for, that swell and sink in place. The glass is not quite round, so neither are they. */
  const ringed = (r: any, wobble: any) => r.add(wobble).mul(rings).mul(Math.PI * 2).sub(uTime.mul(5)).sin()
  w.colorNode = Fn(() => {
    const p: any = positionLocal.xz, r = length(p).div(0.031), off = mx_noise_float(vec3(p.mul(70), uTime.mul(0.9))).mul(0.12)
    // The table hums and the water shows it.
    const slope = sin(r.mul(22).sub(uTime.mul(9))).mul(buzz).mul(0.5).add(sin(r.mul(31).add(uTime.mul(13))).mul(buzz).mul(0.25)).add(ringed(r, off).mul(song).mul(0.16))
    const nn = normalize(vec3(p.x.mul(slope).mul(20), 1, p.y.mul(slope).mul(20)))
    const h2: any = normalize(key.dir.add(view)), s = pow(max(dot(nn, h2), 0), float(140)).mul(2.6)
    const lip = smoothstep(0.86, 1, r)
    // Each ring is lit on the side that faces the lamp and dark on the other, so what you see is a stack of arcs and not a target.
    const facing = dot(p.div(length(p).max(0.002)), vec2(key.dir.x, key.dir.z).normalize()), wave = ringed(r, off)
    const crest = pow(wave.mul(facing).max(0), float(2.6)).mul(song).mul(smoothstep(1, 0.8, r)).mul(smoothstep(0.02, 0.25, r))
    return vec3(key.color).mul(s.add(lip.mul(0.22)).add(crest.mul(0.5))).add(vec3(key.fill).mul(lip.mul(0.8).add(0.35)))
  })()
  w.opacityNode = float(0.5)
  w.blending = THREE.AdditiveBlending
  const water = new THREE.Mesh(top, w)
  // Drawn before the glass, so that the glass bends it.
  water.renderOrder = 3
  root.add(water)
  // The lamp shines down through the water and prints what it does on the letter and the table, larger than life.
  const printed = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  printed.colorNode = Fn(() => {
    const flatly: any = uv().sub(0.5).mul(vec2(0.13, 0.13))
    // Light through water crawls. It never draws with a compass.
    const slow = mx_noise_float(vec3(flatly.mul(48), uTime.mul(0.55))), quick = mx_noise_float(vec3(flatly.mul(105).add(7), uTime.mul(1.3)))
    const p: any = flatly.add(vec2(slow, quick).mul(0.0035)), r = length(p.mul(vec2(1, 0.82))).div(0.04)
    const inside = smoothstep(1.08, 0.7, r)
    // Still water gathers the light into one crescent. A note shakes that into a net of bright threads, finer the higher you sing, that heaves in rings.
    const crescent = pow(smoothstep(0.35, 0.95, r).mul(smoothstep(-0.4, 1, p.y.div(0.04))), float(3)).mul(0.55)
    const fine: any = rings.mul(16).add(34), thread = (at: any, sharp: number) => pow(float(1).sub(abs(mx_noise_float(at)).mul(1.5)).clamp(0, 1), float(sharp))
    const net = thread(vec3(p.mul(fine), uTime.mul(1.1)), 9).add(thread(vec3(p.mul(fine.mul(1.6)).add(3), uTime.mul(-1.4)), 7).mul(0.55))
    const heave = ringed(r, slow.mul(0.2)).mul(0.5).add(0.5)
    const lines = net.mul(heave.mul(0.9).add(0.35)).mul(song).mul(smoothstep(-1.1, 0.7, p.y.div(0.036)).mul(0.7).add(0.3)).mul(0.85)
    const quiver = net.sub(0.4).mul(buzz).mul(1.1)
    return vec3(key.color).mul(crescent.mul(song.mul(-0.4).add(1)).add(lines).add(quiver.mul(0.3)).add(0.05).max(0)).mul(inside).mul(sun(positionWorld)).mul(0.5)
  })()
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), printed)
  print.renderOrder = 3
  root.add(print)
  // A copy nobody sees. The lamp does, so the glass has a shadow with a bright heart. And so does the lens: drawn last among the solid things
  // it leaves the glass's own distance there, where a see-through thing would be blurred like the wall behind it.
  const ghost = new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  ;(ghost as any).maskShadowNode = mx_noise_float(positionLocal.mul(4000)).greaterThan(0.12)
  const shadow = mesh(g, ghost, true, false)
  shadow.renderOrder = 19
  root.add(shadow)
  void color; void vec4
  const at = V(0, LEVEL, 0), eye = new THREE.Vector3(), flat = new THREE.Vector3()
  return {
    root, buzz, song, rings,
    /** Once the lamp is known: where the light through the water lands. */
    aim(lampWorld: THREE.Vector3, down: number) {
      flat.copy(lampWorld).sub(root.position)
      const away = (LEVEL + down) / flat.y
      print.position.set(-flat.x * away, -down + 0.004, -flat.z * away)
      print.rotation.set(-Math.PI / 2, Math.atan2(-flat.x, -flat.z), 0, 'YXZ')
    },
    /** The water sits inside the glass, which now has a distance and would hide it. Slid along the line of sight it covers the same spot, just in front. */
    look(camera: THREE.Vector3) {
      eye.copy(camera).sub(root.position)
      const k = 1 - 0.075 / Math.max(0.2, eye.distanceTo(at))
      water.position.copy(eye).lerp(at, k); water.scale.setScalar(k)
    },
  }
}

/** A letter, folded twice, read more than once. */
export function letter(parent: THREE.Scene, corner: THREE.Vector3, angle: number, tableY: number) {
  const W = 0.148, H = 0.21
  const ink = drawn(720, 1024, (c, w, h) => {
    c.fillStyle = '#efe7d2'; c.fillRect(0, 0, w, h)
    c.strokeStyle = 'rgba(80,110,150,.35)'; c.lineWidth = 1.4
    for (let y = 120; y < h - 40; y += 41) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
    c.strokeStyle = '#23335e'; c.lineWidth = 2.6; c.lineCap = 'round'
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let l = 0; l < 19; l++) {
      let x = l === 0 ? 60 : 52 + r() * 14; const y = 114 + l * 41, end = l === 0 ? 260 : l === 18 ? 300 : w - 40 - r() * 110
      while (x < end) { const word = 24 + r() * 74; c.beginPath(); c.moveTo(x, y - 5); for (let k = 0; k < word; k += 7) { const up = r() > 0.8 ? 21 : 8 + r() * 6; c.quadraticCurveTo(x + k + 2, y - up, x + k + 6, y - 3 + r() * 3) } c.stroke(); x += word + 15 }
    }
    c.globalAlpha = 0.25; for (const y of [h / 3, (2 * h) / 3]) { c.fillStyle = '#8a7350'; c.fillRect(0, y, w, 2); c.fillStyle = '#fff'; c.fillRect(0, y + 3, w, 3) }
  })
  const ca = Math.cos(angle), sa = Math.sin(angle)
  const cloth = new Cloth({
    columns: 9, rows: 13, size: [W, H], weight: 0.075, drag: 1.1, bend: 0.62, damping: 2.2, substeps: 3, passes: 9,
    place: (u, v, out) => { const x = (u - 0.5) * W, z = v * H; out.set(corner.x + x * ca + z * sa, tableY + 0.0012 + 0.004 * Math.sin(v * 9) * v, corner.z - x * sa + z * ca) },
    // Held where the glass stands.
    pinned: (c, r) => r <= 4 && c >= 1 && c <= 7,
  })
  cloth.walls.push({ x: 0, y: 1, z: 0, d: tableY + 0.001 })
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 })
  m.colorNode = texture(ink, uv()).rgb.mul(0.92)
  const o = mesh(cloth.geometry, m)
  o.frustumCulled = false
  parent.add(o)
  return { cloth, mesh: o, step: (dt: number, air: Air) => cloth.step(dt, air), centre: V(corner.x + 0.035 * sa, tableY, corner.z + 0.035 * ca) }
}
