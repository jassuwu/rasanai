import type { Shot } from '../../../tools/shot'
/** Which shaders a first visit waits for: how many, how long each, how big. */
export default async (s: Shot) => {
  await s.page.addInitScript(() => {
    const made: any[] = ((window as any).__made = []), code = new Map<any, string>()
    const D = (window as any).GPUDevice.prototype, mod = D.createShaderModule
    const salt = 1 + Math.random()
    D.createShaderModule = function (d: any) {
      let c: string = d.code
      // as `--cold` does it, but with another number after every reload
      if (c.includes('@vertex')) c = c.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.x += fract( varyings.builtinClipSpace.x * ${salt} ) * 1e-12;\n\treturn varyings;`)
      const slot = c.includes('@fragment') && c.match(/output\.(\w+) = /)
      const one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(c) ? '' : '.x'
      if (slot) c = c.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
      const m = mod.call(this, { ...d, code: c }); code.set(m, d.code); return m
    }
    for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync', 'createRenderPipeline', 'createComputePipeline']) {
      const was = D[k]
      D[k] = function (d: any) {
        const t = performance.now(), one = { k: k.replace('create', '').replace('Pipeline', ''), label: d.label, size: (code.get((d.fragment ?? d.compute ?? d.vertex).module) ?? '').length, targets: d.fragment?.targets?.length ?? 0, t, ms: 0 }
        made.push(one)
        const r = was.call(this, d), end = () => { one.ms = performance.now() - t }
        if (r?.then) r.then(end, end); else end()
        return r
      }
    }
  })
  await s.page.reload({ waitUntil: 'commit' })
  await s.page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 100e3 })
  s.log(await s.eval(`(() => { const m = window.__made, b = window.__stage.boot, names = {}; for (const x of m) { const n = x.k + ' ' + (x.label || '?').replace(/_\\d+$/, '').slice(0, 60) + ' t' + x.targets; const e = names[n] ??= { n: 0, ms: 0, kb: 0, last: 0 }; e.n++; e.ms = Math.max(e.ms, Math.round(x.ms)); e.kb = Math.max(e.kb, Math.round(x.size / 1000)); e.last = Math.max(e.last, Math.round(x.t + x.ms)) } return JSON.stringify(b) + ' pipelines ' + m.length + '\\n' + Object.entries(names).sort((a, b) => b[1].last - a[1].last).slice(0, 24).map(([k, v]) => v.last + 'ms end, longest ' + v.ms + ', x' + v.n + ', ' + v.kb + 'k  ' + k).join('\\n') })()`))
}
