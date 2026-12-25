import { Vector3 } from 'three/webgpu'

/** The middle of the glass is the origin of everything: x right, y up, +z into the room. */
export const CABINET = 0.52
export const GLASS = new Vector3(0, CABINET + 0.2594, 0)
/** Half the glass, and half the picture painted on the inside of it. */
export const HX = 0.1915
export const HY = 0.1452
export const PX = 0.177
export const PY = 0.1328
/** Radius of the bulge, and how thick the faceplate is. */
export const BULGE = 0.9
export const THICK = 0.0115

/** How far back the glass has curved at this spot, metres, never positive. `x` and `y` are measured from its middle. */
export const sag = (x: number, y: number) => -(x * x + y * y) / (2 * BULGE)
export function glassPoint(x: number, y: number, out: Vector3, lift = 0) {
  glassNormal(x, y, out)
  const nx = out.x, ny = out.y, nz = out.z
  return out.set(GLASS.x + x + nx * lift, GLASS.y + y + ny * lift, GLASS.z + sag(x, y) + nz * lift)
}
export const glassNormal = (x: number, y: number, out: Vector3) => out.set(x / BULGE, y / BULGE, 1).normalize()
