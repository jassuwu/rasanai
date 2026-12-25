// The marks that were on the pad before anyone came. We made them, so they claim nothing: no names, no strangers.
import { random } from '@core/feel'
import { encoder, thinner } from './ink/codec'
import { penIndex } from './ink/pens'
import type { Line } from './book'

type P = [number, number]
const ABC: Record<string, string> = {
  a: '.75,.85 .45,1 .12,.75 .08,.3 .35,0 .65,.25 .78,.9 .76,.3 .95,.02', b: '.1,1.9 .1,.9 .1,.05|.1,.65 .4,1 .72,.7 .7,.25 .4,0 .1,.15',
  c: '.72,.8 .42,1 .1,.65 .15,.2 .45,0 .75,.18', d: '.7,.8 .4,1 .1,.65 .12,.2 .4,0 .68,.3 .74,1 .76,1.9 .74,.9 .78,.15 .92,.02',
  e: '.1,.5 .68,.6 .6,.92 .35,1 .1,.65 .14,.18 .42,0 .75,.2', f: '.65,1.75 .42,1.9 .28,1.5 .28,.7 .26,0|.02,.95 .55,1',
  g: '.7,.82 .4,1 .1,.65 .15,.2 .42,.05 .68,.35 .72,1 .72,0 .6,-.65 .3,-.8 .08,-.55', h: '.1,1.9 .1,.9 .1,0 .12,.6 .4,1 .64,.8 .66,.3 .7,0',
  i: '.15,1 .15,.3 .2,0 .34,.06|.17,1.45 .2,1.42', k: '.1,1.9 .1,.9 .1,0|.62,1 .14,.5 .4,.3 .68,0', l: '.12,1.9 .12,.5 .2,.04 .4,.06',
  m: '.1,1 .1,0 .12,.6 .35,1 .52,.75 .52,0 .54,.6 .8,1 .95,.7 .98,0', n: '.1,1 .1,0 .12,.6 .4,1 .64,.75 .66,.25 .74,0',
  o: '.42,1 .12,.75 .1,.25 .4,0 .7,.25 .72,.72 .45,1 .36,.96', p: '.1,1 .1,0 .1,-.8|.1,.7 .4,1 .72,.7 .68,.2 .4,0 .12,.2', r: '.1,1 .1,0 .12,.55 .32,.95 .58,.92',
  s: '.62,.86 .36,1 .14,.8 .36,.52 .62,.28 .42,0 .1,.12', t: '.3,1.6 .28,.5 .36,.03 .58,.08|.04,1 .3,1.02 .58,1.03', u: '.1,1 .1,.35 .3,0 .58,.25 .66,1 .66,.3 .78,.02',
  w: '.06,1 .24,0 .46,.8 .66,0 .9,1', x: '.08,1 .66,0|.64,1 .06,0', y: '.1,1 .14,.4 .36,.2 .6,.5 .66,1 .62,0 .5,-.6 .22,-.8 .04,-.55',
  '1': '.1,1.3 .34,1.7 .34,.8 .34,0', '2': '.08,1.35 .4,1.7 .66,1.3 .4,.6 .06,0 .72,.04', '3': '.1,1.55 .45,1.7 .6,1.3 .3,.92 .66,.6 .5,.05 .08,.15', '?': '.1,1.5 .4,1.85 .68,1.5 .4,1 .36,.5|.36,.05 .39,.01',
}

Object.assign(ABC, { '0': '.4,1.7 .1,1.3 .1,.4 .4,0 .7,.4 .7,1.3 .4,1.7', '5': '.62,1.68 .2,1.62 .14,.98 .5,1.08 .7,.6 .5,.06 .08,.14', '₹': '.05,1.66 .75,1.7|.05,1.24 .74,1.28|.12,1.66 .5,1.5 .44,.98 .06,.86 .34,.5 .62,0' })

/** The same hand on something that is not the pad: a price, a label. `size` is the height of a small letter. */
export function scrawl(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, slope = 0) {
  g.lineCap = g.lineJoin = 'round'
  for (const ch of text) {
    let wide = ch === ' ' ? 0.4 : 0
    for (const part of (ABC[ch] ?? '').split('|')) {
      if (!part) continue
      const pts = part.split(' ').map((q) => { const [a, b] = q.split(',').map(Number); wide = Math.max(wide, a); return [x + (a + b * 0.14) * size, y - b * size + a * size * slope] })
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1])
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
        g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1])
      }
      g.stroke()
    }
    x += (wide + 0.22) * size; y += (wide + 0.22) * size * slope
  }
}

const made = new Map<number, Line[]>()

export function seeds(n: number): Line[] {
  if (n > 0 || n < -2) return []
  let l = made.get(n)
  if (!l) { l = n === 0 ? first() : n === -1 ? whopper() : older(); made.set(n, l) }
  return l
}

function kit(n: number, name: string) {
  const r = random(name)
  const lines: Line[] = []
  /** Points through a smooth curve, at the pace of a hand: quick on the straights, slower round the bends. */
  function draw(pen: string, pts: P[], o: { pace?: number; press?: number; sharp?: boolean; dry?: [number, number]; flat?: number; shake?: number } = {}) {
    const pressure = o.press !== undefined
    const enc = encoder(pressure)
    let d = ''
    const thin = thinner((x, y, t, p) => { d += enc(x, y, t, p) })
    const pace = o.pace ?? 190
    const a = r() * 9, b = r() * 9, w = o.shake ?? 0.1
    let t = 0, len = 0, v = pace * 0.4
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
      const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), steps = o.sharp ? Math.max(2, Math.ceil(chord / 2)) : Math.max(3, Math.ceil(chord / 0.8))
      const turn = Math.abs(Math.atan2((p2[0] - p1[0]) * (p3[1] - p2[1]) - (p2[1] - p1[1]) * (p3[0] - p2[0]), (p2[0] - p1[0]) * (p3[0] - p2[0]) + (p2[1] - p1[1]) * (p3[1] - p2[1])))
      for (let j = i ? 1 : 0; j <= steps; j++) {
        const k = j / steps, k2 = k * k, k3 = k2 * k
        const at = (c: 0 | 1) => (o.sharp ? p1[c] + (p2[c] - p1[c]) * k : 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * k + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * k2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * k3))
        const step = chord / steps
        const goal = pace * (1 - 0.55 * Math.min(1, turn / 2) * k) * (i === pts.length - 2 ? 1 + k * 0.4 : 1)
        v += (goal - v) * 0.3
        len += step
        if (i || j) t += step / v
        thin.add(at(0) + Math.sin(len * 0.31 + a) * w + Math.sin(len * 0.83 + b) * w * 0.5, at(1) + Math.cos(len * 0.27 + b) * w, t, pressure ? Math.min(1, o.press! * (0.92 + 0.16 * Math.sin(len * 0.2))) : -1)
      }
    }
    thin.end()
    const line: Line = { n, k: penIndex(pen), s: Math.floor(r() * 1000), d }
    if (pressure) line.p = 1
    if (o.dry) line.w = o.dry
    if (o.flat !== undefined) line.l = o.flat
    lines.push(line)
  }
  function write(pen: string, text: string, x: number, y: number, size: number, o: { slope?: number; slant?: number; pace?: number; press?: number } = {}) {
    const slope = o.slope ?? 0, slant = o.slant ?? 0.16
    for (const ch of text) {
      if (ch === ' ') { x += size * 0.62; continue }
      const g = ABC[ch]
      if (!g) continue
      const w = size * r.range(0.93, 1.07), lift = r.normal() * size * 0.04
      let wide = 0
      for (const part of g.split('|')) {
        const pts = part.split(' ').map((s): P => {
          const [px, py] = s.split(',').map(Number)
          wide = Math.max(wide, px)
          const ux = (px + py * slant) * w, uy = -py * w - lift
          return [x + ux - uy * slope, y + uy + ux * slope]
        })
        draw(pen, pts, { pace: o.pace ?? 85, press: o.press, shake: size * 0.008 })
      }
      x += (wide + 0.2) * w
      y += (wide + 0.2) * w * slope
    }
  }
  const loops = (pen: string, x: number, y: number, rx: number, ry: number, adv: number, n2: number, o: Parameters<typeof draw>[2] = {}) => {
    const pts: P[] = []
    for (let i = 0; i <= n2 * 10; i++) { const a = (i / 10) * 6.2832 - 1.2; pts.push([x + (i / 10) * adv + Math.cos(a) * rx * (1 + 0.08 * Math.sin(i * 0.7)), y + Math.sin(a) * ry * (1 + 0.1 * Math.sin(i * 0.43 + 1)) + i * 0.02]) }
    draw(pen, pts, { pace: 260, ...o })
  }
  const zig = (pen: string, x: number, y: number, w: number, h: number, n2: number, o: Parameters<typeof draw>[2] = {}) => {
    const pts: P[] = []
    for (let i = 0; i <= n2; i++) pts.push([x + (i / n2) * w + r.normal() * w * 0.008, y + (i % 2 ? -h : 0) * r.range(0.82, 1.1) + (i / n2) * h * 0.2])
    draw(pen, pts, { pace: 300, sharp: true, shake: 0.06, ...o })
  }
  const spiral = (pen: string, x: number, y: number, rad: number, n2: number, o: Parameters<typeof draw>[2] = {}) => {
    const pts: P[] = []
    for (let i = 0; i <= n2 * 10; i++) { const a = (i / 10) * 6.2832, q = 0.4 + (i / (n2 * 10)) * rad; pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * 0.92]) }
    draw(pen, pts, { pace: 200, ...o })
  }
  return { r, lines, draw, write, loops, zig, spiral }
}

function first(): Line[] {
  const { lines, draw, write, loops, zig, spiral } = kit(0, 'the first page')
  // highlighter first: it was the cheapest thing to ruin
  draw('marker-yellow', [[22, 41], [44, 39.5], [70, 40.5]], { pace: 240 })
  draw('marker-pink', [[196, 22], [222, 20.5]], { pace: 260 }); draw('marker-pink', [[197, 27.5], [224, 26.5]], { pace: 260 }); draw('marker-pink', [[199, 33], [221, 32]], { pace: 280 })
  write('ball-blue', 'hello', 24, 43, 7.4, { slope: -0.03, pace: 120 })
  loops('ball-blue', 20, 63, 6.2, 7.4, 7, 6, { dry: [40, 20] })
  zig('ball-red', 88, 26, 34, 8, 11)
  write('gel-black', 'testing testing', 92, 42, 4.4, { slope: 0.02 })
  loops('gel-black', 156, 26, 4.2, 5.6, 5.2, 5)
  spiral('felt-green', 211, 57, 13, 5, { pace: 170 })
  draw('felt-orange', [[176, 45], [186, 43.5], [193, 45.5]]); draw('felt-orange', [[175, 50], [190, 48]], { pace: 420 })
  // the fish
  draw('nib-blue', [[30, 104], [36, 97.5], [46, 95], [56, 98.5], [63, 105], [71, 98], [69, 105], [72, 113.5], [63, 106.5], [54, 112], [43, 113.5], [34, 110], [29.6, 104.4]], { pace: 95, shake: 0.12 })
  draw('nib-blue', [[37.5, 102.2], [38.6, 101.6], [38.9, 102.8], [37.8, 103], [37.6, 102.3]], { pace: 30 })
  draw('nib-blue', [[43, 98.5], [45.5, 104], [43.5, 110]], { pace: 80 }); draw('nib-blue', [[49, 101], [51, 104.5], [49.4, 108]], { pace: 80 })
  draw('nib-blue', [[24, 97], [25.2, 95.8], [26.2, 97.2], [25, 98.2], [24, 97.2]], { pace: 40 }); draw('nib-blue', [[20.5, 90], [22.4, 88.4], [24, 90.4], [22, 92], [20.4, 90.2]], { pace: 40 })
  write('nib-blue', 'abc abc', 28, 132, 5, { slope: -0.05, pace: 110 })
  // pencil: a box, then its shady side
  draw('lead', [[196, 92], [216, 90], [217.5, 108], [197, 110.5], [196, 92]], { sharp: true, pace: 120 })
  draw('lead', [[196, 92], [204, 84.5], [224, 82.5], [216, 90]], { sharp: true, pace: 120 }); draw('lead', [[224, 82.5], [225, 100], [217.5, 108]], { sharp: true, pace: 120 })
  { const p: P[] = []; for (let i = 0; i < 17; i++) p.push([217.4 + (i % 2) * 6.4, 91.5 + i * 0.78 - (i % 2) * 6.6]); draw('lead', p, { sharp: true, pace: 260 }) }
  draw('ball-red', [[178, 142], [184, 125], [190, 142], [175.5, 131.5], [192.5, 131], [178, 142]], { sharp: true, pace: 210 })
  write('ball-red', 'does it write?', 26, 158, 4.8, { slope: 0.015, pace: 100 })
  loops('glitter', 205, 134, 4.8, 6, 4.4, 5); zig('glitter', 202, 156, 25, 6, 9)
  write('ball-blue', '1 2 3', 120, 172, 5.6, { slope: -0.02 })
  zig('gel-black', 26, 176, 42, 7, 16, { pace: 380 })
  draw('ball-blue', [[84, 170], [90, 163], [95, 171], [99, 160], [101, 172], [108, 165], [104, 170], [113, 167], [116, 162]], { pace: 330 })
  draw('felt-green', [[152, 176], [155, 179.5], [164, 167]], { sharp: true, pace: 200 })
  draw('ball-blue', [[14, 14], [40, 12.5], [74, 14.5]], { pace: 600 }); draw('ball-blue', [[14, 17.5], [44, 16.6], [71, 18]], { pace: 640 })
  write('lead', 'soft', 214, 176, 4.4)
  spiral('ball-red', 133, 15.5, 5.5, 4)
  zig('felt-orange', 170, 180, 24, 5, 6, { pace: 240 })
  return lines
}

/** The sheet before that. Pressed hard, on purpose. */
function whopper(): Line[] {
  const { lines, draw, write } = kit(-1, 'the one before')
  const o = { press: 1, pace: 130, shake: 0.16 }
  draw('ball-blue', [[36, 92], [46, 72], [70, 56], [104, 49], [140, 54], [168, 70], [184, 88], [200, 72], [214, 60], [210, 78], [206, 92], [210, 110], [215, 126], [199, 116], [184, 98], [166, 116], [138, 131], [102, 136], [68, 128], [46, 113], [36, 93]], o)
  draw('ball-blue', [[37, 94], [48, 97], [57, 95], [62, 90]], o)
  for (const q of [0, 1]) draw('ball-blue', [[60, 78 - q * 0.4], [64, 75 - q], [68, 78], [66, 82], [61, 82], [59.6, 78.4]], { ...o, pace: 80 })
  draw('ball-blue', [[78, 62], [84, 76], [84, 104], [77, 124]], o)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - (i > 2 ? 1 : 0); j++) { const x = 98 + i * 19 + (j % 2) * 8, y = 74 + j * 18 + i * 1.5; draw('ball-blue', [[x, y], [x + 6, y + 5], [x + 5, y + 12], [x - 1, y + 15]], { ...o, pace: 160 }) }
  draw('ball-blue', [[100, 50], [112, 32], [132, 28], [142, 38], [146, 55]], o)
  draw('ball-blue', [[96, 136], [100, 150], [112, 152], [116, 136]], o)
  for (const [x, y, s] of [[26, 76, 2.4], [20, 64, 3.4], [27, 52, 2]] as const) draw('ball-blue', [[x, y - s], [x + s, y], [x, y + s], [x - s, y], [x - s * 0.2, y - s]], { ...o, pace: 70 })
  write('ball-blue', 'the one that got away', 62, 172, 6.4, { press: 1, pace: 95, slope: -0.012 })
  return lines
}

function older(): Line[] {
  const { lines, draw, write, loops, zig, spiral } = kit(-2, 'the one before that')
  loops('felt-green', 34, 40, 11, 13, 10, 6); zig('marker-yellow', 130, 44, 86, 18, 13, { pace: 420 })
  spiral('gel-black', 60, 118, 24, 8); loops('ball-red', 120, 86, 8, 10, 6, 12); zig('nib-blue', 118, 132, 96, 16, 22, { pace: 420 })
  write('gel-black', 'blue or black', 112, 168, 7, { slope: -0.03 }); draw('ball-blue', [[20, 170], [50, 150], [92, 172]], { pace: 500 })
  loops('glitter', 30, 164, 6, 7, 5, 7); spiral('marker-pink', 196, 92, 15, 3); zig('lead', 24, 82, 66, 12, 24, { pace: 500 })
  return lines
}
