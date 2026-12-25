# Hosting

Two halves. The site is plain files, on Vercel. The rooms are a Cloudflare Worker, because they need sockets and a memory.
Either half can be away: without the rooms every world still works for one person.

## The site

`vercel.json` has everything: the build, the headers, and the address of the rooms (`VITE_ROOMS`, baked in when it is built).
Vercel builds it from GitHub on every push to `main`. The files are too big to upload with `vercel deploy` on the free plan.

```sh
VITE_ROOMS=https://<your rooms> bun run build     # the same build here, into dist/
```

Without `VITE_ROOMS` the page looks for the rooms where it came from, which is what `bun start` serves.

A world is 15 to 80 MB for somebody who has never been here, and the free plan gives 100 GB a month. If that runs out,
put `public/lib` anywhere that serves files with `Access-Control-Allow-Origin: *` and redirect `/lib/*` there in
`vercel.json`. Nothing else has to change.

## The rooms

```sh
bunx wrangler@4.177.0 login        # once; a free account is enough
bun run rooms:deploy
bun tools/rooms-check.ts http://127.0.0.1:5231 http://a.test   # against a local copy, see below
```

`src/cloud/worker.ts` is one Durable Object with everybody in it. Which sites may use it, and where in the world it
lives, is in `wrangler.jsonc`. The free plan counts 20 messages as one request and gives 100,000 requests a day. Somebody
moving about in a shared world sends about 12 messages a second.

To try it here:

```sh
bunx wrangler@4.177.0 dev --port 5231 --var ORIGINS:http://a.test --var EXTRA:check
```

**Cleaning up.** Strangers can draw anything. Everything is in two tables, `kv` and `items`: open the Durable Object in
Cloudflare's dashboard (Workers, the worker's name, Data Studio) and delete the row, for example `world = 'penpad'`. To
switch other people off altogether, take `VITE_ROOMS` out of `vercel.json`.
