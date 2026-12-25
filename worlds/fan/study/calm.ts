import type { Shot } from '../../../tools/shot'
/** bun tools/shot.ts fan worlds/fan/study/calm.ts --size 390x844. With reduced motion asked for. How far does the view wander, and do the petals still answer? */
export default async (s: Shot) => {
  await s.page.emulateMedia({ reducedMotion: 'reduce' }); await s.page.reload({ waitUntil: 'commit' }); await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  await s.begin(); await s.wait(2.5); await s.snap('sitting')
  await s.eval(`__test.sings(true); 0`); await s.move(0.5, 0.35, 0.3); await s.down(); await s.wait(1.4)
  const p = () => s.eval<number[]>(`__test.st.camera.position.toArray().concat(__test.petals.mine)`); const a = await p(); await s.snap('near-a'); await s.wait(0.5); const b = await p(); await s.snap('near-b')
  s.log('camera moved', (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 1000).toFixed(2), 'mm in half a second, petals', b[3].toFixed(2)); await s.up(); await s.wait(1.5); await s.snap('back')
}
