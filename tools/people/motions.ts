/** Rocketbox motions we ship. `loop` closes the seam, `fps` is the stored rate, `cut` trims seconds. */
export interface Motion {
  id: string
  file: string
  set?: 'static' | 'xy' | 'xyz'
  loop?: boolean
  fps?: number
  cut?: [from: number, to: number]
  /** what it looks like, for docs/PEOPLE.md */
  note: string
}
const loop = true

export const motions: Motion[] = [
  { id: 'stand', file: 'm_idle_neutral_01', loop, note: 'quiet standing, weight even' },
  { id: 'standB', file: 'f_idle_neutral_01', loop, note: 'quiet standing, weight on one leg' },
  { id: 'standC', file: 'm_idle_neutral_03', loop, note: 'standing, long, small shifts' },
  { id: 'standD', file: 'f_idle_neutral_05', loop, note: 'standing, long, small shifts' },
  { id: 'standE', file: 'm_idle_neutral_06', loop, note: 'standing, long' },
  { id: 'standF', file: 'f_idle_neutral_08', loop, note: 'standing, long' },
  { id: 'breathe', file: 'm_idle_breathe_01', loop, note: 'almost still, a deep breath' },
  { id: 'waiting', file: 'm_idle_waiting_01', loop, note: 'waiting for something, restless' },
  { id: 'waitingB', file: 'f_idle_waiting_01', loop, note: 'waiting for something, restless' },
  { id: 'shiftWeight', file: 'f_idle_move_leg_01', loop, note: 'moves weight from one leg to the other' },
  { id: 'lookAround', file: 'm_idle_look_around_01', loop, note: 'glances about' },
  { id: 'lookAroundB', file: 'f_idle_look_around_03', loop, note: 'glances about' },
  { id: 'nervous', file: 'm_idle_nervous_01', loop, note: 'fidgets' },
  { id: 'touchFace', file: 'f_idle_touch_face_01', loop, note: 'touches face once' },
  { id: 'touchHair', file: 'f_idle_touch_hair_01', loop, note: 'touches hair once' },
  { id: 'scratchHead', file: 'm_idle_scratch_head_01', loop, note: 'scratches head once' },
  { id: 'yawn', file: 'm_idle_yawn_01', loop, note: 'yawns once' },
  { id: 'phone', file: 'm_cell_phone_textmessage', loop, note: 'reads and types on a phone held low' },
  { id: 'phoneB', file: 'f_cell_phone_textmessage', loop, note: 'reads and types on a phone' },
  { id: 'phoneCall', file: 'm_cell_phone_listen_01', loop, note: 'phone at the ear, listening' },
  { id: 'holdBag', file: 'f_hold_bag_idle_01', loop, note: 'standing with a shoulder bag' },
  { id: 'umbrella', file: 'm_umbrella_idle_01', loop, note: 'left hand up holding an umbrella' },
  { id: 'drink', file: 'm_drink_idle', loop, note: 'holding a glass' },
  { id: 'drinkB', file: 'f_drink_idle', loop, note: 'holding a glass' },
  { id: 'sit', file: 'm_sit_chair_idle_neutral_01', loop, note: 'sitting on a chair' },
  { id: 'sitB', file: 'f_sit_chair_idle_neutral_01', loop, note: 'sitting on a chair' },
  { id: 'sitRelaxed', file: 'm_sit_chair_idle_relaxed_01', loop, note: 'sitting back' },
  { id: 'sitRelaxedB', file: 'f_sit_chair_idle_relaxed_01', loop, note: 'sitting back' },
  { id: 'sitBreathe', file: 'm_sit_chair_breathe_01', loop, note: 'sitting almost still' },
  { id: 'sitBreatheB', file: 'f_sit_chair_breathe_01', loop, note: 'sitting almost still' },
  { id: 'sitWaiting', file: 'f_sit_chair_idle_waiting_01', loop, note: 'sitting, restless' },
  { id: 'talk', file: 'm_gestic_talk_neutral_01', loop, note: 'explaining, both hands' },
  { id: 'talkB', file: 'f_gestic_talk_neutral_02', loop, note: 'explaining, both hands' },
  { id: 'talkRelaxed', file: 'f_gestic_talk_relaxed_01', loop, note: 'easy conversation' },
  { id: 'talkRelaxedB', file: 'm_gestic_talk_relaxed_02', loop, note: 'easy conversation' },
  { id: 'listen', file: 'm_gestic_listen_neutral_02', loop, note: 'listening, nods' },
  { id: 'listenB', file: 'f_gestic_listen_relaxed_01', loop, note: 'listening, relaxed' },
  { id: 'laugh', file: 'm_gestic_laugh_low', loop, note: 'laughs quietly' },
  { id: 'laughB', file: 'f_gestic_laugh_loud', loop, note: 'laughs out loud' },
  { id: 'wave', file: 'm_wave_01', loop, fps: 30, note: 'short wave, right hand' },
  { id: 'waveB', file: 'f_wave_01', loop, fps: 30, note: 'wave, right hand' },
  { id: 'waveBig', file: 'm_wave_02', loop, fps: 30, note: 'both arms overhead, for someone far away' },
  { id: 'waveBigB', file: 'f_wave_02', loop, fps: 30, note: 'big wave' },
  { id: 'clap', file: 'f_claphands_01', loop, fps: 30, note: 'clapping' },
  { id: 'cheer', file: 'f_cheer_02', loop, fps: 30, note: 'arms up' },
  { id: 'dance', file: 'f_dancing_neutral', loop, fps: 30, note: 'dancing, easy' },
  { id: 'danceB', file: 'm_dancing_neutral', loop, fps: 30, note: 'dancing, easy' },
  { id: 'danceC', file: 'f_dancing_affective', loop, fps: 30, note: 'dancing, soft and close' },
  { id: 'danceD', file: 'm_dancing_cool', loop, fps: 30, note: 'dancing, loose' },
  { id: 'walk', file: 'm_walk_neutral_01', set: 'xy', loop, fps: 30, note: 'walk cycle in place' },
  { id: 'walkB', file: 'f_walk_neutral_01', set: 'xy', loop, fps: 30, note: 'walk cycle in place' },
  { id: 'stroll', file: 'm_walk_stroll_01', set: 'xy', loop, fps: 30, note: 'slow walk in place' },
  { id: 'strollB', file: 'f_walk_stroll_01', set: 'xy', loop, fps: 30, note: 'slow walk in place' },
  { id: 'work', file: 'm_work_mid', loop, note: 'both hands busy in front of the chest, bends to look' },
  { id: 'workB', file: 'f_work_mid', loop, note: 'both hands busy in front of the chest' },
]
