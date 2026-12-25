import type { Shot } from '../../../tools/shot'
import { inside, snap, until } from './kit.ts'
/** Your phone straight after your hand was flat on the door: the fingers must hold it. */
export default async (s: Shot) => {
  await inside(s, 17)
  await s.eval(`document.querySelector('.title')?.remove()`)
  s.log('open', await until(s, 't.w.open > 0.97 && t.mine.settled', 60))
  await s.move(0.56, 0.5, 0.2)
  await s.page.keyboard.down('Space'); await s.wait(1.3); await snap(s, 'door'); await s.page.keyboard.up('Space')
  await s.wait(0.25)
  await s.move(0.5, 0.7, 0.3); await s.key('KeyP')
  await s.wait(0.5); await snap(s, 'coming'); await s.wait(0.9); await snap(s, 'phone')
  await s.key('KeyP'); await s.wait(0.8); await snap(s, 'away')
}
