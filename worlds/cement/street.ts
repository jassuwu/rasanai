import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, dot, exp, float, fog, materialColor, mix, normalMap, normalWorldGeometry, positionLocal, positionWorld, pow, saturate, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import { maps, surface } from '@core/assets'
import { random } from '@core/feel'
import type { Stage } from '@core/stage'
import type { Daylight } from './light.ts'
import { block, copies, leafGeometry, leafTexture, matrix, merge, pack, put, small, type At } from './make.ts'

/** x: -1.25 garden wall, -0.7 .. 0.7 pavement, 1.75 kerb, road beyond. The street runs away along -z. */
export const PITCH = 1.414
const LENGTH = 64

export async function street(st: Stage, day: Daylight, stain: THREE.Texture) {
  const { scene } = st
  const rnd = random('street')
  const root = new THREE.Group()
  scene.add(root)
  const add = <T extends THREE.Object3D>(o: T) => { root.add(o); return o }
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; return add(x) }

  // ----- air
  const haze = { color: uniform(new THREE.Color()), sun: uniform(new THREE.Color()), thick: uniform(0.03) }
  const toEye = positionWorld.sub(cameraPosition)
  const glow = pow(saturate(dot(toEye.normalize(), day.u.dir)), 9)
  const far = float(1).sub(exp(toEye.length().sub(3).max(0).mul(haze.thick).negate()))
  ;(scene as any).fogNode = fog((haze.color as any).add((haze.sun as any).mul(glow)), far)

  // ----- ground
  const plain = async (id: string) => new THREE.MeshPhysicalNodeMaterial({ ...(await small(id)), roughness: 1, metalness: 0 })
  const [gravel, verge, tar, brick, stoneM, planks, plaster] = await Promise.all([
    plain('rocks_ground_09'), surface('forest_leaves_02'), plain('asphalt_02'), small('brick_wall_001'), plain('granite_tile'), maps('brown_planks_03'), plain('painted_plaster_wall'),
  ])
  const flat = (x0: number, x1: number, z0: number, z1: number, y: number, metres: number, bumps = 0) => {
    const w = x1 - x0, l = z1 - z0, g = new THREE.PlaneGeometry(w, l, bumps ? Math.ceil(w / 0.06) : 1, bumps ? Math.min(400, Math.ceil(l / 0.06)) : 1).rotateX(-Math.PI / 2)
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2)
    const p = g.attributes.position, t = g.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i)
      t.setXY(i, x / metres, -z / metres)
      if (bumps) p.setY(i, y + (Math.sin(x * 7.1 + z * 3.3) * Math.sin(z * 5.7 - x * 2.1) * 0.6 + Math.sin(x * 17 + 1) * Math.sin(z * 19) * 0.4) * bumps)
    }
    if (bumps) g.computeVertexNormals()
    return g
  }
  // A year of leaves, trodden to brown.
  { const c = texture((verge as any).map).rgb; (verge as any).colorNode = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.62).mul(vec3(0.86, 0.86, 0.8)) }
  // Under tomorrow's slab: hardcore, trodden.
  mesh(flat(-1.3, 1.78, 0.74, 5, -0.1, 1.7, 0.012), gravel, false)
  mesh(flat(-1.3, -0.68, -LENGTH, 0.78, -0.045, 2.2, 0.01), verge, false)
  mesh(flat(0.68, 1.78, -LENGTH, 0.78, -0.05, 2.2, 0.014), verge, false)
  mesh(flat(-0.8, 0.8, -LENGTH, 0.8, -0.13, 2), gravel, false)
  // Soil and old leaves in the joints.
  mesh(flat(-0.72, 0.72, -LENGTH, -0.7, -0.021, 0.9), verge, false)
  mesh(flat(1.86, 8.4, -LENGTH, 7, -0.14, 3), tar, false)
  mesh(flat(8.5, 10.2, -LENGTH, 7, -0.02, 2), gravel, false)

  // ----- kerb: granite, each a little out of line
  const kerbStone = block(0.14, 0.24, 0.895, { bevel: 0.012, seed: 4, uv: [0.1, 0.05, 0.5, 0.5] })
  const kerbs: At[] = []
  for (let z = 5; z > -LENGTH; z -= 0.905) kerbs.push({ x: 1.82 + (rnd() - 0.5) * 0.012, y: -0.125 + (rnd() - 0.5) * 0.012, z, ry: (rnd() - 0.5) * 0.012, rz: (rnd() - 0.5) * 0.03 })
  for (let z = 5; z > -LENGTH; z -= 0.905) kerbs.push({ x: 8.44, y: -0.12, z })
  const kerbSrc = new THREE.Mesh(kerbStone, stoneM)
  add(copies(kerbSrc, kerbs, { cast: false }))

  // ----- the boards round the wet slab: scaffold plank, splashed
  const wood = new THREE.MeshPhysicalNodeMaterial()
  {
    const at = uv()
    const c = texture(planks.map, at).rgb
    const splash = texture(stain, positionWorld.xz.mul(1.7)).r.sub(positionWorld.y.mul(4)).add(texture(stain, positionWorld.zy.mul(5)).b.mul(0.24))
    const grey = smoothstep(0.62, 0.78, splash)
    wood.colorNode = mix(c.mul(vec3(1.15, 0.92, 0.68)), vec3(0.36, 0.35, 0.33), grey.mul(0.85))
    wood.normalNode = normalMap(texture(planks.normalMap, at), vec2(float(1.1).sub(grey.mul(0.7))))
    wood.roughnessNode = float(0.85)
  }
  const strip = (k: number): [number, number, number, number] => [[0.004, 0.128, 0.246, 0.354, 0.464, 0.562, 0.668, 0.782][k], 0.1 * k, 0.5, 0.96]
  const board = (len: number, k: number, a: At) => put(mesh(block(0.038, 0.115, len, { bevel: 0.003, seed: k + 3, crook: 0.006, uv: strip(k), segments: 24 }), wood), a)
  board(1.86, 1, { x: -0.7215, y: -0.0535, z: 0.03, ry: 0.0025, rz: 0.03 })
  board(1.94, 3, { x: 0.7215, y: -0.052, z: 0.06, ry: -0.003, rz: -0.025 })
  board(1.72, 5, { x: 0.06, y: -0.055, z: 0.7215, ry: Math.PI / 2 + 0.002, rz: 0.02 })
  // Stakes that hold them, driven in by somebody in a hurry.
  const peg = (x: number, z: number, k: number, lean: number) => put(mesh(block(0.036, 0.034, 0.34, { bevel: 0.003, seed: 20 + k, uv: strip(k % 8), segments: 3 }), wood), { x, y: 0.0 + rnd() * 0.02, z, rx: Math.PI / 2 + lean, rz: rnd() * 0.3 })
  peg(-0.766, 0.52, 1, 0.05); peg(-0.768, -0.4, 2, -0.07); peg(0.768, 0.44, 3, 0.06); peg(0.766, -0.46, 4, 0.03); peg(-0.42, 0.768, 5, 0.09); peg(0.45, 0.768, 6, -0.02)
  // Tar strip against yesterday's slab.
  put(mesh(block(0.011, 0.1, 1.41, { bevel: 0.002, seed: 9, crook: 0.004 }), new THREE.MeshStandardNodeMaterial({ color: '#16130f', roughness: 0.75 })), { x: 0, y: -0.053, z: -0.7055, ry: Math.PI / 2 })

  // ----- garden wall
  const wallMat = new THREE.MeshPhysicalNodeMaterial()
  {
    const at = vec2(mix(positionWorld.z, positionWorld.x, step(0.5, normalWorldGeometry.z.abs())).div(3), positionWorld.y.div(3))
    const c = texture(brick.map, at).rgb, low = smoothstep(0.42, 0, positionWorld.y.add(texture(stain, positionWorld.zy.mul(0.7)).r.mul(0.3)))
    wallMat.colorNode = mix(c.mul(0.9), c.mul(vec3(0.42, 0.5, 0.34)), low.mul(0.75))
    wallMat.normalNode = normalMap(texture(brick.normalMap, at), vec2(1.2))
    wallMat.roughnessNode = float(0.92)
  }
  const gates = [[-6.1, -4.9], [-23.4, -22.2], [-39.4, -38.2]]
  let z0 = 5
  const coping: At[] = []
  for (const [a, b] of [...gates, [-LENGTH, -LENGTH]]) {
    const l = z0 - b
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.02, l), wallMat)
    w.position.set(-1.41, 0.46, z0 - l / 2); w.castShadow = true; w.receiveShadow = true; add(w)
    for (let z = z0 - 0.3; z > b + 0.2; z -= 0.612) coping.push({ x: -1.41 + (rnd() - 0.5) * 0.008, y: 1.0, z, rz: Math.PI / 2 + (rnd() - 0.5) * 0.02, ry: (rnd() - 0.5) * 0.02 })
    if (a !== -LENGTH) for (const e of [a, b]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.62, 0.34), wallMat); post.position.set(-1.41, 0.76, e + (e === a ? -0.1 : 0.1)); post.castShadow = post.receiveShadow = true; add(post) }
    z0 = a
  }
  const cope = new THREE.Mesh(block(0.07, 0.3, 0.6, { bevel: 0.012, seed: 6, uv: [0.2, 0.2, 0.5, 0.5] }), stoneM)
  add(copies(cope, coping))

  // ----- leaves that breathe light
  const alive = (m: THREE.Material, tint = 1) => {
    const x = m as THREE.MeshStandardNodeMaterial
    const map = (x as any).map as THREE.Texture | null
    if (!map) return
    // Held against the sun a leaf glows yellow-green; the far side of the crown stays dark.
    const through = saturate(dot(toEye.normalize(), day.u.dir)).mul(0.75).add(0.25)
    x.emissiveNode = texture(map).rgb.mul(vec3(1.25, 1.2, 0.35)).mul(day.u.color as any).mul(through).mul(0.16 * tint)
    x.roughness = 0.75
  }
  const [{ tree: jaca, tree_far: far1, bush, flats }, { near: near2, far: far2, glass }] = await Promise.all([pack('/worlds/cement/street.glb'), pack('/worlds/cement/props.glb')])
  const isLeaf = (o: THREE.Mesh) => /leaves|leaf/.test((o.material as THREE.Material).name)
  for (const t of [jaca, far1, bush]) t.traverse((c) => { const o = c as THREE.Mesh; if (o.isMesh && isLeaf(o)) alive(o.material as THREE.Material) })
  const trees: At[] = [
    { x: 1.3, y: -0.06, z: -2.75, ry: 2.2, s: 0.46 }, { x: 1.38, y: -0.16, z: -10.4, ry: 0.3, s: 0.5 }, { x: 1.4, y: -0.17, z: -19.2, ry: 4, s: 0.45 },
    { x: 1.42, y: -0.2, z: -30.5, ry: 5.2, s: 0.5 }, { x: 9.3, y: 0, z: -7, ry: 1, s: 0.5 }, { x: 9.3, y: 0, z: -23, ry: 3, s: 0.52 },
  ]
  add(copies(jaca, trees.slice(0, 1), { cast: (m) => !isLeaf(m) }))
  add(copies(far1, trees.slice(1), { cast: false }))
  const span = new THREE.Box3()
  for (const c of bush.children[0].children) { span.setFromObject(c); c.position.x -= (span.min.x + span.max.x) / 2; c.position.z -= (span.min.z + span.max.z) / 2 }
  const hedge: At[] = []
  for (let z = 3; z > -34; z -= 1.9 + rnd() * 0.8) hedge.push({ x: -2.7 - rnd() * 0.5, y: -0.2, z, ry: rnd() * 6.28, s: 0.72 + rnd() * 0.25 })
  add(copies(bush, hedge, { cast: false }))

  // ----- the other side: a row of flats behind their own wall
  const farWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.3, LENGTH + 6), plaster)
  farWall.position.set(10.4, 0.6, -LENGTH / 2 + 3); add(farWall)
  flats.traverse((c) => { c.castShadow = false })
  add(put(flats, { x: 14.2, y: -0.1, z: -14, ry: -Math.PI / 2, s: 0.86 }))

  // ----- fallen leaves
  const leafMap = leafTexture()
  const leafMat = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.8 })
  leafMat.map = leafMap
  const n = 420
  const litter = [0, 1, 2].map((k) => {
    const i = new THREE.InstancedMesh(leafGeometry(1, k + 2), leafMat, n / 3)
    const m = new THREE.Matrix4(), c = new THREE.Color()
    for (let j = 0; j < i.count; j++) {
      const side = rnd()
      const z = 1.6 - rnd() * rnd() * 22
      const x = side < 0.56 ? 0.86 + rnd() * 0.86 : side < 0.76 ? -0.82 - rnd() * 0.42 : side < 0.9 && z < -0.9 ? -0.6 + rnd() * 1.2 : 1.95 + rnd() * rnd() * 0.8
      const y = Math.abs(x) < 0.7 ? 0.002 : x > 1.9 ? -0.138 : -0.036
      i.setMatrixAt(j, matrix({ x, y: y + rnd() * 0.006, z, ry: rnd() * 6.28, rx: (rnd() - 0.5) * 0.5, rz: (rnd() - 0.5) * 0.5, s: 0.62 + rnd() * 0.5 }, m))
      i.setColorAt(j, c.setHSL(0.055 + rnd() * 0.075, 0.45 + rnd() * 0.35, 0.3 + rnd() * 0.3))
    }
    i.castShadow = true; i.receiveShadow = true
    return add(i)
  })

  // Now and then one more comes down. It never lands in the wet.
  const falling = [0, 1, 2, 3, 4].map((k) => { const m = new THREE.Mesh(leafGeometry(1, k + 2), leafMat.clone()); (m.material as any).color = new THREE.Color().setHSL(0.09 + k * 0.012, 0.6, 0.42); m.castShadow = m.receiveShadow = true; m.visible = false; add(m); return { m, t: 9, x: 0, z: 0, spin: 0, rest: 0 } })
  let nextLeaf = 3
  st.tick((dt) => {
    nextLeaf -= dt
    if (nextLeaf < 0) {
      nextLeaf = 5 + rnd() * 13
      const l = falling.reduce((a, b) => (a.t > b.t ? a : b))
      l.t = 0; l.x = rnd() < 0.7 ? 0.95 + rnd() * 0.7 : -0.85 - rnd() * 0.3; l.z = day.focus.z + 0.2 - rnd() * 3.4; l.spin = (rnd() - 0.5) * 7; l.rest = rnd() * 6; l.m.visible = true
    }
    for (const l of falling) {
      if (!l.m.visible) continue
      l.t += dt
      const k = Math.min(1, l.t / 4.6), air = 1 - k, a = l.t * 2.6 + l.rest
      if (k === 1 && l.t - dt > 4.6) continue
      l.m.position.set(l.x + Math.sin(a) * 0.16 * Math.min(1, air * 4), -0.034 + air * 3, l.z + Math.cos(a * 0.7) * 0.12 * Math.min(1, air * 4))
      l.m.rotation.set(Math.cos(a) * 0.7 * Math.min(1, air * 5), l.rest + l.spin * k, Math.sin(a) * 0.8 * Math.min(1, air * 5))
    }
  })

  // ----- barrier tape, sagging between a stake and the first tree, one end loose
  const tapeMat = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.38 })
  const flap = attribute('flap', 'float') as any
  const stripe = smoothstep(0.46, 0.5, uv().x.mul(5.5).add(uv().y.mul(0.5)).fract()).mul(smoothstep(1, 0.96, uv().x.mul(5.5).add(uv().y.mul(0.5)).fract()))
  tapeMat.colorNode = mix(vec3(0.62, 0.6, 0.56), vec3(0.42, 0.03, 0.02), stripe).mul(texture(stain, uv().mul(vec2(1.7, 1))).r.mul(0.35).add(0.7))
  const wave = sin(st.uTime.mul(3.1).add(positionLocal.z.mul(4)).add(positionLocal.x.mul(5))).mul(0.012).add(sin(st.uTime.mul(5.3).add(positionLocal.z.mul(9))).mul(0.006))
  tapeMat.positionNode = positionLocal.add(vec3(1, 0.5, 0).mul(wave.mul(flap)))
  tapeMat.emissiveNode = mix(vec3(0.5), vec3(0.5, 0.05, 0.03), stripe).mul(day.u.color as any).mul(saturate(dot(toEye.normalize(), day.u.dir))).mul(0.05)
  const ribbon = (a: THREE.Vector3, b: THREE.Vector3, sag: number, twist: number, loose = 0, segs = 60) => {
    const pos: number[] = [], u: number[] = [], f: number[] = [], idx: number[] = []
    const len = a.distanceTo(b)
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, p = a.clone().lerp(b, t)
      p.y -= sag * 4 * t * (1 - t)
      const r = twist * t * Math.PI, w = 0.034
      const ox = Math.sin(r) * w, oy = Math.cos(r) * w
      pos.push(p.x - ox, p.y - oy, p.z, p.x + ox, p.y + oy, p.z)
      u.push(t * len, 0, t * len, 1)
      const k = loose ? t * 3.4 : 4 * t * (1 - t)
      f.push(k, k)
      if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('flap', new THREE.Float32BufferAttribute(f, 1))
    g.setIndex(idx); g.computeVertexNormals()
    return g
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  mesh(ribbon(v(1.02, 0.74, 1.22), v(1.17, 0.86, -2.62), 0.16, 1), tapeMat)
  mesh(ribbon(v(1.02, 0.73, 1.22), v(0.93, 0.22, 1.42), -0.05, 1.7, 1, 26), tapeMat)
  mesh(ribbon(v(-1.0, 0.7, 1.05), v(-1.12, 0.78, -1.5), 0.12, 2), tapeMat)
  for (const [x, z, k] of [[1.02, 1.22, 7], [-1.0, 1.05, 2], [-1.12, -1.5, 4]] as const) put(mesh(block(0.036, 0.036, 1.05, { bevel: 0.003, seed: k, uv: strip(k), crook: 0.006, segments: 4 }), wood), { x, y: 0.32, z, rx: Math.PI / 2 + (rnd() - 0.5) * 0.1, ry: rnd(), rz: 0 })

  // ----- what the workers left
  // Ten borrowed things, each already standing in its place, painted from one sheet (_study/props.ts).
  const glare = uniform(0)
  const lantern = new THREE.MeshStandardNodeMaterial({ color: '#c9c2b2', roughness: 0.5 })
  // The glass of the lantern: a glare at night, dusty by day.
  lantern.emissiveNode = vec3(1, 0.6, 0.25).mul(glare)
  far2.traverse((c) => { c.castShadow = false })
  glass.traverse((c) => { if ((c as THREE.Mesh).isMesh) { (c as THREE.Mesh).material = lantern; c.castShadow = false } })
  add(near2); add(far2); add(glass)

  // A steel float, laid down on yesterday's slab with its handle up, still wearing the mix.
  const steel = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: 0.34, color: '#9a9894' })
  const smear = smoothstep(0.75, 0.3, texture(stain, positionLocal.xz.mul(1.3).add(0.2)).g.add(positionLocal.x.mul(5)))
  steel.colorNode = mix(vec3(0.24, 0.235, 0.225), vec3(0.3, 0.29, 0.27), smear)
  steel.metalnessNode = smear.oneMinus()
  steel.roughnessNode = mix(0.46, 0.9, smear).add(texture(stain, positionLocal.xz.mul(vec2(2, 30))).b.mul(0.12))
  const blade = block(0.12, 0.0016, 0.29, { bevel: 0.0006, seed: 2, crook: 0.003 })
  const grip = new THREE.LatheGeometry([[0, 0], [0.011, 0], [0.0145, 0.008], [0.0155, 0.03], [0.0135, 0.06], [0.0155, 0.095], [0.013, 0.12], [0.006, 0.126], [0, 0.126]].map(([x, y]) => new THREE.Vector2(x, y)), 20).rotateX(Math.PI / 2).translate(0, 0.058, -0.063)
  const stem = merge([new THREE.CylinderGeometry(0.0045, 0.0045, 0.056, 10).translate(0, 0.029, -0.045), new THREE.CylinderGeometry(0.0045, 0.0045, 0.056, 10).translate(0, 0.029, 0.045)])
  const float1 = new THREE.Group()
  for (const [g, m] of [[blade, steel], [stem, steel], [grip, wood]] as const) { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; float1.add(x) }
  add(put(float1, { x: 0.5, y: 0.004, z: -1.14, ry: 0.9 }))

  function air(k: { haze: THREE.Color; color: THREE.Color; sunPower: number; lamp: number }) {
    haze.color.value.copy(k.haze).multiplyScalar(0.8)
    haze.sun.value.copy(k.color).multiplyScalar(k.sunPower * 0.16)
    haze.thick.value = k.lamp > 0.5 ? 0.014 : 0.011
    glare.value = k.lamp * 7
  }
  // A still thing whose material holds no node of its own keeps the light and the haze it was first drawn in, and the hours pass it by.
  scene.traverse((c) => { for (const m of [(c as THREE.Mesh).material ?? []].flat() as any[]) if (m.isNodeMaterial && !m.colorNode) m.colorNode = materialColor })
  return { root, haze, air, leafMat, leafMap, wood, strip, litter, isLeaf, falling: falling.map((l) => l.m) }
}
