// A bedroom one flight up, some time after midnight. The street lamp outside the window is the only light that is on.
// Built in room coordinates: the corner is the origin, +X runs along the window wall, +Z along the other wall, toward the bed.
import * as THREE from 'three/webgpu'
import {
  abs, cameraPosition, color, dot, exp, float, floor, fract, hash, max, min, mix, mx_fractal_noise_float, mx_noise_float, normalWorld, normalize,
  positionLocal, positionWorld, pow, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'
import { hdri, maps, model, surface } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import { Cloth } from './cloth.ts'
import { cot } from './cot.ts'
import { V, box, drawn, join, lathe, mesh, moved, wire } from './make.ts'
import { poster } from './poster.ts'

export const TABLE = 0.616
const TURN = -0.61
const FAN_AT = [0.77, 0.66] as const
const WIN = { x0: 0.36, x1: 1.56, y0: 0.9, y1: 2.02 }
const LAMP = V(2.25, 2.62, -1.7)
export const LAMP_COLOR = '#ff9a3c'

export async function room(st: Stage) {
  const { scene } = st
  const root = new THREE.Group()
  root.rotation.y = TURN
  root.position.set(-(FAN_AT[0] * Math.cos(TURN) + FAN_AT[1] * Math.sin(TURN)), 0, -(-FAN_AT[0] * Math.sin(TURN) + FAN_AT[1] * Math.cos(TURN)))
  scene.add(root)
  root.updateMatrixWorld(true)
  const toWorld = (v: THREE.Vector3) => v.applyMatrix4(root.matrixWorld)
  const rnd = random('fan')

  const [plaster, floorMap, sheet, linen, env, clock, stand, check] = await Promise.all([
    maps('painted_plaster_wall'), surface('old_wooden_floor_02', { repeat: [2, 2] }), surface('rough_linen', { repeat: [7, 4], tint: '#e6d9c4' }),
    maps('cotton_jersey'), hdri('hotel_room'), model('alarm_clock_01'), model('painted_wooden_nightstand'), maps('gingham_check'),
  ])
  sheet.color.multiplyScalar(1.7)
  scene.environment = env
  scene.environmentIntensity = 0.012

  // --- the lamp: one sodium head on a pole, a little above the window, two metres out
  const lampWorld = toWorld(LAMP.clone())
  const key = new THREE.SpotLight(LAMP_COLOR, 62, 12, 0.62, 0.35, 2)
  key.position.copy(lampWorld)
  key.target.position.copy(toWorld(V(0.72, 1.05, 0.5)))
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.near = 0.9
  key.shadow.camera.far = 9
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.004
  key.shadow.radius = 3.2
  scene.add(key, key.target)
  // The bed and floor behind you catch the lamp too, and give some of it back to the front of things.
  const bounce = new THREE.PointLight('#ff9d54', 2.1, 6, 2)
  bounce.position.set(-0.75, 0.75, 1.15)
  // What a lane at night gives back: blue from above, and the lamp's own colour off the floor.
  const sky = new THREE.HemisphereLight('#8f9fbe', '#8a5630', 0.72)
  scene.add(bounce, sky)

  // --- walls: distemper over plaster, green to shoulder height, a hand-painted line between
  const paintedWall = (() => {
    const m = new THREE.MeshStandardNodeMaterial()
    const at = uv()
    const y = positionWorld.y
    const wobble = mx_noise_float(positionWorld.mul(vec3(2.3, 0.5, 2.3))).mul(0.006)
    const line = y.add(wobble)
    const lower = smoothstep(1.262, 1.258, line)
    const strip = smoothstep(1.254, 1.258, line).mul(smoothstep(1.284, 1.28, line))
    const grain = texture(plaster.map, at).rgb
    const rub = mx_fractal_noise_float(positionWorld.mul(1.7), 3)
    const damp = smoothstep(0.1, 0.65, mx_fractal_noise_float(positionWorld.mul(vec3(1.1, 0.5, 1.1)).add(4), 3)).mul(smoothstep(2.9, 0.4, y))
    const chips = smoothstep(0.62, 0.66, mx_noise_float(positionWorld.mul(21)).add(mx_noise_float(positionWorld.mul(2.7)).mul(0.45)).add(mx_noise_float(positionWorld.mul(85)).mul(0.16)))
    const paint = mix(mix(color('#cfc6a6'), color('#7ea08c'), lower), color('#5b3f2d'), strip)
    m.colorNode = mix(paint.mul(grain.mul(1.25)).mul(rub.mul(0.14).add(1)), color('#a39a86'), chips.mul(0.6)).mul(damp.mul(-0.38).add(1))
    m.normalMap = plaster.normalMap
    m.roughnessNode = texture(plaster.roughnessMap, at).g.mul(mix(float(1), float(0.72), lower))
    return m
  })()
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const g = new THREE.PlaneGeometry(w, h, 1, 1)
    const u = g.attributes.uv
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 1.6, u.getY(i) * h / 1.6)
    const o = mesh(g, paintedWall)
    o.position.set(x, y, z); o.rotation.y = ry
    root.add(o)
    return o
  }
  const H = 2.75, W = 4.4, D = 3.9
  wall(D, H, 0, H / 2, D / 2, Math.PI / 2)
  wall(WIN.x0, H, WIN.x0 / 2, H / 2, 0, 0)
  wall(W - WIN.x1, H, (W + WIN.x1) / 2, H / 2, 0, 0)
  wall(WIN.x1 - WIN.x0, WIN.y0, (WIN.x0 + WIN.x1) / 2, WIN.y0 / 2, 0, 0)
  wall(WIN.x1 - WIN.x0, H - WIN.y1, (WIN.x0 + WIN.x1) / 2, (H + WIN.y1) / 2, 0, 0)
  wall(W, H, W / 2, H / 2, D, Math.PI)
  wall(D, H, W, H / 2, D / 2, -Math.PI / 2)
  const ceiling = mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardNodeMaterial({ color: '#8f897b', roughness: 1 }))
  ceiling.position.set(W / 2, H, D / 2); ceiling.rotation.x = Math.PI / 2
  const ground = mesh(new THREE.PlaneGeometry(W, D), floorMap)
  ground.position.set(W / 2, 0, D / 2); ground.rotation.x = -Math.PI / 2
  root.add(ceiling, ground)
  const shell = new THREE.MeshBasicNodeMaterial({ color: '#000' })
  // Outside skin, so the lamp cannot leak in around the wall.
  for (const [w, h, x, y] of [[WIN.x0 + 2, 4, WIN.x0 / 2 - 1, 1.6], [6, 4, WIN.x1 + 3, 1.6], [WIN.x1 - WIN.x0, 2, (WIN.x0 + WIN.x1) / 2, WIN.y0 - 1], [WIN.x1 - WIN.x0, 2, (WIN.x0 + WIN.x1) / 2, WIN.y1 + 1]] as const) {
    const s = mesh(new THREE.BoxGeometry(w, h, 0.02), shell, true, false)
    s.position.set(x, y, -0.14)
    root.add(s)
  }

  // --- window: reveal, frame, iron bars, two leaves folded back outside
  const paintWood = new THREE.MeshStandardNodeMaterial()
  const chipped = smoothstep(0.28, 0.4, mx_noise_float(positionLocal.mul(vec3(30, 9, 30))).add(mx_noise_float(positionLocal.mul(90)).mul(0.35)))
  paintWood.colorNode = mix(mix(color('#3f6a62'), color('#2c4b45'), smoothstep(-0.4, 0.5, mx_noise_float(positionLocal.mul(5)))), color('#6d5236'), chipped)
  paintWood.roughnessNode = mix(float(0.42), float(0.85), chipped)
  const iron = new THREE.MeshStandardNodeMaterial({ metalness: 0.4 })
  iron.colorNode = mix(color('#26302e'), color('#6a3a1f'), smoothstep(0.1, 0.5, mx_fractal_noise_float(positionLocal.mul(40), 2)))
  iron.roughnessNode = float(0.6)
  const parts: THREE.BufferGeometry[] = []
  const cx = (WIN.x0 + WIN.x1) / 2, cy = (WIN.y0 + WIN.y1) / 2, ww = WIN.x1 - WIN.x0, wh = WIN.y1 - WIN.y0
  parts.push(moved(box(0.055, wh, 0.08, 0.006), WIN.x0 + 0.02, cy, -0.05), moved(box(0.055, wh, 0.08, 0.006), WIN.x1 - 0.02, cy, -0.05))
  parts.push(moved(box(ww + 0.02, 0.055, 0.08, 0.006), cx, WIN.y1 - 0.02, -0.05), moved(box(ww + 0.02, 0.05, 0.08, 0.006), cx, WIN.y0 + 0.02, -0.05))
  root.add(mesh(join(parts), paintWood))
  const bars: THREE.BufferGeometry[] = []
  const BARS = 9
  for (let i = 1; i < BARS; i++) { const x = WIN.x0 + (ww * i) / BARS + (i === 6 ? 0.007 : 0); bars.push(wire([V(x, WIN.y0, -0.055), V(x + (i === 6 ? 0.012 : 0), cy, -0.05 - (i === 6 ? 0.01 : 0)), V(x, WIN.y1, -0.055)], 0.0065, 8)) }
  for (const y of [WIN.y0 + 0.3, WIN.y1 - 0.3]) bars.push(moved(box(ww, 0.022, 0.006, 0.001), cx, y, -0.055))
  root.add(mesh(join(bars), iron))
  const sill = mesh(moved(box(ww + 0.16, 0.035, 0.16, 0.007), cx, WIN.y0 - 0.012, -0.036), new THREE.MeshStandardNodeMaterial({ color: '#8b8577', roughness: 0.75 }))
  root.add(sill)

  // --- the lane outside, all of it out of focus
  const lane = new THREE.MeshBasicNodeMaterial()
  {
    const p = positionLocal
    const brick = mx_fractal_noise_float(p.mul(vec3(3, 6, 1)), 3).mul(0.4).add(0.8)
    const pool = exp(vec2(p.x.add(0.3), p.y.add(0.1)).length().mul(-0.62))
    const lit = color('#ff8a33').mul(pow(pool, 1.7).mul(0.62)).mul(brick)
    const win = (x: number, y: number, w: number, h: number) => smoothstep(w, w - 0.03, abs(p.x.sub(x))).mul(smoothstep(h, h - 0.03, abs(p.y.sub(y))))
    // Somebody over there is awake under a tube light, behind a half-drawn curtain.
    const mull = smoothstep(0.02, 0.05, abs(fract(p.x.add(1.95).mul(1.72).add(0.5)).sub(0.5)))
    const drape = mix(float(1), float(0.34), smoothstep(-0.02, 0.02, p.x.add(1.78).add(mx_noise_float(p.mul(vec3(9, 1, 1))).mul(0.03))))
    const tube = color('#a9e2cf').mul(win(-1.95, 0.78, 0.36, 0.46).mul(mull).mul(drape).mul(1.15).mul(smoothstep(-0.2, 1.3, p.y).mul(0.6).add(0.4)))
    const far = color('#ffb066').mul(win(-3.1, 1.9, 0.2, 0.28).mul(0.3))
    const pipe = smoothstep(0.05, 0.03, abs(p.x.add(1.25))).mul(0.65).oneMinus()
    lane.colorNode = lit.add(far).mul(pipe).add(tube).add(color('#0e2a33').mul(0.75))
  }
  const opposite = new THREE.Mesh(new THREE.PlaneGeometry(9, 6), lane)
  opposite.position.set(1.2, 1.5, -4.4)
  root.add(opposite)

  // --- curtains: thin block-printed cotton on a wire, one drawn a little, one pushed aside
  const print = drawn(512, 512, (c, w) => {
    c.fillStyle = '#efe6d2'; c.fillRect(0, 0, w, w)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const px = (x + (y % 2 ? 0.5 : 0)) * 128 + 64 + rnd.range(-3, 3), py = y * 128 + 64 + rnd.range(-3, 3)
      for (const ox of [0, -w]) {
        c.save(); c.translate(px + ox, py); c.rotate(rnd.range(-0.08, 0.08)); c.globalAlpha = rnd.range(0.7, 0.95)
        c.fillStyle = '#a63c2a'
        for (let k = 0; k < 6; k++) { c.rotate(Math.PI / 3); c.beginPath(); c.ellipse(0, -15, 5.6, 11, 0, 0, 7); c.fill() }
        c.fillStyle = '#2d4a52'; c.beginPath(); c.arc(0, 0, 5, 0, 7); c.fill()
        c.beginPath(); c.moveTo(0, 26); c.quadraticCurveTo(6, 40, 0, 52); c.lineWidth = 3; c.strokeStyle = '#2d4a52'; c.stroke()
        c.restore()
      }
    }
  })
  print.wrapS = print.wrapT = THREE.RepeatWrapping
  const keyPos = uniform(lampWorld)
  const keyColor: any = uniform(new THREE.Color(LAMP_COLOR))
  const keyPower: any = uniform(62)
  const inv = uniform(new THREE.Matrix4().copy(root.matrixWorld).invert())
  /** What the bars and the frame let through to a point: follow its ray back to the window and see what it crossed. */
  const sun = (world: any) => {
    const pr = (inv as any).mul(vec4(world, 1)).xyz as any
    const lr = vec3(LAMP.x, LAMP.y, LAMP.z)
    const k = pr.z.add(0.055).div(pr.z.sub(lr.z))
    const hit = mix(pr, lr, k)
    const soft = pr.z.add(0.055).mul(0.05).add(0.003)
    const cell = abs(fract(hit.x.sub(WIN.x0).div(ww).mul(BARS)).sub(0.5)).sub(0.5).abs().mul(ww / BARS)
    const bar = smoothstep(float(0.0065).sub(soft), float(0.0065).add(soft), cell)
    const rail = smoothstep(float(0.011).sub(soft), float(0.011).add(soft), min(abs(hit.y.sub(WIN.y0 + 0.3)), abs(hit.y.sub(WIN.y1 - 0.3))))
    const e = soft.mul(1.4).add(0.015)
    const inside = (v: any, a: number, b: number) => smoothstep(float(a).sub(e), float(a).add(e), v).mul(smoothstep(float(b).add(e), float(b).sub(e), v))
    return bar.mul(rail).mul(inside(hit.x, WIN.x0 + 0.045, WIN.x1 - 0.045)).mul(inside(hit.y, WIN.y0 + 0.045, WIN.y1 - 0.045))
  }
  const curtainMat = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95, sheen: 0.25, sheenRoughness: 0.6 })
  {
    const cloth = texture(print, uv()).rgb
    const weave = texture(linen.map, uv().mul(3.2)).r.mul(0.5).add(0.72)
    curtainMat.colorNode = cloth.mul(weave)
    const toLamp = keyPos.sub(positionWorld)
    const d2 = dot(toLamp, toLamp)
    const l = normalize(toLamp)
    const shade = sun(positionWorld)
    const facing = abs(dot(normalWorld, l))
    const view = normalize(cameraPosition.sub(positionWorld))
    // Light scatters forward through thin cotton, so it is brightest where you look toward the lamp.
    const forward = pow(max(dot(view.negate(), l), 0), 3).mul(1.6).add(0.55)
    // Where it folds over itself there are two layers to get through.
    const thick = pow(facing.max(0.08), 0.55)
    curtainMat.emissiveNode = pow(cloth, vec3(1.7)).mul(vec3(keyColor)).mul(keyPower).div(d2).mul(thick).mul(forward).mul(shade.mul(0.93).add(0.07)).mul(0.085).mul(weave)
    ;(curtainMat as any).maskShadowNode = hash(dot(floor(uv().mul(vec2(900, 1200))), vec2(1, 1217)) as any).lessThan(0.72)
  }
  const rod = wire([V(WIN.x0 - 0.2, WIN.y1 + 0.075, 0.075), V(cx, WIN.y1 + 0.052, 0.078), V(WIN.x1 + 0.2, WIN.y1 + 0.075, 0.075)], 0.0022, 6)
  root.add(mesh(rod, iron))
  const n = root.matrixWorld.elements
  const inward = V(n[8], n[9], n[10])
  const plane = inward.dot(root.position)
  const drapes: THREE.Mesh[] = []
  const curtain = (x0: number, x1: number, fabric: number, long: number) => {
    const folds = Math.round(fabric * 7)
    const top = WIN.y1 + 0.05
    const cloth = new Cloth({
      columns: 38, rows: 26, size: [fabric, long], weight: 0.13, drag: 1.15, bend: 0.12, damping: 0.9, substeps: 2, passes: 5, uv: [fabric / 0.42, long / 0.42],
      place(u, v, out) { toWorld(out.set(x0 + (x1 - x0) * u, top - v * long, 0.08 + Math.sin(u * folds * Math.PI * 2) * 0.028 * (0.5 + v * 0.5))) },
      pinned: (c, r) => r === 0 && c % 2 === 0,
    })
    cloth.walls.push({ x: inward.x, y: 0, z: inward.z, d: plane + 0.052 })
    // It may lean on the back of the fan but not go through it.
    cloth.balls.push({ c: V(0, TABLE + 0.35, -0.03), r: 0.255 }, { c: V(0, TABLE + 0.08, -0.03), r: 0.17 })
    const o = mesh(cloth.geometry, curtainMat)
    o.frustumCulled = false
    scene.add(o)
    drapes.push(o)
    return cloth
  }
  const curtains = [curtain(0.24, 0.66, 1.0, 1.38), curtain(1.2, 1.74, 1.15, 1.36)]

  // --- the little table, and what a person keeps on it
  stand.position.set(FAN_AT[0], 0, FAN_AT[1])
  root.add(stand)
  clock.position.set(FAN_AT[0] - 0.15, TABLE, FAN_AT[1] + 0.12)
  clock.rotation.y = 0.95
  root.add(clock)
  clock.traverse((o: any) => { if (o.material?.transparent) o.material.forceSinglePass = true })
  // The model's hands turn about their own middles. These pivots sit in the middle of the dial instead.
  const DIAL = 0.0658
  const [second, minute, hour] = ['second_hand', 'minute_hand', 'houd_hand'].map((n) => {
    const o = clock.getObjectByName(n)!, pivot = new THREE.Group()
    const shows = Math.atan2(o.position.y - DIAL, o.position.x)
    o.parent!.add(pivot); pivot.position.set(0, DIAL, 0); pivot.add(o); o.position.y -= DIAL
    return (turns: number) => { pivot.rotation.z = Math.PI / 2 - turns * Math.PI * 2 - shows }
  })
  /** Seconds since a quarter to three. The second hand jumps and shivers, as they do. */
  const tick = (t: number) => {
    const s = Math.floor(t), f = t - s
    second((s + 1 - Math.exp(-f * 26) * Math.cos(f * 90)) / 60)
    minute((44 + t / 60) / 60)
    hour((2 + (44 + t / 60) / 60) / 12)
  }
  tick(0)

  // --- a towel on a nail
  const towelMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1 })
  towelMat.colorNode = mix(color('#a8402f'), color('#efe3cb'), smoothstep(0.08, 0.62, texture(check.map, uv().mul(vec2(1.6, 2.6))).g))
  const nail = V(2.12, 1.62, 0.045)
  const towel = new Cloth({
    columns: 18, rows: 26, size: [0.5, 0.8], weight: 0.24, drag: 1.1, bend: 0.2, damping: 1.2, substeps: 2, passes: 6,
    place: (u, v, out) => { const d = Math.abs(u - 0.4); toWorld(out.set(nail.x + (u - 0.4) * 0.2 + Math.sin(u * 19) * 0.01, nail.y - v * 0.8 - d * 0.18, nail.z + 0.015 + Math.sin(u * 23) * 0.018)) },
    pinned: (c, r) => r === 0 && c >= 6 && c <= 8,
  })
  towel.walls.push({ x: root.matrixWorld.elements[8], y: 0, z: root.matrixWorld.elements[10], d: root.matrixWorld.elements[8] * root.position.x + root.matrixWorld.elements[10] * root.position.z + 0.012 })
  const towelMesh = mesh(towel.geometry, towelMat)
  towelMesh.frustumCulled = false
  scene.add(towelMesh)
  root.add(mesh(moved(lathe([[0, 0.05], [0.0045, 0.049], [0.0045, 0.046], [0.0018, 0.045], [0.0018, 0]], 10), nail.x, nail.y + 0.004, 0, Math.PI / 2 - 0.2), iron))

  // --- where the fan is plugged in: a round-pin socket on a wooden board, and a lead that is too long
  const board = new THREE.Group()
  board.position.set(1.0, 0.71, 0.014)
  root.add(board)
  board.add(mesh(box(0.15, 0.1, 0.022, 0.003), paintWood))
  const bakelite = new THREE.MeshStandardNodeMaterial({ color: '#2b1d15', roughness: 0.3 })
  const cream = new THREE.MeshStandardNodeMaterial({ color: '#cfc3a0', roughness: 0.4 })
  board.add(mesh(moved(lathe([[0, 0.02], [0.02, 0.0195], [0.027, 0.016], [0.029, 0.008], [0.029, 0]], 40), -0.035, 0, 0.01, Math.PI / 2), cream))
  board.add(mesh(moved(lathe([[0, 0.034], [0.011, 0.034], [0.0165, 0.028], [0.0165, 0.004], [0.015, 0]], 32), -0.035, 0, 0.029, Math.PI / 2), bakelite))
  board.add(mesh(moved(lathe([[0, 0.014], [0.017, 0.0135], [0.021, 0.01], [0.0215, 0]], 40), 0.038, 0, 0.01, Math.PI / 2), cream))
  board.add(mesh(moved(box(0.007, 0.018, 0.013, 0.002), 0.038, 0.002, 0.028, 0.35), bakelite))
  const lead = new THREE.CatmullRomCurve3([
    V(FAN_AT[0] + 0.04, TABLE + 0.02, FAN_AT[1] - 0.12), V(FAN_AT[0] + 0.12, TABLE + 0.004, FAN_AT[1] - 0.18), V(FAN_AT[0] + 0.2, TABLE + 0.004, FAN_AT[1] - 0.15), V(FAN_AT[0] + 0.275, TABLE - 0.02, FAN_AT[1] - 0.17),
    V(FAN_AT[0] + 0.32, 0.44, FAN_AT[1] - 0.26), V(FAN_AT[0] + 0.27, 0.36, 0.2), V(0.98, 0.45, 0.1), V(0.963, 0.62, 0.085), V(0.965, 0.7, 0.066),
  ])
  root.add(mesh(wire(lead.getPoints(120), 0.0031, 7), new THREE.MeshStandardNodeMaterial({ color: '#4a3f35', roughness: 0.6 })))

  // --- bed: where you are sitting
  const mattress = mesh(moved(box(2.05, 0.2, 1.0, 0.05, 4), 1.05, 0.4, 1.62), sheet)
  const under = mesh(moved(box(2.02, 0.06, 0.98, 0.006), 1.05, 0.27, 1.62), paintWood)
  root.add(mattress, under)
  for (const [x, z] of [[0.08, 1.16], [0.08, 2.08], [2.02, 1.16], [2.02, 2.08]]) root.add(mesh(moved(box(0.05, 0.3, 0.05, 0.005), x, 0.15, z), paintWood))

  // --- on the wall
  const art = poster()
  root.add(art.mesh)
  art.mesh.position.set(0.004, 1.33, 0.6)
  art.mesh.rotation.y = Math.PI / 2
  root.add(cot(sheet, towelMat, paintWood))

  // Lit or not, for things the CPU moves.
  const back = new THREE.Matrix4().copy(root.matrixWorld).invert(), pt = new THREE.Vector3()
  const lampReaches = (x: number, y: number, z: number) => {
    pt.set(x, y, z).applyMatrix4(back)
    const k = (pt.z + 0.055) / (pt.z - LAMP.z), hx = pt.x + (LAMP.x - pt.x) * k, hy = pt.y + (LAMP.y - pt.y) * k
    const cell = (((hx - WIN.x0) / ww) * BARS) % 1
    return hx > WIN.x0 + 0.3 && hx < WIN.x1 - 0.3 && hy > WIN.y0 + 0.04 && hy < WIN.y1 - 0.04 && Math.abs(cell - 0.5) < 0.42 ? 1 : 0
  }
  return { root, clock, sun, tick, towel, lampReaches, linen, key, bounce, sky, curtains, curtainMat, art, keyPower, keyColor, lampWorld, inward, toWorld, stand, drapes }
}
