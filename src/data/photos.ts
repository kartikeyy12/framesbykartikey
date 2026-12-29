import generated from "./photos.generated.json";
import catalogue from "./catalogue.json";

// Everything you'd edit by hand is in catalogue.json: section order, which photographs share a row,
// the line under each one and its alt text. This file only joins that to the image manifest.

export interface Variant { file: string; w: number; h: number; bytes: number }
export interface Photo {
  id: string; n: number; section: string; line: string; alt: string;
  w: number; h: number; ar: number; color: string; lqip: string; variants: Variant[];
}
export type Row = { solo?: Photo; more?: string; photos: Photo[] };
export interface Section { id: string; title: string; intro: string; rows: Row[]; moons: Photo[]; photos: Photo[] }

type RawRow = string[] | { solo: string; more?: string };
type RawSection = { id: string; title: string; intro: string; rows?: RawRow[]; moons?: string[] };

const manifest = new Map(generated.map((g) => [g.id, g]));
const text = catalogue.photos as Record<string, { line: string; alt: string }>;
let n = 0;

const photo = (id: string, section: string): Photo => {
  const g = manifest.get(id);
  const t = text[id];
  if (!g) throw new Error(`catalogue.json lists "${id}", but it has no web versions. Run npm run images.`);
  if (!t) throw new Error(`catalogue.json has no line or alt text for "${id}".`);
  return { ...g, ...t, n: n++, section, ar: g.w / g.h };
};

export const sections: Section[] = (catalogue.sections as RawSection[]).map((s) => {
  const rows: Row[] = (s.rows ?? []).filter((r) => !Array.isArray(r) || r.length).map((r) => {
    if (Array.isArray(r)) return { photos: r.map((id) => photo(id, s.id)) };
    const p = photo(r.solo, s.id);
    return { solo: p, more: r.more, photos: [p] };
  });
  const moons = (s.moons ?? []).map((id) => photo(id, s.id));
  return { id: s.id, title: s.title, intro: s.intro, rows, moons, photos: [...rows.flatMap((r) => r.photos), ...moons] };
});

export const photos: Photo[] = sections.flatMap((s) => s.photos);

const used = new Set(photos.map((p) => p.id));
const unused = generated.filter((g) => !used.has(g.id)).map((g) => g.id);
if (unused.length) throw new Error(`These photographs have web versions but no place in catalogue.json: ${unused.join(", ")}`);

export const url = (v: Variant) => `/photos/${v.file}`;
export const srcset = (p: Photo) => p.variants.map((v) => `${url(v)} ${v.w}w`).join(", ");
export const largest = (p: Photo) => p.variants[p.variants.length - 1];
export const atLeast = (p: Photo, h: number) => p.variants.find((v) => v.h >= h) ?? largest(p);
