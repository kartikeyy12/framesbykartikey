import { openPhoto } from "./viewer";

/* The opening screen: an endless fall through eleven photographs. Each one really is inside the one before it, in an
   opening that was already there: the dark body of a bull, a frame on a museum wall, the lamp room of a lighthouse, the
   throat of a trombone, the dark half of the moon. Scrolling or holding falls faster, scrolling back climbs out again,
   and left alone it drifts. The last photograph holds the first, so it never ends.

   src/data/fall.json says where every opening is. public/fall/ has two small pictures for each: the shape of the opening,
   and a close-up from the full-size original so its edges stay sharp as you pass through. One shader draws it all. */

type View = [number, number, number]; // which part stays in view, from 0 to 1 across and down, and how close
interface Item {
  id: string; w: number; h: number; line: string; href: string; files: [string, number][];
  opening: keyof typeof KINDS; rect: [number, number, number, number]; nest: [number, number, number];
  middle?: [number, number]; wide: View | number; tall: View | number;
  when: [number, number, number, number]; pace: number; pale?: number;
}
const KINDS = { window: 0, dark: 1, petal: 2, glass: 3, print: 4 }; // how the next photograph sits in the opening

const DRIFT = 0.44; // speed when nobody touches it
const HELD = 0.95; // while holding
const TOP = 1.25; // the most a scroll can ask for, so nothing ever rushes past
const PER_PHOTO = 0.42; // screens of scrolling for one photograph
const DEEP = 4; // photographs visible inside each other at once

const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const level = (i: number) => `
uniform sampler2D b${i}, d${i}, m${i}; uniform vec3 v${i}, st${i}; uniform vec2 at${i}; uniform vec4 rect${i};`;
/* one photograph, with the close-up laid over its opening, and the next one inside it */
const picture = (i: number) => `
vec4 pic${i}(vec2 f){
  vec2 p = (f - v${i}.xy)/v${i}.z, u = vec2(p.x, p.y*at${i}.x), q = (u - rect${i}.xy)/(rect${i}.zw - rect${i}.xy);
  vec3 c = mix(texture(b${i}, u).rgb, texture(d${i}, q).rgb, smoothstep(0., .03, min(min(q.x, 1.-q.x), min(q.y, 1.-q.y))));
  ${i < DEEP - 1 ? `float mk = texture(m${i}, q).r*step(0., min(q.y, 1.-q.y))*max(step(0., q.x), step(rect${i}.x, .001))*max(step(q.x, 1.), step(.999, rect${i}.z));
  vec4 n = pic${i + 1}(f); c = join(c, n.rgb, n.a, mk, at${i}.y, st${i}, 1.5/v${i + 1}.z);` : ""}
  return vec4(c, min(min(u.x, 1.-u.x), min(u.y, 1.-u.y)));
}`;
const FS = `#version 300 es
precision highp float; out vec4 o; uniform vec2 res; uniform float pr, pale, show;
${Array.from({ length: DEEP }, (_, i) => level(i)).join("")}
/* c: this photograph, n: the next, e: distance to the next one's edge, mk: inside the opening or not, px: one pixel.
   st: how much the next one has appeared, how far the opening has given way, how much it has become itself */
vec3 join(vec3 c, vec3 n, float e, float mk, float kind, vec3 st, float px){
  float y3 = st.y*st.y*st.y, given = st.y*smoothstep(-px*y3, mix(.24, px, y3), e);
  if(kind < .5) return mix(c, n, max(mk*smoothstep(-px, px, e), given)*st.x);                                             // window: a clean edge
  if(kind < 1.5){ float in_ = smoothstep(0., mix(.10, px, pow(st.y, 7.)), e); return mix(c, n*in_, mix(mk, in_, st.y)*st.x); } // dark: surfaces out of black
  if(kind < 2.5){                                                                                                         // petal: a shadow on something pale, then itself
    float a = max(mk*smoothstep(-.13, -.08, e), st.y*smoothstep(mix(0., -.13, y3), mix(.22, -.08, y3), e))*st.x;
    return mix(c, mix(c*min(n/vec3(.60, .49, .45), vec3(1.06)), n, st.z), a); }
  if(kind < 3.5) return mix(c, n, mix(mk, 1., st.y)*smoothstep(0., mix(.14, px, pow(st.y, 5.)), e)*st.x);                 // glass: soft towards its edges
  return mix(c, mix(min(c*n*1.42 + n*.05, vec3(1.)), n, st.z), max(mk*smoothstep(-px, px, e), given)*st.x);               // print: on cloth, folds and all
}
${Array.from({ length: DEEP }, (_, i) => picture(DEEP - 1 - i)).join("")}
float grain(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
void main(){
  vec3 c = pic0(vec2(gl_FragCoord.x, res.y - gl_FragCoord.y)/pr).rgb; float y = gl_FragCoord.y/res.y;
  c *= 1. - (.44 + .26*pale)*smoothstep(.32 + .06*pale, 0., y); // quiet ground for the name and the line
  c *= 1. - (.26 + .20*pale)*smoothstep(.86, 1., y);
  c = mix(c*12.92, 1.055*pow(max(c, vec3(0.)), vec3(1./2.4)) - .055, step(.0031308, c));
  o = vec4(c + (grain(gl_FragCoord.xy) - .5)*.006, 1.)*show;
}`;

const box = document.querySelector<HTMLElement>("#open");
const source = document.querySelector("#open-data");
if (box && source) {
  const items: Item[] = JSON.parse(source.textContent!);
  const line = document.querySelector<HTMLAnchorElement>("#now")!;
  const hint = document.querySelector<HTMLElement>("#hint")!;
  const toggle = document.querySelector<HTMLButtonElement>("#drift")!;
  const nextButton = document.querySelector<HTMLButtonElement>("#next")!;
  const viewer = document.querySelector<HTMLDialogElement>("#viewer")!;
  const first = box.querySelector("img")!;
  const canvas = box.querySelector("canvas")!;
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const damp = (a: number, b: number, s: number, dt: number) => a + (b - a) * (1 - Math.exp(-dt / s));
  const at = (i: number) => ((i % items.length) + items.length) % items.length;

  let paused = reduce.matches, told = 0, turning = 0;
  const caption = (i: number) => {
    if (i === told) return;
    told = i;
    clearTimeout(turning);
    line.classList.add("turning");
    turning = window.setTimeout(() => {
      line.textContent = items[i].line; line.href = items[i].href; line.dataset.id = items[i].id;
      line.classList.remove("turning");
    }, 420);
  };
  line.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openPhoto(line.dataset.id!, line);
  });
  const label = () => { toggle.textContent = paused ? "Play" : "Pause"; root.toggleAttribute("data-paused", paused); };
  label();
  toggle.hidden = false;

  /* ── Without WebGL, or for visitors who asked for less motion: a plain crossfade, on request or on the clock ── */
  let isPlain = false;
  const plain = (keepLength = false) => {
    if (isPlain) return;
    isPlain = true;
    if (!keepLength) root.classList.remove("fall"); // later on, the page must not suddenly become shorter under the visitor
    box.classList.add("plain");
    hint.hidden = true; nextButton.hidden = false;
    let top = first, busy = false, clock = 0, index = told;
    const turn = async () => {
      if (busy) return;
      busy = true;
      const i = at(index + 1), it = items[i], im = new Image();
      const place = (v: View | number) => (Array.isArray(v) ? v : [it.middle![0], it.middle![1]]).map((n) => `${n * 100}%`);
      const [x, y] = place(it.wide), [tx, ty] = place(it.tall);
      im.alt = ""; im.className = "late";
      im.style.cssText = `--x:${x};--y:${y};--tx:${tx};--ty:${ty}`;
      im.sizes = "100vw"; im.srcset = it.files.map(([f, w]) => `${f} ${w}w`).join(", "); im.src = it.files[0][0];
      await im.decode().catch(() => {});
      top.after(im);
      void im.offsetWidth;
      im.classList.remove("late");
      index = i; caption(i);
      window.setTimeout(() => { top.remove(); top = im; busy = false; }, reduce.matches ? 60 : 2000);
      wait();
    };
    const wait = () => { clearTimeout(clock); if (!paused) clock = window.setTimeout(() => (document.hidden || scrollY > innerHeight ? wait() : turn()), 9000); };
    nextButton.addEventListener("click", turn);
    toggle.addEventListener("click", () => { paused = !paused; label(); wait(); });
    wait();
  };

  const gl = reduce.matches ? null : canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: "high-performance" });
  const start = () => {
    if (!gl) return plain();
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s);
    }
    gl.bindAttribLocation(program, 0, "p"); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return plain();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const where: Record<string, WebGLUniformLocation | null> = {};
    const u = (n: string) => (n in where ? where[n] : (where[n] = gl.getUniformLocation(program, n)));
    for (let i = 0; i < DEEP; i++) ["b", "d", "m"].forEach((k, j) => gl.uniform1i(u(k + i), i * 3 + j));

    /* ── size, and a quieter resolution for devices that cannot keep up ── */
    let W = 1, H = 1, pr = 1, quality = 1;
    const size = () => {
      W = box.clientWidth; H = box.clientHeight;
      pr = Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.75) * quality;
      const w = Math.max(2, Math.round(W * pr)), h = Math.max(2, Math.round(H * pr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    };
    /** where a photograph sits when it has just arrived: its width in CSS pixels, and its top left corner */
    const cover = (it: Item) => {
      const tall = W < H, v = tall ? it.tall : it.wide, ar = it.w / it.h, full = Math.max(W, H * ar);
      if (!Array.isArray(v)) { const s = full * v; return { s, x: W / 2 - it.middle![0] * s, y: H * (tall ? 0.44 : 0.5) - (it.middle![1] * s) / ar }; }
      const s = full * v[2];
      return { s, x: (W - s) * v[0], y: (H - s / ar) * v[1] };
    };

    /* ── photographs: only the ones near you are kept, so a phone never holds all eleven ── */
    interface Picture { t: WebGLTexture; ready: boolean }
    interface Set3 { base: Picture; close: Picture; mask: Picture; fade: number } // fade: a photograph that arrives late comes in gently
    const held = new Map<number, Set3>();
    const uploads: { p: Picture; go: () => void }[] = [];
    const biggest = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096);
    const load = (src: string, kind: "photo" | "mask"): Picture => {
      const p: Picture = { t: gl.createTexture()!, ready: false }, im = new Image();
      gl.bindTexture(gl.TEXTURE_2D, p.t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      im.onload = async () => {
        let pic: TexImageSource = im;
        try { await im.decode(); pic = await createImageBitmap(im); } catch { /* the image itself will do */ }
        uploads.push({ p, go: () => {
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.t);
          if (kind === "photo") gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, pic);
          else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, pic);
          gl.generateMipmap(gl.TEXTURE_2D);
          for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
          if (pic instanceof ImageBitmap) pic.close();
          p.ready = true;
        } });
        wake();
      };
      im.src = src;
      return p;
    };
    const want = (i: number) => {
      let s = held.get(i);
      if (!s) {
        const it = items[i], need = cover(it).s * Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.75) * 0.85, cap = W < 720 ? 1800 : 2800;
        const files = it.files.filter(([, w]) => w <= Math.min(biggest, cap));
        s = { base: load((files.find(([, w]) => w >= need) ?? files[files.length - 1])[0], "photo"), close: load(`/fall/${it.id}-close.webp`, "photo"), mask: load(`/fall/${it.id}-mask.webp`, "mask"), fade: 0 };
        held.set(i, s);
      }
      return s;
    };
    const ready = (s: Set3) => s.base.ready && s.close.ready && s.mask.ready;
    const letGo = (i: number) => { // two behind and five ahead stay
      const keep = new Set([-2, -1, 0, 1, 2, 3, 4, 5].map((d) => at(i + d)));
      for (const [k, s] of held) if (!keep.has(k)) {
        for (const p of [s.base, s.close, s.mask]) { gl.deleteTexture(p.t); const q = uploads.findIndex((x) => x.p === p); if (q >= 0) uploads.splice(q, 1); }
        held.delete(k);
      }
    };

    /* ── the fall ── */
    let z = 0, v = 0, owed = 0, shown = 0, rest = 0, mx = 0, my = 0, px = 0.5, py = 0.5, since = 99, down = 0, holding = false, travelled = 0, was = -1;
    const state = (it: Item, f: number) => { const [a, b, c, d] = it.when; return [ease((f - a) / b), ease((f - c) / d), ease((f - 0.42) / 0.5)] as const; };
    const cost = (i: number) => { const a = items[at(i)], b = items[at(i + 1)]; return Math.max(1.25, Math.log(cover(b).s / a.nest[2] / cover(a).s)) * a.pace; };

    const draw = (dt: number) => {
      const i = Math.floor(z), f = z - i, near = [0, 1, 2, 3].map((d) => want(at(i + d)));
      want(at(i + 4)); if (z > 0.5) want(at(i - 1));
      if (i !== was) { was = i; letGo(i); }
      const go = ready(near[0]) && ready(near[1]), each = cost(i);
      rest += dt; since += dt;
      if (down) holding = performance.now() - down > 260;
      const wind = clamp(owed * each * 1.5, -TOP, TOP);
      if (go) owed -= (wind * dt) / each;
      if (Math.abs(owed) < 0.002) owed = 0;
      const calm = paused ? 0 : DRIFT * (0.3 + 0.7 * Math.sin(Math.PI * f)) * ease(rest / 2.6 - 0.5); // it lingers on each photograph, then slips into the next
      v = damp(v, go ? (holding ? HELD : Math.abs(wind) > calm ? 0 : calm) + wind : 0, 0.34, dt);
      const by = (v * dt) / each;
      if (by < 0 && z + by < i && !ready(want(at(i - 1)))) { z = i; v = owed = 0; } else z += by; // never back into a photograph that is not there yet
      for (const p of held.values()) if (ready(p) && p.fade < 1) p.fade = Math.min(1, p.fade + dt / 0.7);
      if (holding || Math.abs(wind) > 0.05) travelled += Math.abs(by);
      if (z < 0) z += items.length; else if (z >= items.length * 2) z -= items.length;
      if (go) shown = damp(shown, 1, 0.55, dt);
      if (travelled > 0.6) hint.classList.remove("in"); else if (rest > 1.6 && shown > 0.9) hint.classList.add("in");

      // one continuous zoom around the single point that never moves
      const j = Math.floor(z), g = z - j, A = items[at(j)], B = items[at(j + 1)], a = cover(A), b = cover(B), [nx, ny, nw] = A.nest;
      const sB = b.s / nw, bx = b.x - nx * sB, byy = b.y - ny * sB, t = mix(g, ease(g), 0.6), s = a.s * Math.exp(Math.log(sB / a.s) * t);
      const fx = (a.x - bx) / (sB - a.s), fy = (a.y - byy) / (sB - a.s), Px = a.s * fx + a.x, Py = a.s * fy + a.y, close = 1.045;
      const live = since < 6; mx = damp(mx, live ? px - 0.5 : 0, 0.7, dt); my = damp(my, live ? py - 0.5 : 0, 0.7, dt);
      let S = s * close, ox = (Px - s * fx - W / 2) * close + W / 2 - mx * W * 0.034, oy = (Py - s * fy - H / 2) * close + H / 2 - my * H * 0.034;
      for (let k = 0; k < DEEP; k++) {
        const it = items[at(j + k)], pic = want(at(j + k)), close = pic.close.ready;
        [pic.base, close ? pic.close : pic.base, pic.mask].forEach((p, n) => { gl.activeTexture(gl.TEXTURE0 + k * 3 + n); gl.bindTexture(gl.TEXTURE_2D, p.t); });
        gl.uniform3f(u("v" + k), ox, oy, S); gl.uniform2f(u("at" + k), it.w / it.h, KINDS[it.opening]);
        gl.uniform4fv(u("rect" + k), close ? it.rect : [0, 0, 1, 1]);
        const [on, given, real] = state(it, k ? 0 : g);
        gl.uniform3f(u("st" + k), on * ease(want(at(j + k + 1)).fade), given, real);
        ox += it.nest[0] * S; oy += it.nest[1] * S; S *= it.nest[2];
      }
      gl.uniform2f(u("res"), canvas.width, canvas.height); gl.uniform1f(u("pr"), pr); gl.uniform1f(u("show"), shown);
      gl.uniform1f(u("pale"), mix(A.pale ?? 0, B.pale ?? 0, ease((g - 0.35) / 0.5)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      caption(at(g > 0.74 ? j + 1 : j));
    };

    let raf = 0, last = 0, visible = true, dead = false, slow = 0, frames = 0, settle = 60, resized = false;
    const frame = (now: number) => {
      raf = 0;
      if (dead) return;
      const gap = (now - last) / 1000; last = now;
      if (uploads.length) { uploads.shift()!.go(); settle = 40; } // one picture goes to the graphics card per frame, so nothing stutters
      if (resized) { resized = false; size(); } // changing the canvas wipes it, so it only ever happens right before drawing
      draw(clamp(gap, 0.001, 0.05));
      if (settle > 0) { settle--; slow = frames = 0; }
      else if (gap < 0.25 && ++frames) { if (gap > 0.029) slow++; if (frames >= 120) { if (slow > 80 && quality > 0.55) { quality *= 0.8; resized = true; settle = 120; } slow = frames = 0; } }
      wake(now);
    };
    const wake = (now = performance.now()) => { if (!raf && visible && !dead && !document.hidden && !viewer.open) { last = now; raf = requestAnimationFrame(frame); } };

    /* ── hands ── */
    let was2 = scrollY;
    addEventListener("scroll", () => {
      const dy = scrollY - was2; was2 = scrollY;
      if (!visible || shown < 0.5 || Math.abs(dy) > innerHeight * 1.5) return; // a refresh or a jump to another part of the page is not a fall
      owed = clamp(owed + dy / (H * PER_PHOTO), -1.4, 1.4);
    }, { passive: true });
    const rel = (e: PointerEvent) => { px = e.clientX / W; py = (e.clientY - box.getBoundingClientRect().top) / H; since = 0; };
    let dx = 0, dy = 0;
    box.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") rel(e);
      if (down && Math.hypot(e.clientX - dx, e.clientY - dy) > 14 && e.pointerType !== "mouse" && !holding) down = 0; // that was a scroll beginning, not a hold
    });
    box.addEventListener("pointerdown", (e) => { if ((e.target as Element).closest("a, button") || e.button) return; down = performance.now(); dx = e.clientX; dy = e.clientY; });
    const up = () => { down = 0; holding = false; };
    addEventListener("pointerup", up); addEventListener("pointercancel", up); addEventListener("blur", up);
    box.addEventListener("contextmenu", (e) => { if (matchMedia("(hover: none)").matches) e.preventDefault(); });
    toggle.addEventListener("click", () => { paused = !paused; label(); });

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); dead = true; cancelAnimationFrame(raf); canvas.hidden = true; plain(true); });
    document.addEventListener("visibilitychange", () => wake());
    new MutationObserver(() => wake()).observe(viewer, { attributes: true, attributeFilter: ["open"] });
    size(); want(0); want(1);
    new ResizeObserver(() => { if (dead) return; size(); draw(0.001); wake(); }).observe(box);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) { up(); owed = 0; } wake(); }, { rootMargin: "-80px 0px 0px 0px" }).observe(box); // what is left behind the header does not count
    wake();
    // lets the page's own tests see and set where the fall is
    Object.defineProperty(box, "fall", { get: () => ({ z, v, owed, shown, paused, holding, quality, held: held.size, line: items[told].id }), set: (n: number) => { z = n; v = owed = 0; } });
  };
  start();
}
