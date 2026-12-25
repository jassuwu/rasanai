const ONES = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty']
const count = (n: number) => (n < 20 ? ONES[n] : n < 60 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n))

/** How long it was, the way you would tell someone afterwards. */
export function howLong(seconds: number) {
  if (seconds < 8) return 'a few seconds'
  if (seconds < 52) return count(Math.max(10, Math.round(seconds / 10) * 10)) + ' seconds'
  if (seconds < 85) return 'a minute'
  if (seconds < 110) return 'a minute and a half'
  if (seconds > 3570) return 'an hour'
  return count(Math.round(seconds / 60)) + ' minutes'
}

const KEY = 'shoulder.longest'
export const longest = {
  get(): number { try { return Number(localStorage.getItem(KEY)) || 0 } catch { return 0 } },
  keep(s: number) { try { if (s > longest.get()) localStorage.setItem(KEY, String(Math.round(s))) } catch {} },
}
