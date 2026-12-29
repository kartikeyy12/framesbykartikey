// Builds the two composite assets from public/photos, in catalogue order:
//   public/strip.webp      one thin centre slice per photograph (opening screen and header)
//   public/bar.png         the same photographs as one colour each (header)
//   public/moons/<id>.webp each moon cropped so every disc has the same diameter
// Run after changing src/data/catalogue.json: npm run derive
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const json = async (f) => JSON.parse(await readFile(path.join(ROOT, "src/data", f), "utf8"));
const { sections } = await json("catalogue.json");
const byId = new Map((await json("photos.generated.json")).map((p) => [p.id, p]));
const order = sections.flatMap((s) => (s.rows ?? [s.moons]).flatMap((r) => (Array.isArray(r) ? r : [r.solo])));
const file = (v) => path.join(ROOT, "public/photos", v.file);

const SLICE = 24, H = 900; // keep SLICE in step with src/scripts/strip.ts
const slices = await Promise.all(order.map(async (id, i) => {
  const vs = byId.get(id).variants;
  const v = vs.find((x) => x.h >= H) ?? vs.at(-1);
  const w = Math.max(SLICE, Math.round((v.w / v.h) * H));
  const input = await sharp(file(v)).resize(w, H, { fit: "fill" }).extract({ left: (w - SLICE) >> 1, top: 0, width: SLICE, height: H }).png().toBuffer();
  const [r, g, b] = await sharp(file(v)).resize(1, 1, { fit: "fill" }).modulate({ saturation: 1.35, brightness: 1.12 }).removeAlpha().raw().toBuffer();
  return { input, left: i * SLICE, top: 0, rgb: [r, g, b] };
}));
await sharp(Buffer.from(slices.flatMap((s) => s.rgb)), { raw: { width: slices.length, height: 1, channels: 3 } })
  .png().toFile(path.join(ROOT, "public/bar.png"));
await sharp({ create: { width: order.length * SLICE, height: H, channels: 3, background: "#000" } })
  .composite(slices.map(({ input, left, top }) => ({ input, left, top }))).webp({ quality: 72, effort: 6 }).toFile(path.join(ROOT, "public/strip.webp"));

// Centre and diameter of each moon, measured on the photograph's largest web version.
const MOON = {
  "img-2482": [704, 402, 252], "img-2643": [528, 861, 560], "dsc-7222": [1004, 616, 560], "exex-1": [1207, 1093, 640],
  "exex-12": [1380, 1248, 1180], "img-2051": [883, 646, 563], "img-5629": [335, 341, 553], "img-4468": [284, 523, 193],
  "exex-095": [928, 1413, 140], "img-5631": [228, 340, 90],
};
const FADE = { "img-5629": [0.64, 0.76] }; // this one was framed close to the edge
await mkdir(path.join(ROOT, "public/moons"), { recursive: true });
for (const id of sections.find((s) => s.moons)?.moons ?? []) {
  const [cx, cy, d] = MOON[id];
  const v = byId.get(id).variants.at(-1);
  const pad = Math.round(d);
  const half = Math.round(d * 0.8);
  const padded = await sharp(file(v)).extend({ top: pad, bottom: pad, left: pad, right: pad, background: "#000" }).toBuffer();
  // fade each crop to pure black before its edge, so the discs sit on the page with no frame around them
  const [inner, outer] = FADE[id] ?? [0.68, 0.98];
  const veil = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><defs><radialGradient id="g"><stop offset="${inner}" stop-color="#000" stop-opacity="0"/><stop offset="${outer}" stop-color="#000"/></radialGradient></defs><rect width="480" height="480" fill="url(#g)"/></svg>`);
  let crop = sharp(await sharp(padded).extract({ left: cx + pad - half, top: cy + pad - half, width: half * 2, height: half * 2 })
    .resize(480, 480, { kernel: "lanczos3" }).png().toBuffer());
  crop = id === "img-2482" ? crop.linear(1.12, -22) : crop.composite([{ input: veil }]); // Venus sits near the edge, so that sky is darkened instead
  await crop.webp({ quality: 84, effort: 6 }).toFile(path.join(ROOT, `public/moons/${id}.webp`));
}
console.log(`strip: ${order.length} slices`);
