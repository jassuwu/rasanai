# People

`@core/people` puts a rigged, breathing person in a WebGPU scene. Bodies, faces and motion come from Microsoft
Rocketbox (MIT), recut for close viewing. Pictures: `docs/people-sheet.jpg`. Bench: `/worlds/_people/`.

```ts
import { person, people } from '@core/people'

const her = await person('nila', { seed: 4 })
scene.add(her.root)                        // metres, facing +Z, feet at y = 0
her.play('standB')
her.pose('holdStrap')
her.lookAt(camera.position)                // keep passing it, or pass a vector you move yourself
world.tick((dt) => her.update(dt))         // every frame, after you move her root
```

Nothing else is needed for a person to seem alive. Breath, blinks, small eye jumps, a wandering gaze, a slow sway of
the hips over planted feet and tiny head movements are always on, and no two people share a rhythm. `seed` fixes a
person's habits, so everyone in a room sees the same ones.

## Who

| id | age | looks like | close up |
|----|-----|------------|----------|
| `nila` | 24 | long dark hair, grey t-shirt, jeans | hero |
| `dev` | 32 | dark checked suit, violet shirt, black tie | hero |
| `kabir` | 38 | white kurta, embroidered cap, beard, sandals | hero |
| `amma` | 43 | dark hair tied back, long brown cardigan, black trousers | hero |
| `appa` | 55 | receding dark hair, grey shirt, khaki trousers | hero |
| `meera` | 29 | dark hair up, brown knit dress, boots | hero |
| `arjun` | 27 | short dark hair, white shirt, black trousers | hero |
| `asha` | 31 | hair tied back, pinstripe trouser suit | 1k |
| `farah` | 34 | white headscarf, olive kurta and trousers | 1k |
| `kavya` | 46 | dark ponytail, cream jumper, denim skirt | 1k |
| `june` | 25 | big curly hair, patterned top, black skirt | 1k |
| `tara` | 22 | black layered hair, violet top, black trousers | 1k |
| `ines` | 36 | short black hair, black trouser suit, white shirt | 1k |
| `helen` | 56 | grey-blonde bob, glasses, wine tweed jacket | 1k |
| `mei` | 33 | black bob, pale pink jacket, jeans | 1k |
| `imran` | 23 | dark cap, blue and white track top, jeans | 1k |
| `rohan` | 30 | dark hair, oatmeal v-neck jumper, black trousers | 1k |
| `gopal` | 52 | bald, heavy, white shirt and striped tie, jeans | 1k |
| `thomas` | 63 | white hair, tweed blazer, wine shirt | 1k |
| `kofi` | 28 | close-cropped hair, denim jacket, pale jeans | 1k |
| `ken` | 26 | spiky black hair, dark red track top | 1k |
| `ravi` | 35 | short dark hair, brown hoodie, jeans | 1k |
| `zoya` | 11 | wine headscarf, green kurta and trousers | 1k |
| `aman` | 9 | short dark hair, blue sweatshirt, jeans | 1k |

`people[id]` has `sex`, `age`, `look`, `height` and `eyes` (height of the eyes above the floor, standing). Loop over
`Object.keys(people)` rather than keeping your own list.

"hero" means 2k head maps. Everyone else has 1k and is good from about a metre.

## Clips

`person.play(clip, { fade, loop, speed, at })`. All loop and stay in place. Two people on the same clip start at
different moments unless you pass `at`. With `loop: false` it plays once and settles back into the last loop: use that
for a wave, a yawn, a scratch.

Feet are planted by the clip, so nobody slides while standing. For walking, move the root at
`person.pace('walk') * speed` metres per second. It is about 1.0 for `walk`, 1.1 for `walkB`, 0.7 for `stroll` and 0.9
for `strollB`, a little less for short legs.

Seated clips put the hips over the root, with the root on the floor: seat top about 0.46 m, back of the seat about
0.2 m behind, feet about 0.4 m in front.

| clip | seconds | |
|------|---------|-|
| `stand` | 11.7 | quiet standing, weight even |
| `standB` | 15.5 | quiet standing, weight on one leg |
| `standC` | 33.3 | standing, long, small shifts |
| `standD` | 32.7 | standing, long, small shifts |
| `standE` | 32.2 | standing, long |
| `standF` | 29.7 | standing, long |
| `breathe` | 2.7 | almost still, a deep breath |
| `waiting` | 47.0 | waiting for something, restless |
| `waitingB` | 47.5 | waiting for something, restless |
| `shiftWeight` | 10.7 | moves weight from one leg to the other |
| `lookAround` | 4.6 | glances about |
| `lookAroundB` | 4.1 | glances about |
| `nervous` | 30.9 | fidgets |
| `touchFace` | 5.6 | touches face once |
| `touchHair` | 4.8 | touches hair once |
| `scratchHead` | 5.0 | scratches head once |
| `yawn` | 9.2 | yawns once |
| `phone` | 34.5 | reads and types on a phone held low |
| `phoneB` | 20.5 | reads and types on a phone |
| `phoneCall` | 37.6 | phone at the ear, listening |
| `holdBag` | 25.5 | standing with a shoulder bag |
| `umbrella` | 42.1 | left hand up holding an umbrella |
| `drink` | 31.4 | holding a glass |
| `drinkB` | 29.7 | holding a glass |
| `sit` | 36.1 | sitting on a chair |
| `sitB` | 33.2 | sitting on a chair |
| `sitRelaxed` | 36.4 | sitting back |
| `sitRelaxedB` | 37.4 | sitting back |
| `sitBreathe` | 12.7 | sitting almost still |
| `sitBreatheB` | 19.2 | sitting almost still |
| `sitWaiting` | 26.2 | sitting, restless |
| `talk` | 35.6 | explaining, both hands |
| `talkB` | 27.7 | explaining, both hands |
| `talkRelaxed` | 27.5 | easy conversation |
| `talkRelaxedB` | 27.4 | easy conversation |
| `listen` | 24.5 | listening, nods |
| `listenB` | 29.0 | listening, relaxed |
| `laugh` | 11.2 | laughs quietly |
| `laughB` | 10.3 | laughs out loud |
| `wave` | 2.8 | short wave, right hand |
| `waveB` | 5.5 | wave, right hand |
| `waveBig` | 6.2 | both arms overhead, for someone far away |
| `waveBigB` | 8.4 | big wave |
| `clap` | 15.9 | clapping |
| `cheer` | 18.4 | arms up |
| `dance` | 25.0 | dancing, easy |
| `danceB` | 21.5 | dancing, easy |
| `danceC` | 30.9 | dancing, soft and close |
| `danceD` | 29.5 | dancing, loose |
| `walk` | 1.2 | walk cycle in place |
| `walkB` | 1.2 | walk cycle in place |
| `stroll` | 1.6 | slow walk in place |
| `strollB` | 1.4 | slow walk in place |
| `work` | 11.6 | both hands busy in front of the chest, bends to look |
| `workB` | 22.5 | both hands busy in front of the chest |

## Poses

`person.pose(name, amount = 1)` eases in over the clip and stacks with other poses. Set before the first `update` it is
there at once. `pose(name, 0)` lets go.

| pose | |
|------|-|
| `seated` | sits, whatever clip is playing. Hands rest on the lap, unless the clip lifts one: a standing wave becomes a seated wave. Same place as the seated clips |
| `asleepLeft` `asleepRight` | head and chest tip to the person's own left or right, eyes shut, slow deep breath. Over a seated clip |
| `driving` | seated, hands at ten to three. Put a wheel 38 cm across at `(0, 0.88, 0.47)` from the root, its top leaning 25 degrees away |
| `headDown` `lookUp` | bent over a phone or book; looking at the sky or the floor display |
| `holdStrap` `holdStrapLeft` | one hand on a strap or rail above |
| `handsInPockets` | over a standing clip. Under a jacket the hands vanish at the hem, as they would |
| `leanBack` | against a wall. Put the wall about 0.2 m behind the root |
| `slump` | tired back |
| `huddle` | cold and wet: shoulders up, chin in |

`person.reach('R', worldPoint, weight)` puts a hand on a point and keeps it there while the body moves: a rail, a cup, a
gear stick. `person.bone('handR')` is where to hang a prop.

## Faces

`person.face({ smile: 0.4 })`. 0.3 is friendly, 0.6 glad to see you, 1 the most a face gives. Weights stay until you change them. `blink` `smile` `talk` are made of several shapes
and are what you usually want; `talk: 1` moves the mouth like speech without saying anything. The rest: `blinkL/R`
`squint` `wide` `lidsUp` `lidsDown` `browUp` `browInnerUp` `browDown` `cheekSquint` `smileL/R` `frown` `jawOpen` `mouthClose`
`mouthPress` `pucker` `stretch` `upperLipUp` `lowerLipDown` `noseSneer` `cheekPuff`, and visemes `aa` `ee` `ih` `oh`
`oo` `ff` `pp` `ss`.

`lookAt` moves the eyes first, then the head, then the chest for things far to the side. It gives up on anything
behind the person, and a sleeper ignores it.

## Recipes

```ts
// a stranger asleep on your shoulder, both facing forward. Sitting on your right they tip to their left,
// sitting on your left they tip to their right
her.play('sitBreatheB'); her.pose('asleepLeft')

// father driving, mother beside him, seen from the back seat
him.pose('driving'); her.play('sitRelaxedB'); her.lookAt(roadAhead, 0.4)

// someone at a train window
kid.pose('seated'); kid.play('waveB', { loop: false })

// tea seller
him.play('standC'); him.reach('R', kettleHandle); him.reach('L', glass)
```

## Cost

| | full | light |
|-|------|-------|
| download | 2 to 4 MB | 0.3 to 0.5 MB |
| triangles | about 32k | about 8k |
| all passes, one shadow light | about 11 draws, 90k triangles | about 9 draws, 22k triangles |
| CPU per person per frame | 0.05 ms | 0.05 ms |

GPU time, 1512x982 at dpr 2, tier 1: **not measured on a quiet GPU.** Rough readings, taken by switching the same people on
and off within seconds while other work came and went: one person from the waist up about 3 ms, twelve whole bodies about
4 ms full and 1.5 ms light. Five people gave nothing usable. To repeat, with nothing else rendering:
`bun tools/shot.ts _people .shots/_people/keep/cost.ts --gpu --size 1512x982 --dpr 2 --query bare=1`

`update(0)` is safe: time may slow down or stop and people hold still.

`person(id, { light: true })` is for crowds and anyone further than about 2 m, where it is hard to tell from the full
one: 512 px maps, six face shapes, no lash cards, no light through ears. Clips are one 2.2 MB file, fetched once. The
same `id` twice shares geometry and textures.

Loading compiles shaders. Add people before the fade lifts, or call `renderer.compileAsync`.

## Lighting them

- One soft key with a shadow, from the side and a little above, does more for a face than three lights.
- Shadow settings that work at face distance: 2048 map over a 3 m box, `bias -0.0004`, `normalBias 0.02`, `radius 3`.
- Eyes die without something to reflect. Every light leaves a highlight in them; an environment map helps.
- Hair edges are dithered and resolve under the stage's temporal anti-aliasing. Without it they look grainy.
- That same anti-aliasing leaves a few bright specks for a second after a hard camera cut and behind fast hands. Fade
  through a cut, or change the render size by a pixel to clear it.

## Rebuilding

```
bun tools/people/fetch.ts        # source files into ~/.cache/rocketbox
bun tools/people/clips.ts        # clips.bin
bun tools/people/build.ts nila   # one person, or everyone with no argument
bun tools/people/index.ts        # the people table
bun tools/people/shot.ts views.ts
bun tools/people/check.ts --case # steps people without a renderer and says who comes apart, seconds
```

After touching `people.ts`, `rig.ts`, `poses.ts` or `clips.ts`, run the check over every clip. Six at once take about two
and a half minutes: `bun tools/people/check.ts --seeds 300 --part 0/6`, up to `5/6`.

Add someone: a line in `tools/people/cast.ts`, then all but `clips.ts`.
