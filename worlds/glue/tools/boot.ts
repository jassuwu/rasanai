// Where the seconds go between the door and the first picture: every shader pipeline, with the time it took and the
// frame it held up.   bun tools/shot.ts glue worlds/glue/tools/boot.ts [--cold]
import type { Shot } from '../../../tools/shot'

export default async (s: Shot) => {
  await s.page.addInitScript(() => {
    const G = window as any, log: any[] = (G.__pipes = []), now = () => Math.round(performance.now())
    const D = GPUDevice.prototype as any
    for (const k of ['createRenderPipeline', 'createComputePipeline', 'createShaderModule']) {
      const f = D[k]; D[k] = function (d: any) { const t = now(), r = f.call(this, d); log.push({ k, l: d.label ?? '', t, ms: now() - t, f: G.__stage?.frame ?? -1 }); return r }
    }
    for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
      const f = D[k]; D[k] = function (d: any) { const e: any = { k, l: d.label ?? '', t: now(), ms: -1, f: G.__stage?.frame ?? -1 }; log.push(e); const p = f.call(this, d); p.then(() => (e.ms = now() - e.t), () => {}); return p }
    }
    // The same trick as shot.ts --cold, with another number, so this second visit is a first one too.
    const salt = 1.37 + Math.random(), make = D.createShaderModule
    if (G.__cold ?? true) D.createShaderModule = function (d: any) {
      let c: string = d.code
      if (c.includes('@vertex')) c = c.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.y += fract( varyings.builtinClipSpace.y * ${salt} ) * 1e-12;\n\treturn varyings;`)
      const slot = c.includes('@fragment') && c.match(/output\.(\w+) = /)
      const one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(c) ? '' : '.x'
      if (slot) c = c.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
      return make.call(this, { ...d, code: c })
    }
    G.__frames = []; G.__long = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) G.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => raf((t) => { const a = now(); f(t); const b = now(); if (G.__frames.length < 400) G.__frames.push([a, b - a, G.__stage?.frame ?? -1]) })
  })
  await s.page.goto(`${s.base}/worlds/glue/?clock=fixed&q=1`)
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 120e3 })
  const out = await s.page.evaluate(() => { const G = window as any; return { long: G.__long, boot: G.__stage.boot, pipes: G.__pipes, frames: G.__frames } }) as any
  s.log(JSON.stringify(out.boot))
  const by: Record<string, number> = {}
  for (const p of out.pipes) by[p.k] = (by[p.k] ?? 0) + 1
  s.log(JSON.stringify(by))
  const names: string[] = []
  for (const p of out.pipes) if (p.t > out.boot.compiled - 50 && p.k !== 'createShaderModule' && p.f < 2) names.push(`${p.l.replace('renderPipeline_', '')}@${p.t}`)
  s.log('late: ' + names.join('  '))
  s.log('ahead of time: ' + out.pipes.filter((p: any) => p.k === 'createRenderPipelineAsync').map((p: any) => `${p.l.replace('renderPipeline_', '')}:${p.t}+${p.ms}`).join('  '))
  s.log('held the page up: ' + out.pipes.filter((p: any) => (p.k === 'createRenderPipeline' || p.k === 'createComputePipeline') || (p.k === 'createShaderModule' && p.ms > 30)).map((p: any) => `${p.k.replace('create', '')} ${p.l.replace('renderPipeline_', '')}:${p.t}+${p.ms}`).join('  '))
  s.log('shaders: ' + out.pipes.filter((p: any) => p.k === 'createShaderModule' && p.t > out.boot.pictures).map((p: any) => `${p.l}:${p.t}`).join('  '))
  s.log('long: ' + (out.long ?? []).filter((l: any) => l[1] > 120).map((l: any) => l.join('+')).join('  '))
  s.log('frames [start, script ms, frame]: ' + out.frames.filter((f: any) => f[0] > out.boot.compiled - 100).slice(0, 24).map((f: any) => f.join('/')).join('  '))
}
