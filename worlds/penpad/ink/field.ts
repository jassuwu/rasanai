// The page as a set of GPU fields: dye and graphite, wet film and flakes, dents. Raw WebGPU on three's own device,
// because additive multi-target stamping with our own mips is exactly what the scene graph is not for.
import * as THREE from 'three/webgpu'
import { H, W } from './size'
import { DENT, DEPOSIT, DEVELOP, FLAT, MIP, SMEAR } from './wgsl'

const TILE = 128
const FLOATS = 16
const HALF = 'rgba16float' as const
const PAIR = 'rg16float' as const

export interface Field {
  dye: THREE.Texture
  film: THREE.Texture
  dent: THREE.Texture
  tooth: THREE.Texture
  px: number
  /** Room for one more segment: 16 floats for ink, 16 for the dent. Returns the offset to write at. */
  push(): number
  ink: Float32Array
  groove: Float32Array
  /** Tell the page how long the last pushed segment stays wet, in seconds. */
  touch(x0: number, y0: number, x1: number, y1: number, r: number, wet: number): void
  /** Everything pushed so far lands on the paper. */
  flush(o?: { smear?: [number, number]; dentOnly?: boolean }): void
  /** Dry and bleed what is wet, then refresh the mips that changed. */
  step(dt: number): void
  /** Everything on the sheet is dry now. Used after old strokes were laid down. */
  settle(): void
  clear(): void
  /** A book of flat pictures for sheets that are not being drawn on: `cols` by `rows` of them in one texture. */
  album(width: number, cols: number, rows: number): Album
  readonly wetTiles: number
  /** Segments waiting for the next flush. */
  readonly queued: number
}

export interface Album {
  picture: THREE.Texture
  /** Copies the page as it is now into one of the places. */
  paste(place: number): void
}

export async function field(renderer: THREE.WebGPURenderer, px: number, toothPixels: { data: Uint8Array; size: number }): Promise<Field> {
  const device = (renderer.backend as any).device as GPUDevice
  const width = px
  const height = Math.round((px * H) / W)
  const perMm = px / W
  const levels = 8
  const cols = Math.ceil(width / TILE)
  const rows = Math.ceil(height / TILE)
  const U_ = GPUTextureUsage
  const tex = (format: GPUTextureFormat, mips: number, label: string, w = width, h = height) => device.createTexture({
    label, format, size: [w, h], mipLevelCount: mips,
    usage: U_.TEXTURE_BINDING | U_.RENDER_ATTACHMENT | U_.COPY_SRC | U_.COPY_DST,
  })
  const dyeT = tex(HALF, levels, 'dye'), filmT = tex(HALF, levels, 'film'), dentT = tex(PAIR, levels, 'dent')
  const dyeS = tex(HALF, 1, 'dye copy'), filmS = tex(HALF, 1, 'film copy')

  const toothLevels = Math.floor(Math.log2(toothPixels.size)) + 1
  const toothT = tex('rgba8unorm', toothLevels, 'tooth', toothPixels.size, toothPixels.size)
  {
    let data = toothPixels.data, n = toothPixels.size
    for (let l = 0; l < toothLevels; l++) {
      device.queue.writeTexture({ texture: toothT, mipLevel: l }, data as Uint8Array<ArrayBuffer>, { bytesPerRow: n * 4 }, [n, n])
      if (n === 1) break
      const m = n >> 1, next = new Uint8Array(m * m * 4)
      for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) {
        const a = (y * 2 * n + x * 2) * 4 + c
        next[(y * m + x) * 4 + c] = (data[a] + data[a + 4] + data[a + n * 4] + data[a + n * 4 + 4] + 2) >> 2
      }
      data = next; n = m
    }
  }

  const lin = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' })
  const uni = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const uData = new Float32Array([width, height, perMm, 0, 0, 0, 0, 0])
  device.queue.writeBuffer(uni, 0, uData)

  const segLayout: GPUVertexBufferLayout = { arrayStride: FLOATS * 4, stepMode: 'instance', attributes: [0, 1, 2, 3].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' as const })) }
  const tileLayout: GPUVertexBufferLayout = { arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }
  const add: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } }

  function layout(textures: number) {
    return device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ...Array.from({ length: textures + 1 }, (_, i) => ({ binding: 2 + i, visibility: GPUShaderStage.FRAGMENT, texture: {} })),
    ] })
  }
  const L = [layout(0), layout(1), layout(2), layout(3)]
  const bind = (views: GPUTextureView[]) => device.createBindGroup({ layout: L[views.length], entries: [
    { binding: 0, resource: { buffer: uni } }, { binding: 1, resource: lin }, { binding: 2, resource: toothT.createView() },
    ...views.map((v, i) => ({ binding: 3 + i, resource: v })),
  ] })
  const make = (code: string, n: number, targets: GPUColorTargetState[], buffers: GPUVertexBufferLayout[]) => {
    const module = device.createShaderModule({ code })
    return device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [L[n]] }),
      vertex: { module, buffers }, fragment: { module, targets }, primitive: { topology: 'triangle-strip' },
    })
  }
  const [deposit, dentPipe, smear, developPipe, mip, flatPipe] = await Promise.all([
    make(DEPOSIT, 1, [{ format: HALF, blend: add }, { format: HALF, blend: add }], [segLayout]),
    make(DENT, 0, [{ format: PAIR, blend: add }], [segLayout]),
    make(SMEAR, 2, [{ format: HALF }, { format: HALF }], [segLayout]),
    make(DEVELOP, 2, [{ format: HALF }, { format: HALF }], [tileLayout]),
    make(MIP, 3, [{ format: HALF }, { format: HALF }, { format: PAIR }], [tileLayout]),
    make(FLAT, 3, [{ format: 'rgba8unorm' }], [tileLayout]),
  ])

  const level = (t: GPUTexture, l: number) => t.createView({ baseMipLevel: l, mipLevelCount: 1 })
  const dye0 = level(dyeT, 0), film0 = level(filmT, 0), dent0 = level(dentT, 0), dyeS0 = dyeS.createView(), filmS0 = filmS.createView()
  const gDeposit = bind([dentT.createView()]), gNone = bind([]), gCopy = bind([dyeS0, filmS0]), gLive = bind([dye0, film0])
  const mips = Array.from({ length: levels - 1 }, (_, i) => ({
    group: bind([level(dyeT, i), level(filmT, i), level(dentT, i)]),
    out: [level(dyeT, i + 1), level(filmT, i + 1), level(dentT, i + 1)],
  }))
  const gFlat = bind([dyeT.createView(), filmT.createView(), dentT.createView()])

  // --- live buffers. They grow when an old page is laid down in one go.
  let room = 2048
  let count = 0
  const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
  let inkB = device.createBuffer({ size: room * FLOATS * 4, usage }), dentB = device.createBuffer({ size: room * FLOATS * 4, usage })
  const tiles = cols * rows
  const tileB = device.createBuffer({ size: tiles * 16, usage }), allB = device.createBuffer({ size: 16, usage })
  device.queue.writeBuffer(allB, 0, new Float32Array([0, 0, 1, 1]))
  const tileData = new Float32Array(tiles * 4)
  const wet = new Float32Array(tiles)
  const dirty = new Uint8Array(tiles)
  const box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }
  let wetCount = 0
  let time = 0

  const wrap = (t: GPUTexture, mipmaps = true) => {
    const x = new THREE.ExternalTexture(t as any)
    x.type = THREE.HalfFloatType
    x.colorSpace = THREE.NoColorSpace
    x.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    x.magFilter = THREE.LinearFilter
    x.anisotropy = 8
    ;(x as any).image = { width: t.width, height: t.height }
    x.needsUpdate = true
    return x as THREE.Texture
  }
  const toothTex = wrap(toothT)
  toothTex.wrapS = toothTex.wrapT = THREE.RepeatWrapping
  toothTex.anisotropy = 8

  const target = (view: GPUTextureView, load: GPULoadOp = 'load'): GPURenderPassColorAttachment => ({ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 0] })

  function tileList(want: (i: number) => boolean) {
    let n = 0
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!want(y * cols + x)) continue
      tileData[n * 4] = (x * TILE) / width
      tileData[n * 4 + 1] = (y * TILE) / height
      tileData[n * 4 + 2] = Math.min(1, ((x + 1) * TILE) / width)
      tileData[n * 4 + 3] = Math.min(1, ((y + 1) * TILE) / height)
      n++
    }
    return n
  }
  const isWet = (i: number) => wet[i] > 0
  const isDirty = (i: number) => dirty[i] > 0

  function develop(dt: number) {
    time += dt
    wetCount = tileList(isWet)
    if (!wetCount) return
    uData[3] = time; uData[4] = dt
    device.queue.writeBuffer(uni, 0, uData)
    device.queue.writeBuffer(tileB, 0, tileData, 0, wetCount * 4)
    const enc = device.createCommandEncoder()
    const p = enc.beginRenderPass({ colorAttachments: [target(dyeS0), target(filmS0)] })
    p.setPipeline(developPipe); p.setBindGroup(0, gLive); p.setVertexBuffer(0, tileB); p.draw(4, wetCount); p.end()
    // copy back in runs along a row: a full page is 25 copies, not 800
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (wet[y * cols + x] <= 0) continue
      const x0 = x
      while (x < cols && wet[y * cols + x] > 0) { wet[y * cols + x] = Math.max(0, wet[y * cols + x] - dt); dirty[y * cols + x] = 1; x++ }
      const size = [Math.min(x * TILE, width) - x0 * TILE, Math.min(TILE, height - y * TILE)]
      enc.copyTextureToTexture({ texture: dyeS, origin: [x0 * TILE, y * TILE] }, { texture: dyeT, origin: [x0 * TILE, y * TILE] }, size)
      enc.copyTextureToTexture({ texture: filmS, origin: [x0 * TILE, y * TILE] }, { texture: filmT, origin: [x0 * TILE, y * TILE] }, size)
    }
    device.queue.submit([enc.finish()])
  }
  function refresh() {
    const n = tileList(isDirty)
    if (!n) return
    device.queue.writeBuffer(tileB, 0, tileData, 0, n * 4)
    const enc = device.createCommandEncoder()
    for (const m of mips) {
      const p = enc.beginRenderPass({ colorAttachments: m.out.map((v) => target(v)) })
      p.setPipeline(mip); p.setBindGroup(0, m.group); p.setVertexBuffer(0, tileB); p.draw(4, n); p.end()
    }
    device.queue.submit([enc.finish()])
    dirty.fill(0)
  }

  const f: Field = {
    dye: wrap(dyeT), film: wrap(filmT), dent: wrap(dentT), tooth: toothTex, px,
    ink: new Float32Array(room * FLOATS), groove: new Float32Array(room * FLOATS),
    get wetTiles() { return wetCount },
    get queued() { return count },
    push() {
      if (count === room) {
        room *= 2
        const a = new Float32Array(room * FLOATS), b = new Float32Array(room * FLOATS)
        a.set(f.ink); b.set(f.groove)
        f.ink = a; f.groove = b
        inkB.destroy(); dentB.destroy()
        inkB = device.createBuffer({ size: room * FLOATS * 4, usage })
        dentB = device.createBuffer({ size: room * FLOATS * 4, usage })
      }
      return count++ * FLOATS
    },
    touch(x0, y0, x1, y1, r, w) {
      const pad = r * 1.4 + 0.5
      const ax = Math.max(0, Math.floor(((Math.min(x0, x1) - pad) * perMm) / TILE)), bx = Math.min(cols - 1, Math.floor(((Math.max(x0, x1) + pad) * perMm) / TILE))
      const ay = Math.max(0, Math.floor(((Math.min(y0, y1) - pad) * perMm) / TILE)), by = Math.min(rows - 1, Math.floor(((Math.max(y0, y1) + pad) * perMm) / TILE))
      for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
        const i = y * cols + x
        dirty[i] = 1
        if (w > wet[i]) wet[i] = w
      }
      box.x0 = Math.min(box.x0, Math.min(x0, x1) - pad - 1.8); box.x1 = Math.max(box.x1, Math.max(x0, x1) + pad + 1.8)
      box.y0 = Math.min(box.y0, Math.min(y0, y1) - pad - 1.8); box.y1 = Math.max(box.y1, Math.max(y0, y1) + pad + 1.8)
    },
    flush(o) {
      if (!count) return
      const bytes = count * FLOATS * 4
      device.queue.writeBuffer(dentB, 0, f.groove as Float32Array<ArrayBuffer>, 0, count * FLOATS)
      const enc = device.createCommandEncoder()
      if (!o?.dentOnly) {
        device.queue.writeBuffer(inkB, 0, f.ink as Float32Array<ArrayBuffer>, 0, count * FLOATS)
        if (o?.smear && o.smear[1] > o.smear[0]) {
          const x = Math.max(0, Math.floor(box.x0 * perMm)), y = Math.max(0, Math.floor(box.y0 * perMm))
          const w = Math.min(width, Math.ceil(box.x1 * perMm)) - x, h = Math.min(height, Math.ceil(box.y1 * perMm)) - y
          if (w > 0 && h > 0) {
            enc.copyTextureToTexture({ texture: dyeT, origin: [x, y] }, { texture: dyeS, origin: [x, y] }, [w, h])
            enc.copyTextureToTexture({ texture: filmT, origin: [x, y] }, { texture: filmS, origin: [x, y] }, [w, h])
            const p = enc.beginRenderPass({ colorAttachments: [target(dye0), target(film0)] })
            p.setPipeline(smear); p.setBindGroup(0, gCopy); p.setVertexBuffer(0, inkB, 0, bytes)
            p.draw(4, Math.min(count, o.smear[1]) - o.smear[0], 0, o.smear[0]); p.end()
          }
        }
        const p = enc.beginRenderPass({ colorAttachments: [target(dye0), target(film0)] })
        p.setPipeline(deposit); p.setBindGroup(0, gDeposit); p.setVertexBuffer(0, inkB, 0, bytes); p.draw(4, count); p.end()
      }
      const p = enc.beginRenderPass({ colorAttachments: [target(dent0)] })
      p.setPipeline(dentPipe); p.setBindGroup(0, gNone); p.setVertexBuffer(0, dentB, 0, bytes); p.draw(4, count); p.end()
      device.queue.submit([enc.finish()])
      count = 0
      box.x0 = box.y0 = 1e9; box.x1 = box.y1 = -1e9
    },
    step(dt) {
      develop(dt)
      refresh()
    },
    settle() {
      // long enough for the fibres to pull the dye about, then bone dry
      for (let i = 0; i < tiles; i++) if (wet[i] > 0) wet[i] = 1000
      for (let i = 0; i < 6; i++) develop(1 / 40)
      develop(13); develop(13)
      wet.fill(0)
      refresh()
    },
    clear() {
      count = 0
      wet.fill(0); dirty.fill(1)
      const enc = device.createCommandEncoder()
      enc.beginRenderPass({ colorAttachments: [target(dye0, 'clear'), target(film0, 'clear'), target(dent0, 'clear')] }).end()
      device.queue.submit([enc.finish()])
    },
    album(w, across, down) {
      const h = Math.round((w * height) / width)
      const n = across * down > 1 ? 6 : Math.floor(Math.log2(w)) - 2
      const t = tex('rgba8unorm', n, 'flat pages', w * across, h * down)
      const views = Array.from({ length: n }, (_, l) => level(t, l))
      const picture = wrap(t)
      picture.type = THREE.UnsignedByteType
      return {
        picture,
        paste(place) {
          const x = (place % across) * w, y = Math.floor(place / across) * h
          for (let l = 0; l < n; l++) {
            uData[6] = Math.max(0, Math.log2(width / w)) + l
            device.queue.writeBuffer(uni, 0, uData)
            const enc = device.createCommandEncoder()
            const p = enc.beginRenderPass({ colorAttachments: [target(views[l])] })
            p.setViewport(x >> l, y >> l, w >> l, h >> l, 0, 1)
            p.setPipeline(flatPipe); p.setBindGroup(0, gFlat); p.setVertexBuffer(0, allB); p.draw(4, 1); p.end()
            device.queue.submit([enc.finish()])
          }
        },
      }
    },
  }
  f.clear()
  f.step(0)
  return f
}
