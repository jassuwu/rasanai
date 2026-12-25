import { Vector3 } from 'three/webgpu'

/** The car runs along x, you face -z. Everything that more than one module needs to agree on. */
export const FAR = -1.98          // the opposite wall
export const NEAR = 0.3           // the wall behind you
export const CEIL = 2.24
export const SEAT = 0.45
/** The mirror is pulled in a little from the glass: a longer lens on the two of you, and nobody can measure it. */
export const MIRROR = FAR - 0.022
export const WINDOW = { w: 1.38, h: 0.78, y: 1.36, step: 1.62, r: 0.09, x0: 0.16 }
export const EYE = new Vector3(0, 1.2, 0.08)
/** Where their head comes to rest: temple on your shoulder. */
export const REST = new Vector3(0.258, 1.038, -0.19)

/** Layers: 0 seen by everyone, 1 only by your eyes, 2 only by the window, 3 too low for the window to see over its sill. */
export const EYES = 1
export const GLASS = 2
export const LOW = 3
