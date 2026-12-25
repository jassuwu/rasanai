import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  const show = async (name: string, f: string) => { const r = await s.page.evaluate(f); s.log(name, JSON.stringify(r)); await s.wait(0.25); await s.snap(name) }
  const p: any = await s.page.evaluate('bench.palm()')
  mkdirSync('public/worlds/cement', { recursive: true })
  await sharp(Buffer.from(p.out), { raw: { width: p.W, height: p.H, channels: 1 } }).png().toFile('.shots/cement/palm-raw.png')
  writeFileSync('.shots/cement/palm.bin', Buffer.from(p.out))
  s.log('palm', p.W, p.H, p.lo)
  await show('pen-front', `bench.hand('holdPen', 0, 0.5)`)
  await show('pen-back', `bench.hand('holdPen', 3.1, 0.25)`)
  await show('pen-left', `bench.hand('holdPen', -1.4, 0.2)`)
  await show('point', `bench.hand('point', 0.2, 0.7)`)
  await show('jacaranda', `bench.show('jacaranda_tree', { yaw: 0.4, pitch: 0.05 })`)
  await show('facade', `bench.show('modular_urban_apartments_facade', { yaw: 0, pitch: 0.1, zoom: 0.7 })`)
  await show('gate', `bench.show('large_iron_gate', { yaw: 0.3 })`)
  await show('car', `bench.show('covered_car', { yaw: 0.8 })`)
  await show('trowel', `bench.show('trowel_01', { yaw: 0.8, pitch: 0.6 })`)
  await show('bag', `bench.show('cement_bag', { yaw: 0.8, pitch: 0.6 })`)
  await show('lamp', `bench.show('street_lamp_01', { yaw: 0.8 })`)
  await show('bush', `bench.show('searsia_lucida', { yaw: 0.8 })`)
  await show('shrub', `bench.show('shrub_01', { yaw: 0.2 })`)
}
