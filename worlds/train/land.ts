import * as THREE from 'three/webgpu'
import { color, float, mix, mx_noise_float, positionWorld, smoothstep, texture, vec2, vec3, normalMap } from './tsl.ts'
import { maps, surface } from '@core/assets'
import { drift, random } from '@core/feel'
import type { Air } from './air.ts'
import { GAUGE, ground, RAIL_Y, TRACK_Z } from './plan.ts'

type N = any

/** Rows that get further apart with distance, so the ground near the feet is fine and the horizon is cheap. */
function rows(from: number, to: number, at: number[], fine: number, grow: number) {
  const out = new Set<number>()
  for (const c of at) {
    for (let v = c, s = fine; v < to; v += s, s *= grow) out.add(+v.toFixed(3))
    for (let v = c, s = fine; v > from; v -= s, s *= grow) out.add(+v.toFixed(3))
  }
  out.add(from); out.add(to)
  const list = [...out].sort((a, b) => a - b)
  return list.filter((v, i) => i === 0 || i === list.length - 1 || v - list[i - 1] > fine * 0.45)
}

function sheet(xs: number[], zs: number[], h: (x: number, z: number) => number) {
  const pos = new Float32Array(xs.length * zs.length * 3)
  const uv = new Float32Array(xs.length * zs.length * 2)
  const index: number[] = []
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const k = j * xs.length + i
    pos.set([x, h(x, z), z], k * 3)
    uv.set([x, z], k * 2)
    if (i && j) index.push(k - xs.length - 1, k - 1, k - xs.length, k - xs.length, k - 1, k)
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export async function land(scene: THREE.Scene, air: Air) {
  const [grass, stone, soil, concrete] = await Promise.all([maps('sparse_grass'), maps('rocks_ground_09'), maps('brown_mud_02'), surface('concrete_floor_02', { repeat: 0.6 })])

  // --- ground
  const g = sheet(rows(-900, 700, [0], 0.45, 1.055), rows(-1500, 26, [-3, TRACK_Z], 0.24, 1.075), ground)
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 })
  {
    const p: N = positionWorld.xz
    const d = p.y.sub(TRACK_Z).abs()
    const far = smoothstep(30, 120, p.length())
    const n1 = mx_noise_float(p.mul(0.35)), n2 = mx_noise_float(p.mul(0.021).add(9)), n3 = mx_noise_float(p.mul(2.3))
    const turf = texture(grass.map, p.div(1.7)).rgb.mul(vec3(1.7, 1.45, 0.9))
    const mud = texture(soil.map, p.div(1.9)).rgb.mul(vec3(1.25, 1.02, 0.8))
    const rock = texture(stone.map, p.div(1.15)).rgb.mul(vec3(1.06, 0.98, 0.9))
    const bed = smoothstep(3.55, 2.95, d.add(n3.mul(0.35)).add(n1.mul(0.3)))
    const near = mix(turf, mud, smoothstep(0.05, 0.55, n1.add(n3.mul(0.3))).mul(0.7))
    // Far away the field is what the grass on it looks like: stripes of dry gold and green, ploughed plots between.
    const plot = smoothstep(-0.12, 0.2, n2.add(mx_noise_float(vec2(p.x.mul(0.004), p.y.mul(0.03))).mul(0.8)))
    const dry = mix(color('#6d6a2c'), color('#9b8443'), plot)
    const field = mix(near, dry.mul(n1.mul(0.25).add(0.85)), far)
    m.colorNode = mix(field, rock.mul(n1.mul(0.2).add(0.92)), bed)
    m.normalNode = (normalMap as any)(mix(texture(grass.normalMap, p.div(1.7)), texture(stone.normalMap, p.div(1.15)), bed), vec2(float(1).sub(far)))
    m.roughnessNode = mix(float(1), texture(stone.roughnessMap, p.div(1.15)).g, bed)
  }
  const earth = new THREE.Mesh(g, m)
  earth.receiveShadow = true
  scene.add(earth)

  // --- track
  const r = random('track')
  const sleeper = new THREE.BoxGeometry(0.25, 0.2, 2.75, 1, 1, 6)
  {
    // A prestressed sleeper: narrower on top, dipped in the middle.
    const p = sleeper.attributes.position
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0
      if (top) p.setX(i, p.getX(i) * 0.72)
      const k = 1 - Math.min(1, Math.abs(p.getZ(i)) / 0.55)
      if (top) p.setY(i, p.getY(i) - 0.035 * k)
    }
    sleeper.computeVertexNormals()
  }
  concrete.color.set('#a3937d')
  concrete.roughnessMap = null
  concrete.roughness = 1
  ;(concrete as any).specularIntensity = 0.25
  const count = 430
  const sleepers = new THREE.InstancedMesh(sleeper, concrete, count)
  const o = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    o.position.set((i - count * 0.62) * 0.6 + r.range(-0.02, 0.02), RAIL_Y - 0.27 + r.range(-0.006, 0.006), TRACK_Z + r.range(-0.02, 0.02))
    o.rotation.set(0, r.range(-0.012, 0.012), 0)
    o.updateMatrix()
    sleepers.setMatrixAt(i, o.matrix)
    sleepers.setColorAt(i, new THREE.Color().setScalar(r.range(0.72, 1)))
  }
  sleepers.receiveShadow = true
  scene.add(sleepers)

  // Flat-bottom rail, 60 kg section, drawn as a profile and pulled along the line.
  const half: [number, number][] = [[0.075, 0], [0.075, 0.011], [0.022, 0.028], [0.0085, 0.05], [0.0085, 0.118], [0.03, 0.13], [0.036, 0.138], [0.036, 0.16], [0.031, 0.169], [0.018, 0.172]]
  const outline = new THREE.Shape([...half.map(([x, y]) => new THREE.Vector2(x, y)), ...half.slice().reverse().map(([x, y]) => new THREE.Vector2(-x, y))])
  const bar = new THREE.ExtrudeGeometry(outline, { depth: 1500, bevelEnabled: false, steps: 1 }).rotateY(Math.PI / 2).translate(-850, RAIL_Y - 0.172, 0)
  const steel = new THREE.MeshStandardNodeMaterial({ metalness: 0.75 })
  {
    const top = smoothstep(RAIL_Y - 0.008, RAIL_Y - 0.002, positionWorld.y)
    const side = positionWorld.z.sub(TRACK_Z).abs()
    const run = top.mul(smoothstep(0.034, 0.02, side.sub(GAUGE / 2 + 0.036).abs()))
    const n = mx_noise_float(positionWorld.mul(vec3(3, 40, 40)))
    steel.colorNode = mix(mix(color('#5a3b26'), color('#8a6444'), n.add(0.5)), vec3(0.72, 0.7, 0.68), run)
    steel.roughnessNode = mix(float(0.85), float(0.2).add(n.mul(0.06)), run)
    steel.metalnessNode = mix(float(0.15), float(1), run)
    // There is no environment map, so the running surface mirrors the sky by hand.
    steel.emissiveNode = air.sky(vec3(0, 0.12, -1).normalize()).mul(run).mul(1.5)
  }
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(bar, steel)
    rail.position.z = TRACK_Z + s * (GAUGE / 2 + 0.036)
    rail.receiveShadow = true
    scene.add(rail)
  }

  // --- loose ballast where the eye can tell stones from a picture of stones
  // Twenty sides: from the fence a stone is five pixels.
  const lump = new THREE.IcosahedronGeometry(1, 0)
  {
    const p = lump.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const k = 0.78 + 0.3 * Math.abs(drift(v.x * 1.7 + v.y * 2.3, 1)) + 0.22 * drift(v.z * 2.1 - v.y, 2)
      p.setXYZ(i, v.x * k, v.y * k * 0.75, v.z * k)
    }
    lump.computeVertexNormals()
  }
  const flat = lump.index ? lump.toNonIndexed() : lump
  flat.computeVertexNormals()
  const stones = 14000
  const gravel = new THREE.InstancedMesh(flat, new THREE.MeshStandardNodeMaterial({ roughness: 0.95 }), stones)
  const tint = new THREE.Color()
  for (let i = 0; i < stones; i++) {
    const x = r.normal() * 13 - 6
    const side = r.chance(0.78) ? 1 : -1
    const z = TRACK_Z + side * (r.chance(0.6) ? r.range(1.3, 3.2) : r.range(0.05, 1.5)) + r.normal() * 0.12
    const s = r.range(0.02, 0.05)
    o.position.set(x, ground(x, z) + s * 0.25, z)
    o.rotation.set(r() * 6, r() * 6, r() * 6)
    o.scale.set(s * r.range(0.8, 1.4), s, s * r.range(0.8, 1.3))
    o.updateMatrix()
    gravel.setMatrixAt(i, o.matrix)
    gravel.setColorAt(i, tint.set(r.pick(['#8b7d70', '#6f665e', '#a39382', '#7d6a58', '#96897c'])).multiplyScalar(r.range(0.65, 1)))
  }
  gravel.receiveShadow = true
  scene.add(gravel)

  // --- hills, three sheets of them, each in more air than the last
  for (const [far, tall, seed, tone] of [[1250, 74, 11, '#2f3a1f'], [1750, 150, 23, '#2a3322'], [2350, 235, 41, '#262e26']] as const) {
    const n = 260
    const pos: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI * 1.08 + (i / n) * Math.PI * 1.16
      const x = Math.cos(a) * far, z = Math.sin(a) * far
      const k = i / n * 13
      const ridge = Math.max(0, 0.42 + 0.5 * drift(k * 0.62, seed) + 0.2 * drift(k * 2.1, seed + 1) + 0.07 * drift(k * 6.3, seed + 2) + 0.025 * drift(k * 21, seed + 3))
      pos.push(x, -12, z, x * 1.05, ridge * tall, z * 1.05)
      if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1)
    }
    const hg = new THREE.BufferGeometry()
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    hg.setIndex(idx)
    hg.computeVertexNormals()
    const hill = new THREE.Mesh(hg, new THREE.MeshLambertNodeMaterial({ color: tone, side: THREE.DoubleSide }))
    scene.add(hill)
  }
}
