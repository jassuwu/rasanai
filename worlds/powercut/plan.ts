// The flat, in metres. The floor of the living room is y 0, the street is three floors below.
import { Vector3 } from 'three/webgpu'

export const ROOM = { x0: -2.3, x1: 2.3, z0: -2.5, z1: 2.5, h: 2.85 }
/** Balcony door, in the wall at z0. */
export const DOOR = { x0: 0.2, x1: 1.4, h: 2.15, wall: 0.2 }
/** Doorway to the kitchen, in the wall at x1. */
export const PASS = { z0: 0.75, z1: 1.65, h: 2.05, wall: 0.12 }
export const KITCHEN = { x1: 4.5, z0: 0.1, z1: 2.3 }
export const BALCONY = { x0: -0.95, x1: 2.35, z0: -2.7, z1: -3.8, y: -0.03, rail: 1.02, top: 2.78 }
export const STREET = { y: -9.3, near: -4.6, far: -15.2, lane: [1.2, 6.4] as [number, number] }

export const TUBE = { a: new Vector3(-1.86, 2.33, -2.415), b: new Vector3(-0.68, 2.33, -2.415), r: 0.013 }
export const BULB = new Vector3(3.5, 2.35, 1.1)
export const FAN = new Vector3(0.1, 2.47, -1.12)
export const SCREEN = { c: new Vector3(-1.245, 0.905, -1.8), w: 0.46, h: 0.35, turn: 0.2 }
export const TABLE = new Vector3(0.1, 0, 0.2)
export const TABLE_TOP = 0.523
export const FRIDGE = new Vector3(1.86, 0, -2.12)
/** Where the candle plate stands: on the table, and on the stool outside. */
export const PLATE_IN = new Vector3(0.2, TABLE_TOP, 0.36)
export const PLATE_OUT = new Vector3(1.32, 0.43, -3.42)

export const SEAT = new Vector3(0.1, 1.12, 1.62)
export const RAIL = new Vector3(0.72, 1.56, -3.42)
/** Where the room was looked at for its reflections. */
export const MIDDLE = new Vector3(0, ROOM.h / 2, 0)
