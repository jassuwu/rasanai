import type { Shot } from '../../../tools/shot'
import { point } from './kit.ts'
/** Somebody impatient, with a real click on the door: --query hour=12.8 --size 960x600 */
const sum = (s: Shot) => s.page.evaluate(() => { const b = new Uint8Array((window as any).__test.slab().H.buffer); let h = 2166136261; for (let i = 0; i < b.length; i += 3) h = Math.imul(h ^ b[i], 16777619); return h >>> 0 })
const state = (s: Shot, n: string) => s.page.evaluate((n) => { const t = (window as any).__test; return `${n}: at ${t.r.at.toFixed(2)} goal ${t.r.goal.toFixed(2)} kneel ${t.r.kneel.toFixed(2)} busy ${t.hand.busy} kind ${t.hand.kind} phase ${t.hand.touch.phase}` }, n).then((x) => console.log(x))
export default async (s: Shot) => {
  const box = await s.page.locator('.enter').boundingBox()
  const { width, height } = s.page.viewportSize()!
  const at: [number, number] = [(box!.x + box!.width / 2) / width, (box!.y + box!.height / 2) / height]
  await s.move(...at, 0.3); await s.down(); await s.up()
  // Clicking and scribbling before the door has finished opening.
  for (let i = 0; i < 4; i++) { await s.move(0.3 + i * 0.1, 0.6, 0.1); await s.down(); await s.up() }
  await s.wait(1.2); await s.snap('entering'); await s.wait(1.8); await s.snap('in'); await state(s, 'in')
  const blank = await sum(s)
  // Clicks as fast as a finger goes.
  for (let i = 0; i < 6; i++) { await point(s, 400 + i * 90, 640 + (i % 2) * 60, 0.05); await s.down(); await s.up() }
  await s.wait(0.6); console.log('fast clicks marked', (await sum(s)) !== blank); await state(s, 'clicks')
  // A furious scribble off the edge and back, let go outside.
  await point(s, 400, 800, 0.1); await s.down(); for (let i = 0; i < 7; i++) await s.move(i % 2 ? 0.9 : 0.1, 0.45 + i * 0.05, 0.12); await s.move(0.99, 0.02, 0.1); await s.up()
  await s.wait(0.5); await s.snap('scribble'); await state(s, 'scribble')
  // Walks away in the middle of a stroke, and back.
  await point(s, 700, 700, 0.1); await s.down(); await s.wait(0.3); await s.page.keyboard.down('ArrowUp'); await s.wait(1.5); await s.page.keyboard.up('ArrowUp'); await state(s, 'walking with the button down'); await s.up()
  await s.wait(2.5); await s.snap('away'); await state(s, 'away')
  // The bag, the older slabs, the sky.
  await s.move(0.1, 0.4, 0.1); await s.down(); await s.up(); await s.move(0.5, 0.05, 0.1); await s.down(); await s.up(); await s.wait(1); await state(s, 'clicked about')
  await s.page.keyboard.down('ArrowDown'); await s.wait(5); await s.page.keyboard.up('ArrowDown'); await s.wait(2); await s.snap('back'); await state(s, 'back')
  const now = await sum(s); await point(s, 500, 620, 0.3); await s.wait(1); await point(s, 500, 620, 0.2); await s.down(); await s.wait(0.3); await point(s, 760, 600, 0.6); await s.up(); await s.wait(0.3); console.log('still writes', (await sum(s)) !== now)
  await s.snap('after')
}
