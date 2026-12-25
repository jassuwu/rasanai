import { Color, Vector3 } from 'three/webgpu'

/**
 * Metres. The shop wall is behind you at +z, the road in front of you, and an old lane runs away from the junction
 * along -z. Everything that needs to agree about where things are reads it here.
 */
export const P = {
  wallZ: 1.3,
  walkY: 0.15,
  kerbZ: -1.42,
  /** Where the water comes off. */
  edgeZ: -0.6,
  edgeY: 2.2,
  tipY: 2.0,
  awnL: -2.9,
  awnR: 2.3,
  farKerbZ: -6.5,
  farZ: -7.7,
  laneL: -3.9,
  laneR: 0.75,
  eye: new Vector3(0.22, 1.6, 0.6),
}

export interface Lamp { at: Vector3; color: Color; power: number; /** seen by the rain */ rain: number }

const amber = '#ffba7c'
/** The street's lights, in the order the water shaders know them. `power` is candela. */
export const lamps: Lamp[] = [
  { at: new Vector3(1.12, 3.62, -7.08), color: new Color(amber), power: 62, rain: 1 },
  { at: new Vector3(-3.42, 3.9, -17.5), color: new Color(amber), power: 60, rain: 1 },
  { at: new Vector3(1.0, 4.0, -29), color: new Color(amber), power: 60, rain: 1 },
  { at: new Vector3(-3.05, 2.5, -9.6), color: new Color('#ff4a36'), power: 5, rain: 0.8 },
  { at: new Vector3(-7.4, 2.4, -7.1), color: new Color('#bfe8ff'), power: 8, rain: 0.9 },
  { at: new Vector3(0.9, 2.62, 1.02), color: new Color('#ffd2a6'), power: 2.3, rain: 0.35 },
  // these two belong to whatever is driving through
  { at: new Vector3(0, 0.7, -60), color: new Color('#fff0d2'), power: 0, rain: 1 },
  { at: new Vector3(0, 0.7, -60), color: new Color('#fff0d2'), power: 0, rain: 1 },
  // down the street to the left, so the rain has something to fall through there too
  { at: new Vector3(-13.6, 3.7, -7.05), color: new Color(amber), power: 58, rain: 1 },
]
