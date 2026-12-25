/** Run with bun, no graphics: the colour of each person's hands and forearms, read from their own picture where their own hands are. */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { people } from '../../../src/core/people/cast.gen.ts'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
const hex = (c: number[]) => '#' + c.map((v) => srgb(v).toString(16).padStart(2, '0')).join('')
for (const id of Object.keys(people)) {
  if ((people as any)[id].age < 18) continue
  const doc = await io.read(new URL(`../../../public/lib/people/${id}.glb`, import.meta.url).pathname)
  const node = doc.getRoot().listNodes().find((n) => n.getMesh() && /body/.test(n.getName() + n.getMesh()!.getName()))!
  const prim = node.getMesh()!.listPrimitives()[0], joints = node.getSkin()!.listJoints().map((j) => j.getName())
  const img = prim.getMaterial()!.getBaseColorTexture()!
  const { data, info } = await sharp(Buffer.from(img.getImage()!)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const uv = prim.getAttribute('TEXCOORD_0')!, ji = prim.getAttribute('JOINTS_0')!, wi = prim.getAttribute('WEIGHTS_0')!
  const read = (want: RegExp) => {
    const all: number[][] = []
    for (let i = 0; i < uv.getCount(); i++) {
      const j = ji.getElement(i, [] as number[]), w = wi.getElement(i, [] as number[])
      if (j.reduce((s, x, k) => s + (want.test(joints[x]) ? w[k] : 0), 0) < 0.9) continue
      const [u, v] = uv.getElement(i, [0, 0]) as [number, number], x = Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width))), y = Math.min(info.height - 1, Math.max(0, Math.floor(v * info.height))), p = (y * info.width + x) * 3
      all.push([lin(data[p]), lin(data[p + 1]), lin(data[p + 2])])
    }
    const mid = (k: number) => all.map((c) => c[k]).sort((a, b) => a - b)[all.length >> 1]
    return all.length ? hex([mid(0), mid(1), mid(2)]) + '(' + all.length + ')' : 'none'
  }
  if (id === 'nila') console.log(joints.filter((x) => /R$/.test(x)).join(' '))
  console.log(id.padEnd(8), 'hand', read(/^(hand|index|middle|ring|little|thumb).*R$/), 'forearm', read(/^(foreArm|lowerArm|forearm|foretwist).*R$/i), 'upper', read(/^(upperArm|arm|upperarm).*R$/i), (people as any)[id].look)
}
