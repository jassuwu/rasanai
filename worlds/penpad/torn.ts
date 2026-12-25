// Sheets that were full once. They lie under the glass, each with the day it came off.
import * as THREE from 'three/webgpu'
import { mx_noise_float, positionWorld, smoothstep, texture, uv, vec4 } from 'three/tsl'
import { type Story } from '@core/feel'
import type { Book, Torn } from './book'
import type { Field } from './ink/field'
import { flatMaterial, SH, SW } from './sheet'
import type { Sound } from './sound'
import { tall } from './tall'

interface Sheet { t: Torn; mesh: THREE.Group; words: string; slot: number; place: number }
// x, z, turn. The newest lies on top, nearest the visitor.
type Slot = [number, number, number]
const UPRIGHT: Slot[] = [[0.075, 0.117, -0.09], [-0.055, 0.111, 0.11], [-0.22, 0.09, 0.2], [-0.345, -0.105, -0.09], [-0.2, -0.235, 0.05], [0.2, 0.13, -0.12], [0.37, 0.12, 0.2], [-0.62, 0.05, 0.1]]
const BESIDE: Slot[] = [[-0.315, 0.085, 0.14], [-0.345, -0.105, -0.09], [-0.47, 0.03, 0.36], [-0.2, -0.235, 0.05], [-0.53, -0.16, -0.22], [0.2, 0.13, -0.12], [0.37, 0.12, 0.2], [-0.62, 0.05, 0.1]]

export const dated = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toLowerCase()

export function torn(root: THREE.Group, pages: Book, f: Field) {
  const list: Sheet[] = []
  let SLOTS = tall() ? UPRIGHT : BESIDE
  const v = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.084)
  const album = f.album(1024, 2, SLOTS.length / 2)
  const paper = flatMaterial(album.picture, true)

  // rubber stamps, never quite level, never evenly inked: one row of the canvas each
  const c = document.createElement('canvas')
  c.width = 512; c.height = 152 * SLOTS.length
  const g = c.getContext('2d')!
  g.strokeStyle = g.fillStyle = '#fff'
  g.lineWidth = 7
  g.font = '700 66px "Karla Variable", Helvetica, sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  const words = new THREE.CanvasTexture(c)
  words.anisotropy = 8
  words.flipY = false
  const red = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.8, transparent: true, depthWrite: false })
  const p: any = positionWorld
  const thin = smoothstep(-0.55, 0.25, mx_noise_float(p.mul(900)).mul(0.6).add(mx_noise_float(p.mul(160)).mul(0.6)))
  red.colorNode = vec4(0.33, 0.02, 0.08, (texture(words, uv()) as any).r.mul(thin).mul(0.86))

  function add(t: Torn, slot: number): Sheet {
    // the oldest one gives up its place
    const taken = new Set(list.filter((s) => s.slot < SLOTS.length).map((s) => s.place))
    let place = 0
    while (taken.has(place)) place++
    for (const s of list.filter((x) => x.place === place)) { s.mesh.removeFromParent(); s.mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); list.splice(list.indexOf(s), 1) }
    pages.lay(t.n)
    album.paste(place)
    const geo = new THREE.PlaneGeometry(SW, SH, 24, 18).rotateX(-Math.PI / 2)
    const a = geo.attributes.position, u = geo.attributes.uv
    geo.setAttribute('age', new THREE.BufferAttribute(new Float32Array(a.count).fill(Math.min(1, slot * 0.16 + 0.15)), 1))
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), z = a.getZ(i)
      u.setXY(i, ((place % 2) + 0.001 + (x / SW + 0.5) * 0.998) / 2, (Math.floor(place / 2) + 0.001 + (z / SH + 0.5) * 0.998) / (SLOTS.length / 2))
      a.setY(i, 0.0012 + 0.0014 * Math.sin(x * 31 + t.n * 3) * Math.sin(z * 27 + 1 + t.n) + 0.007 * Math.max(0, -x / SW + z / SH - 0.55) ** 2)
    }
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, paper)
    mesh.castShadow = mesh.receiveShadow = true
    const day = dated(t.at), y = place * 152
    g.clearRect(0, y, 512, 152)
    g.strokeRect(14, y + 14, 484, 122)
    g.fillText(day, 256, y + 80)
    words.needsUpdate = true
    const mark = new THREE.PlaneGeometry(0.052, 0.0154).rotateX(-Math.PI / 2), k = mark.attributes.uv
    for (let i = 0; i < k.count; i++) k.setY(i, (y + (1 - k.getY(i)) * 152) / c.height)
    const s = new THREE.Mesh(mark, red)
    s.renderOrder = 1
    s.position.set(SW / 2 - 0.036, 0.0032, -SH / 2 + 0.018)
    s.rotation.y = 0.05 + Math.sin(t.n * 5.1) * 0.07
    const group = new THREE.Group()
    group.add(mesh, s)
    root.add(group)
    const sheet = { t, mesh: group, words: day, slot, place }
    settle(sheet)
    list.push(sheet)
    return sheet
  }
  function settle(s: Sheet) {
    const [x, z, r] = SLOTS[s.slot] ?? SLOTS[SLOTS.length - 1]
    s.mesh.position.set(x, 0.0016 * (SLOTS.length - s.slot), z)
    s.mesh.rotation.y = r
    s.mesh.visible = s.slot < SLOTS.length
  }

  return {
    look: new THREE.Vector3(SLOTS[0][0], 0, SLOTS[0][1]),
    list,
    /** The window has changed shape. */
    arrange() { SLOTS = tall() ? UPRIGHT : BESIDE; for (const s of list) settle(s) },
    /** Newest first. Each is drawn from its lines and flattened to a picture. */
    async fill(ts: Torn[]) {
      const all = [...new Map(ts.map((t) => [t.n, t])).values()].sort((a, b) => b.n - a.n).slice(0, SLOTS.length)
      await Promise.all(all.map((t) => pages.get(t.n)))
      all.forEach((t, i) => add(t, i))
    },
    pick(ray: THREE.Ray): { at: THREE.Vector3; words: string } | null {
      if (!ray.intersectPlane(plane, v)) return null
      let best: Sheet | null = null
      for (const s of list) {
        if (!s.mesh.visible) continue
        const dx = v.x - s.mesh.position.x, dz = v.z - s.mesh.position.z, c = Math.cos(s.mesh.rotation.y), n = Math.sin(s.mesh.rotation.y)
        const x = dx * c - dz * n, z = dx * n + dz * c
        if (Math.abs(x) < SW / 2 && Math.abs(z) < SH / 2 && (!best || s.slot < best.slot)) best = s
      }
      return best && { at: best.mesh.position.clone().setY(0), words: best.words }
    },
    /** Off the pad, over the edge, and in again under the glass from the shop's side. */
    async receive(flying: THREE.Mesh, t: Torn, seq: Story, snd: Sound) {
      const home = flying.parent!, p0 = flying.position.clone(), r0 = flying.rotation.clone()
      snd.flutter(-0.2)
      await seq.over(0.55, (k) => {
        flying.position.set(p0.x - 0.34 * k * k, p0.y + 0.16 * Math.sin(k * 1.9), p0.z - 0.3 * k * k)
        flying.rotation.set(-0.5 * k, 0.5 * k, 0.55 * k)
      }, (k) => k)
      flying.visible = false
      flying.position.copy(p0); flying.rotation.copy(r0)
      home.add(flying)
      for (const s of list) s.slot++
      const old = list.map((s) => ({ s, x: s.mesh.position.x, z: s.mesh.position.z, r: s.mesh.rotation.y }))
      // drawn small from the fields that still belong to the open sheet: ask for it back afterwards
      const fresh = add(t, 0)
      pages.draw(t.n + 1)
      const [x1, z1, r1] = SLOTS[0]
      snd.paper(0.7, -0.4)
      await seq.over(0.7, (k) => {
        fresh.mesh.position.set(x1 - 0.05 * (1 - k), 0.0016 * SLOTS.length + 0.028 * (1 - k), z1 - 0.42 * (1 - k))
        fresh.mesh.rotation.y = r1 + 0.5 * (1 - k)
        for (const o of old) { const [x, z, r] = SLOTS[o.s.slot] ?? [o.x - 0.2, o.z, o.r]; o.s.mesh.position.x = o.x + (x - o.x) * k; o.s.mesh.position.z = o.z + (z - o.z) * k; o.s.mesh.rotation.y = o.r + (r - o.r) * k }
      })
      for (const o of old) settle(o.s)
      snd.paper(0)
      await seq.wait(0.2)
      snd.thud(0.4)
    },
  }
}
