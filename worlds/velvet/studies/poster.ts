import type { Shot } from '../../../tools/shot'
import { LEAF, LIES } from '../leaf'
import { act, type Beat } from '../shot'
import { beats } from './cat'
import { evening } from './evening'

const [S, T, K] = LIES, LAST = +(process.env.VEIN ?? LEAF.length - 2)
/** The still for the front page: the lamp has just come on, the shadow of the hand that did it has just slid off the leaf, and your own finger is on the last vein. AT= seconds from the door, VEIN= another one. */
export default async (s: Shot) => {
  const at = (process.env.AT ?? '7.48').split(',').map(Number), end = Math.max(...at)
  const early = await evening(s, [LAST], end - 2)
  const vein = await beats(s, [{ ...LEAF[LAST], seconds: 1.75 }], S, T, 0.14, K)
  const all = [[0, 0.8, 0.9], ...vein.beats] as Beat[]
  await act(s, all.map((b) => [b[0] + (b[0] ? early : 0), ...b.slice(1)] as Beat), 2 + early + 0.05, async (i) => { for (const a of at) if (Math.round((2 + early - (end - a)) * 60) === i) await s.snap(`poster ${a}`) })
}
