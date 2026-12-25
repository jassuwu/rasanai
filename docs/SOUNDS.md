# Sounds

Real recordings in `public/lib/audio`, listed in `src/core/samples.gen.ts`. Ogg Opus. Loops play whole-buffer
with no gap: -23 LUFS unless noted, peaks under -3 dBFS, stereo. One-shots are mono and level within a family
(`audio.pick(family)`); their `lufs` is the loudest 400 ms. The notes come from spectrograms
and level statistics, so trust your ears over them. Credits: `docs/credits/sound.md`.
Rebuild with `tools/sound/fetch.py` then `tools/sound/build.py`.

## Loops

| name | seconds | what it is | quality note | licence |
|---|---|---|---|---|
| `breathing-sleep` | 39.6 | slow heavy breathing, one person | cut between breaths; recorded awake, sounds close | public domain |
| `car-motorway` | 35.0 | inside a car on a Spanish highway | low engine and road rumble, little high end | public domain |
| `cat-purr` | 30.0 | cat purring | real pulsing purr with its breathing; faint birds behind | public domain |
| `classroom-murmur` | 28.0 | indistinct classroom chatter | mono source, low-passed to push it far away | public domain |
| `fire-campfire` | 35.0 | wood fire, sharp crackles | good crackle, phone recording | CC0 |
| `fire-fireplace` | 40.0 | fireplace hissing and crackling | close, continuous | public domain |
| `fridge-hum` | 30.0 | domestic fridge humming | clean, steady | public domain |
| `gas-flame` | 4.0 | gas burner flame | short loop | CC0 |
| `kitchen-roomtone` | 32.0 | home kitchen with small far-off activity | broad room noise, a few faint clicks | CC0 |
| `lift-hum` | 24.0 | inside-building lift machinery hum | quiet stretch of a lift ride; under 30 s of material | public domain |
| `metro-taipei` | 36.0 | inside a Taipei metro car | motor whine; may hold announcements | public domain |
| `morning-birds-street` | 40.0 | morning birds from a balcony in Colombo, street far off | real street morning; no temple bell; may hold a voice or horn | public domain |
| `night-crickets` | 30.0 | crickets at night near a village in Provence | very clean; recorded quietly, so gained a lot | public domain |
| `night-crickets-dense` | 30.0 | close, busy evening crickets | phone recording, strong steady tone | CC0 |
| `night-suburb` | 40.0 | quiet suburban night with insects, Oregon | calm, constant insect tone | public domain |
| `oil-sizzle` | 30.0 | something frying steadily in a pan | bacon; dense fine crackle | CC0 |
| `party-house` | 35.0 | party crowd in a large living room, no clear words | vintage film library tape, band-limited | CC0 |
| `pot-bubbling` | 22.0 | slow thick bubbling in a big pot | closest thing to milk or dal | CC0 |
| `rain-pavement` | 35.0 | steady rain on paving, Taipei | soft, even, a few small blips | CC BY 3.0 |
| `rain-roof-drips` | 36.0 | lighter rain under a tin roof, separate drops | good texture, some louder drips | public domain |
| `rain-tin-roof` | 40.0 | rain on the tin roof of an old shed | clean, very steady | public domain |
| `rain-tin-roof-heavy` | 36.0 | harder rain ringing on a tin roof (binaural) | clear metal resonance | public domain |
| `rain-traffic-window` | 45.0 | light rain and passing traffic from a window | clear swells as cars pass | public domain |
| `room-tone-fan` | 30.0 | plain room tone with a faint fan | very neutral | CC0 |
| `schoolyard-far` | 30.0 | children in a schoolyard at break | outdoors, voices stay indistinct | public domain |
| `shop-roomtone` | 30.0 | inside a small shop in Aldeburgh | low voices and handling; not an empty room | public domain |
| `static-buzz` | 20.0 | AM radio buzz and hiss | steady electrical buzz, no crackle | CC0 |
| `street-balcony` | 45.0 | city traffic from a 22nd floor balcony | distant, smooth | public domain |
| `table-fan` | 30.0 | large fan running steadily | very smooth; bigger than a table fan | CC0 |
| `table-fan-speed-1` | 9.5 | small fan, lowest speed | hand-held fan, short loop | CC0 |
| `table-fan-speed-2` | 12.0 | small fan, middle speed | hand-held fan, short loop | CC0 |
| `table-fan-speed-3` | 10.0 | small fan, high speed | hand-held fan, short loop | CC0 |
| `talk-through-wall` | 20.0 | people talking in the next room | made from a cafe murmur, low-passed; not recorded through a wall | CC0 |
| `tap-running` | 5.0 | kitchen tap running into a sink | quiet source, short loop | CC0 |
| `thunder-distant` | 60.0 | far thunder rolling over a city, from a balcony | low and distant; mostly under 1.5 kHz | public domain |
| `train-night-interior` | 40.0 | in a couchette on the Hamburg to Munich night train | rhythm and rumble, loud rail joints | public domain |
| `tyres-wet-road` | 40.0 | cars passing on a wet Brussels street | heard from the kerb, not from inside the car | public domain |
| `water-boiling` | 40.0 | water at a rolling boil | plain water, not milk; hiss heavy | public domain |
| `wind-grass` | 35.0 | wind through grass on the North Sea coast | even, few gusts | CC BY 3.0 |
| `wind-trees-soft` | 30.0 | gentler wind in conifers | softer alternative | public domain |
| `wind-winter-trees` | 40.0 | wind through a pine forest, gusting | good movement; evergreens, not bare branches | public domain |

## One-shots

| name | seconds | what it is | quality note | licence |
|---|---|---|---|---|
| `button-press` (6: `-01` to `-06`) | 0.1 to 0.2 | plastic button pressed | small dry clicks | CC0 |
| `car-door-close` | 0.4 | car door shutting | short thunk, repaired clip | CC0 |
| `car-door-open` | 0.3 | car door opening | short and dry | CC0 |
| `coin` (5: `-01` to `-05`) | 1.1 to 2.0 | coin dropped and spinning, or coins clinked | clean modern drops plus vintage clinks | CC0 |
| `crowd-ohh` (4: `-01` to `-04`) | 3.8 to 4.1 | crowd reacting with an ohh | vintage; some cheering mixed in | CC0 |
| `dog-far` (7: `-01` to `-07`) | 1.2 to 3.4 | dog barking some way off | real distance, outdoor air | public domain |
| `door-bathroom-close` (5: `-01` to `-05`) | 0.6 to 0.7 | bathroom door shutting | hot source, repaired where clipped | CC0 |
| `door-bathroom-open` (5: `-01` to `-05`) | 0.7 to 1.2 | bathroom door opening | latch and hinge; takes 01 to 03 squeak | CC0 |
| `fabric-rub` (6: `-01` to `-06`) | 2.2 to 2.5 | heavy cloth rubbing and shifting | coat weight; not specifically velvet | CC0 |
| `fridge-stop` | 5.5 | small fridge running, then switching off | quiet source | CC0 |
| `frying-drop` (4: `-01` to `-04`) | 1.4 to 5.5 | food lowered into hot oil, a rush of sizzle | good attack; chips, not leaves | public domain |
| `garage-shutter` (2: `-01` to `-02`) | 12.0 to 13.4 | electric garage door motor moving and stopping | stand-in for a shutter; no slat rattle | CC0 |
| `glass-set` (8: `-01` to `-08`) | 0.4 to 0.5 | pint glass set down on a bar | source clipped on the hit, repaired with declip | CC0 |
| `grain-pour` | 7.2 | dry grains poured into a bowl | cereal | CC0 |
| `inhale` (2: `-01` to `-02`) | 1.3 to 1.6 | a deep breath in, then out | one person | CC0 |
| `knock-door` (8: `-01` to `-08`) | 0.5 to 1.4 | knuckles knocking on a door | knock groups, two different doors | CC0 |
| `lift-ding` (2: `-01` to `-02`) | 0.4 to 0.4 | single bright ding | hand bell and timer bell, not a recorded lift | CC0 |
| `lift-door` (4: `-01` to `-04`) | 1.7 to 6.2 | lift door opening and closing | one vintage, one modern with motor | CC0, public domain |
| `match-strike` (7: `-01` to `-07`) | 0.9 to 1.8 | match struck, flaring | strong and varied; faint tape hiss | CC0 |
| `oil-pop` (14: `-01` to `-14`) | 0.1 to 0.2 | single small pop, for seeds in hot oil | popcorn in a microwave bag, high-passed; not oil | public domain |
| `paper-tear` (5: `-01` to `-05`) | 0.5 to 1.0 | paper torn | five different rips | CC0 |
| `pen-cap` (4: `-01` to `-04`) | 0.2 to 0.2 | marker cap off and on | tiny clicks | CC0 |
| `pen-felt` (4: `-01` to `-04`) | 2.0 to 2.5 | felt marker writing on paper | soft squeak and drag | CC0 |
| `pen-scratch` (4: `-01` to `-04`) | 2.0 to 2.5 | pen nib scratching across paper | quill nib; stands in for ballpoint | CC0 |
| `pour-bottle` (4: `-01` to `-04`) | 3.3 to 5.2 | liquid glugging into bottles | thicker sounding pour; vintage tape | CC0 |
| `pour-kettle` | 12.6 | tap water filling a kettle | steady stream | CC0 |
| `pour-water` (3: `-01` to `-03`) | 6.0 to 7.3 | water poured thinly into a cup or mug | three real pours | CC0 |
| `power-down` (3: `-01` to `-03`) | 5.0 to 10.0 | a motor or machine switching off and spinning down | vacuum, large fan, computer | CC0 |
| `rice-hand` (8: `-01` to `-08`) | 1.0 to 2.5 | hand digging and scooping dry rice | excellent, close and detailed | CC0 |
| `scrape-concrete` (3: `-01` to `-03`) | 1.5 to 1.7 | something hard scraped on concrete or dirt | board scrape and shovel; not wet cement | CC0 |
| `sneeze` (6: `-01` to `-06`) | 0.3 to 1.4 | sneeze, several people | home recordings, quality varies; some repaired clipping | CC BY 3.0, CC BY 4.0, CC0, public domain |
| `sniff` (5: `-01` to `-05`) | 0.5 to 0.7 | sniff | quiet source, noise-reduced | CC0 |
| `snore` (8: `-01` to `-08`) | 1.2 to 1.7 | one snore | clean, one sleeper | CC0 |
| `snow-step` (17: `-01` to `-17`) | 0.2 to 0.6 | footstep crunching in snow | crunchy and close; some background noise | CC0 |
| `spoon-steel` (8: `-01` to `-08`) | 0.4 to 0.9 | small metal spoon landing and ringing | a drop, not a stir | CC0 |
| `stair-step` (11: `-01` to `-11`) | 0.3 to 0.6 | careful footstep on a wooden stair | clean singles; vintage tape hiss | CC0 |
| `stove-click` (4: `-01` to `-04`) | 0.1 to 0.2 | gas hob igniter click | sharp and clean | CC0 |
| `stove-ignite` | 3.2 | igniter clicks then the burner catches | complete gesture | CC0 |
| `switch-click` (8: `-01` to `-08`) | 0.1 to 0.2 | toggle switch on a film projector | firm mechanical click | CC0 |
| `tape-peel` (4: `-01` to `-04`) | 0.3 to 0.7 | sticker or tape peeled away | close; dry crackle | CC0 |
| `tissue` | 0.6 | tissue pulled from a box | one take; vary pitch | CC0 |
| `toilet-flush-wall` | 24.0 | toilet flushing in another room | distant take, low-passed | CC0 |
| `train-horn-rain` | 11.4 | distant train horn in the rain | loud rain bed, source slightly clipped and repaired | CC0 |
| `train-pass-horn` | 30.0 | diesel train sounds its horn and goes by a level crossing | horn at the start; little doppler | CC0 |
| `water-drip` (10: `-01` to `-10`) | 0.4 to 0.6 | single drip into water | bathtub, clear plinks | CC0 |
| `wet-step` (14: `-01` to `-14`) | 0.3 to 0.7 | footstep splashing on wet ground | puddle steps; wetter than damp pavement | CC0 |
