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

- `water`: the photographs sailing on the opening screen, in the order you meet them. Each row on the water takes six, and the first of the six sails nearest the middle. The sky runs from sunset to night over the crossing, so keep the night photographs towards the end. Leave one out and it simply doesn't sail.
- `horizon`: the strip between the best work and the rest. Each photograph's `y` is where its horizon sits (share of its height) and `blend` is how far it dissolves into the one before it.
- `sections`: the order of the page. The first section, `best`, is the best work. Its rows also say how they are laid out with `as`: `lead`, `offset`, `spot`, `drop`, `even` or `sky`. In the other sections a row is a list of photographs, or a `solo` photograph with its words beside it. A photograph can appear twice and is still counted once.
- `photos`: the line shown under each photograph, and its alt text.

The build stops with a message if a photograph is missing its line, its web versions or its place on the page.

## Add a photograph
1. Put the original anywhere in `originals/` (git-ignored, never edited).
2. `npm run images` makes the WebP versions in `public/photos/` and adds them to the manifest.
3. Add its id to a row in `catalogue.json`, and its line and alt text under `photos`.
4. `npm run derive` rebuilds the horizon strip, the skies over the water, the header bar and the moon crops.

A new moon also needs its centre and diameter in `scripts/derive.mjs`.

## Remove a photograph
Take its id out of `water`, `horizon`, `sections` and `photos` in `catalogue.json`, delete its entry in `photos.generated.json` and its files in `public/photos/`, then run `npm run derive`.

## The opening screen
`src/scripts/water.ts` draws the sea with WebGL, without a library. Hold, scroll or press W to sail; move the pointer, slide a finger or press A and D to steer. The sea ends in mist and lets you out where you started. Speeds and distances are the constants at the top of the file (`DRIFT` is the pace when nobody touches it, `SAIL` the pace when they do).

Visitors who ask for reduced motion get a still sea that moves only when they sail it, and browsers without WebGL get `public/sky/still.webp`.
