/** Run with bun: a whole sky as a picture, to choose a window's view from. `bun worlds/lift/_study/pano.ts shanghai_bund sky.png` */
import sharp from 'sharp'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { HalfFloatType, FloatType } from 'three'
const [, , id, to] = process.argv
const l = new HDRLoader(); l.setDataType(FloatType); void HalfFloatType
const t: any = l.parse(await Bun.file(new URL(`../../../public/lib/hdri/${id}.hdr`, import.meta.url).pathname).arrayBuffer())
const px = Buffer.alloc(t.width * t.height * 3)
for (let i = 0; i < t.width * t.height; i++) for (let c = 0; c < 3; c++) { const v = t.data[i * 4 + c]; px[i * 3 + c] = Math.round(255 * (v / (1 + v)) ** (1 / 2.2)) }
await sharp(px, { raw: { width: t.width, height: t.height, channels: 3 } }).png().toFile(to)
