import { file } from '@core/files'

// Everything in the room that comes from the shared library. bake.ts cuts these down, room.ts loads them.
export const MODELS = [
  'dining_table', 'dining_chair_02', 'SchoolChair_01', 'painted_wooden_chair_01', 'Chandelier_01', 'tea_set_01', 'jug_01', 'side_table_01', 'chess_set', 'ArmChair_01', 'wooden_stool_01',
  'side_table_tall_01', 'pocket_watch', 'round_spectacles', 'ClassicConsole_01', 'vintage_grandfather_clock_01', 'vintage_telephone_wall_clock', 'mantel_clock_01', 'alarm_clock_01',
  'vintage_oil_lamp', 'dutch_ship_medium', 'standing_picture_frame_01', 'fancy_picture_frame_01', 'vintage_suitcase', 'wooden_bookshelf_worn', 'carved_wooden_elephant',
  'book_encyclopedia_set_01', 'marble_bust_01', 'Camera_01', 'magnifying_glass_01', 'can_rusted', 'ceramic_vase_01', 'rubber_duck_toy', 'football', 'Ukulele_01', 'old_bed_frame', 'rubber_boots',
  'wooden_stool_02', 'Rockingchair_01', 'standing_chalkboard_01', 'SchoolDesk_01', 'Television_01', 'wooden_crate_01', 'horse_statue_01', 'brass_goblets', 'binder_notebook', 'potted_plant_04', 'ornate_mirror_01',
  'wooden_bucket_01', 'cassette_player', 'brass_candleholders',
]
export const TILES = [
  'velour_velvet', 'wool_boucle', 'rough_linen', 'cotton_jersey', 'dark_wood', 'dirty_carpet', 'floral_jacquard', 'decrepit_wallpaper', 'white_plaster_02', 'old_wooden_floor_02', 'distressed_painted_planks',
  'red_brick_03', 'concrete_floor_02', 'white_rough_plaster', 'granite_tile',
]

/** What fills the picture keeps larger pictures of its own. */
export const big = (id: string, size: readonly number[]) => Math.max(...size) > 0.75 || id === 'chess_set'

/** The library's address of something to the address of its smaller copy here, and everything else as it is. */
export function nearer(url: string) {
  const model = /\/lib\/models\/(\w+)\.glb$/.exec(url)
  if (model && MODELS.includes(model[1])) return file(`/worlds/match/room/${model[1]}.glb`)
  const tile = /\/lib\/surfaces\/(\w+)\/(diff|nor|arm)\.webp$/.exec(url)
  if (tile && TILES.includes(tile[1])) return file(`/worlds/match/room/${tile[1]}-${tile[2]}.webp`)
  return url
}
