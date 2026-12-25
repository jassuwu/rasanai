// Offline ear: things on the table, and the wires that join a long note. bun worlds/fan/study/room.ts
import { writeFileSync } from 'node:fs'
import { Engine } from '../dsp.ts'
const fs = 48000
const db = (x: number) => (20 * Math.log10(x + 1e-9)).toFixed(1)
function render(sec: number, ev: [number, (e: Engine) => void][]) {
  const e = new Engine(fs), N = Math.floor((sec * fs) / 128) * 128, ch = Array.from({ length: 6 }, () => new Float32Array(N)), q = [...ev]
  for (let i = 0; i < N; i += 128) { while (q.length && q[0][0] <= i / fs) q.shift()![1](e); e.process(null, ch.map((c) => c.subarray(i, i + 128)), 128, i / fs) }
  return { rms: (c: number, a: number, b: number) => { let s = 0; for (let i = Math.floor(a * fs); i < b * fs; i++) s += ch[c][i] ** 2; return db(Math.sqrt(s / ((b - a) * fs))) }, peak: (c: number, a: number, b: number) => { let s = 0; for (let i = Math.floor(a * fs); i < b * fs; i++) s = Math.max(s, Math.abs(ch[c][i])); return db(s) }, ch }
}
const near = (e: Engine) => { e.press(2); e.mouth = { x: 0.03, y: 0.05, z: 0.18 } }
for (const held of [0, 1]) { const r = render(9, [[0, near], [2.5, (e) => { e.singer.on = true; e.singer.height = 0.42 }], [4.5, (e) => { e.held = held }], [7, (e) => { e.singer.on = false }], [7.6, (e) => { e.held = 0 }]]); console.log('held', held, 'voice before', r.rms(2, 3.5, 4.4), 'after', r.rms(2, 5.6, 6.9), 'peak', r.peak(2, 5.6, 6.9), '0.15 s after stopping', r.rms(2, 7.12, 7.3), '0.5 s', r.rms(2, 7.45, 7.6)); if (held) writeFileSync('/tmp/held.f32', Buffer.from(r.ch[2].buffer)) }
for (const what of ['clock', 'glass', 'cloth', 'paper']) for (const key of [0, 2]) { const r = render(5, [[0, (e) => e.press(key)], [3, (e) => e.air.poke(what)]]); console.log(what, 'key', key, 'before', r.rms(0, 2, 2.9), 'first 0.1 s', r.rms(0, 3, 3.1), 'peak', r.peak(0, 3, 3.6), '0.5 s later', r.rms(0, 3.5, 3.6)); if (key === 0) writeFileSync(`/tmp/poke-${what}.f32`, Buffer.from(r.ch[0].slice(3 * fs, 4.5 * fs).buffer)) }
const r = render(8, [[0, (e) => e.press(3)]]); console.log('speed three, air', r.rms(0, 6, 8))
