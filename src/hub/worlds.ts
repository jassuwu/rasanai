import made from './manifest.gen.json'

export interface World { slug: string; name: string; line: string; light: string; href: string; poster: boolean; loop: boolean; real: boolean }

/**
 * What each window says until its world brings its own meta.json, and the kind of bulb that hangs in it. Most worlds
 * chose some amber, and a wall of one amber is a pattern, so half of each window's colour is its bulb: tube light, candle,
 * street lamp, television.
 */
const FIRST: [slug: string, name: string, line: string, light: string][] = [
  ['glue', 'peeling dried glue off your palm', 'find an edge and pull, slowly', '#f6e0b0'],
  ['rice', 'putting your whole hand in a sack of rice', 'push down. keep going.', '#f7dc8e'],
  ['velvet', 'drawing on a velvet sofa', 'stroke it one way, then the other', '#58a070'],
  ['static', 'the fuzz on an old tv', 'turn it off, then touch the glass', '#86aef8'],
  ['fan', 'talking into the fan', 'lean in and say aaaaaa', '#ffbe52'],
  ['shoulder', 'someone asleep on your shoulder', "don't move", '#e2ecc8'],
  ['match', 'one match in a dark room', 'you have one. look quickly.', '#f0641e'],
  ['backseat', 'the back seat, driving home at night', 'hold to close your eyes', '#e4542c'],
  ['party', 'the bathroom at a party', 'stay as long as you like', '#ee5f84'],
  ['powercut', 'the power going out', 'wait for it', '#e2602a'],
  ['awning', 'waiting out the rain', "it only opens when it's raining where you are", '#ff9450'],
  ['train', 'waving at a train', 'a train is coming. wave.', '#ffc23e'],
  ['penpad', 'trying pens at the stationery shop', 'pick one. scribble.', '#dcf0dc'],
  ['kolam', 'drawing a kolam at dawn', 'pinch the flour and let it fall', '#ee8478'],
  ['snow', 'first footprints', 'walk', '#b4ccf8'],
  ['cement', 'writing in wet cement', 'one slab a day. it stays forever.', '#c6d084'],
  ['lift', 'a lift full of strangers', 'face the front', '#c4e0e6'],
  ['sneeze', "a sneeze that won't come", 'hold to breathe in', '#acd088'],
  ['stair', "the stair that isn't there", 'down. one foot, then the other.', '#6f92f0'],
  ['tadka', 'mustard seeds in hot oil', 'wait for the oil to shimmer', '#ffd67e'],
  ['chai', 'pulling chai', 'lift to pour higher', '#ffc648'],
  ['sunpatch', 'lying in a patch of sun', 'lie down', '#ffe48c'],
]

const half = (a: string, b: string) => '#' + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0')).join('')

const metas = import.meta.glob<{ name?: string; line?: string; light?: string }>('/worlds/*/meta.json', { eager: true, import: 'default' })
const media = made as { version: string; tiles: string[]; worlds: Record<string, { poster?: boolean; loop?: boolean; glow?: string; luma?: number; at?: number; track?: string }> }

export const worlds: World[] = FIRST.map(([slug, name, line, light]) => {
  const meta = metas[`/worlds/${slug}/meta.json`]
  const has = media.worlds[slug]
  return {
    slug,
    name: meta?.name ?? name,
    line: meta?.line ?? line,
    light: /^#[0-9a-f]{6}$/i.test(meta?.light ?? '') ? half(meta!.light!, light) : light,
    href: `/worlds/${slug}/`,
    poster: !!has?.poster,
    loop: !!has?.loop,
    real: !!meta,
  }
})
export const bySlug = new Map(worlds.map((w) => [w.slug, w]))
export const manifest = media

const KEY = 'hub:visited'
export const visited: Set<string> = (() => {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]) } catch { return new Set<string>() }
})()
export function visit(slug: string) {
  visited.add(slug)
  try { localStorage.setItem(KEY, JSON.stringify([...visited])) } catch {}
}
