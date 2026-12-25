// For rehearsals and films only. Loaded under a fixed clock while developing, never by somebody who plays.
import { Raycaster, Vector3 } from 'three/webgpu'
import { sun } from './clock'

export function hooks(o: any) {
  const v = new Vector3(), { st, day, guide, hands } = o
  ;(window as any).__test = {
    ...o,
    /** draws along today's line by itself, with real pointer events on scene time */
    draw(strand: number, u0: number, u1: number, seconds: number, keep = false) {
      const t0 = st.time, s = o.kolam().strands[strand], len = s.length / 4
      let on = false
      const off = st.tick(() => {
        const u = Math.min(1, (st.time - t0 - 0.35) / seconds), k = (((Math.round((u0 + (u1 - u0) * Math.max(0, u)) * len) % len) + len) % len) * 4
        v.set(s[k], 0, s[k + 1]).project(st.camera)
        const e = { clientX: (v.x / 2 + 0.5) * innerWidth, clientY: (0.5 - v.y / 2) * innerHeight, bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, pressure: 0.5 }
        window.dispatchEvent(new PointerEvent('pointermove', e))
        if (!on && u >= 0) { on = true; st.canvas.dispatchEvent(new PointerEvent('pointerdown', e)) }
        if (u >= 1) { off(); if (!keep) window.dispatchEvent(new PointerEvent('pointerup', e)) }
      }, -200)
    },
    /** the house draws whatever is open, at `pace` points a second */
    finish(pace = 900) { import('./strokes').then(({ houseLine }) => { for (const [n, a, b] of guide.gaps(0.004)) hands.house(houseLine(o.kolam(), n, a - 3, b + 3, 'rest' + a), pace) }) },
    /** what stands between this place on the ground and the sun, so many hours after the wash */
    shade(x: number, z: number, since: number) {
      const to = sun(Date.UTC(2026, 11, 25) + (since + 4.8333 - 5.5) * 3600_000, new Vector3()), r = new Raycaster(new Vector3(x, 0.002, z), to, 0.02, 90)
      const hit = r.intersectObjects([o.house.root, o.street.root], true)[0]
      return { up: Math.asin(to.y) * 57.3, x: to.x, z: to.z, by: hit ? [hit.point.x, hit.point.y, hit.point.z].map((v) => +v.toFixed(1)) : null }
    },
    /** another hour of the same day */
    hour(x: number) { day.since = (x - 4.8333 + 24) % 24; o.ants.crowdNow(day.since) },
  }
}
