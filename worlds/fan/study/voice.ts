// Offline ear: runs the worklet's own engine over a synthetic vowel, a talking pattern and a howling room.
//   bun worlds/fan/study/voice.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Engine, Singer, Svf } from '../dsp.ts'

const out = join(import.meta.dirname, '../../../.shots/fan/audio')
mkdirSync(out, { recursive: true })
const fs = 48000
export function wav(name: string, l: Float32Array, r = l) {
  const b = Buffer.alloc(44 + l.length * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + l.length * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(fs, 24); b.writeUInt32LE(fs * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(l.length * 4, 40)
  for (let i = 0; i < l.length; i++) { b.writeInt16LE(Math.max(-1, Math.min(1, l[i])) * 32767, 44 + i * 4); b.writeInt16LE(Math.max(-1, Math.min(1, r[i])) * 32767, 46 + i * 4) }
  writeFileSync(join(out, name + '.wav'), b)
}
const rms = (x: Float32Array, a: number, b: number) => { let s = 0; for (let i = Math.floor(a * fs); i < b * fs; i++) s += x[i] * x[i]; return 20 * Math.log10(Math.sqrt(s / ((b - a) * fs)) + 1e-9) }

type Ev = { t: number; f: (e: Engine) => void }
function render(seconds: number, input: ((i: number, back: Float32Array) => number) | null, events: Ev[]) {
  const e = new Engine(fs), N = Math.floor((seconds * fs) / 128) * 128
  const ch = Array.from({ length: 6 }, () => new Float32Array(N))
  const mic = new Float32Array(128), outs = ch.map((c) => c.subarray(0, 128))
  const back = new Float32Array(N), reports: any[] = []
  let q = [...events].sort((a, b) => a.t - b.t)
  for (let i = 0; i < N; i += 128) {
    while (q.length && q[0].t <= i / fs) q.shift()!.f(e)
    if (input) for (let j = 0; j < 128; j++) mic[j] = input(i + j, back)
    for (let c = 0; c < 6; c++) outs[c] = ch[c].subarray(i, i + 128)
    reports.push({ ...e.process(input ? mic : null, outs, 128, i / fs) })
    for (let j = 0; j < 128; j++) back[i + j] = ch[0][i + j] + ch[2][i + j]
  }
  return { ch, reports, e }
}
const sum = (a: Float32Array, b: Float32Array) => a.map((x, i) => x + b[i])

// A person: the singer class as a stand-in larynx, close to a real mic level, with room noise.
const talk = new Singer(fs)
const person = (say: (t: number) => { on: boolean; h: number; v: number }, level = 0.12) => (i: number) => {
  const t = i / fs, s = say(t)
  talk.on = s.on; talk.height = s.h; talk.vowel = s.v
  if (i % 128 === 0) talk.shape()
  return talk.run() * level + (Math.random() - 0.5) * 0.0012
}

const which = process.argv[2]
const run = (n: string, f: () => void) => { if (!which || which === n) f() }

run('aaa', () => {
  const aa = person((t) => ({ on: (t > 4 && t < 6) || (t > 6.5 && t < 8.5) || (t > 9 && t < 11), h: 0.35, v: 0 }))
  const { ch, reports } = render(12, aa, [
    { t: 0.2, f: (e) => { e.press(2); e.mouth = { x: 0.03, y: 0.04, z: 0.9 } } },
    { t: 6.1, f: (e) => { e.mouth = { x: 0.03, y: 0.05, z: 0.12 } } },
    { t: 8.6, f: (e) => { e.press(3) } },
  ])
  wav('aaa-voice', ch[2], ch[3]); wav('aaa-air', ch[0], ch[1]); wav('aaa-all', sum(ch[0], ch[2]), sum(ch[1], ch[3]))
  console.log('voice far', rms(ch[2], 5, 6).toFixed(1), 'near', rms(ch[2], 7.5, 8.4).toFixed(1), 'fast', rms(ch[2], 10, 11).toFixed(1), '| air far', rms(ch[0], 5, 6).toFixed(1), 'near', rms(ch[0], 7.5, 8.4).toFixed(1), 'fast near', rms(ch[0], 10, 11).toFixed(1))
  const p = reports.filter((r) => r.at > 7 && r.at < 8.3)
  console.log('pitch heard', p[p.length >> 1].strobe.toFixed(1), 'solid', p[p.length >> 1].solid.toFixed(2), 'speed', p[p.length >> 1].speed.toFixed(2))
  modulation('near', ch[2], 7.2, 8.4, reports)
  modulation('far', ch[2], 5, 5.9, reports)
})

/** How deep the envelope is cut, read against the engine's own blade angle so that a rotor still gathering speed is measured fairly. */
function modulation(name: string, x: Float32Array, a: number, b: number, reports: any[]) {
  const env: number[] = [], turn: number[] = []; let y = 0
  for (let i = Math.floor(a * fs); i < b * fs; i++) {
    y += (Math.abs(x[i]) - y) * 0.018
    if (i % 48 === 0) { const k = i / 128 - 1, j = Math.floor(k), f = k - j; env.push(y); turn.push(reports[j].turn + (reports[j + 1].turn - reports[j].turn) * f) }
  }
  const mean = env.reduce((s, v) => s + v, 0) / env.length
  const line = (n: number) => { let c = 0, s = 0; env.forEach((v, i) => { c += (v - mean) * Math.cos(turn[i] * n * 6.28318); s += (v - mean) * Math.sin(turn[i] * n * 6.28318) }); return (2 * Math.hypot(c, s)) / env.length / mean }
  const sorted = [...env].sort((p, q) => p - q), hz = ((turn[turn.length - 1] - turn[0]) / (b - a)) * 3
  console.log(name, `blade rate ${hz.toFixed(1)} Hz: x1 ${line(3).toFixed(2)} x2 ${line(6).toFixed(2)} x3 ${line(9).toFixed(2)}, once a turn ${line(1).toFixed(2)}, twice ${line(2).toFixed(2)}; quiet/loud ${(20 * Math.log10(sorted[Math.floor(env.length * 0.05)] / sorted[Math.floor(env.length * 0.95)])).toFixed(1)} dB`)
}

run('sing', () => {
  const { ch } = render(14, null, [
    { t: 0.1, f: (e) => { e.press(1); e.mouth = { x: 0.03, y: 0.05, z: 0.14 } } },
    { t: 3, f: (e) => { e.singer.on = true; e.singer.height = 0.3; e.singer.vowel = 0 } },
    { t: 4.5, f: (e) => { e.singer.vowel = 1 } }, { t: 6, f: (e) => { e.singer.height = 0.8; e.singer.vowel = 0.2 } },
    { t: 7.5, f: (e) => { e.singer.on = false } }, { t: 8, f: (e) => { e.mouth = { x: 0, y: 0, z: 0.9 } } },
  ])
  wav('sing-voice', ch[2], ch[3]); wav('sing-all', sum(ch[0], ch[2]), sum(ch[1], ch[3]))
  const dry = new Singer(fs), d = new Float32Array(fs * 3)
  dry.on = true; dry.height = 0.3
  for (let i = 0; i < d.length; i++) { if (i % 128 === 0) { dry.vowel = i > d.length / 2 ? 1 : 0; dry.shape() } d[i] = dry.run() }
  wav('sing-dry', d)
  console.log('sing', rms(ch[2], 5, 7).toFixed(1), 'dry', rms(d, 0.5, 1.4).toFixed(1), rms(d, 1.8, 2.9).toFixed(1), 'echo', rms(ch[2], 12, 13).toFixed(1))
})

run('howl', () => {
  // Loudspeakers half a metre away with a 1.35 loop gain around 1.2 kHz, and a person talking over it.
  const room = new Svf(fs, 1200, 6)
  const aa = person((t) => ({ on: t > 5 && t < 6, h: 0.3, v: 0 }))
  const loop = (gain: number) => (i: number, back: Float32Array) => {
    const x = i > 900 ? back[i - 900] : 0
    return aa(i) + (room.run(x).band / 6) * gain
  }
  const r = render(9, loop(8), [{ t: 0.1, f: (e) => { e.press(2); e.mouth = { x: 0.03, y: 0.05, z: 0.14 } } }])
  wav('howl', r.ch[2])
  console.log('howl caught', r.e.howl.caught, 'cap', r.e.howl.cap.toFixed(2), 'end level', rms(r.ch[2], 7.5, 8.8).toFixed(1), 'worst', Math.max(...Array.from({ length: 80 }, (_, i) => rms(r.ch[2], i / 10, i / 10 + 0.1))).toFixed(1))
  // Whistling at it must not count.
  const w = render(9, (i) => (i > 4 * fs && i < 7 * fs ? Math.sin((i / fs) * 6.28318 * 1300) * 0.1 : 0) + (Math.random() - 0.5) * 0.001, [{ t: 0.1, f: (e) => e.press(2) }])
  console.log('whistle caught', w.e.howl.caught, 'level', rms(w.ch[2], 6, 6.9).toFixed(1))
})

run('down', () => {
  const { ch } = render(26, null, [{ t: 0.3, f: (e) => { e.press(3); e.mouth = { x: 0, y: 0, z: 0.9 } } }, { t: 7, f: (e) => e.press(0) }])
  wav('down', ch[0], ch[1])
  console.log('steady', rms(ch[0], 5, 7).toFixed(1), 'down 5 s', rms(ch[0], 12, 12.5).toFixed(1), 'down 12 s', rms(ch[0], 19, 19.5).toFixed(1))
})

run('turn', () => {
  // The whole arc: lean in, two words, lean away, wait.
  const words = person((t) => ({ on: (t > 3 && t < 3.5) || (t > 3.62 && t < 4.4) || (t > 4.6 && t < 5.4), h: t < 3.6 ? 0.42 : t < 4.5 ? 0.3 : 0.5, v: t < 3.6 ? 0.9 : t < 4.5 ? 0 : 0.6 }))
  const { ch, reports } = render(15, words, [
    { t: 0.1, f: (e) => { e.press(2); e.mouth = { x: 0.03, y: 0.05, z: 0.18 } } },
    { t: 5.6, f: (e) => { e.mouth = { x: 0.1, y: 0.06, z: 1.15 } } },
  ])
  wav('turn-all', sum(ch[0], ch[2]), sum(ch[1], ch[3])); wav('turn-voice', ch[2], ch[3])
  const on = reports.filter((r) => r.echo > 0)
  console.log('echo from', on[0]?.at.toFixed(2), 'to', on.at(-1)?.at.toFixed(2), 'fan at', on[on.length >> 1]?.speed.toFixed(2), 'mains', on[on.length >> 1]?.mains.toFixed(2), 'level', on.length ? rms(ch[2], on[0].at, on.at(-1).at).toFixed(1) : '-', 'air then', on.length ? rms(ch[0], on[0].at, on.at(-1).at).toFixed(1) : '-', 'spoken', rms(ch[2], 3.1, 5.3).toFixed(1), 'air near', rms(ch[0], 3.1, 5.3).toFixed(1))
})
