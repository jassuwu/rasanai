/**
 * A phone held upright sees a tall slice of the counter, so things gather behind and in front of the pad, not beside
 * it. Asked again whenever the window changes shape.
 */
export const tall = () => innerWidth / innerHeight < 0.8
