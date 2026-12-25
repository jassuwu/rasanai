// The hand model and the code that runs it, squeezed for the wire: bun worlds/train/tools/pack.ts <hand_landmarker.task>
// The model is at https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const root = resolve(import.meta.dirname, '../../..')
const out = resolve(root, 'public/worlds/train/hands')
const wasm = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal')
mkdirSync(out, { recursive: true })
// Not called .gz: some servers unpack those by themselves and some do not.
for (const [from, to] of [[wasm + '.js', 'loader.bin'], [wasm + '.wasm', 'code.bin'], [process.argv[2], 'model.bin']]) {
  const raw = readFileSync(from), small = gzipSync(raw, { level: 9 })
  writeFileSync(resolve(out, to), small)
  console.log(to, raw.length, '->', small.length)
}
