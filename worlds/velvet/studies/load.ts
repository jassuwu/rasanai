import type { Shot } from '../../../tools/shot'

const MARKS = `performance.getEntriesByType('mark').filter((e) => e.name.startsWith('velvet:')).map((e) => e.name.slice(7) + ' ' + (e.startTime / 1000).toFixed(2)).join('  ')`

/**
 * Where the wait goes. The Mac remembers shaders it has compiled before, which a first visitor's does not, so the second
 * load changes the arithmetic of every shader by a hair. Then it builds each pipeline again, alone, against the clock.
 */
export default async (s: Shot) => {
  s.log('warm: ' + await s.eval(MARKS))
  await s.page.addInitScript(`(() => {
    const D = GPUDevice.prototype, make = D.createShaderModule, pipe = D.createRenderPipeline, soon = D.createRenderPipelineAsync, raw = new WeakMap()
    window.__salt = (Date.now() % 1e6) * 1e-13
    window.__pipes = []
    const salted = (code, salt) => {
      const hue = /struct OutputStruct \\{[^@]*@location\\( ?0 ?\\)\\s*(\\w+) ?: ?vec/.exec(code), pos = /@builtin\\( position \\) (\\w+) : vec4/.exec(code)
      const vertex = /@vertex/.test(code)
      if (!vertex && hue) code = code.replace(/return output;/g, 'output.' + hue[1] + '.x += ' + salt.toFixed(12) + 'f * output.' + hue[1] + '.x; return output;')
      if (vertex && pos) code = code.replace(/return varyings;/g, 'varyings.' + pos[1] + '.x += ' + salt.toFixed(12) + 'f * varyings.' + pos[1] + '.x; return varyings;')
      return code
    }
    D.createShaderModule = function (d) { const m = make.call(this, { ...d, code: salted(d.code, window.__salt) }); raw.set(m, d.code); return m }
    const keep = (d, how) => { const e = { ...d, how, at: performance.now(), vertex: { ...d.vertex }, fragment: d.fragment && { ...d.fragment, targets: [...d.fragment.targets] }, primitive: { ...d.primitive }, depthStencil: d.depthStencil && { ...d.depthStencil }, multisample: { ...d.multisample } }; window.__pipes.push(e); return e }
    D.createRenderPipeline = function (d) { keep(d, 'now'); return pipe.call(this, d) }
    D.createRenderPipelineAsync = function (d) { const e = keep(d, 'soon'); return soon.call(this, d).then((r) => { e.took = performance.now() - e.at; return r }) }
    window.__alone = async (n) => {
      const g = window.__stage.stage.renderer.backend.device, out = []
      for (const d of window.__pipes) {
        const salt = window.__salt * 3 + 1e-9, one = (x) => x && ({ ...x, module: make.call(g, { code: salted(raw.get(x.module), salt) }) })
        const t = performance.now()
        const { how, at, took, ...bare } = d
        try { await soon.call(g, { ...bare, vertex: one(d.vertex), fragment: one(d.fragment) }) } catch (e) { out.push([0, 'failed ' + d.label + ' ' + String(e).slice(0, 200)]); continue }
        out.push([performance.now() - t, how + ' ' + (at / 1000).toFixed(2) + (took ? '+' + (took / 1000).toFixed(2) : '') + ' ' + (d.label || '').replace('renderPipeline_', '') + ' f' + Math.round((d.fragment ? raw.get(d.fragment.module).length : 0) / 1000) + 'k v' + Math.round(raw.get(d.vertex.module).length / 1000) + 'k to ' + (d.fragment?.targets ?? []).map((x) => x.format).join('+')])
      }
      return out
    }
  })()`)
  await s.page.reload()
  await s.page.waitForFunction('window.__stage?.ready', null, { timeout: 90e3 })
  s.log('cold: ' + await s.eval(MARKS))
  const all = await s.eval<[number, string][]>('window.__alone()')
  s.log(await s.eval(`(() => { const by = {}; for (const d of window.__pipes) { const k = d.how + ' ' + (d.label || '').replace('renderPipeline_', ''); by[k] = (by[k] || 0) + 1 } return Object.entries(by).map((e) => e[0] + ' x' + e[1]).join(', ') })()`))
  s.log(all.length + ' pipelines, ' + (all.reduce((n, e) => n + e[0], 0) / 1000).toFixed(1) + ' s one after another\n  ' + all.sort((a, b) => b[0] - a[0]).slice(0, 60).map((e) => e[0].toFixed(0) + ' ' + e[1]).join('\n  '))
  await s.snap('cold')
}
