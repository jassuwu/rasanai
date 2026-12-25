import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dot, float, mix, mx_fractal_noise_float, mx_noise_float, normalize, normalWorld, positionLocal, positionWorld, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl'
import { random } from '@core/feel'
import { person, type Person } from '@core/people'
import { light } from './place.ts'

/** Lamps on the far side, metres and radiance: the flower shop, a sodium lamp on the pole, a tube over a doorway. */
const WASH: [number, number, number, [number, number, number]][] = [[-1.85, 1.5, -8.75, [1.9, 0.86, 0.26]], [-3.7, 4.1, -7.9, [1.7, 0.72, 0.18]], [-5.6, 2.9, -8.7, [0.5, 0.72, 0.78]]]
/** What those lamps lay on whatever stands near them. Added up here, because every real lamp is paid for in every material. */
export function wash(albedo: any) {
  let sum: any = vec3(0)
  for (const [x, y, z, c] of WASH) {
    const to = (vec3 as any)(x, y, z).sub(positionWorld), far = dot(to, to)
    sum = sum.add((vec3 as any)(...c).mul(dot(normalWorld, normalize(to)).mul(0.8).add(0.2).max(0)).div((far as any).add(0.35)))
  }
  return albedo.mul(sum).mul((light.morning as any).mul(-0.8).add(1))
}

/** Boards over the shutters, painted by whoever painted every other board in the street. */
function signs() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512
  const x = c.getContext('2d')!
  const list: [string, string, string][] = [['பூமாலை நிலையம்', '#a3261f', '#ffe08a'], ['கணேஷ் ஸ்டோர்ஸ்', '#e2a72a', '#8c1d16'], ['முருகன் சைக்கிள்ஸ்', '#17606b', '#f4efe0'], ['மீனா டெய்லர்ஸ்', '#ded3b8', '#1d3f77']]
  list.forEach(([text, ground, ink], i) => {
    x.fillStyle = ground; x.fillRect(0, i * 128, 1024, 128)
    x.strokeStyle = ink; x.lineWidth = 5; x.strokeRect(12, i * 128 + 11, 1000, 106)
    x.fillStyle = ink; x.font = '700 78px "Tamil Sangam MN", "Noto Sans Tamil", "Nirmala UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 512, i * 128 + 68, 900)
  })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

/**
 * The one shop that is up before the tea: marigolds for the morning's prayers, by the string and by weight. It gives the
 * far side of the road somebody, and the wet road something warm to hold.
 */
export async function flowers(wall: number) {
  const root = new THREE.Group(), rnd = random('marigold'), X = -1.85
  // the room: shelves going back into yellow light
  const room = new THREE.MeshBasicNodeMaterial()
  {
    const p = positionWorld as any, down = float(1.95).sub(p.y), from = p.x.sub(X).abs()
    const shelf = p.y.div(0.42), f = shelf.fract(), item = p.x.mul(5.5).add((shelf as any).floor().mul(2.3)), tall = mx_noise_float((vec2 as any)(item.floor().mul(5.1), shelf.floor().mul(2.7))).mul(0.3).add(0.5)
    const goods = smoothstep(tall.add(0.02), tall.sub(0.02), f).mul(smoothstep(0.03, 0.14, item.fract())).mul(smoothstep(0.97, 0.86, item.fract())).mul(smoothstep(0.55, 0.7, p.y))
    const hue = mix(vec3(0.34, 0.09, 0.03), vec3(0.42, 0.3, 0.07), mx_noise_float((vec2 as any)(item.floor().mul(9.7), shelf.floor().mul(4.4))).mul(0.5).add(0.5))
    const lit = down.mul(down).add(from.mul(from).mul(0.7)).add(0.55)
    room.colorNode = mix(vec3(1.0, 0.5, 0.15), hue, goods.mul(0.82)).mul(smoothstep(0.06, 0.03, f).mul(-0.6).add(1)).mul(0.78).div(lit).mul((light.morning as any).mul(-0.6).add(1))
  }
  root.add(new THREE.Mesh(new THREE.PlaneGeometry(2.14, 1.8).translate(X, 1.06, wall + 0.045), room))
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8).translate(X + 0.12, 1.72, wall + 0.62), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(22, 12, 4.6) }))
  root.add(bulb)

  // everything here is lit by that bulb and by the sky, so it needs no lamp of three's
  const near = (vec3 as any)(X + 0.12, 1.72, wall + 0.62)
  const lit = (albedo: any, thin: number) => {
    const to = near.sub(positionWorld), n = dot(normalWorld, normalize(to)) as any
    const warm = (vec3 as any)(1.5, 0.78, 0.3).mul(n.add(thin).div(1 + thin).max(0)).div((dot(to, to) as any).add(0.16))
    return albedo.mul(warm.mul((light.morning as any).mul(-0.6).add(1)).add(mix(vec3(0.03, 0.05, 0.1), vec3(0.5, 0.47, 0.5), light.morning as any)).add(vec3(0.04, 0.02, 0.008)))
  }
  const petals = new THREE.MeshBasicNodeMaterial()
  petals.colorNode = lit((vec3 as any)(1).mul(mx_noise_float((positionLocal as any).mul(60)).mul(0.35).add(0.9)), 0.8)
  const hues = ['#f07a08', '#f5a60c', '#f07a08', '#ffd21f', '#e85d05', '#f4ead0', '#b3142a'].map((c) => new THREE.Color(c))
  const spots: [number, number, number, number, number][] = []
  // strings over a pole under the shutter, doubled, no two hung alike
  for (let k = 0; k < 13; k++) {
    const x = X - 0.92 + k * 0.152 + rnd.range(-0.02, 0.02), hue = rnd.int(0, 3), long = rnd.int(12, 19)
    if (Math.abs(x - X - 0.12) < 0.1) continue
    for (let i = 0; i < long; i++) for (const s of [-1, 1]) spots.push([x + s * 0.026 * Math.sin((i / long) * Math.PI) + rnd.range(-0.004, 0.004), 1.86 - i * 0.047, wall + 0.5 + rnd.range(-0.01, 0.01), 0.03, i > long - 3 ? 5 : hue])
  }
  // and loose, in heaps on the table
  const heaps: [number, number, number][] = [[-0.62, 0.17, 0], [-0.22, 0.19, 3], [0.2, 0.18, 6], [0.6, 0.18, 1], [0.93, 0.13, 5]]
  for (const [x, r, hue] of heaps) for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()) * r; spots.push([X + 0.15 + x + Math.cos(a) * q, 0.83 + (1 - (q / r) ** 2) * r * 0.62 + rnd.range(-0.01, 0.01), wall + 0.98 + Math.sin(a) * q * 0.8, 0.034, rnd() < 0.12 ? rnd.int(0, 5) : hue]) }
  const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), petals, spots.length), M = new THREE.Matrix4()
  spots.forEach(([x, y, z, r, hue], i) => { heads.setMatrixAt(i, M.makeScale(r, r * 0.8, r).setPosition(x, y, z)); heads.setColorAt(i, hues[hue]) })
  heads.computeBoundingSphere()
  root.add(heads)
  const wood = new THREE.MeshBasicNodeMaterial()
  wood.colorNode = lit(vec3(0.2, 0.11, 0.06).mul(mx_fractal_noise_float((positionLocal as any).mul(vec3(2, 14, 9)), 3).mul(0.5).add(1)), 0.2)
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(X + x, y, wall + z)
  root.add(new THREE.Mesh(mergeGeometries([box(0.18, 0.79, 0.98, 2.0, 0.05, 0.5), box(-0.72, 0.47, 0.98, 0.06, 0.62, 0.44), box(1.08, 0.47, 0.98, 0.06, 0.62, 0.44), box(0.18, 0.4, 0.8, 1.8, 0.05, 0.05), box(0, 1.9, 0.5, 2.1, 0.03, 0.03), box(0.55, 0.32, 1.42, 0.42, 0.3, 0.34), box(-0.25, 0.27, 1.4, 0.5, 0.2, 0.36)])!, wood))

  const paint = signs(), board = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 })
  board.colorNode = (texture(paint, uv()) as any).rgb.mul(mx_fractal_noise_float((positionWorld as any).mul(3.1), 3).mul(0.3).add(0.85))
  board.emissiveNode = wash((texture(paint, uv()) as any).rgb).add((texture(paint, uv()) as any).rgb.mul((vec3 as any)(0.075, 0.07, 0.06)))
  const boards = ([[X, 2.34, 0], [0.65, 2.34, 1], [-7.3, 2.34, 2], [-4.7, 2.34, 3]] as const).map(([x, w, i]) => { const g = new THREE.PlaneGeometry(w, 0.44).translate(x, 2.76, wall + 0.17), t = g.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < 4; k++) t.setY(k, (3 - i + t.getY(k)) / 4); return g })
  root.add(new THREE.Mesh(mergeGeometries(boards)!, board))

  // she threads them. From here that is a bent head and two busy hands
  let her: Person | null = null
  try {
    her = await person('farah', { light: true, seed: 21 })
    her.root.position.set(X - 0.62, 0.17, wall + 0.62); her.root.rotation.y = 0.35
    her.play('phone', { at: 4 })
    her.pose('headDown', 0.7)
    for (const part of ['body', 'head', 'hair'] as const) { const m = her.parts[part]?.material as THREE.MeshPhysicalNodeMaterial | undefined; if (m) m.emissiveNode = lit(m.colorNode ? (m.colorNode as any).rgb : vec3(0.3), 0.24).mul((light.morning as any).mul(-0.75).add(1)) }
    her.root.traverse((o) => { o.castShadow = false })
    root.add(her.root)
  } catch (e) { console.warn('nobody minds the flowers', String(e)) }
  return { root, step(dt: number) { her?.update(dt) } }
}
