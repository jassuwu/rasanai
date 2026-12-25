import * as THREE from 'three/webgpu'
import { random } from '@core/feel'
import { both, relief } from './cloths.ts'
import { dress, type Dressed, type Stuff } from './stuff.ts'


function paint(w: number, h: number, f: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  f(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

/** The cloth of every car of that decade: charcoal, with little flicks of teal and plum woven in. */
function flicks() {
  const r = random('flicks')
  return paint(1024, 1024, (c) => {
    c.fillStyle = '#4b4f57'; c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 16000; i++) { c.fillStyle = r.chance(0.5) ? 'rgba(20,22,28,.35)' : 'rgba(150,156,170,.16)'; c.fillRect(r() * 1024, r() * 1024, 2, r.range(2, 7)) }
    const dash = (x: number, y: number, col: string, l: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); c.strokeStyle = col; c.lineWidth = 7; c.setLineDash([3, 2]); c.beginPath(); c.moveTo(-l / 2, 0); c.lineTo(l / 2, 0); c.stroke(); c.restore() }
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = (i + (j % 2) * 0.5) * 128 + 30 + r.range(-9, 9), y = j * 128 + 60 + r.range(-9, 9)
      dash(x, y, '#3f8f93', 46, 0.62); dash(x + 26, y + 20, '#8d4a72', 30, 0.62); if (r.chance(0.5)) dash(x - 30, y + 34, '#a9adb8', 18, -0.5)
    }
  })
}

/** Small hard writing and symbols that glow at night. */
export function dials() {
  return paint(1024, 512, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 512)
    c.textAlign = 'center'; c.textBaseline = 'middle'
    const dial = (x: number, y: number, r: number, n: number, step: number, needle: number, col: string) => {
      c.strokeStyle = col; c.fillStyle = col
      for (let i = 0; i <= n * 2; i++) {
        const a = Math.PI * (0.78 + (1.44 * i) / (n * 2)), big = i % 2 === 0
        c.lineWidth = big ? 5 : 2.5
        c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * (r - (big ? 22 : 12)), y + Math.sin(a) * (r - (big ? 22 : 12))); c.stroke()
        if (big) { c.font = '600 26px Helvetica'; c.fillText(String((i / 2) * step), x + Math.cos(a) * (r - 46), y + Math.sin(a) * (r - 46)) }
      }
      const a = Math.PI * (0.78 + 1.44 * needle)
      c.strokeStyle = '#ff5a2a'; c.lineWidth = 7
      c.beginPath(); c.moveTo(x - Math.cos(a) * 20, y - Math.sin(a) * 20); c.lineTo(x + Math.cos(a) * (r - 20), y + Math.sin(a) * (r - 20)); c.stroke()
    }
    dial(270, 270, 190, 9, 20, 0.42, '#b7e39a'); dial(760, 270, 190, 7, 1, 0.38, '#b7e39a')
  })
}
export function clock(text = '11:42') {
  return paint(512, 128, (c) => {
    c.fillStyle = '#020403'; c.fillRect(0, 0, 512, 128)
    c.fillStyle = '#7dffc4'; c.font = '700 92px Menlo, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(text, 256, 70)
  })
}
export function atlasCover() {
  const r = random('atlas')
  return paint(512, 700, (c) => {
    c.fillStyle = '#c23a2b'; c.fillRect(0, 0, 512, 700)
    c.fillStyle = '#efe6cf'; c.font = '800 74px Helvetica'; c.fillText('ROADS', 40, 120); c.font = '500 30px Helvetica'; c.fillText('all of them, with towns', 42, 168)
    c.fillStyle = '#e8d8a8'; c.fillRect(40, 220, 432, 400)
    for (let i = 0; i < 26; i++) { c.strokeStyle = r.pick(['#3f6fa0', '#b04a3a', '#d58b2e', '#7a9a62']); c.lineWidth = r.range(1.5, 7); c.beginPath(); let x = r.range(40, 472), y = r.range(220, 620); c.moveTo(x, y); for (let k = 0; k < 7; k++) { x = Math.min(472, Math.max(40, x + r.range(-90, 90))); y = Math.min(620, Math.max(220, y + r.range(-80, 80))); c.lineTo(x, y) } c.stroke() }
    c.fillStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 60; i++) c.fillRect(r() * 512, r() * 700, r.range(4, 60), 1.4)
    c.strokeStyle = '#d8d0bd'; c.lineWidth = 4; c.strokeRect(0, 0, 512, 700)
  })
}
export function comicCover() {
  const r = random('comic')
  return paint(400, 620, (c) => {
    c.fillStyle = '#f2c435'; c.fillRect(0, 0, 400, 620)
    c.fillStyle = '#23407c'; c.beginPath(); c.arc(210, 380, 170, 0, 7); c.fill()
    c.fillStyle = '#e9efe9'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(r.range(60, 360), r.range(230, 520), r.range(1, 4), 0, 7); c.fill() }
    c.fillStyle = '#d2432f'; c.beginPath(); c.moveTo(120, 500); c.quadraticCurveTo(190, 260, 300, 250); c.quadraticCurveTo(290, 390, 170, 520); c.fill()
    c.font = '900 78px Helvetica'; c.fillStyle = '#c62b23'; c.fillText('ZOOM', 60, 110); c.strokeStyle = '#1a1a22'; c.lineWidth = 4; c.strokeText('ZOOM', 60, 110)
    c.strokeStyle = '#d8d0bd'; c.lineWidth = 4; c.strokeRect(0, 0, 400, 620)
  })
}

/** A row of small amber keys and one long green dial. */
export function radio() {
  return paint(272, 72, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 272, 72)
    c.fillStyle = '#93591f'; for (let i = 0; i < 8; i++) c.fillRect(i * 34 + 7, 43, 20, 16)
    c.fillStyle = '#4e9e6d'; c.fillRect(49, 12, 174, 16)
    c.fillStyle = '#0a1a10'; for (let i = 0; i < 24; i++) c.fillRect(54 + i * 7, i % 4 ? 20 : 15, 1, 13)
    c.fillStyle = '#ff5a2a'; c.fillRect(137, 12, 2, 16)
  })
}
/** Seat belt: ribs across, too fine to see until a lamp passes. */
const webbing = () => paint(4, 32, (c) => { const g = c.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, 0, 4, 32) }, false)

/** His coat: herringbone, close enough to count, on wool that somebody has worn for ten winters. One tile is 128 by 125.7 millimetres. */
function herringbone(wool: CanvasImageSource) {
  const W = 640, r = random('coat'), one = document.createElement('canvas')
  one.width = one.height = W
  const c = one.getContext('2d')!, im = c.createImageData(W, W), d = im.data, dark = [0x24, 0x20, 0x1d], light = [0x8a, 0x7c, 0x6a]
  const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  // Wool is hairs: each thread is dyed a little differently along its length.
  const fuzz = new Float32Array(W * W)
  for (let i = 0; i < 34000; i++) { let x = r() * W, y = r() * W; const a = r() * 6.283, k = r.range(-0.1, 0.1); for (let q = 0; q < 20; q++) { fuzz[((Math.floor(y) + W) % W) * W + ((Math.floor(x) + W) % W)] += k; x += Math.cos(a + q * 0.03); y += Math.sin(a + q * 0.03) } }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const qx = (i / W) * 64, qy = (j / W) * 88, slope = Math.abs(((qx / 8) % 1) - 0.5) * 17.6
    const k = ss(0.25, 0.65, Math.abs((((qy + slope) / 2.2) % 1) - 0.5) * 2) * 0.34 + 0.2 + fuzz[j * W + i], at = (j * W + i) * 4
    for (let q = 0; q < 3; q++) d[at + q] = Math.max(0, Math.min(255, dark[q] + (light[q] - dark[q]) * k))
    d[at + 3] = 255
  }
  c.putImageData(im, 0, 0)
  return paint(W * 3, W * 3, (x) => { x.fillStyle = x.createPattern(one, 'repeat')!; x.fillRect(0, 0, W * 3, W * 3); x.globalCompositeOperation = 'overlay'; x.globalAlpha = 0.34; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) x.drawImage(wool, i * W * 1.5, j * W * 1.5, W * 1.5, W * 1.5) })
}

/** What everything in the car is made of, by name. uv is in metres. */
export async function fabrics() {
  const [jersey, linen, grain, wool, velour] = await Promise.all([both('jersey'), both('linen'), relief('grain'), both('wool'), relief('velour')])
  const flick = flicks()
  const cloth = { map: linen.map, tile: 0.271, gain: 0.9, bias: 0.35, spots: 7, age: 0.12, normal: linen.normalMap, bumps: 0.16, bump: 0.8, rough: 0.92, spec: 0.2 }
  const vinyl = (color: string, spec: number, rough: number): Stuff => ({ color, spots: 9, age: 0.1, normal: grain, bumps: 0.13, bump: 0.55, rough: rough + 0.1, spec })
  const nap = { color: '#8b90a0', rough: 0.45, amount: 0.7 }
  const made: Record<string, Stuff> = {
    headliner: { color: '#b4afa6', map: jersey.map, tile: 0.13, gain: 0.55, bias: 0.62, spots: 5, age: 0.09, stain: 1, normal: jersey.normalMap, bump: 0.75, rough: 0.95, spec: 0.12, sheen: { color: '#6d6a66', rough: 0.6, amount: 0.35 } },
    seat: { ...cloth, color: '#6d7078', sheen: nap },
    bench: { ...cloth, color: '#f2f5ff', map: flick, tile: 0.3, colour: 1, gain: 1.28, bias: 0, middle: 1, sheen: nap },
    card: { ...cloth, color: '#ffffff', map: flick, tile: 0.3, colour: 1, gain: 1.25, bias: 0, sheen: { ...nap, amount: 0.6 } },
    pocket: { ...cloth, color: '#4e5159', normal: velour, bumps: 0.1, bump: 0.7, rough: 0.95, sheen: { color: '#70748a', rough: 0.5, amount: 0.5 } },
    piping: { color: '#282a31', rough: 0.62, spec: 0.25 },
    thread: { color: '#5c5e66', rough: 0.95, spec: 0.06 },
    trim: vinyl('#8d8a84', 0.45, 0.62),
    vinyl: vinyl('#3a3c42', 0.5, 0.55),
    dark: vinyl('#1d1e22', 0.5, 0.52),
    rubber: { color: '#0c0c0d', rough: 0.7, spec: 0.4 },
    carpet: { color: '#2a2b30', spots: 60, age: 0.5, rough: 1, spec: 0.05 },
    web: { color: '#1b1c20', map: webbing(), tile: 1 / 420, gain: 0.5, bias: 0.75, rough: 0.75, spec: 0.12 },
    steel: { lit: 0.3, color: '#c9c9cc', rough: 0.22, spec: 1, metal: 1 },
    mirror: { lit: 0.3, color: '#d8dde4', rough: 0.05, spec: 1, metal: 1 },
    lens: { color: '#d9d2bd', rough: 0.35, spec: 0.6 },
    blanket: { color: '#ffffff', map: wool.map, tile: 0.33, colour: 1, normal: wool.normalMap, bump: 1, rough: 0.95, spec: 0.15, sheen: { color: '#a08c78', rough: 0.4, amount: 0.8 } },
    satin: { color: '#5b2230', spots: 30, age: 0.12, rough: 0.34, spec: 0.8, sheen: { color: '#d08a90', rough: 0.3, amount: 0.8 } },
    // What the night outside gets to see: the car from the kerb, and the coat you are carried in.
    paint: { color: '#5d1f22', spots: 3, age: 0.06, rough: 0.28, spec: 1 },
    bumper: { color: '#1b1b1e', rough: 0.6, spec: 0.4 },
    tail: { color: '#6a0f0c', rough: 0.2, spec: 1 },
    tyre: { color: '#141416', rough: 0.8, spec: 0.3 },
    coat: { lit: 2.2, color: '#ffffff', map: herringbone(wool.map.image as CanvasImageSource), tile: 0.128, colour: 1, gain: 1.15, spots: 9, age: 0.16, normal: wool.normalMap, bumps: 0.09, bump: 1, rough: 0.96, spec: 0.12, sheen: { color: '#a3947c', rough: 0.45, amount: 0.7 } },
    atlas: { color: '#c4beb4', map: atlasCover(), colour: 1, rough: 0.45 },
    comic: { color: '#b8b0a4', map: comicCover(), colour: 1, rough: 0.45 },
  }
  const f = Object.fromEntries(Object.entries(made).map(([k, s]) => [k, dress(s)])) as Record<string, Dressed>
  f.blanket.base.set(1.15, 1.02, 0.95, 0)
  for (const c of [f.atlas, f.comic]) c.map.wrapS = c.map.wrapT = THREE.ClampToEdgeWrapping
  return f
}
