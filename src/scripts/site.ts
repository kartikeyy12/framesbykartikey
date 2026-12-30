import "./water";
import "./horizon";
import "./viewer";

const root = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const links = [...document.querySelectorAll<HTMLAnchorElement>(".scrub a")];
const scrub = document.querySelector<HTMLElement>(".scrub")!;
const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const opening = document.querySelector<HTMLElement>(".open")!;

/* ── Colour of the page ──
   Each part has its own tone (see global.css). Where two parts meet, the background is mixed from both by how far you
   have scrolled, so it moves exactly as fast as you do. The mix finishes before the next heading reaches the middle. */
type Lab = [number, number, number];
const parts = [...document.querySelectorAll<HTMLElement>("section[data-tone], footer[data-tone]")];
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toLab = (hex: string): Lab => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const tones = new Map<string, Lab>();
const probe = document.createElement("i");
probe.hidden = true;
document.body.append(probe);
for (const el of parts) {
  const t = el.dataset.tone!;
  if (tones.has(t)) continue;
  probe.dataset.tone = t;
  tones.set(t, toLab(getComputedStyle(probe).getPropertyValue("--tone").trim()));
}
probe.remove();

let tops: number[] = [];
const measure = () => { tops = parts.map((el) => el.getBoundingClientRect().top + scrollY); };
const paint = () => {
  const vh = innerHeight;
  let from = 0, t = 0;
  for (let i = 1; i < parts.length; i++) {
    const k = (vh - (tops[i] - scrollY)) / (vh * 0.42); // begins as the next part comes into view, done by 58% of the way up
    if (k <= 0) break;
    if (k >= 1) { from = i; t = 0; } else { t = k; break; }
  }
  const a = parts[from], b = parts[Math.min(parts.length - 1, from + 1)];
  t = t * t * (3 - 2 * t);
  const A = tones.get(a.dataset.tone!)!, B = tones.get(b.dataset.tone!)!;
  const c = A.map((v, i) => v + (B[i] - v) * t);
  const colour = `oklab(${c[0].toFixed(4)} ${c[1].toFixed(4)} ${c[2].toFixed(4)})`;
  root.style.setProperty("--bg", colour);
  const here = t > 0.5 ? b : a;
  if (root.dataset.tone !== here.dataset.tone) {
    root.dataset.tone = here.dataset.tone!;
    theme?.setAttribute("content", colour);
  }
  // the name dissolves as the water leaves, so it never meets the menu
  const left = (scrollY - (opening.offsetHeight - vh)) / vh;
  if (left < 1.1) opening.style.setProperty("--gone", Math.min(1, Math.max(0, left - 0.12) / 0.42).toFixed(3));
  for (const l of links) l.toggleAttribute("aria-current", l.dataset.for === here.id);
};

/* ── Header ── clear over the water, solid after it; the bar of colours follows the photograph nearest the middle */
new IntersectionObserver(([e]) => root.toggleAttribute("data-over", e.isIntersecting), { rootMargin: "-90px 0px 0px 0px" }).observe(opening);
const marks = [...document.querySelectorAll<HTMLElement>("a[data-photo]")];
const total = Number(getComputedStyle(scrub).getPropertyValue("--total")) || new Set(marks.map((m) => m.dataset.photo)).size;
const follow = () => {
  const mid = innerHeight / 2;
  let best = 0, gap = Infinity;
  for (const a of marks) {
    const r = a.getBoundingClientRect();
    if (r.bottom < -innerHeight || r.top > innerHeight * 2) continue;
    const d = Math.abs((r.top + r.bottom) / 2 - mid);
    if (d < gap) { gap = d; best = Number(a.dataset.n); }
  }
  if (gap < Infinity) scrub.style.setProperty("--at", String((best + 0.5) / total));
};

let queued = false;
const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); follow(); }); } };
addEventListener("scroll", onScroll, { passive: true });
new ResizeObserver(() => { measure(); onScroll(); }).observe(document.body);
measure(); paint(); follow();

/* ── Photographs settle into place the first time they are seen ── */
if (!reduce.matches) {
  root.classList.add("arrivals");
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
  }, { rootMargin: "0px 0px -9% 0px", threshold: 0.02 });
  document.querySelectorAll("figure, .head, .sub, .moons li").forEach((el) => seen.observe(el));
}
