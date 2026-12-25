// Turns the public domain tz database tables into one small module: zone name -> latitude, longitude.
import { readFileSync, writeFileSync } from 'node:fs'
const at: Record<string, [number, number]> = {}
const deg = (s: string) => {
  const sign = s[0] === '-' ? -1 : 1
  const d = s.slice(1)
  const [a, b, c] = d.length === 4 ? [d.slice(0, 2), d.slice(2), '0'] : d.length === 5 ? [d.slice(0, 3), d.slice(3), '0'] : d.length === 6 ? [d.slice(0, 2), d.slice(2, 4), d.slice(4)] : [d.slice(0, 3), d.slice(3, 5), d.slice(5)]
  return Math.round(sign * (Number(a) + Number(b) / 60 + Number(c) / 3600) * 10) / 10
}
for (const line of readFileSync('/usr/share/zoneinfo/zone.tab', 'utf8').split('\n')) {
  if (!line || line[0] === '#') continue
  const [, where, name] = line.split('\t')
  const m = where.match(/^([+-]\d+)([+-]\d+)$/)!
  at[name] = [deg(m[1]), deg(m[2])]
}
for (const line of readFileSync('/usr/share/zoneinfo/tzdata.zi', 'utf8').split('\n')) {
  if (!line.startsWith('L ')) continue
  const [, target, alias] = line.split(' ')
  if (at[target] && !at[alias]) at[alias] = at[target]
}
const body = Object.keys(at).sort().map((k) => `${k} ${at[k][0]} ${at[k][1]}`).join('|')
writeFileSync(new URL('../zones.gen.ts', import.meta.url), `// Written by _make/zones.ts from the public domain tz database. Principal place of each zone: latitude, longitude.\nexport const zones = '${body}'\n`)
console.log(Object.keys(at).length, at['Asia/Calcutta'], at['Europe/London'], body.length)
