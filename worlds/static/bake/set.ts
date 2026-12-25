import * as THREE from 'three/webgpu'
import { color, mix, mx_noise_float, positionLocal, smoothstep, texture, uv } from 'three/tsl'
import { model } from '@core/assets'
import { CABINET } from '../place'

/** The set itself, taken apart so that its two knobs can turn and its glass can be ours. */
export interface TV {
  root: THREE.Group
  /** Channel, above. Turns with `angle` in radians, clockwise from the front is positive. */
  channel: Knob
  /** Volume, below, and a switch at the bottom of its travel. */
  volume: Knob
}
export interface Knob { group: THREE.Group; centre: THREE.Vector3; radius: number; set(angle: number): void }

/** Model metres to world: the front of the glass sits at z = 0. */
const OFFSET = new THREE.Vector3(0.0655, CABINET, -0.215)

export async function television(): Promise<TV> {
  const source = await model('Television_01')
  let mesh!: THREE.Mesh
  source.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
  source.updateMatrixWorld(true)
  const whole = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
  const pieces = islands(whole)
  const material = mesh.material as THREE.MeshStandardNodeMaterial

  const body: number[] = []
  const top: number[] = []
  const low: number[] = []
  for (const p of pieces) {
    const c = p.box.getCenter(new THREE.Vector3())
    const s = p.box.getSize(new THREE.Vector3())
    const front = p.box.max.z > 0.2
    if (front && s.x > 0.3 && s.z < 0.05) continue // the old glass
    if (front && s.y < 0.035 && s.x > 0.1) continue // someone else's name
    if (front && c.x > 0.19 && s.x < 0.08 && s.x > 0.03) (c.y > 0.3 ? top : low).push(...p.index)
    else body.push(...p.index)
  }

  const root = new THREE.Group()
  root.position.copy(OFFSET)
  const shell = new THREE.Mesh(pick(whole, body), material)
  shell.castShadow = shell.receiveShadow = true
  root.add(shell)

  const knob = (index: number[]): Knob => {
    const g = pick(whole, index)
    g.computeBoundingBox()
    const c = g.boundingBox!.getCenter(new THREE.Vector3())
    g.translate(-c.x, -c.y, -g.boundingBox!.min.z)
    const m = new THREE.Mesh(g, material)
    m.castShadow = m.receiveShadow = true
    const group = new THREE.Group()
    group.position.set(c.x, c.y, whole.boundingBox ? c.z - 0.011 : c.z - 0.011)
    group.add(m)
    root.add(group)
    return { group, centre: group.position.clone().add(OFFSET), radius: 0.036, set(a) { group.rotation.z = -a } }
  }
  const channel = knob(top)
  const volume = knob(low)

  root.add(badge())
  root.updateMatrixWorld(true)
  return { root, channel, volume }
}

badge.canvas = null as HTMLCanvasElement | null
export function badge() {
  const canvas = document.createElement('canvas')
  canvas.width = 976
  canvas.height = 232
  const c = canvas.getContext('2d')!
  c.fillStyle = '#000'
  c.fillRect(0, 0, 976, 232)
  c.fillStyle = '#fff'
  c.font = 'italic 500 116px "Times New Roman", Georgia, serif'
  c.textBaseline = 'middle'
  c.fillText('Solway', 70, 108)
  c.fillRect(70, 176, 836, 5)
  c.font = '500 34px Helvetica, Arial, sans-serif'
  c.letterSpacing = '9px'
  c.fillText('COLOUR', 706, 126)
  const t = new THREE.CanvasTexture(canvas)
  t.anisotropy = 8
  const ink = texture(t, uv()).r
  badge.canvas = canvas
  const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, name: 'badge' })
  const worn = smoothstep(0.1, 0.5, mx_noise_float(positionLocal.mul(260)).add(0.45))
  m.colorNode = mix(color('#5b5954').mul(mx_noise_float(positionLocal.mul(40)).mul(0.12).add(1)), color('#d9d3c4'), ink.mul(worn))
  m.roughnessNode = mix(0.52, 0.24, ink.mul(worn))
  const g = new THREE.BoxGeometry(0.122, 0.029, 0.003)
  const b = new THREE.Mesh(g, m)
  b.position.set(0.212, 0.2284 + 0.1865, 0.2135)
  b.castShadow = b.receiveShadow = true
  return b
}

interface Island { index: number[]; box: THREE.Box3 }
function islands(g: THREE.BufferGeometry): Island[] {
  const pos = g.attributes.position
  const ix = g.index!
  const parent = Array.from({ length: pos.count }, (_, i) => i)
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  const seen = new Map<string, number>()
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`
    const other = seen.get(k)
    if (other === undefined) seen.set(k, i); else parent[find(i)] = find(other)
  }
  for (let t = 0; t < ix.count; t += 3) { const a = find(ix.getX(t)); parent[find(ix.getX(t + 1))] = a; parent[find(ix.getX(t + 2))] = a }
  const out = new Map<number, Island>()
  const v = new THREE.Vector3()
  for (let t = 0; t < ix.count; t++) {
    const i = ix.getX(t)
    const r = find(i)
    let o = out.get(r)
    if (!o) out.set(r, (o = { index: [], box: new THREE.Box3() }))
    o.index.push(i)
    o.box.expandByPoint(v.fromBufferAttribute(pos, i))
  }
  return [...out.values()]
}

function pick(g: THREE.BufferGeometry, index: number[]) {
  const map = new Map<number, number>()
  const order: number[] = []
  const next = index.map((i) => { let n = map.get(i); if (n === undefined) { n = order.length; map.set(i, n); order.push(i) } return n })
  const out = new THREE.BufferGeometry()
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    if (name === 'color') continue
    const array = new Float32Array(order.length * a.itemSize)
    order.forEach((from, to) => { for (let k = 0; k < a.itemSize; k++) array[to * a.itemSize + k] = a.getComponent(from, k) })
    out.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize))
  }
  out.setIndex(next)
  return out
}
