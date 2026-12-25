# train: credits

Hand tracking, served from `public/worlds/train/hands/` and only loaded after somebody chooses their own hand:

- MediaPipe Tasks Vision 1.5.0 (the wasm loader and binary from the npm package `@mediapipe/tasks-vision`, unchanged, gzipped by `worlds/train/tools/pack.ts` into `loader.bin` and `code.bin`), Google, Apache License 2.0, https://github.com/google-ai-edge/mediapipe
- Hand Landmarker model, float16, version 1 (unchanged, gzipped into `model.bin`), Google, Apache License 2.0, https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task, model card https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker

People, near and far:

- `@core/people`, built from the Microsoft Rocketbox avatar library, MIT, https://github.com/microsoft/Microsoft-Rocketbox
- `riders.bin` and `riders.webp` are the same people, seated, simplified and packed by `worlds/train/tools/bake.ts`

Surfaces from the shared Poly Haven set, CC0 (https://polyhaven.com/license):

- Sparse Grass, https://polyhaven.com/a/sparse_grass
- Rocks Ground 09, https://polyhaven.com/a/rocks_ground_09
- Brown Mud 02, https://polyhaven.com/a/brown_mud_02
- Concrete Floor 02, https://polyhaven.com/a/concrete_floor_02
- Granite Wall, https://polyhaven.com/a/granite_wall

Recordings from the shared library (`docs/credits/sound.md`), the bed of air and insects under the field:

- `wind-grass`: "Schillig, Wangerland - wind in grass" by udo noll, CC BY 3.0 (http://creativecommons.org/licenses/by/3.0/), https://archive.org/details/aporee_24789_28900, filtered and moved with the gusts
- `night-crickets`: "Crickets at night near Le Derboux" by Jillis Molenaar, public domain, https://archive.org/details/aporee_70552_82256

The train, the line, the grass, the kaash, the trees, the sky and every other sound are made in code.
