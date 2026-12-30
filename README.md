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
Take its id out of `horizon`, `sections` and `photos` in `catalogue.json`, delete its entry in `photos.generated.json` and its files in `public/photos/`, then run `npm run derive`.

## The opening screen
`src/scripts/opening.ts` is an endless fall through eleven photographs, each one inside the one before it. Scrolling or holding falls faster, scrolling back climbs out, and left alone it drifts. It stays in place for a few screens of scrolling (`--fall` in `global.css`), long enough to see the whole loop.

`src/data/fall.json` lists the photographs in order. For each one:

- `opening`: how the next photograph sits in it. `window` has a clean edge, `dark` surfaces out of black, `petal` starts as a shadow on something pale, `glass` is soft at its edges, `print` lies on cloth.
- `rect`: the part of the photograph that holds the opening, as shares of its width and height.
- `nest`: where the next photograph goes: x, y and width, in units of this photograph's width.
- `wide`, `tall`: which part to keep in view on wide and upright screens, and how close. `middle` centres a point instead.
- `when`: when the next photograph appears and when the opening gives way (start and length of each, from 0 to 1). `pace` slows a photograph down: 2 takes twice as long.

`public/fall/` has two files for each: `-mask.webp` is the shape of the opening (white is open) and `-close.webp` is a close-up of `rect` from the full-size original. A new photograph in the sequence needs both, cut by hand.

The speeds are at the top of `opening.ts`: `DRIFT`, `HELD`, `TOP` and `PER_PHOTO`. Visitors who ask for reduced motion, and browsers without WebGL 2, get a plain crossfade instead.

## Scrolling and loading
`src/scripts/scroll.ts` eases the scroll wheel with [Lenis](https://github.com/darkroomengineering/lenis). `src/scripts/site.ts` loads each photograph two screens early and lets it come into focus over its own blurred colours.
