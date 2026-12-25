import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { cloth } from './cloth.ts'
import { clock, dials, fabrics, radio } from './fabric.ts'
import type { CarFile } from './load.ts'
import { plain, put, shining, type Dressed } from './stuff.ts'

const LEAN = { py: 0.27, pz: -0.045, c: Math.cos(0.3), s: Math.sin(0.3) }
/** A cover on a book in the pocket: where on a front seat's back it sits, up its slope, how it leans, how big it is. */
function cover(g: THREE.BufferGeometry, cx: number, cv: number, a: number, w: number, h: number) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), c = Math.cos(a), s = Math.sin(a)
  for (let i = 0; i < p.count; i++) {
    const v = (p.getY(i) - LEAN.py) * LEAN.c + (p.getZ(i) - LEAN.pz) * LEAN.s - cv, u = p.getX(i) - cx
    uv[i * 2] = (u * c - v * s) / w + 0.5; uv[i * 2 + 1] = (u * s + v * c) / h + 0.5
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** The dashboard is a few lit things and a lot of dark. All of it dims together. */
export const night = { dash: uniform(1), arrow: uniform(0), lamp: uniform(0) }

export async function cabin(scene: THREE.Scene, car: CarFile) {
  const f = await fabrics()
  const root = new THREE.Group()
  const wear: Record<string, Dressed> = {
    seat: f.seat, headrest: f.seat, pocket: f.pocket, piping: f.piping, thread: f.thread, doorThread: f.thread, seatPlastic: f.dark, posts: f.steel,
    atlas: f.atlas, comic: f.comic,
    bench: f.bench, headliner: f.headliner, rails: f.trim, pillars: f.trim, seals: f.rubber, wall: f.dark, door: f.vinyl, cards: f.card, pillarFoot: f.dark,
    winders: f.dark, doorBits: f.dark, chrome: f.steel, belts: f.dark, webbing: f.web, lamp: f.trim, lampLens: f.lens, grabs: f.trim, visors: f.trim,
    mirror: f.dark, mirrorGlass: f.mirror, dash: f.vinyl, slats: f.dark, wheel: f.dark, gear: f.dark, tray: f.carpet, blanket: f.blanket, hem: f.satin,
    coat: f.coat, coatThread: f.piping, body: f.paint, leaf: f.paint, bodyTrim: f.bumper, bodyLamps: f.tail, wheels: f.tyre,
  }
  const shell = new THREE.Group(), coat = new THREE.Group(), swing = new THREE.Group()
  const goes: Record<string, THREE.Group> = { coat, coatThread: coat, body: shell, bodyTrim: shell, bodyLamps: shell, wheels: shell, leaf: swing }
  // The rear left door turns about its front edge.
  swing.position.set(-0.79, 0, 0.075)
  shell.visible = coat.visible = false
  const parts: Record<string, THREE.Mesh[]> = {}
  const outdoors = new Set(['coat', 'coatThread', 'body', 'bodyTrim', 'bodyLamps', 'wheels', 'leaf'])
  // Too small, too far in or too low to throw a shadow anyone sees.
  const quiet = new Set(['thread', 'doorThread', 'lampLens', 'mirrorGlass', 'slats', 'comic', 'chrome', 'piping'])
  for (const name of car.names) {
    parts[name] = car.part(name).map(({ geometry, shift }) => {
      if (name === 'atlas') cover(geometry, -0.03, 0.24, 0.06, 0.216, 0.296)
      if (name === 'comic') cover(geometry, 0.045, 0.215, -0.11, 0.168, 0.26)
      const far = outdoors.has(name)
      const m = put(new THREE.Mesh(far ? plain(geometry) : geometry), far ? cloth.house : cloth.car, wear[name])
      m.name = name
      m.position.x = shift
      m.castShadow = !quiet.has(name)
      m.receiveShadow = true
      // Only one of them keeps a pocket library.
      if (shift > 0 && (name === 'atlas' || name === 'comic')) m.visible = false
      if (name === 'coatThread') m.visible = false // a hand's breadth from the eye it reads as a dotted line
      ;(goes[name] ?? root).add(m)
      if (goes[name] === swing) { m.position.x -= swing.position.x; m.position.z -= swing.position.z; m.visible = false }
      return m
    })
  }

  // Lit things in front.
  const lit = (g: THREE.BufferGeometry, map: THREE.Texture | undefined, x: number, y: number, z: number, tilt: number, power: (v: THREE.Vector3) => void) => {
    const v = new THREE.Vector3(), m = shining(g, cloth.shine, () => (power(v), v), map)
    m.position.set(x, y, z)
    m.rotation.x = tilt
    root.add(m)
  }
  const dash = (k: number) => (v: THREE.Vector3) => { v.setScalar(k * (night.dash as any).value) }
  lit(new THREE.PlaneGeometry(0.27, 0.125), dials(), 0.335, 0.752, -0.758, -0.25, dash(1.6))
  lit(new THREE.PlaneGeometry(0.085, 0.021), clock(), 0, 0.735, -0.732, -0.2, dash(1.3))
  lit(new THREE.PlaneGeometry(0.17, 0.045), radio(), 0, 0.6, -0.726, -0.06, dash(1))
  const arrow = new THREE.Shape([new THREE.Vector2(-0.011, 0), new THREE.Vector2(0, 0.009), new THREE.Vector2(0, 0.004), new THREE.Vector2(0.01, 0.004), new THREE.Vector2(0.01, -0.004), new THREE.Vector2(0, -0.004), new THREE.Vector2(0, -0.009)])
  lit(new THREE.ShapeGeometry(arrow), undefined, 0.335, 0.79, -0.752, -0.25, (v) => { v.set(0.9, 6, 1.5).multiplyScalar((night.arrow as any).value) })
  scene.add(root, shell, coat, swing)

  /** Your door comes away from the rest of the car: everything on it that is left of you and behind the shut line. */
  let loose = false
  function unlatch(also: THREE.Object3D[] = []) {
    if (loose) return
    loose = true
    for (const name of ['door', 'cards', 'winders', 'doorBits', 'doorThread', 'chrome']) for (const m of parts[name] ?? []) {
      const g = m.geometry, p = g.attributes.position, ix = g.index!, a: number[] = [], b: number[] = []
      for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; const mine = t.every((v) => p.getX(v) < -0.4 && p.getZ(v) > 0.07); (mine ? a : b).push(...t) }
      if (!a.length) continue
      const wide = p.count > 65535
      const part = (list: number[]) => { const c = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) c.setAttribute(k, g.attributes[k]); c.setIndex(new THREE.BufferAttribute(wide ? new Uint32Array(list) : new Uint16Array(list), 1)); c.boundingSphere = g.boundingSphere!.clone(); return c }
      const d = put(new THREE.Mesh(part(a)), m.material as THREE.Material, m.userData.worn); d.castShadow = m.castShadow; d.receiveShadow = true; d.position.copy(m.position).sub(swing.position)
      swing.add(d)
      m.geometry = part(b)
    }
    for (const o of also) { swing.add(o); o.position.sub(swing.position) }
  }
  /** Outside of the car on, inside walls off: for when you are the other side of them. */
  function outside(on: boolean) {
    shell.visible = on
    for (const m of parts.wall) m.visible = !on
    for (const m of parts.leaf) m.visible = on
  }
  return { root, parts, fabrics: f, shell, coat, swing, unlatch, outside }
}
