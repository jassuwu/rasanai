// bun tools/shot.ts fan worlds/fan/study/shaders.ts --cold --size 640x400
// Opens the world a second time with every pipeline timed, and names the dear ones.
import type { Shot } from '../../../tools/shot'
export default async (s: Shot) => {
  await s.eval(`__stage.stage.renderer.setAnimationLoop(null); 0`)
  const page = await s.page.context().newPage()
  await page.addInitScript(() => {
    const w = window as any
    w.__made = []
    const G = (window as any).GPUDevice.prototype
    const code = new WeakMap<object, string>()
    const mod = G.createShaderModule
    // The first page has already compiled these with the run's own salt, so this page needs another.
    const salt = 1 + Math.random()
    G.createShaderModule = function (d: any) {
      let c: string = d.code
      if (c.includes('@vertex')) c = c.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.y += fract( varyings.builtinClipSpace.y * ${salt} ) * 1e-12;\n\treturn varyings;`)
      const slot = c.includes('@fragment') && c.match(/output\.(\w+) = /), one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(c) ? '' : '.x'
      if (slot) c = c.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} + 0.3 ) );\n\treturn output;`)
      const m = mod.call(this, { ...d, code: c }); code.set(m, d.code); return m
    }
    const count = (x: string, r: RegExp) => (x.match(r) ?? []).length
    // three empties the description as soon as the call returns, so it is read before.
    const read = (d: any, t0: number, sync = '') => {
      const src = code.get(d.fragment?.module) ?? code.get(d.compute?.module) ?? code.get(d.vertex?.module) ?? ''
      return { label: sync + String(d.label ?? '').slice(0, 70), at: Math.round(t0), ms: 0, size: src.length, noise: count(src, /mx_perlin_noise_float_\d\s*\(|mx_fractal[a-z_0-9]*\s*\(/g), tex: count(src, /textureSample/g), lines: src.split('\n').length }
    }
    for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const f = G[k]; G[k] = function (d: any) { const t = performance.now(), r = read(d, t), p = f.call(this, d); p.then(() => { r.ms = Math.round(performance.now() - t); w.__made.push(r) }); return p } }
    for (const k of ['createRenderPipeline', 'createComputePipeline']) { const f = G[k]; G[k] = function (d: any) { const t = performance.now(), r = read(d, t, 'SYNC '), p = f.call(this, d); r.ms = Math.round(performance.now() - t); w.__made.push(r); return p } }
  })
  await page.goto(s.base + '/worlds/fan/?clock=fixed&q=1', { waitUntil: 'commit' })
  await page.waitForFunction(() => (window as any).__stage?.ready, null, { timeout: 110e3 })
  const made = await page.evaluate(() => (window as any).__made) as any[]
  s.log('boot', JSON.stringify(await page.evaluate(() => (window as any).__stage.boot)), made.length, 'pipelines')
  made.sort((a, b) => a.at - b.at)
  for (const m of made) s.log(`${String(m.at).padStart(6)} +${String(m.ms).padStart(5)}  ${String(m.size).padStart(6)} chars ${String(m.noise).padStart(3)} noise ${String(m.tex).padStart(3)} tex  ${m.label}`)
  await page.close()
}
