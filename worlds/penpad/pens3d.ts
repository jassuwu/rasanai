// The pens themselves. Millimetres in here; the point sits at the origin and the barrel runs up +Y.
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PenSpec } from './ink/pens'
import { both, dress, FONT, material, plain, print, styled, type Plain } from './stuff'

type P2 = [number, number]
const MM = 0.001

/** A turned part. Profile points are [radius, height]; corners get a hair of roundness so that they catch light. */
function turned(profile: P2[], sides = 40, bevel = 0.22, squash = 1): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i]
    const a = profile[i - 1], b = profile[i + 1]
    if (!a || !b || r < 0.01) { pts.push(new THREE.Vector2(r, y)); continue }
    const la = Math.hypot(a[0] - r, a[1] - y), lb = Math.hypot(b[0] - r, b[1] - y)
    const ka = Math.min(bevel, la * 0.45) / la, kb = Math.min(bevel, lb * 0.45) / lb
    const p0: P2 = [r + (a[0] - r) * ka, y + (a[1] - y) * ka], p2: P2 = [r + (b[0] - r) * kb, y + (b[1] - y) * kb]
    for (const t of [0, 0.5, 1]) {
      const q = 1 - t
      pts.push(new THREE.Vector2(q * q * p0[0] + 2 * q * t * r + t * t * p2[0], q * q * p0[1] + 2 * q * t * y + t * t * p2[1]))
    }
  }
  const g = new THREE.LatheGeometry(pts, sides)
  if (squash !== 1) { g.scale(1, 1, squash); g.computeVertexNormals() }
  return g
}

/** A flat clip: a bent strip standing off the cap. */
function clip(y0: number, y1: number, off: number, width: number, thick = 0.8, lift = 2.2): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(off - 0.4, y1); s.lineTo(off + lift - 0.6, y1 - 0.2); s.quadraticCurveTo(off + lift + 0.4, y1 - 0.4, off + lift + 0.2, y1 - 3)
  s.lineTo(off + 1.1, y0 + 3); s.quadraticCurveTo(off + 0.5, y0 + 1.2, off + 1.7, y0)
  s.lineTo(off + 1.7 - thick, y0 - 0.1); s.quadraticCurveTo(off + 0.5 - thick, y0 + 1.2, off + 1.1 - thick, y0 + 3.2)
  s.lineTo(off + lift - thick, y1 - 3.4); s.lineTo(off + lift - thick - 0.6, y1 - 1.6); s.lineTo(off - 0.4, y1 - 1.6)
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.14, bevelSegments: 2, curveSegments: 6 })
  g.translate(0, 0, -width / 2)
  return g
}

// ---------- materials ----------


// Every pen wears the material of the shop: one that somebody else brings along costs nothing new.
const plastic = (colour: string, o: { rough?: number; coat?: number } = {}) => plain(colour, o.rough ?? 0.34, { coat: o.coat ?? 0.35, wear: 1, style: 'moulded' })
const metal = (colour: string, rough: number) => plain(colour, rough, { metal: 1, style: 'moulded' })
const fibre = (colour: string) => plain(colour, 0.95, { style: 'moulded' })

/** Frosted tube with something in it. */
const tube = (shell: string, core: string, glitter = false) => plain(shell, 0.2, { style: 'frosted', core: [...new THREE.Color(core).toArray(), glitter ? 1 : 0] })

const steel = metal('#c9ccd0', 0.24), brass = metal('#d9ab55', 0.26), white = plastic('#e9e6dc', { rough: 0.38 }), dark = plastic('#1b1c1f', { rough: 0.3 }), grip = plain('#17181a', 0.72, { style: 'moulded' }), resin = styled('resin'), nib = styled('nib'), lead = styled('lead')

/** Print along the barrel, on a band that hugs it. */
function printed(words: string, r: number, y0: number, y1: number, ink: string, paper: string): Part {
  const band = new THREE.CylinderGeometry(r + 0.04, r + 0.04, y1 - y0, 12, 1, true, -0.75, 1.5)
  band.translate(0, (y0 + y1) / 2, 0)
  // the word runs up the pen
  const at = band.attributes.uv
  for (let i = 0; i < at.count; i++) at.setXY(i, at.getY(i), 1 - at.getX(i))
  return [band, plain('#ffffff', 0.38, { coat: 0.35, wear: 1, style: 'moulded', print: print(1024, 96, (g) => {
    g.fillStyle = paper; g.fillRect(0, 0, 1024, 96)
    g.fillStyle = ink
    g.font = `600 52px ${FONT}`
    g.textBaseline = 'middle'; g.textAlign = 'center'
    g.fillText(words, 512, 50)
  }) })]
}

type Part = [THREE.BufferGeometry, THREE.Material]
function assemble(parts: Part[]): THREE.Group {
  const list = parts.map(([g, m]) => {
    const flat = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(k)) flat.deleteAttribute(k)
    return dress(flat, m.userData.plain as Plain)
  })
  const inner = new THREE.Group()
  inner.scale.setScalar(MM)
  const mesh = new THREE.Mesh(mergeGeometries(list)!, material())
  mesh.castShadow = mesh.receiveShadow = true
  inner.add(mesh)
  const outer = new THREE.Group()
  outer.add(inner)
  return outer
}

function ballpoint(colour: string): THREE.Group {
  const col = plastic(colour, { rough: 0.3, coat: 0.5 })
  return assemble([
    [turned([[0, -0.02], [0.32, 0.12], [0.36, 0.42], [1.05, 2.6], [1.15, 4.4], [1.15, 5.6]], 24, 0.1), steel],
    [turned([[1.15, 5.2], [1.9, 5.3], [2.0, 8], [3.3, 15.5], [3.75, 18], [3.75, 19]]), col],
    [turned([[3.75, 18.6], [4.0, 18.8], [4.0, 139.6], [3.8, 140]], 40), white],
    [turned([[4.45, 101], [4.7, 101.3], [4.62, 140], [4.4, 146.5], [3.4, 148.2], [0, 148.6]]), col],
    [clip(109, 145, 4.3, 3.2), col],
    printed('fine carbide  0.7', 4.0, 34, 92, colour, '#e9e6dc'),
  ])
}

function gel(colour: string, shell: string, glitter = false): THREE.Group {
  const col = plastic(colour, { rough: 0.28, coat: 0.6 })
  const body = tube(shell, colour, glitter)
  const rings: P2[] = [[4.2, 13.5]]
  for (let i = 0; i < 9; i++) rings.push([5.15, 14.4 + i * 3], [5.15, 16.2 + i * 3], [4.75, 16.5 + i * 3], [4.75, 17.1 + i * 3])
  rings.push([5.1, 42.2], [4.6, 43])
  return assemble([
    [turned([[0, -0.02], [0.22, 0.08], [0.3, 0.4], [0.62, 2.2], [0.62, 4.2], [1.2, 5]], 24, 0.08), steel],
    [turned([[1.2, 4.6], [1.9, 5], [3.4, 12], [4.3, 13.6]]), steel],
    [turned(rings, 36, 0.18), glitter ? body : grip],
    [turned([[4.6, 42.6], [5.0, 43], [5.0, 136], [4.8, 136.5]]), body],
    [turned([[5.0, 112], [5.35, 112.4], [5.3, 146], [4.9, 149.4], [4.2, 150], [0, 150]]), col],
    [clip(118, 148, 5.0, 3.6), glitter ? steel : col],
  ])
}

function felt(colour: string): THREE.Group {
  const col = plastic(colour, { rough: 0.42, coat: 0.15 })
  const fluted: Part[] = [[turned([[4.4, 22], [5.1, 22.6], [5.2, 30], [5.0, 132], [4.6, 138], [4.2, 141.6], [0, 142]], 40), col]]
  return assemble([
    [turned([[0, -0.05], [0.42, 0.05], [0.72, 0.7], [0.95, 3.2], [0.98, 5]], 20, 0.2), fibre(colour)],
    [turned([[1.0, 4.4], [1.6, 4.6], [1.8, 9], [3.4, 11.5], [3.7, 21], [4.4, 22.2]]), white],
    ...fluted,
  ])
}

function marker(colour: string, ink: string): THREE.Group {
  const col = plastic(colour, { rough: 0.3, coat: 0.7 })
  // chisel nib: a slab cut off at a slant
  const s = new THREE.Shape()
  s.moveTo(-2.35, 2.6); s.lineTo(2.2, -0.05); s.lineTo(2.45, 0.6); s.lineTo(2.5, 9); s.lineTo(-2.5, 9); s.closePath()
  const nib = new THREE.ExtrudeGeometry(s, { depth: 2.4, bevelEnabled: true, bevelSize: 0.2, bevelThickness: 0.2, bevelSegments: 2 })
  nib.translate(-2.2, 0, -1.2)
  const squash = 0.72
  return assemble([
    [nib, fibre(ink)],
    [turned([[3.0, 7], [3.4, 7.3], [3.7, 13], [6.4, 19], [6.8, 27], [8.6, 29]], 40, 0.4, squash), dark],
    [turned([[8.2, 28], [9.6, 28.8], [10.2, 34], [10.2, 112], [9.8, 127], [8.6, 131], [6, 132], [0, 132]], 44, 0.6, squash), col],
  ])
}

function fountain(): THREE.Group {
  // nib: a leaf of steel bent round the feed, slit down the middle
  const rows = 26, cols = 12
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  for (let j = 0; j <= rows; j++) {
    const k = j / rows, y = 0.05 + k * 20.5
    const half = k < 0.62 ? 0.22 + 3.5 * Math.pow(k / 0.62, 1.05) : 3.72 - 0.9 * Math.pow((k - 0.62) / 0.38, 0.7)
    const R = 4.1
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1, a = (u * half) / R
      const drop = -0.55 * Math.pow(Math.max(0, 1 - k * 2.1), 2)
      pos.push(Math.sin(a) * R, y, Math.cos(a) * R - R + 0.15 + k * 2.9 + drop * 0)
      uvs.push(u * half, y)
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1) }
  const leaf = new THREE.BufferGeometry()
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  leaf.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  leaf.setIndex(idx)
  leaf.computeVertexNormals()
  return assemble([
    [both(leaf), nib],
    [turned([[0, 2.4], [0.5, 3], [1.9, 9], [2.9, 16], [3.1, 22]], 24, 0.3).translate(0, 0, -0.5), dark],
    [turned([[3.3, 19.6], [4.7, 19.8], [4.9, 21.4], [4.5, 23], [4.9, 34], [5.4, 40]]), resin],
    [turned([[5.4, 39.6], [5.8, 39.8], [5.8, 41.4], [5.4, 41.6]]), brass],
    [turned([[5.4, 41.4], [6.1, 42], [6.35, 70], [6.1, 108], [5.2, 128], [4.4, 133.6]]), resin],
    [turned([[4.4, 133], [4.8, 133.2], [4.7, 135.2], [3.4, 137.4], [0, 138]]), brass],
  ])
}

function pencil(): THREE.Group {
  const sides = 48, rows = 60
  const R = 3.75
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  const heights = [0, 0.25, 0.8, 1.6, 3, 4.4, 5.2, 8, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 30, 60, 100, 138, 143, 145]
  void rows
  // hexagon where the paint is, cone where the knife has been: whichever is thinner
  for (const y of heights) for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2
    const seg = ((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6
    const hex = Math.min(R, (R * 0.9) / Math.cos(seg))
    const cone = 0.16 + y * 0.162
    const r = Math.min(hex, cone)
    pos.push(Math.sin(a) * r, y, Math.cos(a) * r)
    uvs.push(cone - hex, y)
  }
  for (let j = 0; j < heights.length - 1; j++) for (let i = 0; i < sides; i++) { const a = j * (sides + 1) + i; idx.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return assemble([
    [g, lead],
    [turned([[3.4, 144.6], [3.6, 145], [3.6, 151.4], [3.2, 152], [0, 152]], 24), fibre('#c9c2b0')],
  ])
}

const models = new Map<string, THREE.Group>()
/** Fresh pen object, point at the origin, barrel up +Y, metres. */
export function buildPen(spec: PenSpec): THREE.Group {
  const old = models.get(spec.id)
  if (old) return old.clone()
  const g = (() => {
    switch (spec.id) {
      case 'ball-blue': return ballpoint('#1a3fae')
      case 'ball-red': return ballpoint('#b3161b')
      case 'gel-black': return gel('#101114', '#c9ced2')
      case 'glitter': return gel('#aeb4bb', '#d6dbe0', true)
      case 'felt-green': return felt('#0f7a43')
      case 'felt-orange': return felt('#d9560f')
      case 'marker-yellow': return marker('#d8dc1a', '#cfd32a')
      case 'marker-pink': return marker('#e8457e', '#e05a8a')
      case 'nib-blue': return fountain()
      default: return pencil()
    }
  })()
  g.name = spec.id
  models.set(spec.id, g)
  return g.clone()
}
