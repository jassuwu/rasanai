import * as THREE from 'three/webgpu'
import { drift, random } from '@core/feel'
import { follow, leaf, plain } from './matter.ts'
import { TABLE_Y } from './room.ts'

// Sterne, 1761: the tale of a man with a very large nose. Nobody has to notice.
const LEFT_TEXT = `It was one cool refreshing evening, at the close of a very sultry day, in the latter end of the month of August, when a stranger, mounted upon a dark mule, with a small cloak-bag behind him, containing a few shirts, a pair of shoes, and a crimson-sattin pair of breeches, entered the town of Strasburg. He told the centinel, who questioned him as he entered the gates, that he had been at the Promontory of Noses; was going on to Frankfort; and should be back again at Strasburg that day month, in his way to the borders of Crim Tartary. The centinel looked up into the stranger's face: he never saw such a Nose in his life! I have made a very good venture of it, quoth the stranger; so slipping his wrist out of the loop of a black ribbon, to which a short scymetar was hung, he put his hand into his pocket, and with great courtesy touching the fore part of his cap with his left hand, as he extended his right, he put a florin into the centinel's hand, and passed on. It grieves me, said the centinel, speaking to a little dwarfish bandy-legg'd drummer, that so courteous a soul should have lost his scabbard; he cannot travel without one to his scymetar, and will not be able to get a scabbard to fit it in all Strasburg.`
const RIGHT_TEXT = `I never had one, replied the stranger, looking back to the centinel, and putting his hand up to his cap as he spoke. I carry it, continued he, thus; holding up his naked scymetar, his mule moving on slowly all the time, on purpose to defend my nose. It is well worth it, gentle stranger, replied the centinel. 'Tis not worth a single stiver, said the bandy-legg'd drummer; 'tis a nose of parchment. As I am a true catholic, except that it is six times as big, 'tis a nose, said the centinel, like my own. I heard it crackle, said the drummer. By dunder, said the centinel, I saw it bleed. What a pity, cried the bandy-legg'd drummer, we did not both touch it! At the very time that this dispute was maintaining by the centinel and the drummer, was the same point debating betwixt a trumpeter and a trumpeter's wife, who were just then coming up, and had stopped to see the stranger pass by. Benedicity! What a nose! 'tis as long, said the trumpeter's wife, as a trumpet. And of the same metal, said the trumpeter, as you hear by its sneezing. 'Tis as soft as a flute, said she. 'Tis brass, said the trumpeter. 'Tis a pudding's end, said his wife.`

export function printed(w: number, h: number, words: string, head: string, folio: string, seed: number, cols = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!
  const rnd = random(seed)
  x.fillStyle = '#e9dfc6'; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 90; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(150,112,58,.10)'); g.addColorStop(1, 'rgba(150,112,58,0)'); x.save(); x.translate(rnd() * w, rnd() < 0.6 ? (rnd() < 0.5 ? rnd() * h * 0.08 : h - rnd() * h * 0.08) : rnd() * h); const s = rnd.range(10, w * 0.12); x.scale(s, s); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore() }
  const m = w * 0.13, size = w / (cols === 1 ? 27 : 44), lead = size * 1.42
  x.fillStyle = 'rgba(38,28,20,.88)'
  x.textBaseline = 'alphabetic'
  x.font = `italic ${size * 0.92}px "Iowan Old Style", Palatino, Georgia, serif`; x.textAlign = 'center'; x.fillText(head, w / 2, h * 0.075)
  x.font = `${size * 0.9}px "Iowan Old Style", Palatino, Georgia, serif`; x.fillText(folio, w / 2, h * 0.955)
  x.font = `${size}px "Iowan Old Style", Palatino, Georgia, serif`; x.textAlign = 'left'
  const list = words.split(' ')
  let k = 0
  for (let col = 0; col < cols; col++) {
    const cw = (w - m * 2 - (cols - 1) * w * 0.05) / cols, x0 = m + col * (cw + w * 0.05)
    for (let y = h * 0.12; y < h * 0.925; y += lead) {
      let line: string[] = [], width = 0
      while (k < list.length * 3) { const q = list[k % list.length]; const ww = x.measureText(q).width; if (width + ww + line.length * size * 0.24 > cw && line.length) break; line.push(q); width += ww; k++ }
      const gap = line.length > 1 ? Math.min(size * 0.7, (cw - width) / (line.length - 1)) : 0
      let X = x0
      for (const q of line) { x.globalAlpha = rnd.range(0.8, 1); x.fillText(q, X, y + rnd.range(-0.4, 0.4)); X += x.measureText(q).width + gap }
    }
  }
  x.globalAlpha = 1
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The edge of a few hundred leaves, seen from the side. */
function ruled() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256
  const x = c.getContext('2d')!, rnd = random(6)
  for (let y = 0; y < 256; y += 2) { const k = rnd.range(0.62, 1.02); x.fillStyle = `rgb(${190 * k},${174 * k},${136 * k})`; x.fillRect(0, y, 64, 2) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

const PW = 0.148, PH = 0.226

export interface Own {
  root: THREE.Group
  /** breath in m/s at the page: + pulls it up toward the face, - pushes it down */
  step(dt: number, pull: number, chaos: number, lift: number): void
  /** the angle of the loose leaf, 0 flat right .. PI flat left */
  readonly angle: number
  slap: number
  geometry: THREE.BufferGeometry
}

/** An open book. One leaf is loose enough to answer to breathing: a strip of stiff links, bound at the gutter. */
export function own(scene: THREE.Scene): Own {
  const root = new THREE.Group()
  root.position.set(-0.6, TABLE_Y, -0.56)
  root.rotation.y = 0.07
  scene.add(root)
  const L = printed(1024, 1564, LEFT_TEXT, "Slawkenbergius's Tale", '218', 3), R = printed(1024, 1564, RIGHT_TEXT, "Slawkenbergius's Tale", '219', 4)

  // cover boards
  const cloth = plain({ color: '#4a1c17', rough: 0.7, grit: 0.12, fine: 300 })
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.006, 0.0035, PH + 0.01), cloth)
    b.position.set(s * (PW / 2 + 0.006), 0.0018, 0); b.castShadow = b.receiveShadow = true; root.add(b)
  }
  // the two blocks of pages: a swell at the gutter, falling away to the fore-edge
  const thick = { l: 0.017, r: 0.021 }
  const profile = (k: number, t: number) => {
    const rise = 1 - Math.exp(-k * 9)
    return 0.004 + t * (0.32 + 0.68 * rise) * (1 - 0.1 * k * k) + 0.0035 * Math.sin(Math.min(1, k * 1.6) * Math.PI)
  }
  const block = (s: number, t: number, map: THREE.Texture) => {
    const n = 28, m = 10
    const pos: number[] = [], uvs: number[] = [], idx: number[] = []
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const k = i / n
      pos.push(s * (0.001 + k * PW), profile(k, t), (j / m - 0.5) * PH)
      uvs.push(s > 0 ? k : 1 - k, 1 - j / m)
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; if (s > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    const face = new THREE.Mesh(g, plain({ map, rough: 0.88 }))
    face.castShadow = face.receiveShadow = true
    root.add(face)
    // edges of the block, ruled with a few hundred leaves
    const e: number[] = [], eu: number[] = [], ei: number[] = []
    const add = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { const o = e.length / 3; for (const [v, u, w] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [d, 0, 1]] as const) { e.push(v.x, v.y, v.z); eu.push(u, w) } ei.push(o, o + 1, o + 2, o, o + 2, o + 3) }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    add(V(s * (PW + 0.001), 0.0036, PH / 2), V(s * (PW + 0.001), 0.0036, -PH / 2), V(s * (PW + 0.001), profile(1, t), -PH / 2), V(s * (PW + 0.001), profile(1, t), PH / 2))
    for (const z of [-PH / 2, PH / 2]) for (let i = 0; i < n; i++) { const k0 = i / n, k1 = (i + 1) / n; add(V(s * (0.001 + k0 * PW), 0.0036, z), V(s * (0.001 + k1 * PW), 0.0036, z), V(s * (0.001 + k1 * PW), profile(k1, t), z), V(s * (0.001 + k0 * PW), profile(k0, t), z)) }
    const eg = new THREE.BufferGeometry()
    eg.setAttribute('position', new THREE.Float32BufferAttribute(e, 3)); eg.setAttribute('uv', new THREE.Float32BufferAttribute(eu, 2)); eg.setIndex(ei); eg.computeVertexNormals()
    const em = new THREE.Mesh(eg, edges); em.castShadow = em.receiveShadow = true; root.add(em)
  }
  const edges = plain({ map: ruled(), rough: 0.9 })
  block(-1, thick.l, L); block(1, thick.r, R)

  // --- the loose leaves
  const N = 14, seg = PW / N, rows = 8
  const paper = leaf(R, L, 0.36)
  const leaves = [0, 1].map((i) => {
    const g = new THREE.BufferGeometry()
    const count = (N + 1) * (rows + 1)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    const uvs: number[] = [], idx: number[] = []
    for (let a = 0; a <= N; a++) for (let b = 0; b <= rows; b++) uvs.push(a / N, 1 - b / rows)
    for (let a = 0; a < N; a++) for (let b = 0; b < rows; b++) { const p = a * (rows + 1) + b, q = p + rows + 1; idx.push(p, p + 1, q, q, p + 1, q + 1) }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx)
    const mesh = new THREE.Mesh(g, paper)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    root.add(mesh)
    follow(mesh)
    // bend[i] is the angle each link adds to the one before it
    return { g, mesh, i, a: new Float32Array(N).fill(0), v: new Float32Array(N), base: 0.02 + i * 0.012, baseV: 0, rest: 0.05 + i * 0.03, stiff: 1 - i * 0.25, X: new Float32Array(N + 1), Y: new Float32Array(N + 1) }
  })

  const o: Own = {
    root, slap: 0, geometry: leaves[0].g,
    get angle() { return leaves[0].base },
    step(dt, pull, chaos, lift) {
      o.slap = 0
      clock += dt
      for (const l of leaves) {
        const n = 6, h = dt / n
        for (let s = 0; s < n; s++) {
          const before = l.base
          // The breath reaches the free edge first; weight brings it back; the binding wants it a little open.
          const share = l.i === 0 ? 1 : 0.62
          const lean = Math.cos(l.base)
          const shake = drift(clock * 13, 40 + l.i) * chaos
          const hold = lift * share
          const want = l.rest + hold * (1.42 - l.i * 0.35)
          const torque = (want - l.base) * (22 + hold * 60) - lean * 9 * (1 - hold * 0.9) + pull * share * 46 * Math.max(0.15, Math.cos(l.base * 0.5)) + shake * 26
          l.baseV += torque * h
          l.baseV *= Math.exp(-(3.4 + hold * 4) * h)
          l.base += l.baseV * h
          if (l.base < l.rest * 0.35) { if (l.baseV < -1.2) o.slap = Math.max(o.slap, -l.baseV); l.base = l.rest * 0.35; l.baseV *= -0.16 }
          if (l.base > 2.6) { l.base = 2.6; l.baseV *= -0.2 }
          const acc = (l.base - before) / h
          for (let k = 0; k < N; k++) {
            const free = k / N
            // links lag behind the hinge, and the breath curls the tip toward the face
            const curl = -acc * 0.012 * (0.4 + free) + pull * share * 0.09 * free - lean * 0.012 * (1 - hold) * free + hold * 0.02 * Math.sin(clock * 21 + k) * chaos + (k === 0 ? 0.0 : 0)
            l.v[k] += ((curl - l.a[k]) * 260 * l.stiff - l.v[k] * 17) * h
            l.a[k] += l.v[k] * h
          }
        }
        let ang = l.base, x = 0.0015, y = profile(0, thick.r) + 0.0006 + (1 - l.i) * 0.0004
        l.X[0] = x; l.Y[0] = y
        for (let k = 0; k < N; k++) {
          ang += l.a[k]
          x += Math.cos(ang) * seg; y += Math.sin(ang) * seg
          // it may lie on the page below but not in it
          const floor = x > 0 ? profile(Math.min(1, x / PW), thick.r) + 0.0005 + (1 - l.i) * 0.0005 : profile(Math.min(1, -x / PW), thick.l) + 0.0008
          if (y < floor) { y = floor; ang = Math.max(ang, -0.12) }
          l.X[k + 1] = x; l.Y[k + 1] = y
        }
        follow(l.mesh)
        const P = l.g.attributes.position.array as Float32Array, Q = l.g.attributes.normal.array as Float32Array
        for (let k = 0; k <= N; k++) {
          const p = Math.max(0, k - 1), q = Math.min(N, k + 1)
          let tx = l.X[q] - l.X[p], ty = l.Y[q] - l.Y[p]
          const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len
          for (let b = 0; b <= rows; b++) {
            const w = b / rows - 0.5, i = (k * (rows + 1) + b) * 3
            // corners are always a little more willing than the middle
            const ear = (k / N) ** 2 * w * w * 4 * 0.004 * (1 + chaos)
            P[i] = l.X[k] - ty * ear; P[i + 1] = l.Y[k] + tx * ear; P[i + 2] = w * PH
            Q[i] = -ty; Q[i + 1] = tx; Q[i + 2] = 0
          }
        }
        l.g.attributes.position.needsUpdate = true; l.g.attributes.normal.needsUpdate = true
      }
    },
  }
  let clock = 0
  for (let i = 0; i < 60; i++) o.step(1 / 60, 0, 0, 0)
  return o
}
