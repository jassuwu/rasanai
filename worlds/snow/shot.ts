import type { Shot } from '../../tools/shot'

/** Every state once: the room, the door, a walk, a glove in the snow, a ball, the ice, an angel, the first sun. */
export default async (s: Shot) => {
  const put = (x: number, z: number, yaw: number, pitch: number) => s.eval(`__test.wk.gait.put(${x},${z},${yaw}); __test.wk.face(${yaw},${pitch},true)`)
  await s.snap('title')
  await s.begin()
  await s.wait(1.4); await s.snap('door')
  await s.wait(3.8); await s.snap('porch')
  await s.page.keyboard.down('KeyW')
  await s.wait(2); await s.move(0.5, 0.86, 0.3); await s.wait(0.9); await s.snap('boots')
  await s.page.keyboard.up('KeyW'); await s.wait(0.5)

  await s.down(); await s.wait(1.4); await s.up(); await s.snap('kneel')
  await s.drag([0.4, 0.55], [0.6, 0.45], 0.8); await s.snap('drawn')
  await s.move(0.5, 0.6, 0.2); await s.down(); await s.wait(2.2); await s.up(); await s.wait(0.3); await s.snap('ball')
  await s.move(0.5, 0.2, 0.3); await s.down(); await s.wait(0.05); await s.up(); await s.wait(0.5); await s.snap('thrown')
  await s.key('KeyW', 0.2); await s.wait(1.4)

  await s.eval(`{ const h = __test.HOLE; __test.wk.gait.put(h.x - 0.95, h.z + 0.6, -0.95); __test.wk.face(-0.95, -0.9, true) }`)
  await s.move(0.5, 0.86, 0.2); await s.wait(1.6); await s.snap('ice')
  await s.down(); await s.wait(1.4); await s.up(); await s.move(0.52, 0.5, 0.3); await s.down(); await s.wait(2.8); await s.snap('palm'); await s.up()
  await s.key('KeyW', 0.2); await s.wait(1.4)

  await put(-6, 22, 0.8, 0.8); await s.move(0.5, 0.04, 0.2); await s.wait(0.6); await s.down(); await s.wait(0.9); await s.snap('falling'); await s.wait(1.2); await s.up()
  await s.move(0.5, 0.9, 0.7); await s.move(0.5, 0.1, 0.8); await s.move(0.5, 0.9, 0.8); await s.wait(0.5); await s.snap('lying')
  await s.key('KeyW', 0.2); await s.wait(2.6); await s.snap('angel')

  await put(0, 40.4, 0.1, -0.05); await s.page.keyboard.down('KeyW'); await s.page.waitForFunction(() => (window as any).__test.day.shut, null, { timeout: 60e3 }); await s.page.keyboard.up('KeyW')
  await put(-1.5, 33, 2.89, -0.06); await s.wait(10); await s.snap('first sun')
  s.log(await s.eval(`JSON.stringify({ blocks: __test.sn.blocks, marks: __test.f.count, mode: __test.tc.mode })`))
}
