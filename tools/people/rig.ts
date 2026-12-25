/** Biped bone names to ours. Bones left out are dropped from clips but stay in the people. */
export const RENAME: Record<string, string> = {
  Bip01: 'root', Bip01_Pelvis: 'hips', Bip01_Spine: 'spine', Bip01_Spine1: 'spine1', Bip01_Spine2: 'chest',
  Bip01_Neck: 'neck', Bip01_Head: 'head', Bip01_MJaw: 'jaw', Bip01_LEye: 'eyeL', Bip01_REye: 'eyeR', Bip01_MTongue: 'tongue',
}
for (const s of ['L', 'R']) {
  Object.assign(RENAME, {
    [`Bip01_${s}_Clavicle`]: `shoulder${s}`, [`Bip01_${s}_UpperArm`]: `arm${s}`, [`Bip01_${s}_Forearm`]: `forearm${s}`, [`Bip01_${s}_Hand`]: `hand${s}`,
    [`Bip01_${s}_Thigh`]: `thigh${s}`, [`Bip01_${s}_Calf`]: `calf${s}`, [`Bip01_${s}_Foot`]: `foot${s}`, [`Bip01_${s}_Toe0`]: `toe${s}`,
  })
  ;['thumb', 'index', 'middle', 'ring', 'little'].forEach((f, i) => {
    ;['', '1', '2'].forEach((k, j) => (RENAME[`Bip01_${s}_Finger${i}${k}`] = `${f}${j + 1}${s}`))
  })
}
/** the face is driven by blendshapes and by the eye bones, never by clips */
const FACE = new Set(['jaw', 'eyeL', 'eyeR', 'tongue'])
export const CLIP_BONES = Object.entries(RENAME).filter(([, n]) => !FACE.has(n))
export const rename = (n: string) => RENAME[n] ?? n.replace('Bip01_', 'face_')

/** our face shapes, each a sum of the source's ARKit/viseme shapes */
export const SHAPES: Record<string, string[]> = {
  blinkL: ['AK_09_EyeBlinkLeft'], blinkR: ['AK_10_EyeBlinkRight'],
  squint: ['AK_19_EyeSquintLeft', 'AK_20_EyeSquintRight'], wide: ['AK_21_EyeWideLeft', 'AK_22_EyeWideRight'],
  lidsDown: ['AK_11_EyeLookDownLeft', 'AK_12_EyeLookDownRight'], lidsUp: ['AK_17_EyeLookUpLeft', 'AK_18_EyeLookUpRight'],
  browUp: ['AK_04_BrowOuterUpLeft', 'AK_05_BrowOuterUpRight', 'AK_03_BrowInnerUp'], browInnerUp: ['AK_03_BrowInnerUp'],
  browDown: ['AK_01_BrowDownLeft', 'AK_02_BrowDownRight'], cheekSquint: ['AK_07_CheekSquintLeft', 'AK_08_CheekSquintRight'],
  smileL: ['AK_44_MouthSmileLeft'], smileR: ['AK_45_MouthSmileRight'], frown: ['AK_30_MouthFrownLeft', 'AK_31_MouthFrownRight'],
  jawOpen: ['AK_25_JawOpen'], mouthClose: ['AK_27_MouthClose'], mouthPress: ['AK_36_MouthPressLeft', 'AK_37_MouthPressRight'],
  pucker: ['AK_38_MouthPucker'], stretch: ['AK_46_MouthStretchLeft', 'AK_47_MouthStretchRight'],
  upperLipUp: ['AK_48_MouthUpperUpLeft', 'AK_49_MouthUpperUpRight'], lowerLipDown: ['AK_34_MouthLowerDownLeft', 'AK_35_MouthLowerDownRight'],
  noseSneer: ['AK_50_NoseSneerLeft', 'AK_51_NoseSneerRight'], cheekPuff: ['AK_06_CheekPuff'],
  aa: ['AA_VI_10_aa'], ee: ['AA_VI_11_E'], ih: ['AA_VI_12_I'], oh: ['AA_VI_13_O'], oo: ['AA_VI_14_U'], ff: ['AA_VI_02_FF'], pp: ['AA_VI_01_PP'], ss: ['AA_VI_07_SS'],
}
