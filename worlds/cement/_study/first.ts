import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  s.log(await s.eval(() => (window as any).__stage.time))
  await s.snap('title')
  await s.begin()
  await s.wait(1.1); await s.snap('coming')
  await s.wait(2.6); await s.snap('knelt')
  await s.move(0.42, 0.62, 0.5); await s.wait(0.4); await s.snap('hover')
  await s.down(); await s.wait(0.35); await s.snap('bite')
  await s.move(0.62, 0.55, 0.9); await s.snap('drag'); await s.move(0.55, 0.72, 0.8); await s.up(); await s.wait(0.6); await s.snap('lifted')
  await s.eval(() => (window as any).__test.r.go(3)); await s.wait(3.5); await s.snap('walked')
}
