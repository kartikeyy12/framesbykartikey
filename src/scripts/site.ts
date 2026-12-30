import "./opening";
import "./horizon";
import "./viewer";
import "./scroll";

const root = document.documentElement;
const links = [...document.querySelectorAll<HTMLAnchorElement>(".scrub a")];
const scrub = document.querySelector<HTMLElement>(".scrub")!;
const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const opening = document.querySelector<HTMLElement>(".open")!;
const stage = document.querySelector<HTMLElement>("#open")!;

/* ── Colour of the page ──
   Each part has its own tone (see global.css). Where two parts meet, the background is mixed from both by how far you
   have scrolled, so it moves exactly as fast as you do. The mix finishes before the next heading reaches the middle. */
type Lab = [number, number, number];
const parts = [...document.querySelectorAll<HTMLElement>("section[data-tone], footer[data-tone]")];
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toLab = (hex: string): Lab => {
  if (hex.length === 4) hex = hex.replace(/[0-9a-f]/gi, "$&$&"); // the build shortens #000000 to #000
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
    const k = (vh - (tops[i] - scrollY)) / (vh * 0.5); // begins as the next part comes into view, done when it is halfway up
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
  // the opening photograph stays behind for a moment while the page moves over it, and the name dissolves
  const past = scrollY - (opening.offsetHeight - stage.offsetHeight);
  if (past < vh * 1.1) opening.style.setProperty("--gone", Math.min(1, Math.max(0, past / vh)).toFixed(4));
  for (const l of links) l.toggleAttribute("aria-current", l.dataset.for === here.id);
};

/* ── Header ── clear over the opening photograph, solid after it; the bar of colours follows the photograph nearest the middle */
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

/* ── Photographs come into focus ──
   Each one starts loading two screens before it is needed. Its own blurred colours are already in place when it enters
   the screen, and the sharp picture fades in over them once it has been decoded, so nothing appears out of nowhere. */
const pictures = new Map<Element, Promise<void>>();
const fetchAhead = (el: Element) => {
  let p = pictures.get(el);
  if (!p) {
    const im = el.querySelector("img");
    if (!im) p = Promise.resolve();
    else {
      im.loading = "eager";
      p = (im.complete ? Promise.resolve() : new Promise<void>((done) => { im.onload = im.onerror = () => done(); })).then(() => im.decode()).catch(() => {});
    }
    pictures.set(el, p);
  }
  return p;
};
const arrivals = document.querySelectorAll("figure, .head, .sub, .moons li, .recall, .bio, .about h2, .contact");
const watch = (margin: string, threshold: number, then: (el: Element) => void) => {
  const o = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { o.unobserve(e.target); then(e.target); } }, { rootMargin: margin, threshold });
  arrivals.forEach((el) => o.observe(el));
};
watch("200% 0px 200% 0px", 0, fetchAhead);
watch("40% 0px 60% 0px", 0, (el) => el.classList.add("near"));
watch("0px 0px -6% 0px", 0, (el) => { fetchAhead(el).then(() => el.classList.add("in")); });
