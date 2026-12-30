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
The opening screen comes first, then the best work, then everything else from daylight to dark. `src/data/catalogue.json` holds everything you would edit by hand:

- `opening`: the photographs on the opening screen, in order. `x` and `y` say which part to keep when the screen crops the photograph (0 is left or top, 1 is right or bottom), `tall` is the same for phones, and `fit` between 0 and 1 zooms out towards the whole photograph. `from` is where it starts to appear. Choose photographs with one subject and a lot of empty space.
- `horizon`: the strip between the best work and the rest. Each photograph's `y` is where its horizon sits (share of its height) and `blend` is how far it dissolves into the one before it.
- `sections`: the order of the page. The first section, `best`, is the best work. Its rows also say how they are laid out with `as`: `lead`, `offset`, `spot`, `drop`, `even` or `sky`. In the other sections a row is a list of photographs, or a `solo` photograph with its words beside it. A photograph can appear twice and is still counted once.
- `photos`: the line shown under each photograph, and its alt text.

The build stops with a message if a photograph is missing its line, its web versions or its place on the page.

## Add a photograph
1. Put the original anywhere in `originals/` (git-ignored, never edited).
2. `npm run images` makes the WebP versions in `public/photos/` and adds them to the manifest.
3. Add its id to a row in `catalogue.json`, and its line and alt text under `photos`.
4. `npm run derive` rebuilds the horizon strip, the header bar and the moon crops.

A new moon also needs its centre and diameter in `scripts/derive.mjs`.

## Remove a photograph
Take its id out of `opening`, `horizon`, `sections` and `photos` in `catalogue.json`, delete its entry in `photos.generated.json` and its files in `public/photos/`, then run `npm run derive`.

## The opening screen
`src/scripts/opening.ts` shows one photograph at a time. Moving across it, sliding a finger or clicking brings the next one up through it like ink in water, drawn with WebGL and a small fluid simulation. The constants at the top of the file set how long each photograph stays (`HOLD`), how slowly the next one takes over (`FLOOD`) and how fast an unfinished opening closes (`HEAL`).

Visitors who ask for reduced motion, and browsers without WebGL, get a plain crossfade instead.

## Scrolling and loading
`src/scripts/scroll.ts` eases the scroll wheel with [Lenis](https://github.com/darkroomengineering/lenis). `src/scripts/site.ts` loads each photograph two screens early and lets it come into focus over its own blurred colours.
