// Disk cache for build stages: a stage reruns only when its declared inputs change.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deserialize, serialize } from 'bun:jsc'
const DIR = process.env.HAND_CACHE ?? '/private/tmp/hand-cache'
const T0 = performance.now()
export async function stage<T>(name: string, deps: unknown, make: () => T | Promise<T>): Promise<T> {
  const h = Bun.hash(JSON.stringify(deps)).toString(36), f = `${DIR}/${name}-${h}.bin`, t = performance.now()
  let r: T, hit = existsSync(f)
  if (hit) r = deserialize(readFileSync(f)) as T
  else { r = await make(); mkdirSync(DIR, { recursive: true }); writeFileSync(f, new Uint8Array(serialize(r))) }
  console.log(`${((performance.now() - T0) / 1000).toFixed(1)}s ${name} ${hit ? 'cached' : `built in ${((performance.now() - t) / 1000).toFixed(1)}s`}`)
  return r
}
