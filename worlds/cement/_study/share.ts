import type { Shot } from '../../../tools/shot'
/** Frame cost next to _core in the same minute and the same tab: --gpu --size 1512x982 --dpr 2 --query hour=12.6 */
const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]
export default async (s: Shot) => {
  const all: Record<string, number[]> = {}, p = s.page
  const gpu = async (n: string) => (all[n] ??= []).push(await p.evaluate(() => (window as any).__stage.gpu(16)))
  const slab = (v: boolean) => p.evaluate((v) => { (window as any).__test.wet.visible = v }, v)
  const core = async () => { await p.goto(`${s.base}/worlds/_core/?gpu=1&lock=1&q=1`); await p.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 60e3 }); for (let i = 0; i < 6; i++) await gpu('_core') }
  await s.begin(); await s.wait(5); await s.move(0.55, 0.6, 0.3); await s.wait(3)
  for (let i = 0; i < 6; i++) { await gpu('cement, bent over the slab'); await slab(false); await gpu('the same without the wet slab'); await slab(true) }
  await s.wait(8); for (let i = 0; i < 4; i++) await gpu('cement, sitting back')
  await core()
  for (const k in all) s.log(k, 'middle', mid(all[k]).toFixed(1), 'least', Math.min(...all[k]).toFixed(1), 'ms')
}
