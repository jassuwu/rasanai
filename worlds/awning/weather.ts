import { base } from '@core/net'

export interface Sky { raining: boolean; mm: number; place: string }

/** Kept in this variable, for this visit, and nowhere else. */
let asked: Promise<{ lat: number; lon: number } | null> | null = null

/** About where you are, to the nearest ten kilometres, or null if you would rather not say. */
export function whereabouts() {
  return (asked ??= new Promise((done) => {
    if (!('geolocation' in navigator)) return done(null)
    navigator.geolocation.getCurrentPosition(
      (g) => done({ lat: Math.round(g.coords.latitude * 10) / 10, lon: Math.round(g.coords.longitude * 10) / 10 }),
      () => done(null),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600_000 },
    )
  }))
}

/** null means nobody knows, which is not the same as dry. */
async function ask(path: string): Promise<Sky | null> {
  try {
    const r = await fetch(base() + path, { signal: AbortSignal.timeout(9000) })
    if (!r.ok) return null
    const s = await r.json()
    return typeof s?.raining === 'boolean' ? { raining: s.raining, mm: Number(s.mm) || 0, place: String(s.place ?? '').slice(0, 60) } : null
  } catch { return null }
}
export const rainHere = (at: { lat: number; lon: number }) => ask(`/api/rain?lat=${at.lat}&lon=${at.lon}`)
export const rainSomewhere = () => ask('/api/rain/somewhere')

/** Millimetres in a quarter of an hour to how hard it comes down here. Drizzle measures 0.0 and still wets you. */
export const strength = (mm: number) => 0.56 + 0.44 * (1 - Math.exp(-mm / 0.6))

export const amount = (mm: number) => (mm < 0.05 ? 'barely enough to measure' : `${mm.toFixed(1)} mm in the last quarter of an hour`)
/** "kochi, india" reads better as "kochi". */
export const town = (place: string) => place.split(',')[0]
