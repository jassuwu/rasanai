import { EPOCH_DAY } from './plate.ts'

export { EPOCH_DAY }
const q = new URLSearchParams(location.search)
const hourSet = q.get('hour'), daySet = q.get('day')
/** Practice: the clock is set by hand or the page is being filmed. Nothing written then is kept. */
export const practice = hourSet !== null || daySet !== null || q.get('clock') === 'fixed' || q.has('practice')

export function dayNumber(text: string) { return Math.floor(Date.parse(text + 'T00:00:00Z') / 864e5) }
export function dayName(day: number) { return new Date(day * 864e5).toISOString().slice(0, 10) }
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
export function dayWords(day: number) { const d = new Date(day * 864e5); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` }

/** The slab's own clock: the server's day, in UTC, the same for everybody. */
export function clock(now: () => number) {
  const t0 = now()
  const base = daySet ? dayNumber(daySet) : Math.floor(t0 / 864e5)
  const from = hourSet ? Number(hourSet) * 60 : ((t0 / 864e5) % 1) * 1440
  let skip = 0
  return {
    /** Minutes since the day of the slab began. Passes 1440 at midnight. */
    minute: () => (practice ? from + (now() - t0) / 60e3 : (now() / 864e5 - base) * 1440) + skip,
    day: base,
    /** Tests only. */
    jump(m: number) { skip += m },
  }
}
