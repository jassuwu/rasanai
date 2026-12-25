# hub: the front page

**Idea.** One old apartment block at night, seen from across the street, straight on. Twenty-two windows are lit, and in each one something small is going on: each is a world, showing its own moving picture (`public/worlds/<slug>/loop.mp4`, falling back to `poster.jpg`, falling back to its light colour) as if you were looking into the room, with parallax, curtains, a sill, a plant. Between them, dark windows, drainpipes, air conditioners, washing, cables, wet street with their colours reflected in it. The person looking is you, in the window opposite.

Read `worlds/*/meta.json` (via `import.meta.glob`) for names, lines and light colours; the page must be right with three worlds and with all twenty-two. Order the windows so neighbours contrast.

**Behaviour.** Drift with the pointer like leaning on a sill. Pointing at a window brings its sound faintly (later) and its sentence: large, plain, in one fixed place on the screen, "peeling dried glue off your palm". Click: the camera crosses the street, floats up to that window, through the glass, and the world begins, with the last frame of one matching the first dark of the other. Coming back (`/#slug`) you withdraw from that same window. Worlds you have visited keep a lamp on. The block lives: people cross lit rooms, a light goes out, a cat on a ledge, rain begins sometimes.

Keyboard: arrows move between windows by position, enter goes in, visible focus. It is a real list of links underneath for screen readers and for no-WebGPU browsers, and that fallback page must be beautiful by itself. Phone: the block is taller than the screen and you scroll up its floors.

**Words.** The title, the one sentence of the window you point at, and nothing else on screen.

**Traps.** A grid of cards. Identical windows. Neon cyberpunk. Loading everything at once: videos only play when near or pointed at, posters are small textures in an atlas. It must be interactive within two seconds and hold 60 fps, since it is the first thing anyone sees.
