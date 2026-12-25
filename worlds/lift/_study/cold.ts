import type { Shot } from '../../../tools/shot'
/** `--real --size 1280x800`: a first visit with every pipeline timed, in play too. It salts the shaders itself, so do not add --cold. */
export default async (s: Shot) => {
  await s.page.addInitScript((salt: number) => {
    const P = (globalThis as any).GPUDevice.prototype, list: any[] = ((globalThis as any).__pipes = []), size = new Map<any, number>()
    const mod = P.createShaderModule
    P.createShaderModule = function (d: any) {
      let code: string = d.code
      if (code.includes('@vertex')) code = code.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.x += fract( varyings.builtinClipSpace.x * ${salt} ) * 1e-12;\n\treturn varyings;`)
      const slot = code.includes('@fragment') && code.match(/output\.(\w+) = /)
      const one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(code) ? '' : '.x'
      if (slot) code = code.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
      const m = mod.call(this, { ...d, code }); size.set(m, code.length); return m
    }
    const row = (d: any, how: string) => { const x = { how, from: performance.now(), to: 0, label: String(d.label).replace('renderPipeline_', ''), size: size.get(d.fragment?.module) ?? 0, targets: [...(d.fragment?.targets ?? [])].map((t: any) => t?.format).join(), ready: !!(globalThis as any).__stage?.ready }; list.push(x); return x }
    const a = P.createRenderPipeline; P.createRenderPipeline = function (d: any) { const x = row(d, 'STOP'); const p = a.call(this, d); x.to = performance.now(); return p }
    const b = P.createRenderPipelineAsync; P.createRenderPipelineAsync = function (d: any) { const x = row(d, 'side'); const p = b.call(this, d); p.then(() => { x.to = performance.now() }); return p }
    const long: any[] = ((globalThis as any).__long = [])
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 120) long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  }, 1 + Math.random())
  await s.page.reload({ waitUntil: 'commit' })
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  s.log(JSON.stringify(await s.eval('__stage.boot')))
  const say = (name: string, n: number) => s.eval(`(() => { const l = __pipes.slice(window.__from ?? 0); window.__from = __pipes.length; const f = (x) => Math.round(x.from) + '+' + Math.round(x.to - x.from) + ' ' + x.how + ' ' + x.label + ' ' + x.size + ' ' + x.targets.replaceAll('rgba16float', 'h').replaceAll('rgba8unorm', 'b'); const big = [...l].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, ${n}); return ${JSON.stringify(name)} + ': ' + l.length + ' pipelines, ' + l.filter((x) => x.how === 'STOP').length + ' stops, last done ' + Math.round(Math.max(0, ...l.map((x) => x.to))) + '\\n' + big.map(f).join('\\n') + '\\nstops: ' + l.filter((x) => x.how === 'STOP').map((x) => Math.round(x.from) + ' ' + x.label).join(', ') + '\\nlong: ' + JSON.stringify(__long.splice(0)) })()`).then((x) => s.log(x))
  await say('ready', 45)
  await s.page.waitForFunction(() => (window as any).__test.cast.length > 3, null, { timeout: 60e3 }); await say('four strangers', 6)
  await s.begin()
  await s.page.waitForFunction(() => { const t = (window as any).__test; return t.mine.settled && t.mine.at.y > 0.8 && t.w.open < 0.001 }, null, { timeout: 60e3 })
  await say('riding', 12)
}
