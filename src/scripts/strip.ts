import { openPhoto } from "./viewer";

/* The opening screen: every photograph as a thin slice, bright to dark. The one under the pointer
   opens to its full shape and its neighbours lean apart. Slices come from a single small image
   (public/strip.webp); full photographs load only for the few around the pointer. */

interface Item { id: string; ar: number; line: string; alt: string; src: string; hi: string }
const SLICE = 24; // width of one slice in strip.webp, set in scripts/derive.mjs

const canvas = document.querySelector<HTMLCanvasElement>("#strip");
const data = document.querySelector("#strip-data");
if (canvas && data) {
  const items: Item[] = JSON.parse(data.textContent!);
  const N = items.length;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const caption = document.querySelector<HTMLElement>("#strip-line")!;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  let W = 0, H = 0, dpr = 1, raf = 0, visible = true, settle = 0;
  let idx = -1; // nothing open yet
  const w = new Float64Array(N).fill(1 / N); // current widths as shares of the strip
  const target = new Float64Array(N).fill(1 / N);
  const full: (HTMLImageElement | undefined)[] = Array(N);
  const sharp: (HTMLImageElement | undefined)[] = Array(N);
  const sheet = new Image();

  const ready = (im?: HTMLImageElement) => !!im && im.complete && im.naturalWidth > 0;
  const fetchInto = (store: (HTMLImageElement | undefined)[], i: number, src: string) => {
    if (i < 0 || i >= N || store[i]) return;
    const im = new Image();
    im.decoding = "async";
    im.onload = kick;
    im.src = src;
    store[i] = im;
  };

  const openWidth = (i: number) => Math.min((H * items[i].ar) / W, W < 720 ? 0.74 : 0.56);

  const aim = () => {
    const near = W < 720 ? [0.05, 0.022] : [0.075, 0.036, 0.018]; // widths of the neighbours, as shares of the strip
    if (idx < 0) { target.fill(1 / N); return; }
    const open = openWidth(idx);
    let used = open, count = 1;
    target.fill(-1);
    target[idx] = open;
    near.forEach((v, k) => {
      for (const j of [idx - k - 1, idx + k + 1]) if (j >= 0 && j < N) { target[j] = v; used += v; count++; }
    });
    const rest = Math.max(0, 1 - used) / (N - count);
    for (let i = 0; i < N; i++) if (target[i] < 0) target[i] = rest;
  };

  const draw = () => {
    let x = 0;
    for (let i = 0; i < N; i++) {
      const a = Math.round(x * W * dpr);
      x += w[i];
      const b = i === N - 1 ? canvas.width : Math.round(x * W * dpr);
      const pw = b - a;
      if (pw <= 0) continue;
      const im = ready(sharp[i]) ? sharp[i] : ready(full[i]) ? full[i] : undefined;
      if (im && pw > SLICE * 0.8) {
        // the photograph keeps its own height; the panel shows as much of its middle as it has room for
        const sw = Math.min(im.naturalWidth, (pw / canvas.height) * im.naturalHeight);
        ctx.drawImage(im, (im.naturalWidth - sw) / 2, 0, sw, im.naturalHeight, a, 0, pw, canvas.height);
      } else if (ready(sheet)) {
        ctx.drawImage(sheet, i * SLICE + 0.5, 0, SLICE - 1, sheet.naturalHeight, a, 0, pw, canvas.height);
      }
    }
  };

  const frame = () => {
    raf = 0;
    const k = reduce.matches ? 1 : 0.16;
    let moving = 0;
    for (let i = 0; i < N; i++) {
      const d = target[i] - w[i];
      w[i] += d * k;
      moving += Math.abs(d);
    }
    draw();
    if (moving * W > 0.6) kick();
  };
  function kick() { if (!raf && visible && W) raf = requestAnimationFrame(frame); }

  const go = (i: number) => {
    i = Math.max(0, Math.min(N - 1, i));
    if (i === idx) return;
    idx = i;
    const it = items[i];
    caption.textContent = it.line;
    canvas.setAttribute("aria-valuenow", String(i + 1));
    canvas.setAttribute("aria-valuetext", it.alt);
    for (const j of [i, i + 1, i - 1]) if (items[j]) fetchInto(full, j, items[j].src);
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      for (const j of [i + 2, i - 2]) if (items[j]) fetchInto(full, j, items[j].src);
      if (H * dpr > 1100) fetchInto(sharp, i, items[i].hi);
    }, 350);
    aim();
    kick();
  };

  // The open panel always contains the pointer, because both run left to right over the same width.
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return Math.floor(((e.clientX - r.left) / r.width) * N);
  };
  const openBox = () => {
    const r = canvas.getBoundingClientRect();
    let x = 0;
    for (let i = 0; i < idx; i++) x += w[i];
    const full = Math.min(r.height * items[idx].ar, r.width);
    const mid = r.left + (x + w[idx] / 2) * r.width;
    return new DOMRect(mid - full / 2, r.top, full, r.height);
  };

  let before = -1, sx = 0, dragged = false;
  canvas.addEventListener("pointerdown", (e) => {
    before = idx; sx = e.clientX; dragged = false;
    if (e.pointerType !== "mouse") {
      // a tap inside the photograph that is already open should open it, not jump to the slice behind it
      const r = canvas.getBoundingClientRect();
      const b = idx >= 0 ? openBox() : undefined;
      if (!(b && w[idx] > 0.2 && e.clientX > Math.max(b.left, r.left) && e.clientX < b.right)) go(at(e));
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") { go(at(e)); return; }
    if (!e.isPrimary) return;
    if (Math.abs(e.clientX - sx) > 8) dragged = true;
    if (dragged) go(at(e));
  });
  canvas.addEventListener("click", () => { if (!dragged && idx === before && idx >= 0) openPhoto(items[idx].id, canvas, openBox()); });
  canvas.addEventListener("keydown", (e) => {
    const move: Record<string, number> = { ArrowRight: idx + 1, ArrowUp: idx + 1, ArrowLeft: idx - 1, ArrowDown: idx - 1, PageUp: idx + 10, PageDown: idx - 10, Home: 0, End: N - 1 };
    if (e.key in move) { e.preventDefault(); go(move[e.key]); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPhoto(items[idx].id, canvas, openBox()); }
  });

  new ResizeObserver(() => {
    W = canvas.clientWidth; H = canvas.clientHeight; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    aim(); draw(); kick();
  }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(canvas);

  sheet.onload = () => {
    draw();
    // hold the closed strip for a moment, then open the first photograph unless someone got there before us
    const first = Number(canvas.dataset.start);
    fetchInto(full, first, items[first].src);
    setTimeout(() => { if (idx < 0) go(first); }, reduce.matches ? 0 : 700);
  };
  sheet.src = "/strip.webp";
}
