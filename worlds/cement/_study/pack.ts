/** Makes the street's borrowed models light enough: fewer, larger leaves; one shrub of seven; the flats as a few meshes. */
import { Document, NodeIO, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dequantize, flatten, joinPrimitives, meshopt, mergeDocuments, prune, simplify, textureCompress, unpartition, weld, dedup, transformMesh } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { renameSync } from 'node:fs'
import sharp from 'sharp'

const root = new URL('../../../', import.meta.url).pathname
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const read = async (id: string) => { const d = await io.read(`${root}public/lib/models/${id}.glb`); await d.transform(dequantize(), flatten()); return d }

let s = 7
const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }

/** Keeps a share of the leaf clusters and grows the rest about their own middles, so the crown stays as full. */
function thin(doc: Document, p: Primitive, share: number, grow: number) {
  const idx = p.getIndices()!.getArray()!, pos = p.getAttribute('POSITION')!, n = pos.getCount()
  const up = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); up[find(idx[i + 1])] = a; up[find(idx[i + 2])] = a }
  const mid = new Map<number, number[]>()
  const v = [0, 0, 0]
  for (let i = 0; i < n; i++) { const r = find(i), m = mid.get(r) ?? [0, 0, 0, 0, rnd()]; pos.getElement(i, v); m[0] += v[0]; m[1] += v[1]; m[2] += v[2]; m[3]++; mid.set(r, m) }
  const keep: number[] = []
  for (let i = 0; i < idx.length; i += 3) if (mid.get(find(idx[i]))![4] < share) keep.push(idx[i], idx[i + 1], idx[i + 2])
  for (let i = 0; i < n; i++) { const m = mid.get(find(i))!; pos.getElement(i, v); for (let k = 0; k < 3; k++) { const c = m[k] / m[3]; v[k] = c + (v[k] - c) * grow } pos.setElement(i, v) }
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(doc.getRoot().listBuffers()[0]))
  console.log('  leaves', mid.size, 'clusters', idx.length / 3, '->', keep.length / 3)
}
const only = (doc: Document, keep: (name: string) => boolean) => { for (const n of doc.getRoot().listNodes()) if (n.getMesh() && !keep(n.getName() + '|' + n.getMesh()!.getName())) n.dispose() }
const tris = (doc: Document) => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + p.getIndices()!.getCount() / 3, 0), 0)

async function tree(share: number, grow: number, wood: number, error: number) {
  const d = await read('jacaranda_tree')
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (/leaves/.test(p.getMaterial()!.getName())) thin(d, p, share, grow)
  // Leaves are cards: simplifying them tears the crown, so only the wood is.
  const leaf = d.getRoot().listMeshes().flatMap((m) => m.listPrimitives().filter((p) => /leaves/.test(p.getMaterial()!.getName())).map((p) => [m, p] as const))
  for (const [m, p] of leaf) m.removePrimitive(p)
  await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: wood, error }))
  for (const [m, p] of leaf) m.addPrimitive(p)
  return d
}
const parts: [string, Document][] = []
parts.push(['tree', await tree(0.36, 1.62, 0.6, 0.0006)])
parts.push(['tree_far', await tree(0.11, 2.7, 0.16, 0.004)])
{
  const d = await read('searsia_lucida')
  only(d, (n) => /064|065/.test(n))
  await d.transform(prune())
  parts.push(['bush', d])
}
{
  const d = await read('modular_urban_apartments_facade')
  const r = d.getRoot(), by = new Map<any, Primitive[]>()
  for (const n of r.listNodes()) { const m = n.getMesh(); if (!m) continue; const own = m.listParents().filter((x) => x.propertyType === 'Node').length > 1 ? m.clone() : m; transformMesh(own, n.getWorldMatrix()); for (const p of own.listPrimitives()) { const k = p.getMaterial(); by.set(k, [...(by.get(k) ?? []), p]) } }
  const mesh = d.createMesh('flats'), node = d.createNode('flats').setMesh(mesh)
  for (const list of by.values()) {
    const names = ['POSITION', 'NORMAL', 'TEXCOORD_0']
    for (const p of list) for (const a of p.listSemantics()) if (!names.includes(a)) p.setAttribute(a, null)
    mesh.addPrimitive(joinPrimitives(list))
  }
  for (const n of r.listNodes()) if (n !== node) n.dispose()
  for (const sc of r.listScenes()) sc.addChild(node)
  await d.transform(prune(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.22, error: 0.0012 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }))
  parts.push(['flats', d])
}
const all = new Document()
const scene = all.createScene('street')
for (const [name, d] of parts) {
  console.log(name, Math.round(tris(d)), 'tris')
  const map = mergeDocuments(all, d)
  const holder = all.createNode(name)
  for (const sc of d.getRoot().listScenes()) { const own = map.get(sc) as any; for (const c of own.listChildren()) holder.addChild(c); own.dispose() }
  scene.addChild(holder)
}
await all.transform(dedup(), unpartition(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
const bytes = await io.writeBinary(all)
const to = `${root}public/worlds/cement/street.glb`
await Bun.write(to + '.tmp', bytes)
renameSync(to + '.tmp', to)
console.log((bytes.length / 1e6).toFixed(2), 'MB', all.getRoot().listTextures().map((t) => `${t.getName()} ${t.getSize()} ${(t.getImage()!.length / 1e3).toFixed(0)}k`).join('\n'))
