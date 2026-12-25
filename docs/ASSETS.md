# Asset library

Poly Haven, CC0. 192 models, 84 surfaces, 37 skies, 581.0 MB.
This file is written by `tools/get.ts`; do not edit it by hand.

Choose by eye: [models](assets-models.jpg), [surfaces](assets-surfaces.jpg), [skies](assets-hdri.jpg).

```ts
import { model, part, maps, surface, hdri, catalog } from '@core/assets'
scene.add(await model('SchoolChair_01'))                    // metres, centred, standing on y=0
const tree = await part('fir_sapling', catalog.models.fir_sapling.parts![0])   // one piece of a kit, re-centred
const floor = await surface('wood_floor_worn', { repeat: 3 })  // repeat = room metres / tile metres
scene.environment = await hdri('lythwood_room')
```

More: `bun tools/get.ts search <words>`, then `bun tools/get.ts model|surface|hdri <id> [--res 1k|2k|4k]`.
`bun tools/get.ts docs` redraws the contact sheets after you add things.

## Good to know

- Several models are kits laid out side by side (saplings, grass, facade, poles, fire escape, chain link). The size column is the whole kit. Use `part(id, name)`; names are listed below the table.
- Heavy scans and trees are simplified to about 200k triangles. Instance trees and grass; do not clone them by the hundred.
- Glass is a faint blended pane and casts no shadow. `ornate_mirror_01` only reflects the environment: put a reflector on it for a real mirror.
- Thin needles and wire thin out far away. That is alpha testing; bring them closer or add fog.
- No black leather: `surface('leather_white', { tint: '#1b1716' })`. No red oxide: tint `smooth_concrete_floor` '#8a3b2c'. Wet road: `surface('asphalt_04', { roughness: 0.15 })`. Clean carpet: tint `curly_teddy_natural` or `wool_boucle`.
- Poly Haven has no paper, cardboard, mugs, phones, curtains, blankets, sinks or toilets. Make those.

## Models

| id | what | w x h x d (m) | tris | disk |
| --- | --- | --- | --- | --- |
| ArmChair_01 | Arm Chair 01: furniture, seating, gothic, vintage, chair | 0.848 x 1.065 x 0.766 | 5.6k | 2.5 MB |
| Camera_01 | Camera 01: props, electronics, vintage, camera, antique | 0.214 x 0.078 x 0.263 | 27.0k | 1.3 MB |
| Chandelier_01 | Chandelier 01: lighting, decorative, ceiling, hanging, fixture | 0.746 x 0.798 x 0.816 | 26.9k | 0.6 MB |
| ClassicConsole_01 | Classic Console 01: furniture, table, wood, vintage, gothic | 1.543 x 0.949 x 0.589 | 7.6k | 1.5 MB |
| ClassicNightstand_01 | Classic Nightstand 01: furniture, table, wood, vintage, gothic | 0.568 x 0.7 x 0.424 | 2.0k | 0.3 MB |
| CoffeeCart_01 | Coffee Cart 01: appliances, props, furniture, office, table | 2.168 x 1.718 x 1.073 | 27.7k | 0.8 MB |
| CoffeeTable_01 | Coffee Table 01: furniture, table, wood, vintage, painted | 1.54 x 0.523 x 0.973 | 10.4k | 0.5 MB |
| GothicBed_01 | Gothic Bed 01: furniture, bed, vintage, gothic, wood | 1.494 x 1.534 x 2.04 | 18.7k | 1.2 MB |
| Lantern_01 | Lantern 01: props, lighting, prop, metal, glass | 0.122 x 0.294 x 0.097 | 33.9k | 0.7 MB |
| Ottoman_01 | Ottoman 01: furniture, seating, leather, chair, fabric | 0.885 x 0.624 x 0.621 | 4.2k | 0.5 MB |
| Rockingchair_01 | Rockingchair 01: furniture, seating, chair, vintage, prop | 0.708 x 0.995 x 0.833 | 11.9k | 0.4 MB |
| SchoolChair_01 | School Chair 01: furniture, seating, prop, metal, plastic | 0.566 x 1.006 x 0.675 | 5.1k | 0.3 MB |
| SchoolDesk_01 | School Desk 01: furniture, table, school, desk, wood | 0.712 x 0.883 x 0.546 | 4.2k | 0.2 MB |
| Sofa_01 | Sofa 01: furniture, seating, wood, prop, vintage | 1.571 x 0.797 x 0.658 | 4.1k | 0.3 MB |
| Television_01 | Television 01: props, electronics, collection: the_shed, vintage, prop | 0.6 x 0.457 x 0.471 | 1.9k | 0.9 MB |
| Ukulele_01 | Ukulele 01: props, instrument, wood, prop, guitar | 0.178 x 0.527 x 0.051 | 8.9k | 0.5 MB |
| WetFloorSign_01 | Wet Floor Sign 01: props, industrial, office, prop, plastic | 0.3 x 0.63 x 0.359 | 0.2k | 0.1 MB |
| WoodenTable_02 | Wooden Table 02: furniture, table, vintage, wood, prop | 0.301 x 0.418 x 0.301 | 1.5k | 0.3 MB |
| alarm_clock_01 | Alarm Clock 01: props, decorative, rigged, clock, time | 0.132 x 0.174 x 0.067 | 9.0k | 0.3 MB |
| anthurium_botany_01 | Anthurium Botany 01: plants, nature, collection: the_shed, collection: smugglers_cove, bush | 2.796 x 0.5 x 1.798 | 67.2k | 0.9 MB |
| bananas | Bananas: food, collection: project_lighthouse, nature, banana bunch, yellow | 0.6 x 0.179 x 0.244 | 46.9k | 0.6 MB |
| binder_notebook | Binder Notebook: collection: project_lighthouse, books, props, old, leather | 0.584 x 0.025 x 0.2 | 18.1k | 0.4 MB |
| bleach_bottle | Bleach Bottle: props, containers, collection: the_shed, shed, cleaning | 0.088 x 0.294 x 0.061 | 4.1k | 0.2 MB |
| book_encyclopedia_set_01 | Book Encyclopedia Set 01: props, decorative, books, bookshelf, library | 0.551 x 0.237 x 0.163 | 67.3k | 1.0 MB |
| boombox | Boombox: appliances, electronics, collection: hidden_alley, loudspeaker, radio | 0.724 x 0.47 x 0.186 | 10.2k | 0.9 MB |
| boulder_01 | Boulder 01: rocks, nature, collection: verdant_trail, boulder, lichen | 1.272 x 1.004 x 1.83 | 66.1k | 1.8 MB |
| brass_candleholders | Brass Candleholders: decorative, lighting, vintage, antique, ornate | 1.053 x 0.835 x 0.365 | 41.9k | 2.6 MB |
| brass_diya_lantern | Brass Diya Lantern: decorative, lighting, brass, metal, lamp | 0.123 x 0.381 x 0.123 | 12.7k | 0.6 MB |
| brass_goblets | Brass Goblets: props, dishes, decorative, containers, vintage | 0.453 x 0.273 x 0.298 | 9.6k | 0.9 MB |
| brass_pan_01 | Brass Pan 01: props, containers, decorative, dishes, brass | 0.191 x 0.053 x 0.45 | 4.3k | 0.3 MB |
| brass_pot_01 | Brass Pot 01: props, containers, decorative, brass, metal | 0.302 x 0.291 x 0.302 | 3.8k | 0.3 MB |
| brass_pot_02 | Brass Pot 02: props, dishes, containers, decorative, brass | 0.367 x 0.109 x 0.302 | 3.3k | 0.2 MB |
| brass_vase_01 | Brass Vase 01: decorative, vases, brass, antique, metal | 0.227 x 0.692 x 0.227 | 21.4k | 0.4 MB |
| caged_hanging_light | Caged Hanging Light: collection: project_lighthouse, lighting, industrial, warehouse, ceiling-mounted | 1.162 x 0.75 x 0.315 | 22.9k | 0.8 MB |
| calathea_orbifolia_01 | Calathea Orbifolia 01: plants, nature, ground cover, collection: smugglers_cove, bush | 2.492 x 0.424 x 1.194 | 16.7k | 0.4 MB |
| can_rusted | Can Rusted: containers, collection: the_shed, shed, rubbish, dirty | 0.125 x 0.151 x 0.125 | 3.5k | 0.5 MB |
| cardboard_box_01 | Cardboard Box 01: industrial, containers, collection: the_shed, warehouse, shed | 0.387 x 0.342 x 0.516 | 17.0k | 0.5 MB |
| carrot_cake | Carrot Cake: food, props, baked goods, cake, carrot | 0.225 x 0.098 x 0.225 | 13.8k | 1.0 MB |
| carved_wooden_elephant | Carved Wooden Elephant: props, decorative, wood, wooden, woodwork | 0.109 x 0.096 x 0.058 | 2.8k | 0.5 MB |
| cassette_player | Cassette Player: props, electronics, walkman, vintage, device | 0.129 x 0.237 x 0.049 | 4.8k | 0.6 MB |
| ceiling_fan | Ceiling Fan: appliances, electronics, utility, ceiling, air circulation | 1.463 x 0.516 x 1.463 | 16.4k | 0.4 MB |
| cement_bag | Cement Bag: props, collection: project_lighthouse, industrial, warehouse, factory | 0.462 x 0.18 x 0.7 | 0.8k | 0.2 MB |
| ceramic_vase_01 | Ceramic Vase 01: vases, containers, decorative, pot, clean | 0.204 x 0.4 x 0.204 | 10.3k | 0.1 MB |
| chess_set | Chess Set: decorative, props, boardgame, game, old | 0.553 x 0.112 x 0.553 | 76.9k | 1.3 MB |
| classic_laptop | Classic Laptop: collection: project_lighthouse, office, electronics, old, vintage | 0.652 x 0.543 x 0.486 | 14.4k | 0.5 MB |
| clipboard | Clipboard: collection: project_lighthouse, office, props, writing, desk | 0.229 x 0.042 x 0.337 | 6.2k | 0.3 MB |
| concrete_cat_statue | Concrete Cat Statue: decorative, garden, outdoor, landscaping, gardening | 0.153 x 0.283 x 0.25 | 11.9k | 1.0 MB |
| concrete_road_barrier | Concrete Road Barrier: industrial, structures, collection: hidden_alley, road barrier, traffic barrier | 1.545 x 0.831 x 0.639 | 60.9k | 1.1 MB |
| covered_car | Covered Car: props, industrial, collection: hidden_alley, garage, stored | 1.789 x 1.411 x 4.38 | 12.6k | 1.8 MB |
| croissant | Croissant: props, food, pastry, baked goods, french | 0.2 x 0.062 x 0.076 | 2.0k | 0.5 MB |
| dandelion_01 | Dandelion 01: plants, flowers, nature, ground cover, plant | 4.214 x 0.17 x 0.258 | 54.8k | 1.0 MB |
| dead_tree_trunk | Dead Tree Trunk: nature, plants, ground cover, collection: pine_forest, collection: verdant_trail | 3.051 x 0.29 x 0.278 | 101.8k | 1.4 MB |
| desk_lamp_arm_01 | Desk Lamp Arm 01: lighting, rigged, collection: the_shed, industrial, lamp | 0.202 x 0.893 x 0.614 | 24.1k | 0.7 MB |
| dining_chair_02 | Dining Chair 02: furniture, seating, modern, chair, seat | 0.434 x 0.973 x 0.576 | 22.0k | 0.4 MB |
| dining_table | Dining Table: collection: project_lighthouse, furniture, table, old, scratched | 2.256 x 0.877 x 1.39 | 1.0k | 0.6 MB |
| dustpan | Dustpan: collection: project_lighthouse, props, tools, garage, workshop | 0.332 x 0.1 x 0.368 | 4.3k | 0.6 MB |
| dutch_ship_medium | Dutch Ship Medium: ships, collection: smugglers_cove, ship, boat, pirates | 24.07 x 24.657 x 6.809 | 69.2k | 7.5 MB |
| electric_stove | Electric Stove: electronics, appliances, rigged, props, kitchen appliance | 0.503 x 0.859 x 0.648 | 13.9k | 0.4 MB |
| exterior_aircon_unit | Exterior Aircon Unit: appliances, industrial, electronics, collection: hidden_alley, cooling system | 1.8 x 0.928 x 0.374 | 19.0k | 1.8 MB |
| fancy_picture_frame_01 | Fancy Picture Frame 01: decorative, wall decoration, art, vintage, old | 0.603 x 0.464 x 0.02 | 0.9k | 0.5 MB |
| fern_02 | Fern 02: plants, nature, collection: smugglers_cove, collection: pine_forest, plant | 1.973 x 0.428 x 1.724 | 6.2k | 0.3 MB |
| fir_sapling | Fir Sapling: nature, plants, trees, collection: pine_forest, fir | 2.742 x 1.301 x 0.824 | 119.7k | 4.5 MB |
| fir_sapling_medium | Fir Sapling Medium: plants, nature, trees, collection: pine_forest, fir | 14.791 x 8.793 x 5.235 | 199.1k | 8.0 MB |
| fire_hydrant | Fire Hydrant: industrial, structures, collection: hidden_alley, city, urban | 0.875 x 0.799 x 0.318 | 86.3k | 1.1 MB |
| food_apple_01 | Food Apple 01: food, nature, fruit, apple, fruitbowl | 0.098 x 0.085 x 0.096 | 7.0k | 0.3 MB |
| food_ginger_01 | Food Ginger 01: food, nature, cooking, ginger, chef | 0.24 x 0.575 x 0.147 | 7.2k | 0.4 MB |
| food_lime_01 | Food Lime 01: food, nature, fruit, fruitbowl, lemon | 0.06 x 0.075 x 0.061 | 8.1k | 0.4 MB |
| football | Football: props, collection: the_shed, shed, toy, sport | 0.509 x 0.222 x 0.222 | 4.3k | 0.8 MB |
| gamepad | Gamepad: props, game, video, tv, living room | 0.404 x 0.019 x 0.435 | 9.5k | 0.2 MB |
| garden_hose_wall_mounted_01 | Garden Hose Wall Mounted 01: wall decoration, plants, collection: the_shed, garden, gardening | 0.467 x 0.557 x 0.25 | 11.7k | 0.7 MB |
| grass_bermuda_01 | Grass Bermuda 01: grass, nature, ground cover, collection: smugglers_cove, plant | 1.686 x 0.158 x 0.142 | 0.9k | 0.4 MB |
| grass_medium_01 | Grass Medium 01: grass, nature, ground cover, collection: pine_forest, plant | 5.605 x 0.343 x 0.327 | 24.7k | 1.3 MB |
| hand_truck | Hand Truck: collection: project_lighthouse, industrial, props, dolly, sack truck | 0.593 x 1.403 x 0.693 | 13.2k | 0.9 MB |
| hanging_industrial_lamp | Hanging Industrial Lamp: lighting, industrial lighting, hanging lamp, warehouse lighting, bunker | 0.55 x 1.355 x 0.55 | 9.5k | 0.8 MB |
| hanging_picture_frame_01 | Hanging Picture Frame 01: decorative, wall decoration, modern, minimalist, clean | 0.594 x 0.841 x 0.016 | 2.6k | 0.1 MB |
| horse_statue_01 | Horse Statue 01: props, decorative, horse, statue, figurine | 0.163 x 0.22 x 0.108 | 22.4k | 0.5 MB |
| industrial_wall_lamp | Industrial Wall Lamp: lighting, industrial, factory, warehouse, wall light | 0.273 x 0.43 x 0.14 | 4.4k | 0.6 MB |
| island_tree_02 | Island Tree 02: nature, plants, trees, tree, natural | 4.208 x 3.406 x 4.07 | 198.8k | 4.9 MB |
| jacaranda_tree | Jacaranda Tree: nature, plants, trees, collection: verdant_trail, tree | 24.341 x 19.445 x 19.136 | 199.3k | 7.9 MB |
| jug_01 | Jug 01: props, decorative, dishes, containers, ceramic | 0.275 x 0.211 x 0.168 | 5.8k | 0.2 MB |
| korean_public_payphone_01 | Korean Public Payphone 01: props, pay, phone, public, korean | 0.401 x 0.74 x 0.301 | 48.1k | 1.8 MB |
| large_iron_gate | Large Iron Gate: structures, buildings, collection: hidden_alley, gate, entrance | 2.95 x 2.929 x 0.097 | 38.1k | 2.0 MB |
| lemon | Lemon: props, food, culinary, cooking, vegetable | 0.069 x 0.095 x 0.068 | 4.0k | 0.4 MB |
| lightbulb_01 | Lightbulb 01: lighting, collection: the_shed, globe, filament, light | 0.06 x 0.1 x 0.06 | 4.4k | 0.2 MB |
| magnifying_glass_01 | Magnifying Glass 01: props, tools, eye, focal, lense | 0.132 x 0.272 x 0.027 | 7.2k | 0.1 MB |
| mantel_clock_01 | Mantel Clock 01: decorative, appliances, rigged, vintage, antique | 0.342 x 0.16 x 0.126 | 25.7k | 0.5 MB |
| marble_bust_01 | Marble Bust 01: decorative, sculpt, sculpture, statue, art | 0.272 x 0.515 x 0.3 | 17.5k | 0.5 MB |
| metal_jerrycan | Metal Jerrycan: collection: project_lighthouse, props, containers, old, worn | 0.35 x 0.455 x 0.172 | 20.0k | 0.8 MB |
| metal_stool_01 | Metal Stool 01: collection: project_lighthouse, furniture, seating, vintage, antique | 0.352 x 0.883 x 0.355 | 8.3k | 0.5 MB |
| metal_stool_02 | Metal Stool 02: collection: project_lighthouse, furniture, seating, wooden, metal frame | 0.448 x 0.458 x 0.473 | 6.5k | 0.7 MB |
| metal_trash_can | Metal Trash Can: industrial, containers, collection: hidden_alley, bin, rubbish | 1.778 x 0.906 x 0.556 | 14.0k | 1.3 MB |
| mid_century_lounge_chair | Mid Century Lounge Chair: furniture, seating, wooden, leather, couch | 1.009 x 1.169 x 1.19 | 6.1k | 1.7 MB |
| modern_ceiling_lamp_01 | Modern Ceiling Lamp 01: lighting, light, modern, glass, round | 0.432 x 0.952 x 0.432 | 5.6k | 0.2 MB |
| modular_chainlink_fence | Modular Chainlink Fence: structures, industrial, buildings, collection: hidden_alley, infrastructure | 8.115 x 2.523 x 2.149 | 89.2k | 2.0 MB |
| modular_electric_cables | Modular Electric Cables: industrial, wiring, connectors, power supply, components | 2.077 x 0.757 x 0.215 | 42.1k | 1.5 MB |
| modular_electricity_poles | Modular Electricity Poles: industrial, structures, collection: hidden_alley, urban, infrastructure | 13.119 x 7 x 1.957 | 200.6k | 5.9 MB |
| modular_fire_escape | Modular Fire Escape: industrial, structures, collection: hidden_alley, modular, pieces | 6.661 x 9.757 x 1.421 | 11.3k | 3.6 MB |
| modular_metal_gutter | Modular Metal Gutter: industrial, structures, buildings, collection: hidden_alley, drain | 2.268 x 1.843 x 1.515 | 16.5k | 0.5 MB |
| modular_street_seating | Modular Street Seating: furniture, seating, collection: hidden_alley, chair, outdoor | 4.34 x 0.95 x 0.77 | 25.2k | 1.4 MB |
| modular_urban_apartments_facade | Modular Urban Apartments Facade: collection: hidden_alley, structures, buildings, building, urban | 51.53 x 17 x 6.665 | 203.8k | 9.3 MB |
| moss_01 | Moss 01: nature, plants, ground cover, collection: pine_forest, moss | 0.215 x 0.04 x 0.029 | 0.2k | 0.3 MB |
| mounted_fluorescent_lights | Mounted Fluorescent Lights: collection: project_lighthouse, lighting, industrial, workshop, fluorescent_tube | 0.912 x 0.035 x 0.645 | 17.8k | 0.3 MB |
| multi_cleaner_bottle | Multi Cleaner Bottle: containers, props, collection: the_shed, shed, cleaning | 0.088 x 0.229 x 0.09 | 6.8k | 0.2 MB |
| nettle_plant | Nettle Plant: nature, plants, ground cover, collection: the_shed, nettle | 1.083 x 0.218 x 0.095 | 31.3k | 0.8 MB |
| office_notepads | Office Notepads: collection: project_lighthouse, props, office, stationery, notepad | 1.103 x 0.022 x 0.66 | 0.7k | 0.1 MB |
| old_bed_frame | Old Bed Frame: collection: project_lighthouse, bed, furniture, rusty, metal | 0.905 x 1.201 x 2.002 | 50.0k | 1.0 MB |
| old_tyre | Old Tyre: industrial, props, collection: hidden_alley, wheels, wheel | 0.6 x 0.6 x 0.165 | 2.9k | 0.6 MB |
| ornate_mirror_01 | Ornate Mirror 01: decorative, wall decoration, furniture, decor, decoration | 0.486 x 0.744 x 0.026 | 14.2k | 0.7 MB |
| outdoor_table_chair_set_01 | Outdoor Table Chair Set 01: furniture, seating, outdoor, foldable, folding | 0.742 x 0.859 x 1.717 | 9.8k | 0.6 MB |
| pachira_aquatica_01 | Pachira Aquatica 01: plants, nature, collection: smugglers_cove, plant, shrub | 6.869 x 1.904 x 0.997 | 76.9k | 1.4 MB |
| painted_wooden_bench | Painted Wooden Bench: furniture, seating, vintage, old, wooden | 1.165 x 0.889 x 0.497 | 0.6k | 0.5 MB |
| painted_wooden_chair_01 | Painted Wooden Chair 01: furniture, seating, chair, wood, painted | 0.432 x 0.956 x 0.54 | 0.7k | 0.3 MB |
| painted_wooden_nightstand | Painted Wooden Nightstand: furniture, table, old, wooden, worn | 0.505 x 0.616 x 0.509 | 0.5k | 0.5 MB |
| painted_wooden_shelves | Painted Wooden Shelves: furniture, shelves, old, wooden, worn | 0.511 x 1.125 x 0.367 | 0.5k | 0.5 MB |
| painted_wooden_table | Painted Wooden Table: furniture, table, old, wooden, vintage | 2.406 x 0.959 x 1.137 | 0.6k | 0.3 MB |
| periwinkle_plant | Periwinkle Plant: nature, ground cover, plants, flowers, small flowers | 1.235 x 0.411 x 0.321 | 34.4k | 0.8 MB |
| pine_sapling_medium | Pine Sapling Medium: nature, plants, trees, collection: pine_forest, woodland | 15.494 x 11.476 x 5.392 | 198.0k | 6.2 MB |
| pine_sapling_small | Pine Sapling Small: nature, plants, trees, collection: pine_forest, needles | 2.642 x 1.299 x 0.77 | 120.2k | 3.4 MB |
| planter_box_01 | Planter Box 01: decorative, containers, potted plants, collection: the_shed, old | 0.913 x 0.425 x 0.414 | 8.1k | 0.6 MB |
| planter_pot_clay | Planter Pot Clay: containers, vases, collection: the_shed, outdoor, mossy | 0.266 x 0.222 x 0.263 | 3.1k | 0.3 MB |
| plastic_broom | Plastic Broom: collection: project_lighthouse, props, tools, cleaning, janitorial | 0.416 x 1.198 x 0.567 | 18.7k | 0.4 MB |
| plastic_crate_01 | Plastic Crate 01: collection: project_lighthouse, props, containers, beverage crate, milk crate | 0.298 x 0.264 x 0.408 | 18.3k | 0.8 MB |
| plastic_crate_02 | Plastic Crate 02: collection: project_lighthouse, props, containers, plastic, crate | 0.506 x 0.254 x 0.406 | 5.8k | 0.4 MB |
| plastic_monobloc_chair_01 | Plastic Monobloc Chair 01: furniture, seating, collection: the_shed, plastic, dirty | 0.642 x 0.88 x 0.628 | 3.4k | 0.4 MB |
| plastic_thermos | Plastic Thermos: collection: project_lighthouse, props, containers, clean, green | 0.141 x 0.32 x 0.109 | 5.5k | 0.3 MB |
| plunger | Plunger: tools, bathroom, garage, cleaning, cleaning supplies | 0.172 x 0.421 x 0.172 | 3.3k | 0.3 MB |
| pocket_watch | Pocket Watch: collection: project_lighthouse, props, antique, brass, ornate | 0.058 x 0.076 x 0.016 | 15.6k | 0.4 MB |
| portable_cassette_player | Portable Cassette Player: collection: project_lighthouse, props, electronics, old, vintage | 0.172 x 0.13 x 0.04 | 13.3k | 0.6 MB |
| pot_enamel_01 | Pot Enamel 01: props, decorative, dishes, pot, container | 0.263 x 0.178 x 0.18 | 11.4k | 0.3 MB |
| potted_plant_01 | Potted Plant 01: decorative, plants, potted plants, nature, potplant | 0.587 x 1.35 x 0.634 | 176.2k | 2.5 MB |
| potted_plant_02 | Potted Plant 02: decorative, plants, potted plants, nature, potplant | 0.701 x 0.841 x 0.657 | 69.8k | 1.3 MB |
| potted_plant_04 | Potted Plant 04: decorative, plants, potted plants, succulent, nature | 0.168 x 0.267 x 0.185 | 8.9k | 0.6 MB |
| pull_chain_light_socket | Pull Chain Light Socket: lighting, collection: hidden_alley, light, fitting, socket | 0.11 x 0.165 x 0.11 | 10.9k | 0.5 MB |
| rock_moss_set_01 | Rock Moss Set 01: rocks, nature, collection: pine_forest, outdoor, stones | 8.005 x 1.768 x 6.949 | 63.1k | 0.9 MB |
| rollershutter_door | Rollershutter Door: structures, industrial, buildings, collection: hidden_alley, urban | 3.08 x 2.4 x 0.3 | 1.1k | 0.4 MB |
| rollershutter_window_01 | Rollershutter Window 01: structures, industrial, buildings, collection: hidden_alley, urban | 5.1 x 1.851 x 0.3 | 1.1k | 0.4 MB |
| round_spectacles | Round Spectacles: collection: project_lighthouse, props, vintage, round frame, retro | 0.158 x 0.046 x 0.149 | 11.8k | 0.4 MB |
| round_wooden_table_01 | Round Wooden Table 01: furniture, table, vintage, wooden, wood | 1.399 x 1.005 x 1.399 | 8.6k | 0.2 MB |
| rubber_boots | Rubber Boots: collection: project_lighthouse, props, clothing, shoes, outdoor | 0.891 x 0.373 x 0.266 | 56.1k | 0.4 MB |
| rubber_duck_toy | Rubber Duck Toy: props, decorative, collection: the_shed, shed, toy | 0.214 x 0.286 x 0.3 | 4.3k | 0.1 MB |
| searsia_lucida | Searsia Lucida: nature, plants, trees, collection: namaqualand, karoo | 4.777 x 2.331 x 2.838 | 205.7k | 4.5 MB |
| security_light | Security Light: lighting, industrial, collection: hidden_alley, outdoor, exterior | 0.323 x 0.531 x 0.417 | 4.7k | 0.6 MB |
| shrub_01 | Shrub 01: nature, plants, ground cover, flowers, collection: verdant_trail | 2.587 x 0.396 x 0.219 | 156.0k | 1.8 MB |
| side_table_01 | Side Table 01: furniture, table, wood, minimalist, modern | 0.55 x 0.551 x 0.45 | 2.8k | 0.3 MB |
| side_table_tall_01 | Side Table Tall 01: furniture, table, vintage, antique, worn | 0.384 x 0.761 x 0.384 | 6.4k | 0.3 MB |
| small_lpg_tank | Small Lpg Tank: collection: project_lighthouse, props, industrial, worn, metal | 0.41 x 0.642 x 0.409 | 15.0k | 0.8 MB |
| sofa_02 | Sofa 02: furniture, seating, wood, chair, prop | 1.807 x 0.709 x 0.818 | 2.7k | 0.3 MB |
| sofa_03 | Sofa 03: furniture, seating, vintage, chair, couch | 2.731 x 1.118 x 0.925 | 8.0k | 0.5 MB |
| standing_chalkboard_01 | Standing Chalkboard 01: decorative, resturant, sign, signage, chalk | 0.92 x 1.509 x 0.759 | 2.4k | 0.5 MB |
| standing_picture_frame_01 | Standing Picture Frame 01: decorative, modern, minimalist, clean, frame | 0.1 x 0.25 x 0.201 | 1.6k | 0.2 MB |
| stationery_supplies | Stationery Supplies: collection: project_lighthouse, props, office, pen, pencil | 0.302 x 0.164 x 0.084 | 4.4k | 0.4 MB |
| strawberry_chocolate_cake | Strawberry Chocolate Cake: props, food, cooking, culinary, cake | 0.244 x 0.079 x 0.24 | 27.1k | 1.0 MB |
| street_lamp_01 | Street Lamp 01: lighting, industrial, collection: hidden_alley, street, road | 0.704 x 3.871 x 0.386 | 30.6k | 0.5 MB |
| street_lamp_02 | Street Lamp 02: lighting, industrial, collection: hidden_alley, street, road | 0.386 x 1.675 x 0.807 | 20.3k | 0.4 MB |
| street_rat | Street Rat: nature, creature, collection: hidden_alley, rat, mouse | 0.032 x 0.034 x 0.148 | 57.2k | 1.0 MB |
| tea_set_01 | Tea Set 01: props, dishes, antique, tea, cup | 0.918 x 0.165 x 0.484 | 40.3k | 0.5 MB |
| television_02 | Television 02: collection: project_lighthouse, electronics, old, vintage, crt | 0.4 x 0.411 x 0.35 | 2.3k | 0.2 MB |
| throw_pillows_01 | Throw Pillows 01: decorative, pillow, throw, pattern, african | 0.94 x 0.45 x 0.452 | 6.4k | 1.1 MB |
| trashbag | Trashbag: collection: project_lighthouse, props, garbage bag, refuse, street waste | 0.528 x 0.575 x 0.463 | 4.5k | 0.4 MB |
| treasure_chest | Treasure Chest: props, containers, decorative, collection: smugglers_cove, old | 0.959 x 0.619 x 0.523 | 103.3k | 3.8 MB |
| tree_small_02 | Tree Small 02: nature, plants, trees, collection: verdant_trail, tree | 2.912 x 4.557 x 4.243 | 199.1k | 5.0 MB |
| tree_stump_01 | Tree Stump 01: nature, plants, ground cover, trees, collection: pine_forest | 1.426 x 0.573 x 1.59 | 41.0k | 1.3 MB |
| trowel_01 | Trowel 01: props, tools, collection: the_shed, outdoor, plant | 0.099 x 0.103 x 0.347 | 5.2k | 0.5 MB |
| utility_box_01 | Utility Box 01: industrial, structures, collection: hidden_alley, utility, box | 0.52 x 1.12 x 0.432 | 4.4k | 0.3 MB |
| vintage_cabinet_01 | Vintage Cabinet 01: furniture, shelves, vintage, farmhouse, old | 2.022 x 2.235 x 0.67 | 61.1k | 1.9 MB |
| vintage_day_bed | Vintage Day Bed: collection: project_lighthouse, furniture, bed, seating, old | 1.973 x 1.127 x 0.855 | 2.7k | 2.4 MB |
| vintage_electric_kettle | Vintage Electric Kettle: collection: project_lighthouse, decorative, appliances, old, vintage | 0.321 x 0.305 x 0.249 | 14.8k | 0.6 MB |
| vintage_grandfather_clock_01 | Vintage Grandfather Clock 01: decorative, appliances, rigged, vintage, antique | 0.626 x 2.191 x 0.427 | 8.6k | 1.3 MB |
| vintage_lighter | Vintage Lighter: collection: project_lighthouse, props, tools, metal, scratched | 0.08 x 0.065 x 0.014 | 3.4k | 0.4 MB |
| vintage_oil_lamp | Vintage Oil Lamp: lighting, decorative, lamp, oil, antique | 0.22 x 0.802 x 0.22 | 7.2k | 0.4 MB |
| vintage_radio_transceiver | Vintage Radio Transceiver: appliances, electronics, collection: project_lighthouse, military, army | 0.574 x 0.434 x 0.413 | 42.4k | 1.6 MB |
| vintage_suitcase | Vintage Suitcase: decorative, props, vintage, old, hand made | 1.608 x 0.568 x 0.239 | 16.5k | 0.9 MB |
| vintage_telephone_wall_clock | Vintage Telephone Wall Clock: props, decorative, wall decoration, collection: project_lighthouse, old | 0.343 x 0.501 x 0.193 | 15.9k | 0.7 MB |
| wall_clock | Wall Clock: collection: project_lighthouse, decorative, appliances, time, timepiece | 0.32 x 0.32 x 0.047 | 3.7k | 0.2 MB |
| water_manhole_cover | Water Manhole Cover: industrial, structures, collection: hidden_alley, infrastructure, drainage | 0.691 x 0.068 x 0.691 | 6.3k | 0.6 MB |
| watering_can_metal_01 | Watering Can Metal 01: containers, tools, props, collection: the_shed, metal | 0.191 x 0.197 x 0.452 | 11.8k | 0.7 MB |
| wicker_basket_01 | Wicker Basket 01: containers, decorative, collection: the_shed, wood, wicker | 0.383 x 0.117 x 0.295 | 22.3k | 0.7 MB |
| wine_bottles_01 | Wine Bottles 01: props, containers, dishes, wine, drink | 0.676 x 0.331 x 0.081 | 28.8k | 1.1 MB |
| wooden_bookshelf_worn | Wooden Bookshelf Worn: furniture, shelves, collection: the_shed, old, wooden | 1.374 x 2.063 x 0.581 | 10.1k | 3.2 MB |
| wooden_bowl_01 | Wooden Bowl 01: props, decorative, dishes, bowl, wooden | 0.313 x 0.094 x 0.309 | 14.1k | 0.5 MB |
| wooden_broom | Wooden Broom: collection: project_lighthouse, props, tools, cleaning, janitorial | 0.49 x 1.454 x 0.113 | 14.3k | 1.0 MB |
| wooden_bucket_01 | Wooden Bucket 01: props, containers, collection: smugglers_cove, wooden, bucket | 0.367 x 0.55 x 0.342 | 5.1k | 0.5 MB |
| wooden_candlestick | Wooden Candlestick: decorative, lighting, old, antique, vintage | 0.097 x 0.22 x 0.099 | 213.0k | 1.9 MB |
| wooden_crate_01 | Wooden Crate 01: containers, collection: smugglers_cove, vintage, wood, old | 0.825 x 0.35 x 0.409 | 6.6k | 0.5 MB |
| wooden_cutting_board | Wooden Cutting Board: props, food, culinary, cooking, kitchen | 0.45 x 0.041 x 0.247 | 3.5k | 0.5 MB |
| wooden_ladder | Wooden Ladder: collection: project_lighthouse, tools, industrial, scaffolding, steps | 0.959 x 1.335 x 0.5 | 8.5k | 0.7 MB |
| wooden_lantern_01 | Wooden Lantern 01: props, lighting, collection: smugglers_cove, lantern, wooden | 0.221 x 0.53 x 0.235 | 8.3k | 0.7 MB |
| wooden_picnic_table | Wooden Picnic Table: furniture, seating, table, vintage, old | 2.241 x 0.746 x 3.022 | 10.2k | 0.9 MB |
| wooden_spoon | Wooden Spoon: props, dishes, cutlery, spoon, kitchen | 0.087 x 0.025 x 0.278 | 6.6k | 0.5 MB |
| wooden_stool_01 | Wooden Stool 01: seating, furniture, collection: the_shed, old, worn | 0.425 x 0.437 x 0.442 | 10.9k | 0.7 MB |
| wooden_stool_02 | Wooden Stool 02: seating, furniture, old, wooden, vintage | 0.265 x 0.182 x 0.183 | 11.1k | 0.8 MB |
| yellow_onion | Yellow Onion: props, food, culinary, kitchen, cooking | 0.072 x 0.086 x 0.069 | 5.4k | 0.4 MB |

### Parts

- **Camera_01**: Camera_01_strap, Camera_01
- **CoffeeCart_01**: CoffeeCart_01_cart, CoffeeCart_01_props, CoffeeCart_01_mugs
- **Lantern_01**: Lantern_01, Lantern_01_glass
- **alarm_clock_01**: alarm_clock_01, houd_hand, minute_hand, second_hand
- **anthurium_botany_01**: anthurium_botany_01_a, anthurium_botany_01_b, anthurium_botany_04_d, anthurium_botany_01_c, anthurium_botany_05_e, anthurium_botany_06_f
- **bananas**: bananas_bunch, bananas_c, bananas_d, bananas_a, bananas_b
- **binder_notebook**: binder_notebook, binder_notebook_closed
- **book_encyclopedia_set_01**: book_encyclopedia_set_01_book01, book_encyclopedia_set_01_book02, book_encyclopedia_set_01_book03, book_encyclopedia_set_01_book04, book_encyclopedia_set_01_book05, book_encyclopedia_set_01_book06, book_encyclopedia_set_01_book07, book_encyclopedia_set_01_book08, book_encyclopedia_set_01_book09, book_encyclopedia_set_01_book10, book_encyclopedia_set_01_book11, book_encyclopedia_set_01_book12, book_encyclopedia_set_01_book13, book_encyclopedia_set_01_book14, book_encyclopedia_set_01_book15, book_encyclopedia_set_01_book16, book_encyclopedia_set_01_book17, book_encyclopedia_set_01_book18, book_encyclopedia_set_01_book19, book_encyclopedia_set_01_book20
- **brass_candleholders**: brass_candleholder_03, brass_candleholder_02, brass_candleholder_01
- **brass_diya_lantern**: brass_diya_lantern_connection, brass_diya_lantern, brass_diya_lantern_chain
- **brass_goblets**: brass_goblet_01, brass_goblet_02, brass_goblet_03
- **calathea_orbifolia_01**: calathea_orbifolia_01_a, calathea_orbifolia_01_b, calathea_orbifolia_01_c, calathea_orbifolia_01_d, calathea_orbifolia_01_e
- **cassette_player**: cassette_player_body, cassette_player_tape
- **ceiling_fan**: ceiling_fan, ceiling_fan_blades
- **chess_set**: piece_rook_white_01, piece_pawn_white_01, piece_bishop_white_01, piece_queen_white, piece_king_white, piece_knight_white_01, board, piece_knight_white_02, piece_rook_white_02, piece_bishop_white_02, piece_pawn_white_02, piece_pawn_white_03, piece_pawn_white_04, piece_pawn_white_05, piece_pawn_white_06, piece_pawn_white_07, piece_pawn_white_08, piece_rook_black_01, piece_pawn_black_01, piece_bishop_black_01, piece_queen_black, piece_king_black, piece_knight_black_01, piece_knight_black_02, piece_rook_black_02, piece_bishop_black_02, piece_pawn_black_02, piece_pawn_black_03, piece_pawn_black_04, piece_pawn_black_05, piece_pawn_black_06, piece_pawn_black_07, piece_pawn_black_08
- **classic_laptop**: classic_laptop_stand, classic_laptop, classic_laptop_screen
- **covered_car**: covered_car_wheel_01, covered_car_wheel_02, covered_car_wheel_03, covered_car_wheel_04, covered_car
- **dandelion_01**: dandelion_01_a_LOD0, dandelion_01_b_LOD0, dandelion_01_c_LOD0, dandelion_01_d_LOD0, dandelion_01_e_LOD0
- **dining_table**: dining_table, dining_table_cloth
- **dutch_ship_medium**: dutch_ship_medium_rigging, dutch_ship_medium_hull, dutch_ship_medium_sails
- **electric_stove**: stovetop, sheet, hinge_bottom_attachment_left, hinge_bottom_rotator_left, hinge_top_rotator_left, hinge_top_attachment_left, grid, dial_1, handle_bottom_attachment, door_top, dial_2, dial_3, dial_4, dial_5, dial_6, hinge_top_attachment_right, hinge_bottom_attachment_right, hinge_bottom_rotator_right, hinge_top_rotator_right
- **exterior_aircon_unit**: exterior_aircon_unit, exterior_aircon_unit_rusted
- **fancy_picture_frame_01**: fancy_picture_frame_01, fancy_picture_frame_01_canvas
- **fern_02**: fern_02_b, fern_02_c, fern_02_a, fern_02_d
- **fir_sapling**: fir_sapling_a, fir_sapling_b, fir_sapling_c
- **fir_sapling_medium**: fir_sapling_medium_a_LOD0, fir_sapling_medium_b_LOD0, fir_sapling_medium_c_LOD0
- **fire_hydrant**: fire_hydrant, fire_hydrant_cap_01, fire_hydrant_cap_02, fire_hydrant_cap_03, fire_hydrant_chain, fire_hydrant_aged, fire_hydrant_cap_01_aged, fire_hydrant_cap_02_aged, fire_hydrant_cap_03_aged, fire_hydrant_chain_aged
- **football**: football_deflated, football_inflated
- **garden_hose_wall_mounted_01**: garden_hose_wall_bracket, garden_hose
- **grass_bermuda_01**: grass_bermuda_01_dead_a, grass_bermuda_01_dead_b, grass_bermuda_01_flattened_a, grass_bermuda_01_medium_a, grass_bermuda_01_medium_b, grass_bermuda_01_medium_c, grass_bermuda_01_medium_d, grass_bermuda_01_medium_e, grass_bermuda_01_medium_f, grass_bermuda_01_seedling_a, grass_bermuda_01_seedling_b, grass_bermuda_01_seedling_c, grass_bermuda_01_seedling_d, grass_bermuda_01_single_a, grass_bermuda_01_single_b, grass_bermuda_01_small_a, grass_bermuda_01_small_b, grass_bermuda_01_small_c, grass_bermuda_01_small_d, grass_bermuda_01_small_e, grass_bermuda_01_small_f
- **grass_medium_01**: grass_medium_01_small_a_LOD0, grass_medium_01_large_b_LOD0, grass_medium_01_mid_b_LOD0, grass_medium_01_tall_b_LOD0, grass_medium_01_tall_a_LOD0, grass_medium_01_tall_c_LOD0, grass_medium_01_small_b_LOD0, grass_medium_01_mid_c_LOD0, grass_medium_01_mid_a_LOD0, grass_medium_01_large_a_LOD0, grass_medium_01_large_c_LOD0, grass_medium_01_tiny_c_LOD0, grass_medium_01_tiny_a_LOD0, grass_medium_01_tiny_b_LOD0, grass_medium_01_tiny_d_LOD0, grass_medium_01_tiny_e_LOD0, grass_medium_01_tiny_f_LOD0
- **large_iron_gate**: large_iron_gate_right_door, large_iron_gate_bolt, large_iron_gate_left_door, large_iron_gate
- **mantel_clock_01**: mantel_clock_01, mantel_clock_01_glass
- **metal_trash_can**: metal_trash_can_handle_left, metal_trash_can_lid, metal_trash_can, metal_trash_can_handle_right, metal_trash_can_rust, metal_trash_can_rust_handle_left, metal_trash_can_rust_handle_right, metal_trash_can_rust_lid
- **modular_chainlink_fence**: modular_chainlink_fence_door_latch, modular_chainlink_fence_door_gate, modular_chainlink_fence_corner_outer, modular_chainlink_fence_start_01_corner_01, modular_chainlink_post_middle, modular_chainlink_fence_end_01, modular_chainlink_fence_end_02, modular_chainlink_fence_door_frame, modular_chainlink_fence_bar_bracket_01, modular_chainlink_fence_post_bracket_02, modular_chainlink_fence_bar_bracket_02, modular_chainlink_fence_post_bracket_01, modular_chainlink_fence_double, modular_chainlink_fence, modular_chainlink_fence_post_bracket_03, modular_chainlink_fence_bar_bracket_03, modular_chainlink_fence_post, modular_chainlink_fence_corner_support, modular_chainlink_fence_corner_inner, modular_chainlink_fence_start_01_corner_02
- **modular_electric_cables**: cable_straight_medium, cable_straight_short, cable_mount, cable_end, cable_straight_long, cable_scurve_1, cable_scurve_4, cable_turn_long, cable_turn_short, cable_corner_towards, cable_10cm, cable_5cm, cable_2cm, cable_scurve_2, cable_scurve_3, cable_bridge_2, cable_bridge_3, cable_bridge_1, cable_corner_away, cable_3way_junction, cable_double, cable_double_10cm, cable_double_alt_long, cable_double_alt_short, cable_double_alt_turn, cable_double_end, cable_double_junction, cable_double_mount, cable_double_scurve, cable_double_turn_long, cable_double_turn_short, cable_double_uturn, cable_to_double_1, cable_to_double_2, cable_to_double_3, cable_to_double_4, cable_box_3way, cable_box_4way, cable_box_double, cable_box_double_to_single, cable_box_double_to_single_2, cable_box_turn, cable_lightswitch, cable_lightswitch_2, cable_lightswitch_double, cable_plug_4x, cable_plug_covered, cable_plug_covered_2, cable_switch
- **modular_electricity_poles**: bolt_large, bolt_small, cap, connection_large_01, connection_large_02, connection_large_offset_01, connection_large_offset_02, connection_single_01, connection_single_02, connection_single_03, connection_small_01, connection_small_02, fastener, fastener_bolt, fastener_connection, fastener_loop, fastener_nut, fuse_01, fuse_02, insulator_01, insulator_02, insulator_03, insulator_cable_01, insulator_cable_02, insulator_cable_03, insulators_large, insulators_small, nail, nail_bent, nut, pole, pole_large, pole_small, ring_large, ring_small, support_large_01, support_large_02, support_large_offset_01, support_large_offset_02, support_small_01, support_small_02, transformer_01, transformer_02, preset_03_bolt_small_01, preset_03_bolt_small_02, preset_03_bolt_small_03, preset_03_bolt_small_04, preset_03_bolt_small_05, preset_03_bolt_small_06, preset_03_cap, preset_03_connection_large_offset_01, preset_03_connection_single_01, preset_03_connection_small_01_02, preset_03_fuse_01, preset_03_nail_bent, preset_03_pole, preset_03_ring_large_01, preset_03_ring_large_02, preset_03_ring_small_01, preset_03_ring_small_02, preset_03_ring_small_03, preset_03_ring_small_04, preset_03_transformer_01, preset_02_cap, preset_02_connection_large_01, preset_02_connection_single_01, preset_02_connection_single_01_02, preset_02_connection_small_01, preset_02_pole, preset_02_ring_large, preset_02_ring_large_02, preset_02_ring_small_01, preset_02_ring_small_02, preset_02_ring_small_03, preset_02_ring_small_04, preset_02_ring_small_05, preset_01_bolt_small_01, preset_01_bolt_small_02, preset_01_bolt_small_03, preset_01_bolt_small_04
- **modular_fire_escape**: modular_fire_escape_railing_middle, modular_fire_escape_platform_railing, modular_fire_escape_platform_middle, modular_fire_escape_stairs, modular_fire_escape_ladder_bottom, modular_fire_escape_railing_bottom, modular_fire_escape_platform_bottom
- **modular_metal_gutter**: modular_metal_gutter_outlet, modular_metal_gutter_coupler, modular_metal_gutter_funnel, modular_metal_gutter_bend, modular_metal_gutter_bracing, modular_metal_gutter_gutter_plug, modular_metal_gutter, modular_metal_gutter_gutter_bracing, modular_metal_gutter_corner, modular_metal_gutter_shower_receiver, modular_metal_gutter_gutter_coupler, modular_metal_gutter_section
- **modular_street_seating**: crossbar, legs_double, legs_single, suspended_support_01, suspended_support_02, back_support_r, back_support_l, arm_rest_01, arm_rest_02, seat, seat_back, connector_60, connector_45, connector_90, connector_30, seat_bench
- **modular_urban_apartments_facade**: door_angled_small_01, door_centered_small_01, door_centered_large_01, door_angled_large_01, door_offset_small_01, door_offset_small_02, door_centered_small_02, door_window_small_01, door_window_small_05, door_window_small_09, door_window_small_03, door_window_small_07, door_window_small_011, door_offset_small_04, door_offset_small_03, door_window_small_02, door_window_small_04, door_window_small_06, door_window_small_08, door_window_small_010, door_window_small_012, cornice_end_02, cornice_end_01, cornice_standard_standard_01, cornice_standard_angled_large_01, cornice_standard_angled_small_01, cornice_standard_corner_large_01, cornice_standard_corner_large_02, cornice_standard_corner_small_01, cornice_standard_corner_small_02, cornice_pier_angled_01, cornice_pier_corner_01, cornice_pier_standard_01, cornice_pier_corner_02, crown_standard_angled_large_01, crown_standard_standard_01, crown_standard_angled_small_01, crown_end_02, crown_end_01, crown_standard_corner_large_01, crown_standard_corner_large_02, crown_standard_corner_small_01, crown_standard_corner_small_02, crown_pier_pedestal_01, crown_pier_corner_01, crown_pier_angled_01, crown_pier_corner_02, dado_end_02, dado_end_01, dado_door_centered_large_01, dado_door_centered_small_01, dado_door_angled_large_01, dado_door_angled_small_01, dado_door_centered_small_02, dado_door_offset_small_01, dado_door_offset_small_02, dado_door_window_small_01, dado_standard_standard_01, dado_standard_angled_large_01, dado_standard_angled_small_01, dado_standard_corner_large_01, dado_standard_corner_large_02, dado_standard_corner_small_01, dado_standard_corner_small_02, dado_pier_pedestal_01, dado_pier_angled_01, dado_pier_corner_01, dado_pier_corner_02, wall_door_centered_large_01, wall_door_angled_large_01, wall_door_angled_small_01, wall_window_angled_large_01, wall_window_angled_small_01, wall_window_centered_large_01, wall_window_centered_large_02, wall_window_angled_small_02, wall_window_angled_large_02, wall_window_centered_large_03, wall_window_centered_double_03, wall_window_centered_double_02
- **moss_01**: moss_01_c_LOD0, moss_01_d_LOD0, moss_01_e_LOD0, moss_01_f_LOD0, moss_01_b_LOD0, moss_01_g_LOD0, moss_01_a_LOD0, moss_01_h_LOD0, moss_01_i_LOD0, moss_01_j_LOD0, moss_01_tall_a_LOD0, moss_01_tall_b_LOD0
- **mounted_fluorescent_lights**: mounted_fluorescent_lights_a, mounted_fluorescent_lights_f, mounted_fluorescent_lights_d, mounted_fluorescent_lights_b, mounted_fluorescent_lights_g, mounted_fluorescent_lights_e, mounted_fluorescent_lights_c
- **multi_cleaner_bottle**: multi_cleaner_bottle, multi_cleaner_bottle_sticker
- **nettle_plant**: nettle_plant_medium_a_LOD0, nettle_plant_medium_b_LOD0, nettle_plant_small_a_LOD0, nettle_plant_small_b_LOD0, nettle_plant_tall_a_LOD0, nettle_plant_tall_b_LOD0
- **office_notepads**: office_notepads_yellow_sheet, office_notepads_yellow_pad, office_notepads_note_stack, office_notepads_sticky_stack, office_notepads_sticky_sheet, office_notepads_note_sheet, office_notepads_a4_stack, office_notepads_a4_a, office_notepads_a4_b, office_notepads_a4_c
- **outdoor_table_chair_set_01**: outdoor_table_chair_set_01_chair_01, outdoor_table_chair_set_01_table, outdoor_table_chair_set_01_chair_02
- **pachira_aquatica_01**: pachira_aquatica_01_bark_a, pachira_aquatica_01_bark_b, pachira_aquatica_01_bark_c, pachira_aquatica_01_bark_d, pachira_aquatica_01_leaves_a, pachira_aquatica_01_leaves_b, pachira_aquatica_01_leaves_c, pachira_aquatica_01_leaves_d
- **painted_wooden_nightstand**: painted_wooden_nightstand, painted_wooden_nightstand_drawer
- **periwinkle_plant**: periwinkle_plant_04_LOD0, periwinkle_plant_06_LOD0, periwinkle_plant_03_LOD0, periwinkle_plant_02_LOD0, periwinkle_plant_05_LOD0, periwinkle_plant_01_LOD0
- **pine_sapling_medium**: pine_sapling_medium_a_LOD0, pine_sapling_medium_b_LOD0, pine_sapling_medium_c_LOD0
- **pine_sapling_small**: pine_sapling_small_b, pine_sapling_small_a, pine_sapling_small_c
- **pocket_watch**: pocket_watch_button, pocket_watch_frame, pocket_watch_hand_hours, pocket_watch_ring, pocket_watch_hand_secondes, pocket_watch_hand_minutes
- **portable_cassette_player**: portable_cassette_player_lid, portable_cassette_player, portable_cassette_player_casette
- **pot_enamel_01**: pot_enamel_01_lid, pot_enamel_01_base
- **potted_plant_01**: potted_plant_01_stem, potted_plant_01_pebbles, potted_plant_01_pot, potted_plant_01_leaves
- **potted_plant_02**: potted_plant_02_pot, potted_plant_02_leaves, potted_plant_02_dirt
- **potted_plant_04**: potted_plant_04_ground, potted_plant_04_dirt, potted_plant_04_plant, potted_plant_04_pot
- **pull_chain_light_socket**: pull_chain_light_socket, pull_chain_light_socket_chain
- **rock_moss_set_01**: rock_moss_set_01_rock01, rock_moss_set_01_rock02, rock_moss_set_01_rock03, rock_moss_set_01_rock04, rock_moss_set_01_rock05, rock_moss_set_01_rock06
- **rollershutter_door**: rollershutter_door, rollershutter_door_graffiti
- **rollershutter_window_01**: rollershutter_window_01, rollershutter_window_01_graffiti
- **round_wooden_table_01**: round_wooden_table_01, round_wooden_table_01_bolts
- **rubber_boots**: rubber_boots_l, rubber_boots_r, rubber_boots_dirty_l, rubber_boots_dirt_r
- **searsia_lucida**: searsia_lucida_a_LOD0, searsia_lucida_b_LOD0, searsia_lucida_c_LOD0, searsia_lucida_d_LOD0, searsia_lucida_e_LOD0, searsia_lucida_f_LOD0, searsia_lucida_g_LOD0
- **security_light**: security_light, security_light_glass
- **sofa_02**: sofa_02_Base, sofa_02_Seat
- **stationery_supplies**: stationery_supplies_pen_red, stationery_supplies_pencilcup, stationery_supplies_eraser, stationery_supplies_pencil_new_a, stationery_supplies_pencil_new_b, stationery_supplies_pencil_used, stationery_supplies_pencil_old, stationery_supplies_pen_fancy, stationery_supplies_pen_blue
- **tea_set_01**: tea_set_01_plate_large_square_01, tea_set_01_cup_small_01, tea_set_01_saucer_circular_03, tea_set_01_plate_large_circular_03, tea_set_01_sugar_cup_01, tea_set_01_teapot_01, tea_set_01_cup_small_02, tea_set_01_saucer_circular_04, tea_set_01_sugar_cup_01_lid, tea_set_01_teapot_01_lid
- **throw_pillows_01**: throw_pillows_01_pillow02, throw_pillows_01_pillow01
- **treasure_chest**: treasure_chest_bottom, treasure_chest_lid, treasure_chest_handle_left, treasure_chest_handle_right, treasure_chest_lock
- **vintage_cabinet_01**: vintage_cabinet_01_body, vintage_cabinet_01_door_02, vintage_cabinet_01_door_01, vintage_cabinet_01_door_03, vintage_cabinet_01_door_04, vintage_cabinet_01_door_05, vintage_cabinet_01_door_06, vintage_cabinet_01_door_07
- **vintage_grandfather_clock_01**: vintage_grandfather_clock_01_Body, vintage_grandfather_clock_01_HourHand, vintage_grandfather_clock_01_MinuteHand
- **vintage_lighter**: vintage_lighter_body, vintage_lighter_flintstone, vintage_lighter_hammer, vintage_lighter_hinge
- **vintage_oil_lamp**: vintage_oil_lamp_glass, vintage_oil_lamp, vintage_oil_lamp_flame
- **vintage_radio_transceiver**: vintage_radio_transceiver, vintage_radio_transceiver_dial, vintage_radio_transceiver_cable, vintage_radio_transceiver_antenna, vintage_radio_transceiver_antenna_plug_a, vintage_radio_transceiver_antenna_plug_b, vintage_radio_transceiver_microphone, vintage_radio_transceiver_microphone_plug, vintage_radio_transceiver_morse_key_arm, vintage_radio_transceiver_morse_key_base, vintage_radio_transceiver_morse_key_plug, vintage_radio_transceiver_speaker, vintage_radio_transceiver_speaker_plug, vintage_radio_transceiver_cables
- **vintage_suitcase**: vintage_suitcase_01_bottom, vintage_suitcase_01_clasp, vintage_suitcase_01_handle, vintage_suitcase_01_top, vintage_suitcase_02_bottom, vintage_suitcase_02_clasp, vintage_suitcase_02_handle, vintage_suitcase_02_top
- **wall_clock**: wall_clock_minute_hand, wall_clock_second_hand, wall_clock_hours_hand, wall_clock
- **water_manhole_cover**: water_manhole_cover_frame, water_manhole_cover
- **wine_bottles_01**: wine_bottles_01_bordeaux, wine_bottles_01_alsace, wine_bottles_01_burgundy, wine_bottles_01_champagne
- **wooden_broom**: wooden_broom_bristles, wooden_broom_handle, wooden_broom
- **wooden_bucket_01**: wooden_bucket_01, wooden_bucket_01_handle
- **wooden_crate_01**: wooden_crate_01_lid, wooden_crate_01, wooden_crate_01_latch
- **wooden_ladder**: wooden_ladder_supports, wooden_ladder_steps
- **wooden_lantern_01**: wooden_lantern_01, wooden_lantern_01_door, wooden_lantern_01_handle

## Surfaces

| id | what | one tile (m) | res | disk |
| --- | --- | --- | --- | --- |
| asphalt_02 | Asphalt 02: terrain, road, man made, outdoor, floor | 3 x 3 | 2k | 4.9 MB |
| asphalt_04 | Asphalt 04: man made, outdoor, road, rough, weathered | 4.04 x 4.04 | 2k | 3.5 MB |
| bark_brown_02 | Bark Brown 02: wood, outdoor, natural, bark, tree | 1 x 1 | 2k | 3.1 MB |
| beige_wall_001 | Beige Wall 001: man made, wall, plaster, outdoor, indoor | 3 x 3 | 2k | 1.2 MB |
| blue_metal_plate | Blue Metal Plate: metal, industrial, scratched, metal sheet, painted | 2.5 x 2.5 | 2k | 0.3 MB |
| blue_painted_planks | Blue Painted Planks: wood, wall, man made, dirty, planks | 1 x 1 | 2k | 2.4 MB |
| brick_wall_001 | Brick Wall 001: brick, man made, outdoor, indoor, clean | 3 x 3 | 2k | 2.2 MB |
| brown_leather | Brown Leather: fabric, leather, brown, chair, seat | 0.4 x 0.4 | 2k | 3.8 MB |
| brown_mud_02 | Brown Mud 02: terrain, natural, outdoor, mud, dirt | 1.3 x 1.3 | 2k | 3.5 MB |
| brown_planks_03 | Brown Planks 03: wood, man made, indoor, outdoor, clean | 1 x 1 | 2k | 2.3 MB |
| clay_floor_001 | Clay Floor 001: floor, man made, plaster-concrete, dirty, flat | 2 x 2 | 2k | 0.8 MB |
| cobblestone_01 | Cobblestone 01: floor, man made, outdoor, dirty, cobblestone | 2.4 x 2.4 | 2k | 2.0 MB |
| cobblestone_floor_08 | Cobblestone Floor 08: road, floor, man made, dirty, cobblestone | 2 x 2 | 2k | 3.2 MB |
| concrete_floor_02 | Concrete Floor 02: concrete, plaster-concrete, dirty, man made, outdoor | 2 x 2 | 2k | 3.3 MB |
| concrete_floor_worn_001 | Concrete Floor Worn 001: floor, man made, indoor, dirty, concrete | 3 x 3 | 2k | 1.7 MB |
| concrete_pavement | Concrete Pavement: floor, man made, concrete, plaster-concrete, rough | 1.8 x 1.8 | 2k | 4.1 MB |
| corrugated_iron | Corrugated Iron: man made, roofing, wall, metal, corrugated | 1.12 x 1.12, metal | 2k | 1.7 MB |
| corrugated_iron_02 | Corrugated Iron 02: man made, wall, metal, metallic, metal sheet | 2.7 x 2.7, metal | 2k | 1.6 MB |
| cotton_jersey | Cotton Jersey: fabric, cotton, stretchy, beige, rough | 0.264 x 0.264, metal | 2k | 3.6 MB |
| curly_teddy_natural | Curly Teddy Natural: fabric, fur, beige, fluffy, blanket | 0.336 x 0.331, metal | 2k | 1.4 MB |
| damp_beach_sand | Damp Beach Sand: outdoor, natural, wet, beach, sandy | 2 x 2 | 2k | 2.5 MB |
| dark_paneled_wood | Dark Paneled Wood: wood, rough, painted wood, lacquered, paneling | 1.4 x 1.4 | 2k | 2.3 MB |
| dark_wood | Dark Wood: wood, indoor, brown, wooden, cabinet | 2 x 2 | 2k | 1.2 MB |
| decrepit_wallpaper | Decrepit Wallpaper: wall, man made, weathered, discolored, peeling | 2.5 x 2.5 | 2k | 1.6 MB |
| denim_fabric_03 | Denim Fabric 03: fabric, denim, jeans, light, blue | 0.271 x 0.271, metal | 2k | 4.7 MB |
| dirt_floor | Dirt Floor: outdoor, natural, terrain, collection: verdant_trail, dirt | 2.07 x 2.07 | 2k | 3.5 MB |
| dirty_carpet | Dirty Carpet: floor, fabric, carpet, dirty, textile  | 0.6 x 0.6 | 2k | 4.2 MB |
| distressed_painted_planks | Distressed Painted Planks: man made, wood, weathered, old, planks | 1.6 x 1.6 | 2k | 0.4 MB |
| fabric_leather_02 | Fabric Leather 02: fabric, leather, couch, seat, upholstery | 0.5 x 0.5 | 2k | 3.8 MB |
| floor_tiles_06 | Floor Tiles 06: floor, indoor, clean, man made, marble | 3 x 3 | 2k | 0.6 MB |
| floral_jacquard | Floral Jacquard: fabric, jacquard, decorative, dark, pattern | 0.253 x 0.384, metal | 2k | 2.9 MB |
| forest_leaves_02 | Forest Leaves 02: outdoor, terrain, natural, moss, sticks | 3.001 x 3.001 | 2k | 4.9 MB |
| forrest_ground_01 | Forest Ground 01: terrain, outdoor, natural, grass, twigs | 2 x 2 | 2k | 4.7 MB |
| ganges_river_pebbles | Ganges River Pebbles: natural, rock, outdoor, terrain, rough | 2.16 x 2.16 | 2k | 2.9 MB |
| gingham_check | Gingham Check: fabric, cotton, checker, green, table cloth | 0.284 x 0.297, metal | 2k | 4.5 MB |
| granite_tile | Granite Tile: floor, man made, granite, tiles, tiled | 2.3 x 2.3 | 2k | 1.7 MB |
| granite_wall | Granite Wall: wall, outdoor, granite, granite blocks, rough | 1.9 x 1.9 | 2k | 2.9 MB |
| gravel_ground_01 | Gravel Ground 01: terrain, outdoor, natural, gravel, pathway | 3 x 3 | 2k | 4.5 MB |
| green_rough_planks | Green Rough Planks: wood, outdoor, man made, dirty, wall | 1.5 x 1.5 | 2k | 2.0 MB |
| grey_plaster | Grey Plaster: plaster, outdoor, indoor, man made, wall | 1 x 1 | 2k | 3.7 MB |
| herringbone_parquet | Herringbone Parquet: man made, floor, wood, smooth, coated | 3.4 x 3.4 | 2k | 1.2 MB |
| hessian_230 | Hessian 230: fabric, hessian, burlap, rough, brown | 0.269 x 0.267, metal | 2k | 3.9 MB |
| interior_tiles | Interior Tiles: floor, man made, tiles, tiled, indoor flooring | 1.9 x 1.9 | 2k | 0.9 MB |
| knitted_fleece | Knitted Fleece: fabric, knitted, fleece, wool, brown | 0.266 x 0.27, metal | 2k | 4.4 MB |
| leafy_grass | Leafy Grass: outdoor, floor, grass, green, nature | 2 x 2 | 2k | 5.2 MB |
| leather_white | Leather White: fabric, leather, white, smooth, new | 0.3 x 0.3 | 2k | 3.4 MB |
| long_white_tiles | Long White Tiles: floor, man made, wall, weathered, chipped | 1.27 x 1.27 | 2k | 1.1 MB |
| marble_01 | Marble 01: floor, man made, indoor, clean, wall | 1.5 x 1.5 | 2k | 0.4 MB |
| marble_mosaic_tiles | Marble Mosaic Tiles: floor, man made, tiles, ceramic, mosaic | 2 x 2 | 2k | 3.1 MB |
| metal_plate | Metal Plate: metal, floor, man made, indoor, outdoor | 0.5 x 0.5, metal | 2k | 2.0 MB |
| oak_veneer_01 | Oak Veneer 01: wood, raw wood, natural, veneer, oak | 1.83 x 1.83 | 2k | 2.2 MB |
| oak_veneer_05 | Oak Veneer 05: wood, raw wood, natural grain, grain, natural wood grain | 1 x 1 | 2k | 0.9 MB |
| old_wood_floor | Old Wood Floor: outdoor, man made, floor, wood, dirty | 3 x 3 | 2k | 1.8 MB |
| old_wooden_floor_02 | Old Wooden Floor 02: wood, hardwood, hardwood floors, wooden flooring , wooden planks | 2.03 x 2.03 | 2k | 1.4 MB |
| painted_metal_shutter | Painted Metal Shutter: man made, metal, weathered, worn, dirty | 2 x 2 | 2k | 1.5 MB |
| painted_plaster_wall | Painted Plaster Wall: wall, plaster-concrete, outdoor, rough, weathered | 2 x 2 | 2k | 2.6 MB |
| pavement_02 | Pavement 02: outdoor, man made, floor, plaster-concrete, plaster | 2.12 x 2.12 | 2k | 3.7 MB |
| plywood | Plywood: wood, clean, man made, natural, raw wood | 0.5 x 0.5 | 2k | 3.3 MB |
| red_brick_03 | Red Brick 03: outdoor, wall, clean, man made, brick | 1 x 1 | 2k | 3.4 MB |
| red_laterite_soil_stones | Red Laterite Soil Stones: outdoor, natural, terrain, rock, road | 2 x 2 | 2k | 4.4 MB |
| red_mud_stones | Red Mud Stones: terrain, outdoor, natural, mud, dirt | 1.5 x 1.5 | 2k | 4.3 MB |
| red_plaster_weathered | Red Plaster Weathered: outdoor, man made, wall, dirty, plaster-concrete | 2 x 2 | 2k | 1.9 MB |
| ribbed_corduroy | Ribbed Corduroy: fabric, corduroy, green, striped, textile  | 0.266 x 0.267, metal | 2k | 4.2 MB |
| rocks_ground_09 | Rocks Ground 09: terrain, natural, outdoor, rough, rock | 3 x 3 | 2k | 4.5 MB |
| rough_linen | Rough Linen: fabric, cotton, hessian, blue, fine | 0.271 x 0.271, metal | 2k | 4.3 MB |
| rounded_square_tiled_wall | Rounded Square Tiled Wall: wall, tiles, rounded square, ceramic, building facade | 2 x 2 | 2k | 1.9 MB |
| rust_coarse_01 | Rust Coarse 01: metal, outdoor, man made, dirty, wall | 2.2 x 2.2 | 2k | 2.8 MB |
| rusty_metal_02 | Rusty Metal 02: metal, man made, dirty, wall, indoor | 1 x 1 | 2k | 1.5 MB |
| smooth_concrete_floor | Smooth Concrete Floor: floor, indoor, concrete, plaster-concrete, worn | 2 x 2 | 2k | 1.9 MB |
| snow_01 | Snow 01: terrain, natural, outdoor, snow, rough | 2 x 2 | 2k | 2.9 MB |
| snow_02 | Snow 02: terrain, natural, outdoor, snow, uneven | 2 x 2 | 2k | 2.4 MB |
| snow_03 | Snow 03: terrain, natural, snow, dirty, outdoor | 2 x 2 | 2k | 4.0 MB |
| snow_05 | Snow 05: terrain, snow, outdoor, dirty, road | 3 x 3 | 2k | 3.9 MB |
| sparse_grass | Sparse Grass: floor, natural, grass, nature, sparse | 2 x 2 | 2k | 4.4 MB |
| terrazzo_tiles | Terrazzo Tiles: tiles, floor, home decor, flooring, terrazzo | 2 x 2 | 2k | 1.6 MB |
| velour_velvet | Velour Velvet: fabric, velvet, red, luxury, royal | 0.284 x 0.273, metal | 2k | 3.0 MB |
| white_plaster_02 | White Plaster 02: plaster-concrete, wall, man made, outdoor, indoor | 1 x 1 | 2k | 3.5 MB |
| white_rough_plaster | White Rough Plaster: plaster-concrete, man made, wall, outdoor, indoor | 1 x 1 | 2k | 2.8 MB |
| wood_floor | Wood Floor: floor, wood, man made, clean, wooden | 1.7 x 1.7 | 2k | 1.3 MB |
| wood_floor_worn | Wood Floor Worn: floor, wood, man made, old, weathered | 2 x 2 | 2k | 1.4 MB |
| wood_table_001 | Wood Table 001: wood, clean, man made, table, varnished | 1.5 x 1.5 | 2k | 1.8 MB |
| wooden_panels | Wooden Panels: wood, man made, rough, paneling, lacquered | 2.1 x 2.1 | 2k | 1.0 MB |
| wool_boucle | Wool Boucle: fabric, wool, knitted, checker, blanket | 0.315 x 0.39, metal | 2k | 3.3 MB |
| yellow_plaster | Yellow Plaster: wall, plaster-concrete, man made, indoor, outdoor | 2 x 2 | 2k | 1.3 MB |

## Skies (HDRI)

| id | what | res | disk |
| --- | --- | --- | --- |
| artist_workshop | Artist Workshop: indoor, urban, midday, low contrast, natural light | 1k | 1.6 MB |
| bathroom | Bathroom: indoor, urban, medium contrast, artificial light, bath | 1k | 1.5 MB |
| brown_photostudio_02 | Brown Photostudio 02: urban, studio, indoor, artificial light, natural light | 1k | 1.6 MB |
| cabin | Cabin: indoor, urban, high contrast, artificial light, bed | 1k | 1.6 MB |
| carpentry_shop_02 | Carpentry Shop 02: indoor, urban, high contrast, artificial light, lamp | 1k | 1.7 MB |
| cobblestone_street_night | Cobblestone Street Night: outdoor, night, urban, artificial light, high contrast | 1k | 1.7 MB |
| dikhololo_night | Dikhololo Night: outdoor, nature, night, clear, low contrast | 2k | 6.7 MB |
| empty_play_room | Empty Play Room: indoor, urban, natural light, artificial light, medium contrast | 1k | 1.5 MB |
| empty_warehouse_01 | Empty Warehouse 01: indoor, urban, morning-afternoon, medium contrast, artificial light | 1k | 1.6 MB |
| evening_field | Evening Field: outdoor, natural light, nature, skies, partly cloudy | 2k | 6.2 MB |
| farm_sunset | Farm Sunset: outdoor, natural light, nature, clear, sunrise-sunset | 1k | 1.6 MB |
| fireplace | Fireplace: indoor, urban, night, high contrast, artificial light | 1k | 1.5 MB |
| hansaplatz | Hansaplatz: outdoor, urban, night, clear, high contrast | 1k | 1.6 MB |
| hotel_room | Hotel Room: indoor, urban, high contrast, natural light, artificial light | 1k | 1.5 MB |
| kiara_1_dawn | Kiara 1 Dawn: outdoor, skies, nature, sunrise-sunset, partly cloudy | 1k | 1.4 MB |
| kiara_interior | Kiara Interior: indoor, urban, sunrise-sunset, medium contrast, natural light | 1k | 1.6 MB |
| kloofendal_43d_clear_puresky | Kloofendal 43d Clear (Pure Sky): outdoor, natural light, nature, partly cloudy, clear | 2k | 4.4 MB |
| kloofendal_overcast_puresky | Kloofendal Overcast (Pure Sky): outdoor, skies, nature, natural light, overcast | 2k | 4.1 MB |
| lythwood_room | Lythwood Room: indoor, urban, midday, overcast, low contrast | 1k | 1.4 MB |
| modern_bathroom | Modern Bathroom: indoor, midday, low contrast, natural light, contemporary | 1k | 1.5 MB |
| newman_cafeteria | Newman Cafeteria: indoor, urban, artificial light, medium contrast, lockers | 1k | 1.4 MB |
| overcast_soil_puresky | Overcast Soil (Pure Sky): outdoor, skies, natural light, nature, low contrast | 2k | 4.4 MB |
| pine_attic | Pine Attic: indoor, artificial light, natural light, urban, medium contrast | 1k | 1.6 MB |
| qwantani_dawn_puresky | Qwantani Dawn (Pure Sky): outdoor, natural light, nature, skies, clear | 4k | 16.2 MB |
| qwantani_moonrise_puresky | Qwantani Moonrise (Pure Sky): outdoor, natural light, nature, skies, high contrast | 4k | 18.4 MB |
| qwantani_night_puresky | Qwantani Night (Pure Sky): outdoor, natural light, nature, skies, clear | 2k | 5.2 MB |
| qwantani_sunset_puresky | Qwantani Sunset (Pure Sky): outdoor, natural light, nature, skies, medium contrast | 4k | 16.1 MB |
| rooftop_night | Rooftop Night: outdoor, skies, urban, sunrise-sunset, partly cloudy | 2k | 6.2 MB |
| satara_night | Satara Night: outdoor, skies, nature, clear, night | 2k | 7.2 MB |
| school_hall | School Hall: indoor, natural light, artificial light, urban, medium contrast | 1k | 1.6 MB |
| shanghai_bund | Shanghai Bund: outdoor, urban, night, partly cloudy, high contrast | 2k | 6.2 MB |
| snow_field_puresky | Snow Field (Pure Sky): natural light, outdoor, skies, overcast, low contrast | 2k | 4.0 MB |
| snowy_field | Snowy Field: outdoor, skies, nature, morning-afternoon, partly cloudy | 2k | 5.6 MB |
| studio_small_08 | Studio Small 08: low contrast, indoor, urban, artificial light, studio | 1k | 1.4 MB |
| suburban_garden | Suburban Garden: outdoor, natural light, nature, high contrast, clear | 2k | 6.3 MB |
| vignaioli_night | Vignaioli Night: outdoor, urban, night, partly cloudy, high contrast | 1k | 1.6 MB |
| warm_restaurant_night | Warm Restaurant Night: indoor, urban, artificial light, night, medium contrast | 1k | 1.4 MB |
