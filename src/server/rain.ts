// Weather from Open-Meteo (free, no key). Coordinates are rounded before they leave and are never logged.
import { Bucket } from './clean.ts'

export interface Rain { raining: boolean; mm: number; place: string }

const CITIES: [string, number, number][] = `
bergen, norway 60.4 5.3|reykjavik, iceland 64.1 -21.9|london, england 51.5 -0.1|glasgow, scotland 55.9 -4.3|galway, ireland 53.3 -9.1|brussels, belgium 50.8 4.4
amsterdam, netherlands 52.4 4.9|hamburg, germany 53.6 10.0|paris, france 48.9 2.4|porto, portugal 41.1 -8.6|milan, italy 45.5 9.2|zurich, switzerland 47.4 8.5
ljubljana, slovenia 46.1 14.5|istanbul, turkey 41.0 29.0|moscow, russia 55.8 37.6|tbilisi, georgia 41.7 44.8|lagos, nigeria 6.5 3.4|douala, cameroon 4.1 9.7
kinshasa, congo -4.3 15.3|nairobi, kenya -1.3 36.8|antananarivo, madagascar -18.9 47.5|cape town, south africa -33.9 18.4|freetown, sierra leone 8.5 -13.2|abidjan, ivory coast 5.3 -4.0
mumbai, india 19.1 72.9|chennai, india 13.1 80.3|kochi, india 9.9 76.3|cherrapunji, india 25.3 91.7|bengaluru, india 13.0 77.6|kolkata, india 22.6 88.4
colombo, sri lanka 6.9 79.9|dhaka, bangladesh 23.8 90.4|yangon, myanmar 16.8 96.2|bangkok, thailand 13.8 100.5|kuala lumpur, malaysia 3.1 101.7|singapore 1.3 103.8
jakarta, indonesia -6.2 106.8|manila, philippines 14.6 121.0|hanoi, vietnam 21.0 105.8|hong kong 22.3 114.2|taipei, taiwan 25.0 121.6|tokyo, japan 35.7 139.7
seoul, korea 37.6 127.0|chengdu, china 30.6 104.1|port moresby, papua new guinea -9.4 147.2|suva, fiji -18.1 178.4|auckland, new zealand -36.8 174.8|melbourne, australia -37.8 145.0
sydney, australia -33.9 151.2|hilo, hawaii 19.7 -155.1|juneau, alaska 58.3 -134.4|vancouver, canada 49.3 -123.1|seattle, usa 47.6 -122.3|new york, usa 40.7 -74.0
new orleans, usa 30.0 -90.1|mexico city, mexico 19.4 -99.1|san juan, puerto rico 18.5 -66.1|bogota, colombia 4.7 -74.1|quito, ecuador -0.2 -78.5|manaus, brazil -3.1 -60.0
sao paulo, brazil -23.6 -46.6|valdivia, chile -39.8 -73.2|buenos aires, argentina -34.6 -58.4
`.trim().split(/[|\n]/).map((s) => {
  const m = s.match(/^(.*) (-?[\d.]+) (-?[\d.]+)$/)!
  return [m[1], Number(m[2]), Number(m[3])]
})

const FIVE_MIN = 5 * 60_000
const TEN_MIN = 10 * 60_000

export function weather(fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch) {
  const cache = new Map<string, { until: number; value: Promise<Rain> }>()
  let world: { until: number; value: Promise<Rain[]> } | null = null
  // Stays under Open-Meteo's free daily allowance whatever a stranger asks for.
  const outbound = new Bucket(1 / 45, 120)

  async function ask(lats: number[], lons: number[]): Promise<{ mm: number; raining: boolean }[]> {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats.join()}&longitude=${lons.join()}&current=rain,showers,weather_code`
    const res = await fetcher(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) throw new Error('weather unavailable')
    const body: any = await res.json()
    return (Array.isArray(body) ? body : [body]).map((b) => {
      const c = b?.current
      if (!c) throw new Error('weather unavailable')
      const mm = Math.round(((c.rain ?? 0) + (c.showers ?? 0)) * 10) / 10
      // Drizzle often measures 0.0 mm, so the weather code counts too.
      const code = c.weather_code ?? 0
      return { mm, raining: mm > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 }
    })
  }

  function nearby(lat: number, lon: number): string {
    let best = 'where you are'
    let bestKm = 50
    for (const [name, a, o] of CITIES) {
      const dx = (((lon - o + 540) % 360) - 180) * Math.cos((lat * Math.PI) / 180)
      const km = Math.hypot(lat - a, dx) * 111
      if (km < bestKm) { best = name; bestKm = km }
    }
    return best
  }

  return {
    at(lat: number, lon: number): Promise<Rain> {
      const a = Math.round(lat * 10) / 10
      const o = Math.round(lon * 10) / 10
      const key = `${a},${o}`
      const hit = cache.get(key)
      if (hit && hit.until > Date.now()) return hit.value
      if (!outbound.take()) return Promise.reject(new Error('weather unavailable'))
      const value = ask([a], [o]).then(([r]) => ({ ...r, place: nearby(a, o) }))
      const entry = { until: Date.now() + FIVE_MIN, value }
      value.catch(() => { entry.until = Date.now() + 30_000 })
      cache.delete(key)
      cache.set(key, entry)
      if (cache.size > 2000) cache.delete(cache.keys().next().value!)
      return value
    },
    async somewhere(): Promise<Rain> {
      if (!world || world.until <= Date.now()) {
        const value = ask(CITIES.map((c) => c[1]), CITIES.map((c) => c[2]))
          .then((all) => all.map((r, i) => ({ ...r, place: CITIES[i][0] })).filter((r) => r.raining))
        const entry = { until: Date.now() + TEN_MIN, value }
        value.catch(() => { entry.until = Date.now() + 30_000 })
        world = entry
      }
      const wet = await world.value
      return wet[Math.floor(Math.random() * wet.length)] ?? { raining: false, mm: 0, place: '' }
    },
  }
}
export type Weather = ReturnType<typeof weather>
