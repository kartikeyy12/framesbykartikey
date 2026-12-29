import "./horizon";
import "./viewer";

/* The page takes the tone of whichever section is crossing the middle of the screen,
   and the header strip marks the same section. */
const root = document.documentElement;
const links = [...document.querySelectorAll<HTMLAnchorElement>(".scrub a")];
const scrub = document.querySelector<HTMLElement>(".scrub")!;
const opening = document.querySelector<HTMLElement>(".open");
const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

const tone = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      opening?.toggleAttribute("data-current", el === opening);
      root.dataset.tone = el.dataset.tone!;
      for (const a of links) a.toggleAttribute("aria-current", a.dataset.for === el.id);
      theme?.setAttribute("content", getComputedStyle(root).getPropertyValue("--bg").trim());
    }
  },
  { rootMargin: "-50% 0px -50% 0px" },
);
document.querySelectorAll("section[data-tone], footer[data-tone]").forEach((el) => tone.observe(el));

/* The header strip stays out of the way until the opening screen has scrolled past. */
if (opening) new IntersectionObserver(([e]) => scrub.toggleAttribute("data-on", !e.isIntersecting), { rootMargin: "-80px 0px 0px 0px" }).observe(opening);

/* A small marker on the header strip follows the photograph nearest the middle of the screen. */
const marks = [...document.querySelectorAll<HTMLElement>("a[data-photo]")];
let queued = false;
const follow = () => {
  queued = false;
  const mid = innerHeight / 2;
  let best = 0, gap = Infinity;
  for (const a of marks) {
    const r = a.getBoundingClientRect();
    if (r.bottom < -innerHeight || r.top > innerHeight * 2) continue;
    const d = Math.abs((r.top + r.bottom) / 2 - mid);
    if (d < gap) { gap = d; best = Number(a.dataset.n); }
  }
  if (gap < Infinity) scrub.style.setProperty("--at", String((best + 0.5) / marks.length));
};
addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(follow); } }, { passive: true });
follow();
