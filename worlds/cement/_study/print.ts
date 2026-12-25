import { writeFileSync } from 'node:fs'
import type { Shot } from '../../../tools/shot'
import { bake } from './press'
/** Bakes public/worlds/cement/print.bin from the shared hand: bun tools/shot.ts cement/_study worlds/cement/_study/print.ts --size 640x400 */
export default async (s: Shot) => {
  const p: any = await s.page.evaluate('bench.print()')
  writeFileSync('.shots/cement/print-hand.json', JSON.stringify(p))
  s.log('lowest', p.low, 'index tip', p.tip)
  s.log('print bytes', await bake(p, 'public/worlds/cement/print.bin'))
}
