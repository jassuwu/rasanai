import { mkdirSync, writeFileSync } from 'node:fs'
export const quadsToTris = (q: ArrayLike<number>) => { const t: number[] = []; for (let i = 0; i < q.length; i += 4) t.push(q[i], q[i + 1], q[i + 2], q[i], q[i + 2], q[i + 3]); return t }
/** debug mesh for view.html */
export function dump(name: string, pos: ArrayLike<number>, tris: ArrayLike<number>, color?: ArrayLike<number>) {
  const dir = new URL('../../.shots/hand/', import.meta.url).pathname; mkdirSync(dir, { recursive: true })
  const n = pos.length / 3, t = tris.length / 3
  const b = new ArrayBuffer(16 + n * 12 + t * 12 + (color ? n * 12 : 0))
  new Uint32Array(b, 0, 4).set([n, t, color ? 1 : 0, 0]); new Float32Array(b, 16, n * 3).set(pos); new Uint32Array(b, 16 + n * 12, t * 3).set(tris)
  if (color) new Float32Array(b, 16 + n * 12 + t * 12, n * 3).set(color)
  writeFileSync(`${dir}${name}.mesh`, new Uint8Array(b))
}
