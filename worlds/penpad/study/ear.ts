import type { Shot } from '../../../tools/shot'
import { loops, penman, zigzag } from '../shot'
/** One of each sound with quiet between them, for `--audio`. The times say where to look in the recording. */
export default async (s: Shot) => {
  await s.begin()
  const me = await penman(s), t0 = await s.eval<number>('performance.now()')
  const mark = async (what: string) => s.log('at', ((await s.eval<number>('performance.now()') - t0) / 1000).toFixed(1), what)
  await me.held('ball-blue'); await s.wait(2)
  await mark('dry ball'); await me.draw(loops(100, 80, 8.5, 4.6), 2.4); await s.wait(0.6)
  for (const id of ['gel-black', 'marker-yellow', 'nib-blue']) { await me.pick(id); await mark(id); await me.draw(zigzag(80, 100, 70, 14, 9), 1.2); await s.wait(0.6) }
  await me.pick('lead'); await mark('pencil line'); await me.draw(loops(100, 130, 7, 4), 1.5); await s.wait(0.6)
  await me.aim(6, 183); await mark('lift'); await s.down(); await s.move(...(await me.at(110, -60)), 0.6); await s.up(); await s.wait(1.2)
  await mark('pencil on its side'); await me.draw(zigzag(62, 58, 96, 46, 40), 1.6); await s.wait(0.8)
  await mark('bell'); await s.eval(`void 0`)
  for (const t of [0.4, 0.2]) { await s.move(...(await s.eval<[number, number]>(`(() => { const v = window.__test.shop.bell.root.position.clone().setY(0.03).project(window.__stage.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`)), t); await s.wait(t) }
  await s.down(); await s.up(); await s.wait(2)
  for (const kind of ['tea', 'tape']) {
    await mark(kind)
    for (const t of [0.3, 0.15]) { await s.move(...(await s.eval<[number, number]>(`(() => { const l = window.__test.shop.loose.find((x) => x.kind === '${kind}'), v = l.root.position.clone(); v.y += l.high * 0.6; v.project(window.__stage.stage.camera); return [(v.x + 1) / 2, (1 - v.y) / 2] })()`)), t); await s.wait(t) }
    await s.down(); await s.up(); await s.wait(0.9)
  }
  await mark('end')
}
