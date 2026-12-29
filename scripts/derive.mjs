// Builds the composite images from public/photos. Run after changing src/data/catalogue.json: npm run derive
//   public/horizon/        the opening screen: the photographs in catalogue.json's "horizon" list, scaled so their
//                          horizons share one line, dissolved into each other and cut into tiles that loop
//   public/sky/            four skies and a field of stars cut from the photographs, for the water on the opening screen
//   public/bar.png         every photograph as one colour (header)
//   public/moons/<id>.webp each moon cropped so every disc has the same diameter
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const json = async (f) => JSON.parse(await readFile(path.join(ROOT, "src/data", f), "utf8"));
const { sections, horizon } = await json("catalogue.json");
const byId = new Map((await json("photos.generated.json")).map((p) => [p.id, p]));
const order = [...new Set(sections.flatMap((s) => (s.rows ?? [s.moons]).flatMap((r) => (Array.isArray(r) ? r : r.photos ?? [r.solo]))))];
const file = (v) => path.join(ROOT, "public/photos", v.file);
const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/* ── One horizon ─────────────────────────────────────────────────────────────
   y      where the horizon sits in the photograph, as a share of its height
   blend  how far the photograph dissolves into the one on its left, at and below the horizon,
          as a share of the strip's height. Skies always dissolve over a longer distance.
   foot   optional: a wider blend at the bottom edge, for a subject that stands close to the left side */
const H = 1400, LINE = 0.68, SKY = 0.62, TILES = 9, SPARE = 4;
const parts = [];
for (const { id, y, blend, foot = blend } of horizon) {
  const v = byId.get(id).variants.at(-1);
  const scale = Math.max(LINE / y, (1 - LINE) / (1 - y)); // smallest size that still fills the strip
  const w = Math.round((v.w / v.h) * scale * H);
  const top = Math.max(0, Math.min(v.h - Math.round(v.h / scale), Math.round((y - LINE / scale) * v.h)));
  const data = await sharp(file(v)).removeAlpha().extract({ left: 0, top, width: v.w, height: Math.round(v.h / scale) })
    .resize(w, H, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
  parts.push({ id, w, data, blend: Math.round(blend * H), foot: Math.round(foot * H) });
}
let x = 0;
parts.forEach((p, i) => { if (i) x += parts[i - 1].w - p.blend; p.x = x; });
const W = x + parts.at(-1).w - parts[0].blend; // the first photograph also dissolves out of the last one

const out = new Uint8ClampedArray(W * H * 3);
const reach = (y, { blend, foot }) => blend + (SKY * H - blend) * (1 - smooth(y / (LINE * H * 0.92))) + (foot - blend) * smooth((y / H - LINE - 0.06) / (0.94 - LINE));
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 1.6; // keeps long gradients from banding
const n = parts.length;
parts.forEach((p, i) => {
  const prev = parts[(i + n - 1) % n];
  // colour of the previous photograph at its right edge, averaged, for skies that outlast it
  const edge = new Float64Array(H * 3);
  for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) {
    let s = 0, k = 0;
    for (let yy = Math.max(0, y - 14); yy <= Math.min(H - 1, y + 14); yy += 2) for (let xx = prev.w - 24; xx < prev.w; xx += 4) { s += prev.data[(yy * prev.w + xx) * 3 + c]; k++; }
    edge[y * 3 + c] = s / k;
  }
  const next = parts[(i + 1) % n];
  const end = p.w - next.blend; // the next photograph takes over from here and reads this one underneath
  for (let y = 0; y < H; y++) {
    const r = reach(y, p);
    for (let px = 0; px < end; px++) {
      const a = smooth(px / r);
      const to = ((((p.x + px) % W) + W) % W + y * W) * 3;
      const from = (y * p.w + px) * 3;
      for (let c = 0; c < 3; c++) {
        let v = p.data[from + c];
        if (a < 1) {
          const ux = prev.w - p.blend + px; // same place in the previous photograph
          const m = smooth((ux - (prev.w - p.blend)) / Math.max(1, p.blend * 0.9)); // ease from its real pixels to its edge colour
          const u = ux < prev.w ? prev.data[(y * prev.w + ux) * 3 + c] * (1 - m) + edge[y * 3 + c] * m : edge[y * 3 + c];
          v = u * (1 - a) + v * a;
        }
        out[to + c] = v + noise();
      }
    }
  }
});

const dir = path.join(ROOT, "public/horizon");
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const tile = Math.ceil(W / TILES);
const loop = Buffer.alloc((W + SPARE) * H * 3); // each tile runs a few pixels into the next so no gap can show
for (let y = 0; y < H; y++) {
  loop.set(out.subarray(y * W * 3, (y + 1) * W * 3), y * (W + SPARE) * 3);
  loop.set(out.subarray(y * W * 3, (y * W + SPARE) * 3), (y * (W + SPARE) + W) * 3);
}
const whole = sharp(loop, { raw: { width: W + SPARE, height: H, channels: 3 }, limitInputPixels: false });
const tiles = [];
for (let t = 0; t < TILES; t++) {
  const left = t * tile;
  const width = Math.min(tile + SPARE, W + SPARE - left);
  const cut = await whole.clone().extract({ left, top: 0, width, height: H }).png({ compressionLevel: 1 }).toBuffer();
  await sharp(cut).webp({ quality: 80, effort: 5, smartSubsample: true }).toFile(path.join(dir, `${t}.webp`));
  await sharp(cut).resize({ height: 800 }).webp({ quality: 78, effort: 5, smartSubsample: true }).toFile(path.join(dir, `${t}-s.webp`));
  tiles.push({ x: +(left / H).toFixed(5), w: +(width / H).toFixed(5) });
}
// everything in units of the strip's height; "from" is where each photograph has taken over from the last
await writeFile(path.join(ROOT, "src/data/horizon.generated.json"), JSON.stringify({
  width: +(W / H).toFixed(5), tiles,
  photos: parts.map((p, i) => {
    const start = p.x + p.blend / 2, end = p.x + p.w - parts[(i + 1) % n].blend / 2;
    return { id: p.id, from: +(start / H).toFixed(5), mid: +((start + end) / 2 / H).toFixed(5) };
  }),
}, null, 1) + "\n");
console.log(`horizon: ${n} photographs, ${W}x${H}`);

/* ── Skies ──────────────────────────────────────────────────────────────────────
   Each is the part of a photograph above its horizon, so the bottom edge of the picture meets the water.
   still.webp in the same folder is a screenshot of the finished scene, shown where WebGL isn't available. */
await mkdir(path.join(ROOT, "public/sky"), { recursive: true });
const SKIES = [ // photograph, top and bottom of the crop as shares of its height, softening
  ["img-3982", 0, 0.728, 0.6], ["img-2426", 0.3, 0.885, 1.2], ["img-3880", 0.42, 0.775, 48], ["img-3082", 0, 0.688, 3],
];
for (const [i, [id, a, b, soft]] of SKIES.entries()) {
  const v = byId.get(id).variants.at(-1);
  await sharp(file(v)).extract({ left: 0, top: Math.round(a * v.h), width: v.w, height: Math.round((b - a) * v.h) })
    .resize(1600, 760, { fit: "fill", kernel: "lanczos3" }).median(9).blur(soft).webp({ quality: 86, effort: 5, smartSubsample: true })
    .toFile(path.join(ROOT, `public/sky/${i}.webp`));
}
{
  const v = byId.get("img-8729").variants.at(-1);
  await sharp(file(v)).extract({ left: Math.round(v.w * 0.36), top: Math.round(v.h * 0.12), width: Math.round(v.w * 0.62), height: Math.round(v.h * 0.3) })
    .greyscale().linear(1.5, -40).resize(1400, 860, { fit: "cover" }).webp({ quality: 80 }).toFile(path.join(ROOT, "public/sky/stars.webp"));
}

/* ── Header bar ─────────────────────────────────────────────────────────────── */
const colours = [];
for (const id of order) {
  const px = await sharp(file(byId.get(id).variants[0])).resize(1, 1, { fit: "fill" }).modulate({ saturation: 1.35, brightness: 1.12 }).removeAlpha().raw().toBuffer();
  colours.push(...px);
}
await sharp(Buffer.from(colours), { raw: { width: order.length, height: 1, channels: 3 } }).png().toFile(path.join(ROOT, "public/bar.png"));

/* ── Moons ──────────────────────────────────────────────────────────────────── */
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

