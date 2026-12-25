import type { Shot } from '../../../tools/shot'
type P = [number, number]
/** One line, from the notch round and back to it, evenly spaced. */
export function heart(x: number, y: number, k: number, n = 200): P[] {
  const fine = Array.from({ length: 1601 }, (_, i) => { const t = (i / 1600) * Math.PI * 2; return [x - 16 * Math.sin(t) ** 3 * k, y - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * k * 1.12] as P })
  const far = [0]
  for (let i = 1; i < fine.length; i++) far.push(far[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]))
  const out: P[] = []
  for (let i = 0, j = 0; i <= n; i++) { while (j < 1600 && far[j] < (far[1600] * i) / n) j++; out.push(fine[j]) }
  return out
}
/** Leads the hand along a line of slab positions, a place for every frame. Begins after 0.6 s, then rests at `rest`. */
export const lead = (s: Shot, line: P[], seconds: number, rest: P) => s.page.evaluate(([l, len, last]) => {
  const t = (window as any).__test, from = (window as any).__stage.time as number, v = t.hand.tip.clone()
  let down = 0
  const send = (type: string, x: number, y: number, buttons: number) => {
    v.set(x / 1000 - 0.7, 0, y / 1000 - 0.7).project(t.st.camera)
    t.st.canvas.dispatchEvent(new PointerEvent(type, { clientX: ((v.x + 1) / 2) * innerWidth, clientY: ((1 - v.y) / 2) * innerHeight, bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons, isPrimary: true }))
  }
  t.st.tick((_dt: number, now: number) => {
    const k = now - from - 0.85, u = Math.min(1, Math.max(0, k / len)), e = u * u * (3 - 2 * u) * 0.35 + u * 0.65, at = e * (l.length - 1), i = Math.min(l.length - 2, Math.floor(at)), f = at - i
    const x = l[i][0] + (l[i + 1][0] - l[i][0]) * f, y = l[i][1] + (l[i + 1][1] - l[i][1]) * f
    if (k < 0) { const w = Math.min(1, Math.max(0, (k + 0.85) / 0.5)), q = w * w * (3 - 2 * w); send('pointermove', last[0] + (x - last[0]) * q, last[1] + (y - last[1]) * q, down); if (k > -0.25 && !down) { down = 1; send('pointerdown', x, y, 1) } }
    else if (k < len + 0.08) send('pointermove', x, y, 1)
    else if (down === 1) { down = 2; send('pointerup', x, y, 0) }
    else if (k > len + 0.2) { const w = Math.min(1, (k - len - 0.2) / 0.5), q = w * w * (3 - 2 * w); send('pointermove', x + (last[0] - x) * q, y + (last[1] - y) * q, 0) }
  }, -50)
}, [line, seconds, rest] as const)
