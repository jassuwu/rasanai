import type { Shot } from '../../tools/shot'

/** The hand's part, as seconds, screen fractions and whether it presses. Eased through every point. */
export type Beat = [t: number, x: number, y: number, down?: 1]
export function at(beats: Beat[], t: number) {
  let i = 0
  while (i < beats.length - 2 && t >= beats[i + 1][0]) i++
  const p0 = beats[Math.max(0, i - 1)], p1 = beats[i], p2 = beats[i + 1], p3 = beats[Math.min(beats.length - 1, i + 2)]
  const same = (a: Beat, b: Beat) => a !== b && a[1] === b[1] && a[2] === b[2]
  if (same(p1, p2)) return { x: p1[1], y: p1[2], down: !!p1[3] }
  const span = p2[0] - p1[0], k = Math.max(0, Math.min(1, (t - p1[0]) / span))
  const slope = (a: Beat, b: Beat, n: 1 | 2) => (b[n] - a[n]) / Math.max(1e-3, b[0] - a[0]) * span
  const h = (n: 1 | 2) => {
    const m1 = same(p0, p1) ? 0 : slope(p0, p2, n), m2 = same(p2, p3) ? 0 : slope(p1, p3, n), a = p1[n], b = p2[n]
    return (2 * k ** 3 - 3 * k * k + 1) * a + (k ** 3 - 2 * k * k + k) * m1 + (3 * k * k - 2 * k ** 3) * b + (k ** 3 - k * k) * m2
  }
  return { x: h(1), y: h(2), down: !!p1[3] }
}

/**
 * Plays the hand's part on a clock turned by hand, a sixtieth at a time. Left to itself the scene runs on while the
 * orders are still on their way, and a hand that waits becomes a palm.
 */
let was = false
export async function act(s: Shot, beats: Beat[], seconds = beats[beats.length - 1][0], each?: (frame: number) => Promise<void>) {
  const size = s.page.viewportSize()!
  await s.eval(`(() => { const r = window.__stage.stage.renderer; window.__loop = r.getAnimationLoop(); r.setAnimationLoop(null) })()`)
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const a = at(beats, i / 60)
    await s.page.mouse.move(a.x * size.width, a.y * size.height)
    if (a.down !== was) { was = a.down; await (was ? s.page.mouse.down() : s.page.mouse.up()) }
    await s.eval('new Promise((ok) => requestAnimationFrame((t) => { window.__loop(t); ok() }))')
    await each?.(i)
  }
  await s.eval('window.__stage.stage.renderer.setAnimationLoop(window.__loop)')
}

/** Every state, once: arriving, a finger, a nail, the palm, the sun leaving, the lamp and the same drawing under it. PART=1 stops at the strokes, PART=2 starts there. */
export default async (s: Shot) => {
  const part = process.env.PART
  if (part === '2') { await s.begin(); await s.wait(4) } else { await s.wait(1.6); await s.snap('title'); await s.begin(); await s.wait(1.6); await s.snap('seated'); await s.wait(3) }
  await act(s, [[0, 0.6, 0.45], [0.3, 0.6, 0.42], [0.35, 0.6, 0.42, 1], [0.8, 0.46, 0.34, 1], [1.25, 0.34, 0.5, 1]]); if (part !== '2') await s.snap('finger')
  await act(s, [[0, 0.34, 0.5, 1], [0.4, 0.4, 0.74, 1], [0.85, 0.58, 0.72, 1], [1.2, 0.62, 0.52, 1], [1.25, 0.62, 0.52], [1.5, 0.24, 0.42], [1.55, 0.24, 0.42, 1], [2, 0.22, 0.8, 1], [2.05, 0.22, 0.8], [2.3, 0.29, 0.82], [2.35, 0.29, 0.82, 1], [2.8, 0.3, 0.44, 1], [2.85, 0.3, 0.44], [3.2, 0.82, 0.86]])
  if (part !== '2') { await s.wait(0.3); await s.snap('strokes') }
  if (part === '1') return
  await s.eval('window.__test.p.keys.add("ShiftLeft")')
  await act(s, [[0, 0.82, 0.86], [0.4, 0.52, 0.5], [0.45, 0.52, 0.5, 1], [0.7, 0.47, 0.56, 1], [0.95, 0.42, 0.62, 1]]); await s.snap('nail'); await s.up()
  await s.eval('window.__test.p.keys.delete("ShiftLeft")')
  await act(s, [[0, 0.42, 0.62], [0.4, 0.68, 0.56], [0.45, 0.68, 0.56, 1], [1.5, 0.68, 0.56, 1]]); await s.snap('palm')
  await act(s, [[0, 0.68, 0.56, 1], [0.6, 0.55, 0.62, 1], [1.1, 0.42, 0.74, 1]]); await s.snap('wiped'); await s.up()
  await s.move(0.8, 0.86, 0.3)
  await s.eval('window.__test.at(0.75)'); await s.wait(0.6); await s.snap('late')
  await s.eval('window.__test.at(1.5)'); await s.wait(0.6); await s.snap('dusk')
  await s.eval('window.__test.at(2, true)'); await s.wait(0.9); await s.snap('lamp')
  await s.eval('window.__test.touch.idle = 9'); await s.eval('window.__test.lean(0)'); await s.wait(1.8); await s.snap('back')
}
