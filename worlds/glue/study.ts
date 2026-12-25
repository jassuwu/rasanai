// Only for the tools: the world can be run ahead without drawing, or held still. Players never load this.
import type { Stage } from '@core/stage'

type Tick = (dt: number, t: number) => void
export function study(st: Stage) {
  const steps: { f: Tick; order: number }[] = []
  let still = false, extra = 0
  const s = {
    blind: false,
    st: new Proxy(st, { get: (o, k) => (k === 'tick' ? tick : (o as any)[k]) }) as Stage,
    ahead(seconds: number) { s.blind = true; for (let i = Math.round(seconds * 60); i > 0; i--) { extra += 1 / 60; for (const q of steps) q.f(1 / 60, st.time + extra) } s.blind = false; if (still) s.drawn?.() },
    freeze(on: boolean) { still = on },
    drawn: null as null | (() => void),
  }
  function tick(f: Tick, order = 0) { steps.push({ f, order }); steps.sort((a, b) => a.order - b.order); return st.tick((dt, t) => { if (!still) f(dt, t + extra) }, order) }
  st.tick((dt, t) => { if (still) extra -= dt; st.uTime.value = t + extra }, -100)
  return s
}
