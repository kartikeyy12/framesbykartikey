import generated from "./photos.generated.json";
import catalogue from "./catalogue.json";
import fall from "./fall.json";

// Everything you'd edit by hand is in catalogue.json: section order, which photographs share a row,
// the line under each one and its alt text. This file only joins that to the image manifest.

export interface Variant { file: string; w: number; h: number; bytes: number }
export interface Photo {
  id: string; n: number; section: string; line: string; alt: string;
  w: number; h: number; ar: number; color: string; lqip: string; variants: Variant[];
}
/** `as` is only used by the best work section: see .best in global.css for what each one looks like. */
export type Layout = "lead" | "offset" | "spot" | "drop" | "even" | "sky";
export interface Row { solo?: Photo; as?: Layout; flip?: boolean; head?: string; note?: string; more?: string; photos: Photo[] }
export interface Section { id: string; title: string; intro: string; rows: Row[]; moons: Photo[]; photos: Photo[] }

type RawRow = string[] | { solo: string; more?: string } | { as: Layout; photos: string[]; flip?: boolean; head?: string; note?: string; more?: string };
type RawSection = { id: string; title: string; intro: string; rows?: RawRow[]; moons?: string[] };

const manifest = new Map(generated.map((g) => [g.id, g]));
const text = catalogue.photos as Record<string, { line: string; alt: string }>;
const made = new Map<string, Photo>(); // a photograph can appear twice (the moon does) but it is only counted once

const photo = (id: string, section: string): Photo => {
  const had = made.get(id);
  if (had) return had;
  const g = manifest.get(id);
  const t = text[id];
  if (!g) throw new Error(`catalogue.json lists "${id}", but it has no web versions. Run npm run images.`);
  if (!t) throw new Error(`catalogue.json has no line or alt text for "${id}".`);
  const p = { ...g, ...t, n: made.size, section, ar: g.w / g.h };
  made.set(id, p);
  return p;
};

export const sections: Section[] = (catalogue.sections as RawSection[]).map((s) => {
  const rows: Row[] = (s.rows ?? []).map((r) => {
    if (Array.isArray(r)) return { photos: r.map((id) => photo(id, s.id)) };
    if ("photos" in r) return { ...r, photos: r.photos.map((id) => photo(id, s.id)) };
    const p = photo(r.solo, s.id);
    return { solo: p, more: r.more, photos: [p] };
  });
  const moons = (s.moons ?? []).map((id) => photo(id, s.id));
  return { id: s.id, title: s.title, intro: s.intro, rows, moons, photos: [...rows.flatMap((r) => r.photos), ...moons].filter((p) => p.section === s.id) };
});

export const photos: Photo[] = [...made.values()];
/** The opening screen: each photograph sits inside the one before it. fall.json says where, see README.md. */
export const opening = fall.map(({ id, ...place }) => {
  const p = made.get(id);
  if (!p) throw new Error(`"${id}" is in fall.json but not on the page.`);
  return { p, ...place };
});

const unused = generated.filter((g) => !made.has(g.id)).map((g) => g.id);
if (unused.length) throw new Error(`These photographs have web versions but no place in catalogue.json: ${unused.join(", ")}`);

export const url = (v: Variant) => `/photos/${v.file}`;
export const srcset = (p: Photo) => p.variants.map((v) => `${url(v)} ${v.w}w`).join(", ");
export const largest = (p: Photo) => p.variants[p.variants.length - 1];
export const atLeast = (p: Photo, h: number) => p.variants.find((v) => v.h >= h) ?? largest(p);
