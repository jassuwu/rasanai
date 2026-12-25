/** The sheet, in millimetres. Everything that is stored or sent is in these units, from the top left corner. */
export const W = 240
export const H = 187.5
/** Kinds of pen as the shaders know them. */
export const KIND = { ball: 0, gel: 1, felt: 2, marker: 3, nib: 4, lead: 5, glitter: 6 } as const
export type Kind = keyof typeof KIND
