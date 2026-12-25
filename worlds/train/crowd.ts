import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { EXITS } from './coach.ts'
import { COACH } from './plan.ts'
import { formation, type Train } from './train.ts'
import { mx_noise_float, positionLocal, smoothstep, texture, uv } from './tsl.ts'
import { picture } from '@core/picture'
import { file } from '@core/files'

interface Head { pose: string; id: string; vertices: number; indices: number; at: number }

/** Everybody else aboard: sitting, asleep against the frame, looking at phones. None of them waves, and none pretends to. */
export async function crowd(train: Train) {
  const base = `${import.meta.env.BASE_URL}worlds/train/`
  const [bytes, atlas] = await Promise.all([
    fetch(file(base + 'riders.bin')).then((r) => r.arrayBuffer()),
    picture(base + 'riders.webp'),
  ])
  atlas.flipY = false
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.anisotropy = 4
  const size = new DataView(bytes).getUint32(0, true)
  const heads = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))) as Head[]
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.5 })
  const t = texture(atlas, uv())
  const albedo = t.rgb.mul(mx_noise_float(positionLocal.mul(0.9)).mul(0.25).add(0.95))
  material.colorNode = albedo
  material.opacityNode = t.a
  // Dark in the middle of the carriage, lighter by the windows.
  material.aoNode = smoothstep(0.5, 1.5, positionLocal.z.abs()).mul(0.4).add(0.25)
  material.emissiveNode = train.indoors(albedo)

  const spots: THREE.Matrix4[][] = heads.map(() => [])
  const r = random('aboard')
  const o = new THREE.Object3D(), car = new THREE.Matrix4(), turn = new THREE.Matrix4().makeRotationY(Math.PI)
  const like = (names: string[]) => { const all = heads.map((h, i) => (names.includes(h.pose) ? i : -1)).filter((i) => i >= 0); return r.pick(all) }
  for (const c of formation) {
    if (c.kind === 'van') continue
    car.makeTranslation(c.x, 0, 0)
    if (c.turned) car.multiply(turn)
    const put = (x: number, z: number, ahead: 1 | -1, window: number, standing = false) => {
      // Facing +x a person's left is -z.
      const side = window === 0 ? '' : window * -ahead > 0 ? 'Left' : 'Right'
      const names = standing ? ['stand', 'standB'] : side && r.chance(0.72) ? [`sleep${side}`, `out${side}`, `out${side}`] : ['phone', 'phone', 'ahead']
      const i = like(names)
      o.position.set(x + r.range(-0.04, 0.04), COACH.floor + r.range(-0.01, 0.02), z + r.range(-0.05, 0.05))
      o.rotation.set(0, (ahead * Math.PI) / 2 + r.range(-0.18, 0.18), 0)
      o.scale.setScalar(r.range(0.93, 1.03))
      o.updateMatrix()
      spots[i].push(car.clone().multiply(o.matrix))
    }
    const kept = new Set(EXITS.map((e) => Math.floor(e / 2)))
    for (let b = 0; b < COACH.bays; b++) {
      const mid = (b - 4) * COACH.bay
      const free = kept.has(b) && c.kind === 'sleeper'
      for (const e of [1, -1] as const) {
        const x = mid - e * 0.53
        // The side towards the fence keeps its unbarred windows for those who lean out.
        if (!(free && c.turned) && r.chance(c.full * 0.92)) put(x, -1.17, e, -1)
        if (r.chance(c.full * 0.72)) put(x, -0.62, e, 0)
        if (r.chance(c.full * 0.42)) put(x, -0.08, e, 0)
        if (!(free && !c.turned) && r.chance(c.full * 0.8)) put(mid - e * 0.56, 1.2, e, 1)
      }
      if (c.name === 'GS') for (let i = 0; i < 2; i++) if (r.chance(0.7)) put(mid + r.range(-0.7, 0.7), r.range(0.45, 0.8), r.chance(0.5) ? 1 : -1, 0, true)
    }
  }
  heads.forEach((h, i) => {
    if (!spots[i].length) return
    const from = 4 + size + h.at
    const short = new Int16Array(bytes, from, h.vertices * 4)
    const pos = new Float32Array(h.vertices * 3)
    for (let k = 0; k < h.vertices; k++) for (let j = 0; j < 3; j++) pos[k * 3 + j] = short[k * 4 + j] / 16000
    const st = Float32Array.from(new Uint16Array(bytes, from + h.vertices * 8, h.vertices * 2), (x) => x / 65535)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(st, 2))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes.slice(from + h.vertices * 12, from + h.vertices * 12 + h.indices * 2)), 1))
    g.computeVertexNormals()
    const mesh = new THREE.InstancedMesh(g, material, spots[i].length)
    spots[i].forEach((m, k) => mesh.setMatrixAt(k, m))
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    train.root.add(mesh)
  })
  return spots.reduce((n, s) => n + s.length, 0)
}
