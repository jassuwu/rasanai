/** Metres. The sack mouth is centred on the origin and level rice lies at y = 0. */
export const COUNT = 73728
/** Grains fixed to the deep rice, drawn only where the live ones have run thin. */
export const SKIN = 24576
export const D = 0.0033
/** Side of a cell, for the 3-D contact grid and for the bed columns alike. */
export const CELL = 0.0034
export const GRID = 128
export const LAYERS_Y = 32
export const HALF = (CELL * GRID) / 2
/** Radius of the sack mouth. */
export const MOUTH = 0.205
export const HEAP = 0.034
export const RIM = 0.021
export const MAX_CAPS = 48
export const MAX_SITES = 8192
export const LAYER = D * 3.2
/** What one grain adds to a column when the bed takes it in. */
export const GRAIN_VOLUME = (D ** 3 * 0.86) / CELL ** 2

/** The mouth of a sack is never a circle. The same numbers live in the shader. */
export const mouth = (a: number) => MOUTH * (1 + 0.022 * Math.cos(2 * a + 0.7) + 0.013 * Math.cos(3 * a + 2) + 0.006 * Math.cos(7 * a + 1.1))
export const rimHeight = (a: number) => 0.0025 * Math.cos(2 * a + 2.2) + 0.002 * Math.cos(5 * a)
/** Rest shape of the rice: heaped, as shopkeepers do. */
export function heap(x: number, z: number) {
  const r = Math.hypot(x, z) / mouth(Math.atan2(z, x))
  const k = Math.max(0, 1 - r * r)
  return HEAP * k - 0.006 + 0.0035 * Math.sin(x * 31 + 1.3) * Math.cos(z * 27 + 0.4) * Math.min(1, k * 3) + 0.0016 * Math.sin(x * 83 + z * 51)
}
