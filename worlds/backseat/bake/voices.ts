// How loud each parent is, 25 times a second, so that mouths and heads move when they speak. Left is her, right is him.
import { join } from 'node:path'
const dir = join(import.meta.dirname, '../../../public/worlds/backseat')
const out: Record<string, { her: string; him: string }> = {}
for (const name of ['voices', 'voices-home']) {
  const r = Bun.spawnSync(['ffmpeg', '-v', 'error', '-i', join(dir, name + '.m4a'), '-ac', '2', '-ar', '8000', '-f', 'f32le', '-'])
  const a = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.byteLength & ~7)))
  const n = 320
  const lines = [[] as number[], [] as number[]]
  for (let i = 0; i + n * 2 <= a.length; i += n * 2) for (const c of [0, 1]) { let s = 0; for (let k = 0; k < n; k++) s += a[i + k * 2 + c] ** 2; lines[c].push(Math.sqrt(s / n)) }
  const top = Math.max(...lines[0], ...lines[1])
  // Both are in both ears a little; whoever is louder is the one talking.
  const say = [0, 1].map((c) => lines[c].map((v, i) => { const o = lines[1 - c][i]; return v > o * 1.12 ? Math.min(9, Math.round((v / top) ** 0.6 * 11)) : 0 }).join(''))
  out[name] = { her: say[0], him: say[1] }
}
await Bun.write(join(dir, 'voices.json'), JSON.stringify(out))
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.her.length} her ${v.her.replace(/0/g, '').length} him ${v.him.replace(/0/g, '').length}`).join('\n'))
