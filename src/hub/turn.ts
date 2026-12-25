import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** One of the five renderer slots of tools/shot.ts, held the same way: until the run ends, and never for more than ten minutes. */
export async function turn(root: string) {
  const locks = join(root, '.shots', '.slots')
  mkdirSync(locks, { recursive: true })
  const busy = (dir: string) => { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); return true } catch { return false } }
  let slot = ''
  const waited = Date.now()
  while (!slot) {
    for (let i = 0; i < 5 && !slot; i++) {
      const dir = join(locks, String(i))
      try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); slot = dir } catch {
        try { if (!busy(dir) && Date.now() - statSync(dir).mtimeMs > 3000) rmSync(dir, { recursive: true, force: true }) } catch {}
      }
    }
    if (!slot) await Bun.sleep(400 + Math.random() * 400)
  }
  process.on('exit', () => rmSync(slot, { recursive: true, force: true }))
  process.on('SIGINT', () => process.exit(130))
  process.on('SIGTERM', () => process.exit(143))
  if (Date.now() - waited > 3000) console.log(`waited ${Math.round((Date.now() - waited) / 1000)}s for a free renderer`)
  setTimeout(() => { console.log('BROKE: ten minutes are up'); process.exit(124) }, 10 * 60e3).unref()
}

/** The trick of tools/shot.ts --cold, for the browser: a harmless number of its own in every shader, so that nothing has compiled it before. */
export function cold(salt: number) {
  const P = (globalThis as any).GPUDevice?.prototype
  if (!P) return
  const make = P.createShaderModule
  P.createShaderModule = function (d: any) {
    let code: string = d.code
    if (code.includes('@vertex')) code = code.replace(/return varyings;(?![\s\S]*return varyings;)/, `varyings.builtinClipSpace.x += fract( varyings.builtinClipSpace.x * ${salt} ) * 1e-12;\n\treturn varyings;`)
    const slot = code.includes('@fragment') && code.match(/output\.(\w+) = /)
    const one = slot && new RegExp(`\\b${slot[1]}\\s*:\\s*f32`).test(code) ? '' : '.x'
    if (slot) code = code.replace(/return output;(?![\s\S]*return output;)/, `output.${slot[1]} = output.${slot[1]} * ( 1.0 + 1e-9 * fract( output.${slot[1]}${one} * ${salt} ) );\n\treturn output;`)
    return make.call(this, { ...d, code })
  }
}
