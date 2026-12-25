# hands

| what | from | licence | used for |
|---|---|---|---|
| Human Base Meshes bundle v1.4.1, `GEO-body_male_realistic` | Blender Studio and community. Listing: https://www.blender.org/download/demo-files/ (Asset Bundles). File: https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip | CC0 | the sculpted right arm and hand. `tools/hand/` reads the multires sculpt from the .blend, cuts the forearm, retopologises, rigs it and writes `public/lib/hand/hand.bin` |

Made here, from nothing outside: the rig and its weights, corrective shapes, nails and cuticles, all five skin maps
(`tools/hand/bake.c`: friction ridges, creases, skin lattice, follicles, veins, pigment), arm hair, sleeves, shaders.
