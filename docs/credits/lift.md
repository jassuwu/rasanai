# lift: credits

Nothing was downloaded only for this world. It uses, from the shared library:

- Models, surfaces and skies: Poly Haven, CC0, https://polyhaven.com (list in `docs/ASSETS.md`). What the floors show is our
  own smaller cut of them, made by `worlds/lift/_study/pack.ts`, each file under its Poly Haven name:
  - `public/worlds/lift/things/`: 27 models, fewer triangles, smaller pictures.
  - `public/worlds/lift/grounds/`: 8 surfaces, smaller pictures.
  - `public/worlds/lift/far/`: the pieces of sky behind three windows. `evening.webp` is from `shanghai_bund`,
    `street.webp` from `cobblestone_street_night`, `dusk.webp` from `qwantani_sunset_puresky`, darkened.
- People: Microsoft Rocketbox, MIT, by way of `@core/people`.
- Hand: `@core/hand`.
- Recordings: `lift-hum`, `lift-door-03`, `button-press`, `fabric-rub`, `power-down`, `party-house`, `talk-through-wall`,
  `crowd-ohh`,
  CC0 or public domain (sources in `docs/credits/sound.md`).

- Voices: `public/worlds/lift/laugh.m4a` and `throat.m4a` are this project's own generated voice (ElevenLabs text to speech,
  see `docs/credits/voices.md`), copied from the sneeze world and evened out in level. They are not
  recordings of a person. Women in the lift use the same two files played a little faster.

`public/worlds/lift/car.bin` is our own: the empty car photographed from inside the game by `worlds/lift/_study/bake.ts`.

Everything else is made in code in `worlds/lift`: the car, the steel and its wear, the panel, the certificate, the
balloon, the box, the phone, the headphones, the floors, and all sound that is not in the shared library.
