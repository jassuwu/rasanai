import { clamp, damp } from '@core/feel'
import type { You } from './you.ts'

/**
 * A phone lying on your chest is your chest. Slow is breathing and costs nothing; a jerk is a jerk. Leaning it looks
 * around a little. Resolves false when there is no sensor or it was refused.
 */
export function phone(you: You) {
  let energy = 0, heard = 0, gx = 0, gy = 0, gz = 0, sx = 0, sy = 0, sz = 0, seen = false, deaf = 0, spin = 0
  const motion = (e: DeviceMotionEvent) => {
    const g = e.accelerationIncludingGravity
    if (!g || g.x === null) return
    if (!seen) { seen = true; gx = sx = g.x!; gy = sy = g.y!; gz = sz = g.z! }
    // gravity is whatever stays; what is left over is you
    gx += (g.x! - gx) * 0.08; gy += (g.y! - gy) * 0.08; gz += (g.z! - gz) * 0.08
    sx += (g.x! - sx) * 0.0015; sy += (g.y! - sy) * 0.0015; sz += (g.z! - sz) * 0.0015
    const r = e.rotationRate
    spin = r ? Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0) : 0
    if (deaf <= 0) energy = Math.max(energy, Math.hypot(g.x! - gx, g.y! - gy, g.z! - gz))
    heard++
  }
  return {
    /** Must be called inside the tap itself: that is the only moment a phone lets anyone ask. */
    async ask(): Promise<boolean> {
      const D = (window as any).DeviceMotionEvent
      if (!D) return false
      try { if (typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') return false } catch { return false }
      window.addEventListener('devicemotion', motion)
      await new Promise((r) => setTimeout(r, 900))
      you.phone.on = heard > 0
      return heard > 0
    },
    /** The buzz of a head landing must not count as you moving. */
    buzz(ms: number | number[]) { if (!you.phone.on) return; deaf = 0.5; try { navigator.vibrate?.(ms) } catch {} },
    step(dt: number) {
      if (!you.phone.on) return
      deaf -= dt
      const jerk = Math.max(0, energy - 0.35) * 0.2 + Math.max(0, spin - 14) * 0.0045
      you.phone.rough = damp(you.phone.rough, deaf > 0 ? 0 : clamp(jerk), 22, dt)
      energy = damp(energy, 0, 14, dt)
      const flat = innerWidth > innerHeight
      you.phone.x = damp(you.phone.x, clamp(((flat ? gy - sy : gx - sx)) * -0.09, -0.4, 0.4), 2, dt)
      you.phone.y = damp(you.phone.y, clamp((gz - sz) * -0.07, -0.35, 0.35), 2, dt)
    },
  }
}

/** Keeps the screen from going dark while nothing is, on purpose, happening. */
export function stayAwake() {
  const hold = async () => { try { await (navigator as any).wakeLock?.request('screen') } catch {} }
  void hold()
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void hold() })
}
