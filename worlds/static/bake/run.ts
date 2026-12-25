import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

/**
 * Turns the hand-built room into files: a few textures, one block of geometry, and the picture of the room the dark glass
 * reflects. `bun tools/shot.ts _core worlds/static/bake/run.ts --real` from the project folder. Only needed after changing bake/.
 */
export default async (s: any) => {
  const out = resolve('public/worlds/static')
  mkdirSync(out, { recursive: true })
  const t0 = Date.now()
  const list = (await s.page.evaluate(async () => { const m = await import('/worlds/static/bake/bake.ts' as any); (window as any).__baked = await m.bake(); return Object.keys((window as any).__baked.pictures) })) as string[]
  s.log('baked in', (Date.now() - t0) / 1000)
  const png = async (name: string) => Buffer.from((await s.page.evaluate((n: string) => (window as any).__baked.png(n), name)) as string, 'base64')
  for (const name of list) {
    if (name.endsWith('-cut')) continue
    let img = sharp(await png(name)).removeAlpha()
    const cut = name.replace('-col', '-cut')
    if (cut !== name && list.includes(cut)) img = sharp(await img.png().toBuffer()).joinChannel(await sharp(await png(cut)).extractChannel(0).toBuffer())
    const kind = name.split('-').pop()
    const info = await img.webp({ quality: kind === 'nor' ? 90 : kind === 'arm' ? 82 : kind === 'view' ? 94 : 86, smartSubsample: true, alphaQuality: 90, effort: 5 }).toFile(join(out, name + '.webp'))
    s.log(name, `${info.width}x${info.height}`, Math.round(info.size / 1024) + ' kB')
  }
  const bin = Buffer.from((await s.page.evaluate(() => (window as any).__baked.geometry())) as string, 'base64')
  writeFileSync(join(out, 'room.bin'), bin)
  s.log('room.bin', Math.round(bin.length / 1024) + ' kB', JSON.stringify(await s.eval('__baked.notes')))
}
