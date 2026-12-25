import { readFileSync } from 'node:fs'
globalThis.fetch = (async (u: string) => new Response(readFileSync('public' + u))) as any
const { loadAsset } = await import('../../../src/core/hand/asset.ts')
const a = await loadAsset('left')
const h = a.header
console.log('v', h.version, 'verts', h.verts, 'tris', h.tris, h.box, h.groups, h.morphs)
for (const j of a.joints) console.log(j.name.padEnd(34), j.kind.padEnd(8), j.p.map((x) => (x * 1000).toFixed(1)).join(' '))
console.log(a.pads)
