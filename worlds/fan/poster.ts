// A railway poster from before anyone here was born. One corner has let go of the wall.
import * as THREE from 'three/webgpu'
import { mix, color, float, mx_noise_float, smoothstep, texture, uv, vec3, faceDirection } from 'three/tsl'
import { random } from '@core/feel'
import { drawn } from './make.ts'

const W = 0.46, H = 0.66

export function poster() {
  const r = random('madras')
  const art = drawn(1024, 1472, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#e9c98b'); g.addColorStop(0.5, '#e08a55'); g.addColorStop(0.62, '#b9503d')
    c.fillStyle = '#ead9b0'; c.fillRect(0, 0, w, h)
    const m = 58
    c.save(); c.beginPath(); c.rect(m, m, w - 2 * m, h - 330); c.clip()
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.fillStyle = '#f7e3a8'; c.beginPath(); c.arc(w * 0.6, 560, 205, 0, 7); c.fill()
    c.fillStyle = '#f2c777'
    for (let i = 0; i < 5; i++) c.fillRect(w * 0.6 - 220, 600 + i * 30, 440, 6 + i * 3)
    // sea, in four flat colours, cut like lino
    const seas = ['#2d6b70', '#22555c', '#1a424a', '#12313a']
    seas.forEach((s, k) => {
      c.fillStyle = s; c.beginPath(); c.moveTo(0, h)
      const y = 740 + k * 92
      for (let x = 0; x <= w; x += 8) c.lineTo(x, y + Math.sin(x * 0.012 * (1 + k * 0.2) + k * 1.9) * (9 + k * 7) + Math.sin(x * 0.031 + k) * 5)
      c.lineTo(w, h); c.fill()
      c.strokeStyle = '#e9c98b'; c.lineWidth = 3
      for (let i = 0; i < 16 - k * 2; i++) { const x = r() * w, yy = y + 26 + r() * 50, l = 30 + r() * 90; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(x, yy); c.quadraticCurveTo(x + l / 2, yy - 8, x + l, yy); c.stroke(); c.globalAlpha = 1 }
    })
    // a catamaran and its lateen sail
    c.save(); c.translate(w * 0.34, 812); c.rotate(-0.05)
    c.fillStyle = '#efe0b8'; c.beginPath(); c.moveTo(-8, -10); c.quadraticCurveTo(-30, -190, 74, -292); c.quadraticCurveTo(118, -130, 98, -6); c.closePath(); c.fill()
    c.fillStyle = '#c9522f'; c.beginPath(); c.moveTo(-14, -96); c.quadraticCurveTo(-10, -140, 6, -180); c.quadraticCurveTo(70, -150, 112, -140); c.lineTo(110, -84); c.quadraticCurveTo(40, -100, -14, -96); c.fill()
    c.strokeStyle = '#2b1a14'; c.lineWidth = 7; c.beginPath(); c.moveTo(-6, 6); c.lineTo(80, -306); c.stroke()
    c.fillStyle = '#2b1a14'; c.beginPath(); c.moveTo(-120, -4); c.quadraticCurveTo(0, 46, 172, -26); c.quadraticCurveTo(20, 14, -120, -4); c.fill()
    c.fillRect(-52, -58, 12, 52); c.beginPath(); c.arc(-46, -68, 11, 0, 7); c.fill()
    c.restore()
    // palms leaning in from the right
    c.strokeStyle = '#1d1512'; c.fillStyle = '#1d1512'
    for (const [bx, by, tx, ty, s] of [[930, 1180, 790, 420, 1], [1010, 1180, 912, 330, 0.8]]) {
      c.lineWidth = 20 * s; c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx - 40, (by + ty) / 2, tx, ty); c.stroke()
      for (let k = 0; k < 9; k++) { const a = -2.9 + k * 0.42 + r() * 0.1, l = (150 + r() * 50) * s; const ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l * 0.8 + 46 * s; c.beginPath(); c.moveTo(tx, ty); c.quadraticCurveTo((tx + ex) / 2, Math.min(ty, ey) - 34 * s, ex, ey); c.quadraticCurveTo((tx + ex) / 2, Math.min(ty, ey) + 8, tx, ty); c.fill() }
    }
    c.restore()
    c.fillStyle = '#7d2c20'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'
    c.font = '800 178px "Futura", "Avenir Next", "Helvetica Neue", Arial'; c.letterSpacing = '26px'; c.fillText('MADRAS', w / 2 + 13, h - 128)
    c.font = '600 46px "Futura", "Avenir Next", Arial'; c.letterSpacing = '15px'; c.fillText('BY THE NIGHT TRAIN', w / 2 + 7, h - 62)
    // folds, where it lived in a drawer
    for (const [x0, y0, x1, y1] of [[w / 2, 0, w / 2, h], [0, h / 2, w, h / 2]]) { c.globalAlpha = 0.32; c.strokeStyle = '#fff3d6'; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.strokeStyle = '#6b4a30'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0 + 3, y0 + 3); c.lineTo(x1 + 3, y1 + 3); c.stroke() }
    c.globalAlpha = 0.05
    for (let i = 0; i < 4200; i++) { c.fillStyle = r() > 0.5 ? '#fff' : '#3a2416'; c.fillRect(r() * w, r() * h, 1 + r() * 4, 1 + r() * 4) }
  })
  const g = new THREE.PlaneGeometry(W, H, 30, 42)
  const flat = Float32Array.from(g.attributes.position.array)
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.72 })
  const front = texture(art, uv()).rgb
  const stain = smoothstep(0.2, 0.7, mx_noise_float(vec3(uv().mul(3), 2)))
  m.colorNode = mix(color('#b8a37c'), mix(front, front.mul(color('#c7a26a')), stain.mul(0.5)), smoothstep(-0.5, 0.5, faceDirection)).mul(float(0.95))
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  const tapeMat = new THREE.MeshStandardNodeMaterial({ color: '#c9b27a', roughness: 0.35, transparent: false })
  for (const [x, y, a] of [[-W / 2 + 0.012, H / 2 - 0.012, 0.8], [-W / 2 + 0.012, -H / 2 + 0.014, -0.75], [W / 2 - 0.014, -H / 2 + 0.012, 0.7]]) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.058, 0.02), tapeMat)
    t.position.set(x, y, 0.0012); t.rotation.z = a
    mesh.add(t)
  }
  let lift = 0.16, speed = 0
  return {
    mesh,
    flick() { speed += 9 },
    /** The loose corner is the top one nearest the fan. `push` is metres per second of air across it. */
    step(dt: number, push: number, flutter: number) {
      const want = 0.14 + Math.min(1.1, push * push * 0.16) + flutter * Math.min(1, push) * 0.35
      speed += ((want - lift) * 130 - speed * 5.5) * dt
      lift = Math.max(0.02, lift + speed * dt)
      const p = g.attributes.position
      // Paper bends round a cylinder: the corner peels along a diagonal, and the crease moves in as it lifts.
      const nx = Math.SQRT1_2 * 1.1, ny = Math.SQRT1_2 * 0.88, reach = 0.05 + lift * 0.16
      const edge = (W / 2) * nx + (H / 2) * ny, radius = 0.055 / (0.25 + lift)
      for (let i = 0; i < p.count; i++) {
        const x = flat[i * 3], y = flat[i * 3 + 1]
        const d = x * nx + y * ny - (edge - reach)
        if (d <= 0) { p.setXYZ(i, x, y, 0); continue }
        const a = d / radius, s = Math.sin(Math.min(a, 2.4)) * radius + (a > 2.4 ? (a - 2.4) * radius * Math.cos(2.4) : 0), z = (1 - Math.cos(Math.min(a, 2.4))) * radius + (a > 2.4 ? (a - 2.4) * radius * Math.sin(2.4) : 0)
        p.setXYZ(i, x + nx * (s - d), y + ny * (s - d), z)
      }
      p.needsUpdate = true
      g.computeVertexNormals()
    },
  }
}
