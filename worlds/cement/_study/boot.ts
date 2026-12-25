import type { Shot } from '../../../tools/shot'
/** Where a load goes: every shader asked for, when, and how long it took. Every run is a first visit. --size 960x600 */
export default async (s: Shot) => {
  const p = await s.page.context().newPage()
  await s.page.goto('about:blank')
  await p.addInitScript((salt) => {
    const log: any[] = ((window as any).__log = []), P = (globalThis as any).GPUDevice.prototype
    // A number of this page's own in every shader, as --cold does: this Mac has compiled none of them before.
    const make = P.createShaderModule
    P.createShaderModule = function (d: any) {
      let code: string = d.code
      if (code.includes('@vertex')) code = code.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.x += fract( varyings.builtinClipSpace.x * ${salt} ) * 1e-12;\n\treturn varyings;`)
      const slot = code.includes('@fragment') && code.match(/output\.(\w+) = /), one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(code) ? '' : '.x'
      if (slot) code = code.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
      ;((window as any).__code ??= []).push([d.label, code.length])
      return make.call(this, { ...d, code })
    }
    for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const f = P[k]; P[k] = function (d: any) { const at = performance.now(), r = f.call(this, d), e = { k: k[6], n: d.label, at, ms: 0 }; log.push(e); void r.then(() => { e.ms = performance.now() - at }); return r } }
    for (const k of ['createRenderPipeline', 'createComputePipeline']) { const f = P[k]; P[k] = function (d: any) { const at = performance.now(), r = f.call(this, d); log.push({ k: 'SYNC', n: d.label, at, ms: performance.now() - at }); return r } }
  }, 1 + Math.random())
  await p.goto(`${s.base}/worlds/cement/?hour=12.8&clock=fixed`.replace(/([^:])\/\//g, '$1/'))
  await p.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 90e3 })
  const r = await p.evaluate(() => ({ boot: (window as any).__stage.boot, log: (window as any).__log, code: (window as any).__code, programs: (window as any).__stage.stage.renderer.info.memory.programs, tex: Math.round((window as any).__stage.stage.renderer.info.memory.texturesSize / 1e6) }))
  console.log(JSON.stringify(r.boot), 'programs', r.programs, 'textures MB', r.tex, 'pipelines', r.log.length)
  const big = r.code.filter((c: any) => /fragment/.test(c[0] ?? '')).sort((a: any, b: any) => b[1] - a[1])
  console.log('shaders', r.code.length, 'KB', Math.round(r.code.reduce((n: number, c: any) => n + c[1], 0) / 1000), big.slice(0, 45).map((c: any) => `${c[0].replace('fragment_', '')} ${(c[1] / 1000).toFixed(0)}`).join(', '))
  const at = r.log.map((e: any) => e.at), hist: Record<string, number> = {}
  for (const t of at) hist[Math.floor(t / 1000)] = (hist[Math.floor(t / 1000)] ?? 0) + 1
  console.log('asked per second', JSON.stringify(hist), 'last done', Math.round(Math.max(...r.log.map((e: any) => e.at + e.ms))))
  for (const e of r.log.sort((a: any, b: any) => b.ms - a.ms).slice(0, 60)) console.log(e.k, e.n, Math.round(e.at), Math.round(e.ms))
  await p.close()
}
