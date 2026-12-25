import type { Shot } from '../../../tools/shot'
/** `--real --size 1280x800`: which pipelines are made, when, and whether the page had to stop for them. */
export default async (s: Shot) => {
  await s.page.addInitScript(() => {
    const P = (globalThis as any).GPUDevice.prototype, list: any[] = ((globalThis as any).__pipes = []), code = new Map<any, string>()
    const mod = P.createShaderModule; P.createShaderModule = function (d: any) { const m = mod.call(this, d); let h = 0; for (let i = 0; i < d.code.length; i++) h = (Math.imul(h, 31) + d.code.charCodeAt(i)) | 0; code.set(m, h + ':' + d.code.length); return m }
    const note = (d: any, how: string) => list.push({ how, t: Math.round(performance.now()), label: String(d.label).replace('renderPipeline_', ''), f: d.fragment ? code.get(d.fragment.module) : '-', v: code.get(d.vertex.module), targets: [...(d.fragment?.targets ?? [])].map((x: any) => x?.format).join(), n: d.multisample?.count ?? 1, ready: !!(globalThis as any).__stage?.ready })
    const a = P.createRenderPipeline; P.createRenderPipeline = function (d: any) { note(d, 'STOP'); return a.call(this, d) }
    const b = P.createRenderPipelineAsync; P.createRenderPipelineAsync = function (d: any) { note(d, 'side'); return b.call(this, d) }
  })
  await s.page.reload({ waitUntil: 'commit' })
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 120e3 })
  const say = (name: string) => s.eval(`(() => { const l = __pipes.slice(window.__from ?? 0); window.__from = __pipes.length; const f = new Set(l.map((x) => x.f)); const stops = l.filter((x) => x.how === 'STOP'); return ${JSON.stringify(name)} + ' at ' + Math.round(performance.now()) + ': ' + l.length + ' pipelines, ' + f.size + ' different, ' + stops.length + ' stops\\n   ' + stops.map((x) => x.label + '>' + x.targets + (x.n > 1 ? 'x' + x.n : '')).join('  ') })()`).then((x) => s.log(x))
  await say('ready'); s.log(JSON.stringify(await s.eval('__stage.boot')))
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 4, null, { timeout: 90e3 }); await say('four strangers')
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 9, null, { timeout: 90e3 }).catch(() => {}); await say('everybody'); 
  await s.begin()
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 }, null, { timeout: 60e3 }); await s.wait(1)
  await say('riding'); s.log('draws', await s.eval('__stage.stage.renderer.info.render.drawCalls'), 'people', await s.eval('__test.all.length'))
  await s.snap('riding')
}
