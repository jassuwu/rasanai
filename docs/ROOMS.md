# Rooms

Other people, shared memory and server time, for any world. One Bun process, no dependencies.

```sh
bun src/server/index.ts                  # 127.0.0.1:5223, database in .data/rooms.sqlite
NODE_ENV=production bun src/server/index.ts   # also checks Origin; dist/ is served whenever it exists
bun test src/server
bun tools/rooms-load.ts                  # 200 people at 15 Hz in one room, on its own port
```

Settings: `PORT`, `HOST`, `DB_PATH`, `ORIGIN=https://a.example,https://b.example` (without it, Origin must match Host),
`TRUST_PROXY=1` behind a reverse proxy, so per-address limits see real addresses (without it, a local proxy makes
everyone look like this machine, which is exempt).

## What to know

- `peers` and `on('msg')` are **other** people only. You never hear yourself: apply your own action locally.
- `on('join')` fires for everyone already there when you connect, as well as for later arrivals.
- Handlers: `join(peer)`, `leave(peer)`, `state(peer, patch)`, `msg(msg, from, { at })`, `online(boolean)`.
- `set` merges top-level keys. Use `null` to clear one. Presence is capped at 4 KB and 32 keys, text at 500 characters.
- Send positions rounded (`+x.toFixed(2)`); a crowded room pays for every digit.
- Two tabs in one browser are one person. To try a world with two people, use a private window.
- `join(world)` puts you in the fullest open room below `cap` (default 200). The lift passes `cap: 8`.
  `join(world, { room: 'abc' })` asks for that room; if it is full you stay alone (`online` false) and it keeps trying.
- `me` is safe to show to others. It is derived from a secret that stays in the browser, so nobody can write as you.
- A hidden tab stays for two minutes, then leaves, and comes back when looked at.
- Offline, everything still works on this browser. Kept messages are delivered when the server returns;
  store writes made alone stay local. The browser prints its own line for a failed request; our code prints nothing.
- Text from other people is untrusted. Put it on screen with `textContent`, never `innerHTML`.
- The server cuts off floods: about 20 messages a second (5 kept), 32 KB each. The client paces itself inside that.

## 1. Cursors

```ts
import { join, smooth } from '@core/net'

const room = join<{ p: number[] }>('beach')
const marks = new Map<string, THREE.Object3D>()
room.on('join', (peer) => marks.set(peer.id, addMark()))
room.on('leave', (peer) => { marks.get(peer.id)!.removeFromParent(); marks.delete(peer.id) })

const mine = [0, 0, 0]
function frame(dt: number) {
  cursor.position.toArray(mine)
  room.set({ p: mine })                      // call every frame; it sends at most 12 times a second
  for (const peer of room.peers.values()) {
    const s = smooth(peer, dt)               // eased numbers and number arrays, no allocation
    if (s.p) marks.get(peer.id)!.position.fromArray(s.p)
  }
}
```

## 2. A shared drawing that lasts

Strokes go in a store list (kept 5000 deep, shared by every room), and a message tells whoever is here.

```ts
import { join, store } from '@core/net'

const room = join<{}, { stroke: number[] }>('window')
const glass = store('window')

for (const e of await glass.list('strokes', { limit: 1000 })) draw(e.value)   // oldest first
room.on('msg', (m) => draw(m.stroke))

function finish(stroke: number[]) {          // [x0, y0, x1, y1, ...], under 4000 points
  draw(stroke)
  glass.append('strokes', stroke)
  room.send({ stroke })
}
```

A reply holds about 1 MB. For more, page backwards with `list('strokes', { before: oldest.id })`, or forwards with
`{ since: lastSeen.id }`. For something that only belongs to the room, use `room.send(m, { keep: true })` and
`room.log({ limit: 100 })` instead (500 deep).

## 3. A daily claim

```ts
import { join, store } from '@core/net'

const room = join('well')
const day = new Date(room.now()).toISOString().slice(0, 10)   // server day, once connected
const { won, value } = await store('well').claim(`coin:${day}`, { by: room.me, wish })
if (!won) show(value.wish)                                     // someone was first; this is theirs
```

The first writer wins, atomically. Only the winner can `put` over a claimed key. Offline, the claim is local and
`won` can be true for a day someone else already has, so do not promise more than that when `room.online` is false.

## Rain

`GET /api/rain?lat=&lon=` and `GET /api/rain/somewhere` answer `{ raining, mm, place }`. `mm` is the last 15 minutes.
`place` is a listed city within 50 km, else `where you are`. Coordinates are rounded to 0.1 degree before they leave the
server and are never logged; round them in the browser too. If the reply is not ok, the weather is unknown: say nothing
rather than "dry". `somewhere` picks among about 60 cities where it is raining now. Credit: weather by open-meteo.

## Limits and data

All in `src/server/limits.ts`: 1000 rooms, 2000 sockets (40 per address), 20 000 keys and 20 000 lists per world, 512 MB
in total. When storage is full, new writes are refused and nothing old is lost. The database holds world data and
random ids. No addresses or other personal data are written; addresses are counted in memory only.
`GET /api/health` and `GET /api/rooms` (counts per world) are open.

In production nothing is stored under a name that isn't in `src/server/shelves.ts`: which lists and keys each world has,
how big one thing may be, and that a day can only be written while it is today. `put` is refused there. **A world that
keeps something new needs a line in that file.** Each address also has a daily allowance, and so does each world.
Whatever comes back out was still written by a stranger, so every world checks it again before drawing it.
