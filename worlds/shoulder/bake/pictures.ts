// bun worlds/shoulder/bake/pictures.ts
// The cloth in the car repeats every hand's breadth, so 1024 pixels are plenty. One picture holds the colour, a second the
// slope (red, green) and the roughness (blue): a third of what the shared originals cost to fetch, unpack and send.
import sharp from 'sharp'

const from = 'public/lib/surfaces', to = 'public/worlds/shoulder/cloth', SIZE = 1024
const small = (id: string, name: string) => sharp(`${from}/${id}/${name}.webp`).resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha()
const save = (i: ReturnType<typeof sharp>, name: string, quality: number) => i.jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(`${to}/${name}.jpg`).then((o) => console.log(name, o.size >> 10, 'kB'))

await save(small('terrazzo_tiles', 'diff'), 'terrazzo_tiles', 88)
for (const id of ['knitted_fleece', 'wool_boucle', 'denim_fabric_03', 'ribbed_corduroy', 'rough_linen', 'dirty_carpet']) {
  if (id !== 'dirty_carpet') await save(small(id, 'diff'), id, 88)
  const nor = await small(id, 'nor').raw().toBuffer(), arm = await small(id, 'arm').raw().toBuffer(), out = Buffer.alloc(nor.length)
  for (let i = 0; i < out.length; i += 3) { out[i] = nor[i]; out[i + 1] = nor[i + 1]; out[i + 2] = arm[i + 1] }
  await save(sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } }), `${id}-relief`, 90)
}
