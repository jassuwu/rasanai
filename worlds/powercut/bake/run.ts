import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts powercut worlds/powercut/bake/run.ts --query "bake=256" */
export default async (s: Shot) => {
  const t = Date.now()
  const b64 = await s.eval<string>('window.__bake()')
  const file = Buffer.from(b64, 'base64')
  writeFileSync(join(import.meta.dirname, '../../../public/worlds/powercut/light.bin'), file)
  s.log(`baked in ${((Date.now() - t) / 1000).toFixed(1)}s, ${(file.length / 1e6).toFixed(2)} MB`)
}
