/** The room, in metres. Far wall (mirror and door) at -z, bath along +z, the party beyond the far wall. */
export const ROOM = { x0: -1.12, x1: 1.12, z0: -1.35, z1: 1.36, h: 2.42 }
export const DOOR = { x0: 0.13, x1: 0.89, h: 2.0, t: 0.04, gap: 0.013, wall: 0.13 }
export const TILE = 0.15
export const DADO = TILE * 10
export const MIRROR = { x: -0.5, y: 1.56, w: 0.54, h: 0.68 }
export const BASIN = { x: -0.5, y: 0.84, w: 0.56, d: 0.43 }
export const BATH = { x0: -1.12, x1: 0.62, z0: 0.64, z1: 1.36, h: 0.56 }
export const TOILET = { z: 0.02 }
export const WINDOW = { z: 0.05, y: 1.72, w: 0.46, h: 0.5 }
