import { openPhoto } from "./viewer";

/* The opening screen: ten photographs sharing one horizon, drifting past in a loop.
   It keeps its own slow pace. Resting the pointer towards an edge leans the drift that way, and dragging
   moves it by hand, but every change of speed is eased over a second or more, so a quick hand never makes a quick picture. */

interface Data { width: number; tiles: { x: number; w: number }[]; photos: { id: string; from: number; mid: number; line: string; href: string; tone: string }[] }

// speeds are in strip heights per second
const DRIFT = 0.026;
const LEAN = 0.085; // extra speed with the pointer right at an edge
const EASE = 1.3; // seconds for the drift to change its mind

const box = document.querySelector<HTMLElement>("#horizon");
const source = document.querySelector("#horizon-data");
if (box && source) {
  const { width: LOOP, tiles, photos }: Data = JSON.parse(source.textContent!);
  const section = box.closest<HTMLElement>(".open")!;
  const line = document.querySelector<HTMLAnchorElement>("#now")!;
  const toggle = document.querySelector<HTMLButtonElement>("#drift")!;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const mod = (v: number, m: number) => ((v % m) + m) % m;

  const imgs = [...box.querySelectorAll<HTMLImageElement>("img")];
  let W = 0, H = 0;
  let centre = photos[Number(box.dataset.start)].mid; // place on the loop at the middle of the screen
  let speed = 0, lean = 0, paused = reduce.matches, visible = true;
  let held = false, moved = 0, startX = 0, startAt = 0, aim = 0; // dragging
  let last = 0, raf = 0, shown = Number(box.dataset.start);

  const place = () => {
    const span = W / H;
    imgs.forEach((im, i) => {
      // nearest copy of this tile to the middle of the screen
      const t = tiles[i];
      const off = mod(t.x + t.w / 2 - centre + LOOP / 2, LOOP) - LOOP / 2 - t.w / 2;
      const near = off < span / 2 + 1.2 && off + t.w > -span / 2 - 1.2;
      if (near && im.dataset.src) { // load a tile a little before it is needed
        im.srcset = im.dataset.srcset!;
        im.src = im.dataset.src;
        delete im.dataset.src;
      }
      const on = off < span / 2 && off + t.w > -span / 2;
      im.style.visibility = on ? "visible" : "hidden";
      if (on) im.style.transform = `translate3d(${W / 2 + off * H}px,0,0)`;
    });
  };

  const photoAt = (at: number) => {
    let i = photos.length - 1; // before the first photograph takes over, the last one is still showing
    photos.forEach((p, k) => { if (at >= p.from) i = k; });
    return i;
  };

  const caption = () => {
    const i = photoAt(mod(centre, LOOP));
    if (i === shown) return;
    shown = i;
    const p = photos[i];
    line.classList.add("turning");
    setTimeout(() => { line.textContent = p.line; line.href = p.href; line.dataset.id = p.id; line.classList.remove("turning"); }, reduce.matches ? 0 : 600);
    section.dataset.tone = p.tone;
    if (section.dataset.current !== undefined) root.dataset.tone = p.tone;
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (held) {
      const before = centre;
      centre += (aim - centre) * (1 - Math.exp(-dt / 0.28));
      speed = Math.max(-0.5, Math.min(0.5, (centre - before) / dt));
    } else {
      const want = paused ? 0 : DRIFT + lean * LEAN;
      speed += (want - speed) * (1 - Math.exp(-dt / EASE));
      centre += speed * dt;
    }
    if (!held) centre = mod(centre, LOOP);
    place();
    caption();
    if (visible && (held || !paused || Math.abs(speed) > 0.0005)) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  box.addEventListener("pointermove", (e) => {
    if (held) {
      moved = Math.max(moved, Math.abs(e.clientX - startX));
      aim = startAt - (e.clientX - startX) / H;
    } else if (e.pointerType === "mouse") {
      const u = ((e.clientX - box.getBoundingClientRect().left) / W) * 2 - 1;
      lean = Math.sign(u) * Math.max(0, (Math.abs(u) - 0.3) / 0.7) ** 1.5 * (u < 0 ? 1.3 : 1); // the middle third changes nothing
    }
    wake();
  });
  box.addEventListener("pointerleave", () => { lean = 0; });
  box.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    held = true; moved = 0; startX = e.clientX; startAt = aim = centre;
    box.classList.add("held");
    if (e.pointerType === "mouse") box.setPointerCapture(e.pointerId);
    wake();
  });
  const release = () => { held = false; box.classList.remove("held"); };
  box.addEventListener("pointerup", release);
  box.addEventListener("pointercancel", release);
  box.addEventListener("dragstart", (e) => e.preventDefault());
  box.addEventListener("click", (e) => {
    if (moved > 8) return;
    const at = mod(centre + (e.clientX - box.getBoundingClientRect().left - W / 2) / H, LOOP);
    openPhoto(photos[photoAt(at)].id, line);
  });
  line.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openPhoto(line.dataset.id!, line);
  });

  const label = () => { toggle.textContent = paused ? "Play" : "Pause"; };
  toggle.addEventListener("click", () => { paused = !paused; label(); wake(); });
  label();
  toggle.hidden = false;

  new ResizeObserver(() => { W = box.clientWidth; H = box.clientHeight; place(); wake(); }).observe(box);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(box);
  box.classList.add("on");
}
