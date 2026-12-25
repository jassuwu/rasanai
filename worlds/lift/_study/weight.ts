import type { Shot } from '../../../tools/shot'
/** `--real`: everything a first visit fetches, by kind, at the title, at the click and after a minute and a bit of riding. */
export default async (s: Shot) => {
  const tell = async (when: string) => {
    const list = (await s.eval(`performance.getEntriesByType('resource').map((r) => [new URL(r.name).pathname, r.encodedBodySize, Math.round(r.startTime)])`)) as [string, number, number][]
    const kinds: Record<string, number> = {}
    const seen = new Set<string>()
    let all = 0
    for (const [p, n] of list) {
      if (seen.has(p) || /\.(ts|js|css|mjs)$|node_modules|@/.test(p)) continue
      seen.add(p)
      const k = p.includes('/people/') ? 'people' : p.includes('/models/') ? 'models' : p.includes('/surfaces/') ? 'surfaces' : p.includes('/hdri/') ? 'skies' : p.includes('hand') ? 'hand' : p.includes('sound') || /\.(ogg|mp3|m4a|opus|wav)$/.test(p) ? 'sound' : p.includes('/worlds/lift/') ? 'lift' : 'other'
      kinds[k] = (kinds[k] ?? 0) + n
      all += n
    }
    s.log(when, (all / 1e6).toFixed(1) + ' MB', Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' ' + (n / 1e6).toFixed(2)).join(', '))
    return list
  }
  await tell('ready')
  await s.wait(8); await tell('8 s on the title')
  await s.begin(); await s.wait(45)
  const l = await tell('45 s in')
  for (const [p, n] of [...new Map(l.map((x) => [x[0], x])).values()].filter((x) => !/\.(ts|js|css|mjs)$|node_modules|@/.test(x[0])).sort((a, b) => b[1] - a[1]).slice(0, 60)) s.log((n / 1e6).toFixed(2), p)
}
