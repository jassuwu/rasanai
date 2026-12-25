// Everything a stranger sends passes through here before it is kept or forwarded.
import { createHash } from 'node:crypto'

export const BAD = Symbol('bad')
// The last two would make an object that throws as soon as somebody uses it as a number.
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf'])

/** A safe copy of parsed JSON with text capped, or BAD. */
export function clean(v: unknown, maxText: number, depth = 0): any {
  if (v === null || typeof v === 'boolean') return v
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') return v.length > maxText ? v.slice(0, maxText).toWellFormed() : v
  if (typeof v !== 'object' || depth >= 8) return BAD
  if (Array.isArray(v)) {
    const out = new Array(v.length)
    for (let i = 0; i < v.length; i++) if ((out[i] = clean(v[i], maxText, depth + 1)) === BAD) return BAD
    return out
  }
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(v)) {
    if (FORBIDDEN.has(k)) continue
    if (k.length > 64) return BAD
    if ((out[k] = clean((v as any)[k], maxText, depth + 1)) === BAD) return BAD
  }
  return out
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isName = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) && !FORBIDDEN.has(v)
export const isKey = (v: unknown, max = 128): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v)
export const isSecret = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32,64}$/.test(v)
export const int = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback

/** The public id of a browser. Only the holder of the secret can produce it, so nobody writes as someone else. */
export const publicId = (secret: string): string => createHash('sha256').update(secret).digest('hex').slice(0, 16)

/** Who to count together. An IPv6 household has a whole /64 to itself, so its first four groups are the address. */
export function household(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}

/** So much at once, and then so much a second. */
export class Bucket {
  private tokens: number
  private at = performance.now()
  constructor(private rate: number, private burst: number) { this.tokens = burst }
  take(n = 1): boolean {
    const now = performance.now()
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.at) / 1000) * this.rate)
    this.at = now
    if (this.tokens < n) return false
    this.tokens -= n
    return true
  }
  /** For what is only known afterwards. Below zero, take(0) says no until it has filled up again. */
  spend(n: number): void {
    this.take(0)
    this.tokens -= n
  }
  static daily(n: number): Bucket { return new Bucket(n / 86400, n) }
  get idle(): boolean { return performance.now() - this.at > (this.burst / this.rate) * 1000 }
}
