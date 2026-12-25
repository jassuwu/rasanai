import type { Voice } from '@core/audio'
import type { World } from '../worlds.ts'

/**
 * A street at night, heard from an open window. Nothing sounds until the first press, because browsers will not let it.
 * Pointing at a window lets a little of its room out: something that goes on in there, something that happens once, or both.
 */
const ROOM: Record<string, { on?: string; once?: string; level?: number }> = {
  glue: { on: 'classroom-murmur', once: 'tape-peel' }, rice: { on: 'shop-roomtone', once: 'rice-hand' }, velvet: { on: 'room-tone-fan', once: 'fabric-rub' },
  static: { on: 'static-buzz', level: 0.6 }, fan: { on: 'table-fan-speed-2' }, shoulder: { on: 'train-night-interior' }, match: { once: 'match-strike' },
  backseat: { on: 'car-motorway', level: 1.4 }, party: { on: 'party-house', level: 1.3 }, powercut: { on: 'talk-through-wall', once: 'power-down' },
  awning: { on: 'rain-tin-roof' }, train: { on: 'night-crickets', once: 'train-pass-horn', level: 0.6 }, penpad: { on: 'shop-roomtone', once: 'pen-scratch' },
  kolam: { on: 'morning-birds-street' }, snow: { on: 'wind-winter-trees', once: 'snow-step', level: 0.7 }, cement: { on: 'wind-trees-soft', once: 'scrape-concrete' },
  lift: { on: 'lift-hum', once: 'lift-ding', level: 1.3 }, sneeze: { on: 'room-tone-fan', once: 'sniff' }, stair: { on: 'fridge-hum', once: 'stair-step' },
  tadka: { on: 'oil-sizzle', level: 1.7 }, chai: { on: 'pot-bubbling', once: 'spoon-steel' }, sunpatch: { on: 'wind-trees-soft', level: 0.7 },
}

export function sound(slugOf: () => World | null) {
  let audio: (typeof import('@core/audio'))['audio'] | null = null
  let bed: Voice | null = null, rain: Voice | null = null
  let room: { slug: string; level: number; voices: Voice[] } | null = null
  let started = false
  let wet = 0
  let dog = 0
  /** Set while crossing the street, which may well begin with the very click that lets sound start. */
  let crossing = 0

  async function start() {
    if (started) return
    started = true
    try {
      audio = (await import('@core/audio')).audio
      let muted = false
      try { muted = localStorage.getItem('muted') === '1' } catch {}
      audio.mute(muted)
      audio.room({ seconds: 1.1, damp: 0.7, level: 0.35 })
      await audio.start(2.4)
      bed = audio.play('street-balcony', { bus: 'world', gain: 0, room: 0 })
      bed.gain(crossing ? 0.04 : BED, crossing ? 0.8 : 3)
      if (wet) rainfall(wet)
      dog = window.setTimeout(bark, 14e3)
      if (slugOf()) point(slugOf())
    } catch { started = false }
  }
  for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, start, { passive: true })
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.metaKey || e.ctrlKey || !audio) return
    const v = !audio.muted
    audio.mute(v)
    try { localStorage.setItem('muted', v ? '1' : '0') } catch {}
  })

  async function resume() {
    try {
      const { audio: a } = await import('@core/audio')
      if (a.ctx.state === 'suspended') await Promise.race([a.ctx.resume(), new Promise((r) => setTimeout(r, 300))])
      if (a.ctx.state === 'running') start()
    } catch {}
  }

  function bark() {
    if (!document.hidden) audio!.pick('dog-far', { bus: 'world', gain: 0.05 + Math.random() * 0.05, lowpass: 1500, room: 0.7, pan: Math.random() * 1.6 - 0.8 })
    dog = window.setTimeout(bark, Math.random() < 0.55 ? 900 + Math.random() * 1400 : 25e3 + Math.random() * 50e3)
  }

  function rainfall(k: number) {
    wet = k
    if (!audio) return
    if (k > 0.01) rain ??= audio.play('rain-traffic-window', { bus: 'world', gain: 0, room: 0 })
    rain?.gain(0.76 * k, 0.8)
  }

  function point(w: World | null) {
    if (!audio || room?.slug === w?.slug) return
    for (const v of room?.voices ?? []) v.stop(0.7)
    room = null
    if (!w) return
    const { on, once, level = 1 } = ROOM[w.slug]
    const here = { slug: w.slug, level, voices: [] as Voice[] }
    room = here
    // Heard through glass and across a road: dull, small, and a little wet.
    if (on) {
      const v = audio.play(on, { bus: 'world', gain: 0, lowpass: crossing ? 7000 : 1700, room: 0.5 })
      v.gain((crossing ? 0.85 : 0.56) * level, crossing ? 1.2 : 0.3)
      here.voices.push(v)
    }
    // Sweeping across the block should not set off everything in it, so the small event waits for you to stop.
    if (once) setTimeout(async () => {
      if (room !== here) return
      const family = Object.keys((await import('@core/samples.gen')).samples).filter((n) => n === once || n.replace(/-\d+$/, '') === once)
      const name = family[Math.floor(Math.random() * family.length)]
      if (!name) return
      await audio!.load(name).catch(() => {})
      if (room === here) here.voices.push(audio!.play(name, { bus: 'world', gain: 0.28, lowpass: 2200, room: 0.6 }))
    }, crossing ? 0 : 420)
  }
  return {
    /** Everything that takes a moment, so that the click that starts a crossing has nothing to wait for. */
    async warm() {
      try {
        const { audio: a } = await import('@core/audio')
        await a.load('street-balcony')
      } catch {}
    },
    point,
    rain: rainfall,
    /** Crossing the street: the city falls behind, the room opens. */
    go(seconds: number) {
      crossing = 1
      clearTimeout(dog)
      bed?.gain(0.04, seconds); rain?.gain(0, seconds)
      for (const v of room?.voices ?? []) { v.lowpass(9000, seconds); v.gain(0.85 * room!.level, seconds) }
    },
    /** The world has its own sound, and must not start on top of a cut. */
    leave(seconds: number) {
      bed?.gain(0, seconds); rain?.gain(0, seconds)
      for (const v of room?.voices ?? []) v.stop(seconds)
      room = null
    },
    back() {
      crossing = 0
      // Whoever has just come out of a world has pressed something there, and most browsers remember that.
      if (!started) resume()
      bed?.gain(BED, 2); rainfall(wet)
    },
    /** Far off, and only while it rains. */
    thunder() { if (audio && !document.hidden) audio.play('thunder-distant', { bus: 'world', gain: 0.16 + Math.random() * 0.1, lowpass: 900, rate: 0.85 + Math.random() * 0.25, room: 0.4, pan: Math.random() - 0.5, delay: 0.1 }) },
  }
}
const BED = 0.6
