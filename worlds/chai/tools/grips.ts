import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Shot } from '../../../tools/shot.ts'

/** bun tools/shot.ts chai worlds/chai/tools/grips.ts: closes both hands round both cups and writes grips.json. */
export default async (s: Shot) => {
  const found = await s.eval(`(async () => {
    const { hand } = await import('/src/core/hand.ts')
    const { fit } = await import('/worlds/chai/tools/fit.ts')
    const { HOLD, SIP } = await import('/worlds/chai/hands.ts')
    const { STEEL } = await import('/worlds/chai/tumbler.ts')
    const { INNER } = await import('/worlds/chai/glass.ts')
    const glass = { bottom: INNER.bottom + 0.003, top: INNER.top + 0.0025, height: 0.072 }
    const out = {}
    for (const side of ['right', 'left']) {
      const h = await hand({ side, skin: 'brown', sleeve: 'none', pose: 'grip' })
      out[side] = { steel: fit(h, STEEL, HOLD, STEEL.height - 0.014), glass: fit(h, glass, SIP) }
      h.dispose()
    }
    return out
  })()`)
  const text = JSON.stringify(found, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1) + '\n'
  writeFileSync(join(import.meta.dirname, '../grips.json'), text)
  s.log(text.length + ' letters written')
}
