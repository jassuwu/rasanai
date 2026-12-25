import type { Shot } from '../../../tools/shot'
import { LEAF, LIES } from '../leaf'
import { act, type Beat } from '../shot'
import { beats } from './cat'
import { evening } from './evening'

const [S, T, K] = LIES, FROM = 5.35, LONG = 6.1, LAST = LEAF.length - 2
/** Dusk, the last vein, the lamp, the shadow, and the same leaf in gold. mkloop.sh lets the end melt into the beginning. TEST=1 keeps only a few pictures. */
export default async (s: Shot) => {
  const early = await evening(s, [LAST], FROM), every = process.env.TEST ? 30 : 2
  const vein = await beats(s, [{ ...LEAF[LAST], seconds: 1.15 }], S, T, early + 0.02, K)
  const all = [[0, 0.8, 0.9], ...vein.beats, [vein.end + 0.7, 0.655, 0.9], [vein.end + 1.5, 0.665, 0.91], [vein.end + 9, 0.67, 0.915]] as Beat[]
  const skip = Math.round(early * 60)
  await act(s, all, early + LONG, async (i) => { const k = i - skip; if (k >= 0 && k % every === every - 1) await s.snap('loop-' + String((k - every + 1) / every).padStart(3, '0')) })
}
