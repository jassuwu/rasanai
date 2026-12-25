/** Half-size copies of the surfaces that are only seen from a distance here. */
import sharp from 'sharp'
const root = new URL('../../../public/', import.meta.url).pathname
await Promise.all(['rocks_ground_09', 'asphalt_02', 'granite_tile', 'painted_plaster_wall', 'brick_wall_001'].flatMap((id) => ['diff', 'nor', 'arm'].map((k) =>
  sharp(`${root}lib/surfaces/${id}/${k}.webp`).resize(1024, 1024, { kernel: 'lanczos3' }).webp({ quality: k === 'nor' ? 88 : 80 }).toFile(`${root}worlds/cement/${id}-${k}.webp`))))
