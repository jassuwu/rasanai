# Hosting

Three parts. The pages are plain files, on Vercel. The heavy files, which is every picture, model and sound, are on Cloudflare.
The rooms are a Cloudflare Worker, because they need sockets and a memory. Visitors can do without the last two: without the heavy files
there the pages use their own copies, and without the rooms every world still works for one person.

## The site

`vercel.json` has everything: the build, the headers, and the addresses of the other two (`FILES` and `VITE_ROOMS`, baked in
when it is built). Vercel builds it from GitHub on every push to `main`. It is too big to upload with `vercel deploy` on the
free plan.

```sh
bun run build     # the same thing here, into dist/, with everything beside the pages. `bun start` serves it
```

## The heavy files

A world is 10 to 54 MB for somebody who has never been here, the front page 13 to 27, and Vercel's free plan gives 100 GB a
month to everything on the account. Cloudflare does not count plain files. So before a page loads anything it asks
`https://rasanai-files.haboku.workers.dev/<version>/version.txt`. If the version it was built with is there, the heavy files
come from there. Otherwise, or after 2.5 seconds of silence, they come from Vercel, where the same files are. And if one of them
is missing there after all, the page starts once more with Vercel's.

```sh
bun run files:deploy     # after changing anything in public/, or which models, surfaces and skies the code names, and before pushing it
```

Forget that and the build on Vercel stops with a message, and the site that is up stays up. The same happens while Cloudflare
does not answer. New files have to be in git first, or it stops here.

- The last four versions stay up, so the live site, open pages and a rollback keep their files. They are kept in `dist-files/`
  on the machine that uploads them. Without that folder only the newest one is there, and pages of the older ones use Vercel.
- In code, `file()` from `@core/files` turns `/lib/…`, `/hub/…` or `/worlds/…` into the right address.
- Safari's engine is slow to load from Cloudflare over one connection, about 5 MB a second. So there the files are shared out over
  six ports, see `question` in `tools/ship.ts`.
- The hand tracking in `train` stays with the pages: it sees the camera, and may only talk to its own address.
- To go back to one host, take `FILES` out of `vercel.json`. For a copy of your own, put your own two addresses there
  (`files:deploy` and `rooms:deploy` print them), or take both out.

## The rooms

```sh
bunx wrangler@4.177.0 login        # once; a free account is enough, for the heavy files too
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
