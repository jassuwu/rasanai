// A 400 mm table fan from about 1986: ivory plastic gone yellow, a chromed cage, piano keys, a knob that pulls.
// Local origin of `head` is the hub, +Z is where the air goes. `root` stands on y = 0.
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, float, mix, mx_fractal_noise_float, mx_noise_float, normalWorld, normalize, positionLocal, positionWorld, pow, reflect, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl'
import { blades } from './blades.ts'
import { V, box, drawn, join, lathe, loft, mesh, moved, ring, wire } from './make.ts'

export const HUB = 0.35
export const RIM = 0.206
/** Depth of the front wires at a radius. The spit, the lint and the ribbons use it too. */
export const cage = (r: number) => 0.016 + 0.058 * Math.pow(Math.max(0, 1 - Math.pow(r / RIM, 3.2)), 0.8)
/** The wires lean as they go out. */
export const lean = (r: number) => 0.34 * Math.pow(r / RIM, 1.5)
export const WIRES = 96

export type Fan = ReturnType<typeof fanBody>

export function fanBody(sun: (p: any) => any, shine: any) {
  const root = new THREE.Group()
  const neck = new THREE.Group()
  const head = new THREE.Group()

  // --- materials
  const grime = mx_fractal_noise_float(positionLocal.mul(38), 3)
  const speck = mx_noise_float(positionLocal.mul(420))
  const up = normalWorld.y.max(0)
  const ivory = new THREE.MeshStandardNodeMaterial()
  const aged = mix(color('#d9cba4'), color('#c2a46a'), smoothstep(-0.35, 0.6, mx_noise_float(positionLocal.mul(11))))
  const worn = mix(aged, color('#6f6047'), smoothstep(0.15, 0.7, grime).mul(0.35)).mul(mix(float(1), float(0.72), smoothstep(0.35, 0.6, speck).mul(0.5)))
  ivory.colorNode = mix(worn, color('#8d8371'), up.mul(up).mul(0.22))
  ivory.roughnessNode = float(0.36).add(grime.mul(0.16)).add(up.mul(0.16)).clamp(0.2, 0.9)

  const darker = new THREE.MeshStandardNodeMaterial({ color: '#6f6951', roughness: 0.6 })

  const chrome = new THREE.MeshStandardNodeMaterial({ metalness: 1, envMapIntensity: 1 })
  // Pits and lint: plating that has met sea air. Dust lies on the upper side of each wire.
  const pits = smoothstep(0.32, 0.62, mx_noise_float(positionLocal.mul(150)))
  const lint = smoothstep(0.15, 0.95, up).mul(smoothstep(-0.5, 0.35, mx_noise_float(positionLocal.mul(26)))).mul(0.8)
  chrome.colorNode = mix(mix(color('#d6d2c8'), color('#6b4a2c'), pits.mul(0.75)), color('#8b8276'), lint)
  chrome.metalnessNode = float(1).sub(pits.mul(0.7)).mul(float(1).sub(lint))
  // The scene's own environment is almost black. Plating needs something to mirror: the bright bed behind you and the lit window.
  const mirror: any = normalize(reflect(positionWorld.sub(cameraPosition), normalWorld))
  const bed = pow(mirror.dot(normalize(vec3(-0.55, -0.35, 0.85))).max(0), float(7)), pane = pow(mirror.dot(normalize(vec3(0.75, 0.25, -0.35))).max(0), float(9))
  chrome.emissiveNode = vec3(shine).mul(bed.mul(0.075).add(pane.mul(0.2))).mul(float(1).sub(lint)).mul(float(1).sub(pits.mul(0.85)))
  chrome.roughnessNode = mix(float(0.24).add(grime.mul(0.1)), float(0.95), lint.max(pits.mul(0.8))).clamp(0.12, 1)

  const black = new THREE.MeshStandardNodeMaterial({ color: '#191716', roughness: 0.62 })
  const motorPaint = new THREE.MeshStandardNodeMaterial({ metalness: 0.2 })
  motorPaint.colorNode = mix(color('#39605f'), color('#4b4a40'), smoothstep(0.1, 0.6, grime))
  motorPaint.roughnessNode = float(0.42).add(grime.mul(0.2)).add(up.mul(0.25))

  // --- base: a pebble with a sloping desk of keys let into the front
  const pebble = loft([
    [0.004, 0.118, 0.106, 4.2], [0, 0.124, 0.112, 4.2], [0.006, 0.129, 0.117, 4.2], [0.022, 0.129, 0.117, 4], [0.04, 0.122, 0.109, 3.8, -0.002],
    [0.054, 0.103, 0.088, 3.4, -0.008], [0.062, 0.076, 0.06, 3, -0.018], [0.066, 0.05, 0.042, 2.4, -0.03],
  ], 96, 40)
  root.add(mesh(pebble, ivory))
  const seam = loft([[0.0165, 0.1296, 0.1176, 4.05], [0.0172, 0.1302, 0.1182, 4.05], [0.0182, 0.1302, 0.1182, 4.05], [0.0189, 0.1296, 0.1176, 4.05]], 96)
  root.add(mesh(seam, black, false))
  for (const [x, z] of [[-0.09, 0.075], [0.09, 0.075], [-0.09, -0.075], [0.09, -0.075]]) root.add(mesh(moved(lathe([[0, -0.003], [0.011, -0.003], [0.012, 0.002], [0.012, 0.008]], 20), x, 0, z), black, false))

  const desk = new THREE.Group()
  desk.position.set(0, 0.047, 0.083)
  desk.rotation.x = 0.72
  root.add(desk)
  desk.add(mesh(moved(box(0.196, 0.03, 0.062, 0.009, 4), 0, -0.012, 0), ivory))
  desk.add(mesh(moved(box(0.131, 0.004, 0.047, 0.0018), -0.022, 0.003, 0.0005), darker))
  const wellFloor = mesh(moved(box(0.126, 0.002, 0.043, 0.0009), -0.022, 0.0052, 0.0005), black, false)
  desk.add(wellFloor)

  // --- keys. Each hinges at its far edge, like a piano.
  const marks = drawn(512, 128, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h)
    c.fillStyle = '#1c1a17'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 62px "Helvetica Neue", Helvetica, Arial'
    ;['0', '1', '2', '3'].forEach((t, i) => c.fillText(t, 64 + i * 128, 68))
    // Thumbs have been here for years, mostly on 0 and 2.
    c.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 900; i++) { const k = i % 2 ? 0 : 2; c.globalAlpha = 0.35; c.fillRect(k * 128 + 30 + Math.random() * 70, 30 + Math.random() * 70, 1 + Math.random() * 3, 1) }
  })
  const keyShape = (() => {
    const g = box(0.0285, 0.012, 0.037, 0.0028, 4)
    // A shallow dish for the finger.
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.004) { const z = p.getZ(i) / 0.0185, x = p.getX(i) / 0.014; p.setY(i, p.getY(i) - 0.0016 * Math.max(0, 1 - z * z) * Math.max(0, 1 - x * x * 0.7) + 0.0014 * z) }
    g.computeVertexNormals()
    const u = g.attributes.uv
    for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.0285 + 0.5, 0.5 - p.getZ(i) / 0.0285)
    return moved(g, 0, 0, 0.0185)
  })()
  const keys: THREE.Group[] = []
  const keyMeshes: THREE.Mesh[] = []
  // One material for all four, each key carries its own number. Four materials were four shaders to wait for.
  const which: any = attribute('which', 'float'), off = step(which, 0.5)
  const keyMat = new THREE.MeshStandardNodeMaterial()
  {
    const ink = texture(marks, vec2(uv().x.add(which).div(4), uv().y.mul(1.1).add(-0.02))).r
    const flat = smoothstep(0.5, 0.9, normalWorld.y.add(normalWorld.z.mul(0.7)))
    const red = mix(color('#9a3b26'), color('#6d2a1e'), smoothstep(-0.2, 0.5, grime)), cream = mix(color('#e2d8bb'), color('#b99f6c'), smoothstep(-0.3, 0.6, mx_noise_float(positionLocal.mul(60).add(which.mul(7)))))
    keyMat.colorNode = mix(mix(color('#26221c'), color('#e8dcc0'), off), mix(cream, red, off), ink.max(flat.oneMinus()))
    keyMat.roughnessNode = float(0.36).add(speck.mul(0.1))
  }
  for (let i = 0; i < 4; i++) {
    const hinge = new THREE.Group(), shape = keyShape.clone()
    shape.setAttribute('which', new THREE.BufferAttribute(new Float32Array(shape.attributes.position.count).fill(i), 1))
    const k = mesh(shape, keyMat)
    k.userData.key = i
    hinge.add(k)
    hinge.position.set(-0.0685 + i * 0.031, 0.0125, -0.0185)
    desk.add(hinge)
    keys.push(hinge); keyMeshes.push(k)
  }

  // --- the knob for turning its head
  const knob = new THREE.Group()
  const shaft = mesh(moved(lathe([[0, 0], [0.0032, 0], [0.0032, 0.03], [0, 0.03]], 18), 0, -0.02, 0), chrome)
  const cap = lathe([[0, 0.019], [0.0065, 0.0188], [0.0082, 0.0172], [0.0086, 0.0145], [0.0086, 0.009], [0.0074, 0.0072], [0.0062, 0.0066], [0, 0.0066]], 40, 0)
  {
    // Ribs, so that a wet thumb can hold it.
    const p = cap.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i), r = Math.hypot(x, z); if (r > 0.007 && y < 0.017) { const k = 1 + 0.045 * Math.cos(Math.atan2(z, x) * 20); p.setX(i, x * k); p.setZ(i, z * k) } }
    cap.computeVertexNormals()
  }
  const knobCap = mesh(cap, ivory)
  knobCap.userData.knob = true
  knob.add(shaft, knobCap)
  knob.position.set(0.07, 0.004, 0.002)
  desk.add(mesh(moved(lathe([[0.0045, 0.0], [0.0105, 0.0], [0.0112, 0.0012], [0.0104, 0.0024], [0.0046, 0.0024]], 40), 0.07, 0.0028, 0.002), chrome, false))
  desk.add(knob)
  const swingMark = drawn(256, 96, (c) => {
    c.strokeStyle = '#2a251d'; c.lineWidth = 7; c.lineCap = 'round'
    c.beginPath(); c.arc(128, 150, 110, -2.35, -0.79); c.stroke()
    for (const s of [-1, 1]) { const a = s < 0 ? -2.35 : -0.79, x = 128 + Math.cos(a) * 110, y = 150 + Math.sin(a) * 110; c.beginPath(); c.moveTo(x + s * -4, y - 26); c.lineTo(x, y); c.lineTo(x - s * 26, y - 2); c.stroke() }
  })
  const markMat = new THREE.MeshStandardNodeMaterial({ map: swingMark, roughness: 0.5, alphaTest: 0.35 }) // the badge is made the same way, so they share a shader
  const mark = mesh(new THREE.PlaneGeometry(0.026, 0.01), markMat, false)
  mark.position.set(0.07, 0.0033, 0.0185); mark.rotation.x = -Math.PI / 2
  desk.add(mark)

  // --- column
  const column = loft([
    [0.045, 0.062, 0.05, 2.6, -0.03], [0.062, 0.05, 0.043, 2.4, -0.033], [0.08, 0.036, 0.033, 2.2, -0.04], [0.12, 0.0285, 0.0265, 2.1, -0.055],
    [0.19, 0.0265, 0.0245, 2.1, -0.078], [0.235, 0.0275, 0.026, 2.1, -0.092], [0.25, 0.0285, 0.028, 2.1, -0.097], [0.255, 0.024, 0.024, 2.1, -0.0985], [0.256, 0.001, 0.001, 2, -0.0985],
  ], 48, 60)
  root.add(mesh(column, ivory))
  root.add(mesh(moved(lathe([[0.0245, 0], [0.031, 0.001], [0.0318, 0.004], [0.031, 0.007], [0.0245, 0.008]], 48), 0, 0.247, -0.0965, -0.28), chrome))

  // --- neck and motor
  neck.position.set(0, HUB, 0)
  root.add(neck)
  neck.add(mesh(moved(box(0.03, 0.05, 0.034, 0.008, 4), 0, -0.078, -0.105), darker))
  neck.add(head)
  const wing = moved(lathe([[0, 0], [0.008, 0], [0.0095, 0.002], [0.0095, 0.012], [0.007, 0.015], [0, 0.0155]], 20), 0.017, -0.073, -0.105, 0, 0, -Math.PI / 2)
  neck.add(mesh(wing, black))
  const motor = moved(lathe([
    [0, 0.139], [0.018, 0.1385], [0.034, 0.135], [0.0475, 0.126], [0.055, 0.112], [0.058, 0.094], [0.0588, 0.07], [0.0588, 0.02], [0.0605, 0.017], [0.0605, 0.009], [0.0585, 0.006], [0.0565, 0],
  ], 80, 90), 0, 0, -0.082, -Math.PI / 2)
  head.add(mesh(motor, motorPaint))
  const vents: THREE.BufferGeometry[] = []
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; vents.push(moved(box(0.0032, 0.0016, 0.034, 0.0007, 1), Math.cos(a) * 0.0588, Math.sin(a) * 0.0588, -0.128, 0, 0, a + Math.PI / 2)) }
  head.add(mesh(join(vents), black, false))
  head.add(mesh(moved(lathe([[0, 0.05], [0.0062, 0.05], [0.0062, -0.02], [0, -0.02]], 20), 0, 0, 0.0, Math.PI / 2), chrome))

  // --- cage: ninety-six front wires leaning clockwise, their rings, and a plain back
  const front: THREE.BufferGeometry[] = []
  const N = WIRES
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2
    const pts: THREE.Vector3[] = []
    // Alternate wires stop at the second ring, otherwise the middle would be solid metal.
    const r0 = i % 2 ? 0.086 : 0.041
    const slip = 0.004 * Math.sin(i * 12.9898) * (Math.sin(i * 78.2) > 0.72 ? 2.2 : 0.4)
    for (let k = 0; k <= 20; k++) {
      const r = r0 + (RIM - r0) * (k / 20)
      const a = a0 - lean(r) + slip * Math.sin((k / 20) * Math.PI)
      pts.push(V(Math.cos(a) * r, Math.sin(a) * r, cage(r) + (k > 18 ? 0 : 0)))
    }
    front.push(wire(pts, 0.00088, 6))
    // Spot welds.
    for (const r of [0.0865, 0.146]) { if (r < r0) continue; const a = a0 - lean(r), s = new THREE.SphereGeometry(0.0017, 6, 5); s.scale(1, 1, 0.7); front.push(moved(s, Math.cos(a) * r, Math.sin(a) * r, cage(r) - 0.0009)) }
  }
  for (const [r, t] of [[0.041, 0.0016], [0.0865, 0.00135], [0.146, 0.00135]]) front.push(ring(r, cage(r) - 0.0019, t, 128, 7))
  const frontWires = mesh(join(front), chrome)
  frontWires.userData.cage = true
  head.add(frontWires)

  const backs: THREE.BufferGeometry[] = []
  const behind = (r: number) => -0.02 - 0.052 * Math.pow(Math.max(0, 1 - Math.pow((r - 0.05) / (RIM - 0.05), 3)), 0.8)
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 + 0.02, pts: THREE.Vector3[] = []
    for (let k = 0; k <= 12; k++) { const r = 0.055 + (RIM - 0.055) * (k / 12); pts.push(V(Math.cos(a) * r, Math.sin(a) * r, behind(r))) }
    backs.push(wire(pts, 0.00088, 5))
  }
  for (const r of [0.095, 0.15]) backs.push(ring(r, behind(r) - 0.0019, 0.00135, 96, 6))
  head.add(mesh(join(backs), chrome))
  // The two halves meet in a band with four clips.
  const band = moved(lathe([[RIM - 0.002, -0.022], [RIM + 0.0045, -0.0225], [RIM + 0.0062, -0.0195], [RIM + 0.0062, 0.0155], [RIM + 0.0045, 0.0185], [RIM - 0.002, 0.018], [RIM - 0.0035, 0], [RIM - 0.002, -0.022]], 160), 0, 0, 0, Math.PI / 2)
  head.add(mesh(band, ivory))
  const clips: THREE.BufferGeometry[] = []
  for (let i = 0; i < 4; i++) { const a = 0.6 + (i * Math.PI) / 2, r = RIM + 0.0075; clips.push(moved(box(0.022, 0.0035, 0.046, 0.0014), Math.cos(a) * r, Math.sin(a) * r, -0.002, 0, 0, a + Math.PI / 2), moved(box(0.018, 0.006, 0.007, 0.002), Math.cos(a) * (r + 0.001), Math.sin(a) * (r + 0.001), 0.021, 0, 0, a + Math.PI / 2)) }
  head.add(mesh(join(clips), chrome))

  // --- badge: the wind god of a company that no longer exists
  const badgeArt = drawn(1024, 1024, (c, w) => {
    const m = w / 2
    c.fillStyle = '#2c6a6c'; c.fillRect(0, 0, w, w)
    c.strokeStyle = '#cbb98a'; c.lineWidth = 10
    c.beginPath(); c.arc(m, m, 452, 0, 7); c.stroke(); c.lineWidth = 4; c.beginPath(); c.arc(m, m, 428, 0, 7); c.stroke()
    c.fillStyle = '#d9c794'; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.font = 'italic 700 270px "Snell Roundhand", "Brush Script MT", cursive'; c.save(); c.translate(m, m - 6); c.rotate(-0.12); c.fillText('Hawa', 0, 0); c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.moveTo(-250, 118); c.quadraticCurveTo(0, 158, 270, 96); c.strokeStyle = '#d9c794'; c.stroke(); c.restore()
    c.font = '600 52px "Helvetica Neue", Arial'; c.letterSpacing = '14px'; c.fillText('DELUXE 400', m + 6, m + 270); c.fillText('MADRAS', m + 6, m - 270)
    c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.5
    for (let i = 0; i < 260; i++) { c.strokeStyle = i % 3 ? '#16302f' : '#bba96f'; c.lineWidth = 0.6 + Math.random() * 1.6; const x = Math.random() * w, y = Math.random() * w, a = Math.random() * 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 50 * Math.random(), y + Math.sin(a) * 50 * Math.random()); c.stroke() }
  })
  const badge = new THREE.Group()
  badge.position.z = cage(0) - 0.004
  badge.add(mesh(moved(lathe([[0.0395, -0.003], [0.0415, -0.001], [0.042, 0.003], [0.041, 0.006], [0.0385, 0.0072], [0.0365, 0.0066], [0.0355, 0.0045], [0, 0.0045], [0, -0.003]], 96), 0, 0, 0, Math.PI / 2), chrome))
  const face = new THREE.CircleGeometry(0.0358, 64)
  { const p = face.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.0062 - 0.0014 * ((p.getX(i) ** 2 + p.getY(i) ** 2) / 0.0358 ** 2)); face.computeVertexNormals() }
  const badgeMat = new THREE.MeshStandardNodeMaterial({ map: badgeArt, roughness: 0.34, alphaTest: 0.35 })
  badge.add(mesh(face, badgeMat, false))
  head.add(badge)

  // --- rotor: the blades are a shader, the boss is a turned part
  const rotor = blades(sun)
  head.add(rotor.root)
  const boss = moved(lathe([[0, 0.032], [0.012, 0.0315], [0.021, 0.028], [0.0268, 0.02], [0.0292, 0.008], [0.03, -0.012], [0.028, -0.024], [0, -0.026]], 64, 50), 0, 0, 0, Math.PI / 2)
  const bossMat = new THREE.MeshStandardNodeMaterial({ color: '#1f6d6c', roughness: 0.3 })
  head.add(mesh(boss, bossMat))

  // --- lead: out of the back, over the edge, gone
  return { root, neck, head, desk, keys, keyMeshes, knob, knobCap, frontWires, badge, rotor, materials: { ivory, chrome, motorPaint } }
}
