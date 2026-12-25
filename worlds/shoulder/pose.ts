/** How the two of them sit once the head has come down. The clothes are cut and simulated on these bodies, so it lives in one place. */
export type V3 = readonly [number, number, number]
export type Joint =
  | 'hips' | 'waist' | 'chest' | 'neck' | 'shoulderL' | 'elbowL' | 'wristL' | 'shoulderR' | 'elbowR' | 'wristR'
  | 'hipL' | 'kneeL' | 'ankleL' | 'hipR' | 'kneeR' | 'ankleR'
export type Body = Record<Joint, V3>

/** L and R are the person's own. Both face -z, so your right is +x. */
export const YOU: Body = {
  hips: [0, 0.56, -0.03], waist: [0.004, 0.72, 0.035], chest: [0.01, 0.9, 0.07], neck: [0.0, 1.06, 0.1],
  shoulderL: [-0.182, 0.99, 0.045], elbowL: [-0.275, 0.735, -0.06], wristL: [-0.165, 0.675, -0.3],
  shoulderR: [0.195, 0.978, -0.035], elbowR: [0.236, 0.72, -0.145], wristR: [0.098, 0.672, -0.33],
  hipL: [-0.092, 0.555, -0.04], kneeL: [-0.165, 0.575, -0.53], ankleL: [-0.15, 0.1, -0.6],
  hipR: [0.092, 0.555, -0.04], kneeR: [0.115, 0.57, -0.53], ankleR: [0.1, 0.1, -0.52],
}
export const THEM: Body = {
  hips: [0.52, 0.56, -0.02], waist: [0.5, 0.71, -0.01], chest: [0.44, 0.86, -0.045], neck: [0.352, 0.985, -0.115],
  shoulderL: [0.315, 0.905, -0.06], elbowL: [0.375, 0.7, -0.185], wristL: [0.296, 0.69, -0.42],
  shoulderR: [0.575, 0.925, -0.13], elbowR: [0.665, 0.7, -0.17], wristR: [0.52, 0.665, -0.37],
  hipL: [0.43, 0.555, -0.03], kneeL: [0.36, 0.575, -0.5], ankleL: [0.375, 0.1, -0.5],
  hipR: [0.61, 0.555, -0.03], kneeR: [0.63, 0.575, -0.49], ankleR: [0.6, 0.1, -0.55],
}
/** Bones that carry cloth, in the order the bake writes weights. */
export const LIMBS: [Joint, Joint][] = [
  ['hips', 'waist'], ['waist', 'chest'], ['chest', 'neck'],
  ['shoulderL', 'elbowL'], ['elbowL', 'wristL'], ['shoulderR', 'elbowR'], ['elbowR', 'wristR'],
  ['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['hipR', 'kneeR'], ['kneeR', 'ankleR'],
]
