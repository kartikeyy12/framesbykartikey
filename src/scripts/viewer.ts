/* One photograph at a time. A native <dialog> handles focus, Esc and the inert background. */
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const dlg = document.querySelector<HTMLDialogElement>("#viewer")!;
const img = dlg.querySelector<HTMLImageElement>("#v-img")!;
const line = dlg.querySelector<HTMLElement>("#v-line")!;
const count = dlg.querySelector<HTMLElement>("#v-count")!;
const stage = dlg.querySelector<HTMLElement>(".v-stage")!;
// each photograph once, even if it appears twice on the page
const seen = new Set<string>();
const list = [...document.querySelectorAll<HTMLAnchorElement>("a[data-photo]")].filter((a) => !seen.has(a.dataset.photo!) && seen.add(a.dataset.photo!));
let idx = 0;
let opener: HTMLElement | null = null;

const wrap = (i: number) => (i + list.length) % list.length;

const load = (i: number) => {
  idx = wrap(i);
  const a = list[idx];
  img.style.setProperty("--ar", a.dataset.ar!);
  img.style.setProperty("--nw", a.dataset.nw!);
  img.style.backgroundImage = a.querySelector("img")!.style.backgroundImage;
  img.sizes = "100vw";
  img.srcset = a.dataset.srcset!;
  img.alt = a.dataset.alt!;
  line.textContent = a.dataset.line!;
  count.textContent = `${idx + 1} of ${list.length}`;
  for (const j of [idx + 1, idx - 1]) {
    const pre = new Image();
    pre.sizes = "100vw";
    pre.srcset = list[wrap(j)].dataset.srcset!;
  }
};

/** Opens a photograph by id. `from` is the box it should appear to grow out of. */
export const openPhoto = (id: string, source: HTMLElement, from?: DOMRect) => {
  const i = list.findIndex((a) => a.dataset.photo === id);
  if (i < 0) return;
  opener = source;
  dlg.showModal();
  load(i);
  if (from && !reduce.matches) {
    const to = img.getBoundingClientRect();
    if (to.width) img.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(.2,.7,.1,1)" },
    );
  }
};

const step = (d: number) => {
  load(idx + d);
  if (!reduce.matches) img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
};

document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const a = (e.target as Element).closest<HTMLAnchorElement>("a[data-photo]");
  if (!a) return;
  e.preventDefault();
  openPhoto(a.dataset.photo!, a, a.closest(".moons") ? undefined : a.getBoundingClientRect());
});
document.querySelector<HTMLButtonElement>("#recall")?.addEventListener("click", (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  openPhoto(b.dataset.open!, b);
});
dlg.querySelector("#v-prev")!.addEventListener("click", () => step(-1));
dlg.querySelector("#v-next")!.addEventListener("click", () => step(1));
dlg.querySelector("#v-close")!.addEventListener("click", () => dlg.close());
dlg.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "ArrowRight") step(1);
});
dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target === stage) dlg.close(); });
dlg.addEventListener("close", () => {
  // If the visitor moved on to another photograph, leave the page at that one.
  const a = list[idx];
  if (opener?.matches("a[data-photo]") && a !== opener) {
    a.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    a.focus({ preventScroll: true });
  } else opener?.focus({ preventScroll: true });
});

let sx = 0, sy = 0;
stage.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; });
stage.addEventListener("pointerup", (e) => {
  const dx = e.clientX - sx, dy = e.clientY - sy;
  if (e.pointerType === "touch" && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
});
