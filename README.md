# framesbykartikey

Kartikey Tiwari's photography portfolio. Astro (static) with a little plain TypeScript.

## Run it (WSL)
```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # outputs dist/
```
In WSL, check that `which node` points inside Linux (not `/mnt/c/...`) before `npm install`.

## How the site is arranged
The photographs run from daylight to dark. `src/data/catalogue.json` holds everything you would edit by hand:

- `horizon`: the opening screen. Each photograph's `y` is where its horizon sits (share of its height) and `blend` is how far it dissolves into the one before it.
- `sections`: the order of the page. Each entry in `rows` is a list of photographs that share a row, or a `solo` photograph with its words beside it.
- `photos`: the line shown under each photograph, and its alt text.

The build stops with a message if a photograph is missing its line, its web versions or its place on the page.

## Add a photograph
1. Put the original anywhere in `originals/` (git-ignored, never edited).
2. `npm run images` makes the WebP versions in `public/photos/` and adds them to the manifest.
3. Add its id to a row in `catalogue.json`, and its line and alt text under `photos`.
4. `npm run derive` rebuilds the opening horizon, the header bar and the moon crops.

A new moon also needs its centre and diameter in `scripts/derive.mjs`.

## Remove a photograph
Take its id out of `sections` and `photos` in `catalogue.json`, delete its entry in `photos.generated.json` and its files in `public/photos/`, then run `npm run derive`.
