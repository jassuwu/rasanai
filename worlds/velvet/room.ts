import * as THREE from 'three/webgpu'
import { Fn, attribute, color, float, max, mix, normalView, normalWorld, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, texture, uv, vec3 } from 'three/tsl'
import { maps, model, part } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Pillow } from './crochet'
import { LACE, WALLPAPER, doilyTexture, laceTexture, rugTexture, wallpaperTexture } from './drawn'
import { LAMP, uLamp, uSky } from './light'
import { noise2, type sofa } from './sofa'
import { many, restuff, stuff, twist } from './stuff'

const WALL_Z = -0.6
const END_X = -2.5
type Couch = ReturnType<typeof sofa>

const std = (o: THREE.MeshStandardNodeMaterialParameters) => new THREE.MeshStandardNodeMaterial(o)
function add(to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
  to.add(o)
  return o
}

/** A board with its long edges eased, and a small shadow line: skirting, sills, rails. */
function board(w: number, h: number, d: number, ease = 0.006) {
  const s = new THREE.Shape()
  const a = d / 2, b = h / 2
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b - ease * 3); s.quadraticCurveTo(a, b - ease, a - ease, b - ease); s.lineTo(a - ease * 1.6, b); s.lineTo(-a, b); s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 5 })
  g.translate(0, 0, -w / 2)
  return g // runs along z, faces +x
}

export async function room(st: Stage, couch: Couch, pillow: Pillow) {
  const root = new THREE.Group()
  st.scene.add(root)
  const [floorMaps, plaster, wool, clock, table, cup, saucer, chair, frameA, frameB, vase, glasses] = await Promise.all([
    maps('old_wooden_floor_02', { repeat: [5, 5] }), maps('white_plaster_02', { repeat: [1.13, 2] }), maps('wool_boucle', { repeat: [9, 6] }),
    model('vintage_grandfather_clock_01').then((m) => restuff(m)), model('side_table_tall_01').then((m) => restuff(m)), part('tea_set_01', 'tea_set_01_cup_small_01').then((m) => restuff(m, { color: '#b5ab98' })),
    part('tea_set_01', 'tea_set_01_saucer_circular_03').then((m) => restuff(m, { color: '#b5ab98' })), model('ArmChair_01').then((m) => restuff(m, { color: '#a8785a' })), model('fancy_picture_frame_01').then((m) => restuff(m)),
    model('standing_picture_frame_01').then((m) => restuff(m)), model('ceramic_vase_01').then((m) => restuff(m, { color: '#6f8a86', roughness: 0.25 })), model('round_spectacles').then((m) => restuff(m)),
  ])

  // ---------- walls
  const papered = stuff({ map: wallpaperTexture(), normalMap: plaster.normalMap, roughness: 0.92, relief: 0.35, color: new THREE.Color(0.62, 0.62, 0.62) })
  const wall = (w: number, h: number, x: number, z: number, turn: number) => {
    const g = new THREE.PlaneGeometry(w, h), at = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < at.count; i++) at.setXY(i, (at.getX(i) * w) / WALLPAPER.w, (at.getY(i) * h) / WALLPAPER.h)
    const o = add(root, g, papered, x, h / 2, z)
    o.rotation.y = turn; o.castShadow = false
    return o
  }
  wall(5.6, 2.7, 0.3, WALL_Z, 0)
  wall(3.4, 2.7, END_X, 1.0, Math.PI / 2)
  wall(3.4, 2.7, 3.1, 1.0, -Math.PI / 2)
  wall(5.6, 2.7, 0.3, 2.62, Math.PI)
  const ceiling = add(root, new THREE.PlaneGeometry(5.6, 3.4), stuff({ color: '#cdbf9f' }), 0.3, 2.7, 1.0)
  ceiling.rotation.x = Math.PI / 2; ceiling.castShadow = false

  const painted = stuff({ color: '#cdbd98', roughness: 0.42, arm: plaster.roughnessMap })
  const skirting = board(3.4, 0.17, 0.022)
  add(root, skirting, painted, END_X + 0.011, 0.085, 1.0)
  const s2 = add(root, board(5.6, 0.17, 0.022), painted, 0.3, 0.085, WALL_Z + 0.011); s2.rotation.y = -Math.PI / 2
  const rail = add(root, board(5.6, 0.06, 0.03, 0.009), painted, 0.3, 1.0, WALL_Z + 0.015); rail.rotation.y = -Math.PI / 2
  add(root, board(3.4, 0.06, 0.03, 0.009), painted, END_X + 0.015, 1.0, 1.0)

  // ---------- floor and rug
  const boards = stuff({ map: floorMaps.map, normalMap: floorMaps.normalMap, arm: floorMaps.roughnessMap, color: '#b08a68' })
  const floor = add(root, new THREE.PlaneGeometry(5.6, 3.4), boards, 0.3, 0, 1.0)
  floor.rotation.x = -Math.PI / 2; floor.castShadow = false
  const rug = new THREE.PlaneGeometry(2.7, 1.8, 90, 60)
  {
    const p = rug.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i)
      const edge = Math.min(1.35 - Math.abs(x), 0.9 - Math.abs(y))
      p.setZ(i, 0.009 + noise2(x * 2.2, y * 2.2) * 0.003 + Math.exp(-((x * 0.8 + y - 0.35) ** 2) / 0.0012) * 0.007 - (edge < 0.012 ? 0.008 : 0))
      p.setXY(i, x + noise2(y * 3, 4) * 0.012, y + noise2(x * 3, 8) * 0.01)
    }
    rug.computeVertexNormals()
  }
  const knots = stuff({ map: rugTexture(), normalMap: wool.normalMap, relief: 0.8 })
  const carpet = add(root, rug, knots, -0.55, 0, 1.28)
  carpet.rotation.set(-Math.PI / 2, 0, 0.045)
  // fringe
  const cotton = stuff({ color: '#b9a884' })
  const strand = new THREE.CapsuleGeometry(0.0019, 0.052, 2, 5); strand.rotateZ(Math.PI / 2)
  const fringe = many(strand, cotton, 300)
  const r = random('fringe'), m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < 300; i++) {
    const s = i < 150 ? -1 : 1, k = (i % 150) / 149
    q.setFromEuler(e.set(0, (r() - 0.5) * 0.7, 0)); v.set(s * 1.376, 0.0035 + r() * 0.002, (k - 0.5) * 1.77 + (r() - 0.5) * 0.008)
    fringe.setMatrixAt(i, m4.compose(v, q, one))
  }
  fringe.position.set(-0.55, 0, 1.28); fringe.rotation.y = 0.045; fringe.castShadow = false
  root.add(fringe)

  // ---------- the far window, all lace and sky
  const net = laceTexture()
  const lace = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  {
    /** x: this curtain's own time in the wind, y: how the top of the garden hedge wanders. */
    const own = attribute('own', 'vec2') as any
    const wind = sin(st.uTime.mul(0.53).add(positionLocal.x.mul(2.1)).add(own.x)).mul(0.6).add(sin(st.uTime.mul(0.31).add(positionLocal.y))).mul(smoothstep(1.2, -1.2, positionLocal.y)).mul(0.012)
    lace.positionNode = positionLocal.add(vec3(0, 0, wind))
    lace.colorNode = Fn(() => {
      const t = (texture(net, uv()) as any).r
      const turn = max(normalView.dot(positionViewDirection).abs(), 0.12)
      // thread seen edge-on stacks up; through the holes is only brightness
      const cover = float(1).sub(float(1).sub(t.mul(0.78).add(0.12)).pow(float(1).div(turn.mul(turn))))
      const y = positionWorld.y
      const outside = mix(vec3(0.34, 0.42, 0.2), vec3(1.0, 1.0, 1.0), smoothstep(0.55, 1.15, y.add(own.y)))
      const bars = smoothstep(0.03, 0.045, positionWorld.z.sub(1.45).abs()).mul(smoothstep(0.03, 0.045, y.sub(1.42).abs()))
      const glass = smoothstep(0.5, 0.52, positionWorld.z).mul(smoothstep(2.42, 2.4, positionWorld.z)).mul(smoothstep(0.3, 0.32, y))
      const air = outside.mul(bars.mul(0.82).add(0.18)).mul(glass.mul(0.95).add(0.05))
      const thread = vec3(0.92, 0.86, 0.72).mul(air.mul(0.36).add(glass.mul(0.13)).add(0.025)).mul(normalWorld.z.mul(0.25).add(0.85)).add(vec3(0.05, 0.046, 0.038).mul(t.mul(0.5).add(0.5)))
      const lampOn = vec3(1, 0.55, 0.24).mul(uLamp as any).mul(t.mul(0.5).add(0.12)).mul(0.055)
      return mix(air.mul(1.75), thread.mul(1.3), cover).mul(uSky as any).add(lampOn)
    })()
  }
  const curtain = (width: number, z: number, seed: number) => {
    const g = new THREE.PlaneGeometry(width, 2.4, 160, 30), p = g.attributes.position as THREE.BufferAttribute
    const cloth = width * 1.75, own = new Float32Array(p.count * 2)
    const u = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), k = x / width + 0.5, low = 0.5 - y / 2.4
      const fold = Math.sin(k * 36 + seed + noise2(k * 5, seed) * 3 + low * noise2(k * 3, 7) * 2) * 0.03 * (0.75 + low * 0.45) + noise2(k * 11 + seed, low * 2) * 0.014
      p.setXYZ(i, x + Math.cos(k * 36 + seed) * 0.008, y, fold)
      u.setXY(i, (k * cloth) / LACE, (y + 1.2) / LACE)
      own[i * 2] = seed; own[i * 2 + 1] = noise2((z - x) * 3 + 11, y * 4) * 0.2
    }
    g.computeVertexNormals()
    g.setAttribute('own', new THREE.BufferAttribute(own, 2))
    const o = new THREE.Mesh(g, lace)
    o.position.set(END_X + 0.1, 1.2, z); o.rotation.y = Math.PI / 2
    root.add(o)
  }
  curtain(1.02, 1.0, 1); curtain(1.0, 1.98, 5)

  // ---------- furniture
  clock.position.set(-2.24, 0, -0.32); clock.rotation.y = Math.PI / 2 - 0.12
  root.add(clock)
  table.position.set(LAMP.x, 0, LAMP.z); root.add(table)
  chair.position.set(-1.72, 0, 1.12); chair.rotation.y = Math.PI / 2 + 0.55; root.add(chair)
  saucer.position.set(LAMP.x + 0.12, 0.763, LAMP.z - 0.13)
  cup.position.set(LAMP.x + 0.12, 0.775, LAMP.z - 0.13); cup.rotation.y = 0.7
  root.add(cup, saucer)
  frameA.position.set(-0.55, 1.42, WALL_Z + 0.022); frameA.rotation.set(0.03, 0, 0.012); root.add(frameA)
  frameB.position.set(LAMP.x - 0.1, 0.763, LAMP.z - 0.12); frameB.rotation.y = 0.75; frameB.scale.setScalar(0.62); root.add(frameB)

  // ---------- lamp: a vase somebody had wired, and a pleated shade
  const lamp = new THREE.Group()
  lamp.position.set(LAMP.x, LAMP.y, LAMP.z); root.add(lamp)
  vase.scale.setScalar(0.52)
  lamp.add(vase)
  const brass = stuff({ color: '#a5813f', metalness: 1, roughness: 0.34 })
  add(lamp, new THREE.CylinderGeometry(0.011, 0.014, 0.05, 20), brass, 0, 0.228, 0)
  add(lamp, new THREE.CylinderGeometry(0.0045, 0.0045, 0.21, 12), brass, 0, 0.35, 0)
  const pleats = 72, rows = 10
  const shade = new THREE.CylinderGeometry(1, 1, 1, pleats * 4, rows, true)
  {
    const p = shade.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), k = 0.5 - p.getY(i)
      const R = 0.078 + 0.088 * Math.pow(k, 1.25)
      const w = R + Math.abs(((a / 6.2832) * pleats % 1 + 1) % 1 - 0.5) * 0.0062 + noise2(a * 3, k) * 0.001
      p.setXYZ(i, Math.cos(a) * w, 0.445 - k * 0.2, Math.sin(a) * w)
    }
    shade.computeVertexNormals()
  }
  const silk = std({ color: '#c9ab7c', roughness: 0.85, side: THREE.DoubleSide })
  silk.emissiveNode = Fn(() => {
    const k = positionLocal.y.sub(0.245).div(0.2)
    const near = smoothstep(0.0, 0.42, k).mul(smoothstep(1.25, 0.5, k))
    const pleat = sin(uv().x.mul(6.2832 * pleats)).mul(0.13).add(0.87)
    return mix(color('#e0671c'), color('#ffb765'), near).mul(near.mul(1.7).add(0.5)).mul(pleat).mul(uLamp as any).mul(1.45)
  })()
  add(lamp, shade, silk).castShadow = false
  const trim = stuff({ color: '#8a6a3c', roughness: 0.9 })
  const ring = (R: number, y: number) => { const o = add(lamp, new THREE.TorusGeometry(R, 0.0032, 8, 90), trim, 0, y, 0); o.rotation.x = Math.PI / 2; o.castShadow = false }
  ring(0.081, 0.445); ring(0.169, 0.245)
  const tassel = many(new THREE.CylinderGeometry(0.0006, 0.0013, 0.026, 4), trim, 190)
  for (let i = 0; i < 190; i++) { const a = (i / 190) * 6.2832; tassel.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 0.1685, 0.23 + r() * 0.002, Math.sin(a) * 0.1685)) }
  tassel.castShadow = false; lamp.add(tassel)

  // bullion fringe down to the floor, so nobody has to see the feet
  const cordage = stuff({ ...twist(2, 11.1, [141, 122, 69], [57, 73, 44], 0.75, 0.5), roughness: 0.85 })
  const drop = new THREE.CapsuleGeometry(0.0034, 0.128, 3, 7), drops = 330
  const skirt = many(drop, cordage, drops)
  for (let i = 0; i < drops; i++) {
    const x = -1.0 + (i / (drops - 1)) * 2.2
    q.setFromEuler(e.set((r() - 0.5) * 0.05, r() * 3, (r() - 0.5) * 0.07))
    skirt.setMatrixAt(i, m4.compose(v.set(x, 0.078 + noise2(x * 9, 3) * 0.002, 0.384 + noise2(x * 14, 9) * 0.004), q, one))
  }
  root.add(skirt)
  const gimp = add(root, new THREE.CapsuleGeometry(0.009, 2.2, 4, 10), cordage, 0.1, 0.15, 0.386); gimp.rotation.z = Math.PI / 2

  // ---------- on the sofa
  root.add(pillow.group)

  // an antimacassar over the back, a little crooked
  const doily = doilyTexture()
  const D = 0.42, g = new THREE.PlaneGeometry(D, D, 80, 80), p = g.attributes.position as THREE.BufferAttribute
  const back = couch.sheets[2], f = back.frame(0, 0), tangentS = 0.62, tangentT = 0.545
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), c = Math.cos(0.09), n = Math.sin(0.09)
    const S = tangentS + x * c - y * n, T = tangentT + x * n + y * c
    // cloth this stiff spans the folds instead of following them
    let far = 0
    for (const [dx, dy] of [[0, 0], [0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]]) {
      back.frame(S + dx, Math.min(back.h, T + dy), f)
      if (!dx && !dy) v.copy(f.p)
      far = Math.max(far, f.p.clone().sub(v).dot(f.n) * 0.75)
    }
    back.frame(S, Math.min(back.h, T), f)
    v.copy(f.p).addScaledVector(f.n, 0.0035 + Math.max(0, far) + Math.abs(noise2(x * 26, y * 26)) * 0.003)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  const thread = std({ roughness: 1, side: THREE.DoubleSide, alphaTest: 0.3 })
  thread.opacityNode = (texture(doily, uv()) as any).r
  thread.colorNode = (color('#cdbb92') as any).mul((texture(doily, uv()) as any).r.mul(0.75).add(0.3))
  add(root, g, thread)

  glasses.position.set(-0.945, 0.694, 0.17); glasses.rotation.set(0.05, 1.9, 0.02); root.add(glasses)

  return { root, clock, lamp }
}
