import { openPhoto } from "./viewer";

/* The opening screen: one photograph, and nothing else. The next one lies underneath it. Wherever you move, it comes up
   through the first like ink through water, and if you stop it slowly closes again. Uncover enough of it and it stays.
   Left alone, the photographs change by themselves, slowly.

   A small fluid simulation carries the ink, so it keeps moving after the hand has gone. Everything else is one shader. */

interface Frame { x: number; y: number; fit?: number } // which part stays in view when the screen crops it; fit 1 shows all of it
interface Item { id: string; w: number; h: number; line: string; href: string; files: [string, number][]; wide: Frame; tall: Frame; from: [number, number] }

const HOLD = 7.5; // seconds a photograph stays if nobody touches it
const FLOOD = 3.1; // seconds for the next one to take the whole screen
const FIRST = 2.7; // the same, for the first one arriving out of the dark
const HEAL = 0.34; // how fast an unfinished opening closes, per second
const ENOUGH = 0.36; // share of the screen to uncover before it finishes by itself
const REST = 2.6; // seconds before a new photograph gives way fully to the hand, so nobody skips past one
const REACH = 0.135; // size of the hand, in screen heights
const VEL_H = 96, INK_H = 256, SOLVE = 14;

const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;
const HEAD = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform float aspect;
`;
// distance from this point to the stroke the hand has just made, so a fast hand leaves a line and not dots
const STROKE = `
uniform vec4 stroke; uniform float size;
float hand(){ vec2 k=vec2(aspect,1.), a=stroke.xy*k, b=stroke.zw*k, q=uv*k, d=b-a; float t=clamp(dot(q-a,d)/max(dot(d,d),1e-6),0.,1.); q-=a+d*t; return exp(-dot(q,q)/(size*size)); }`;
const ADVECT = `${HEAD}uniform sampler2D vel, src; uniform float dt, keep;
void main(){ vec2 v = texture(vel,uv).xy; o = texture(src, uv - dt*v/vec2(aspect,1.))*keep; }`;
const PUSH = `${HEAD}${STROKE}uniform sampler2D src; uniform vec2 force;
void main(){ vec2 v = texture(src,uv).xy + force*hand(); float l = length(v); o = vec4(l>1.1 ? v*1.1/l : v, 0., 1.); }`;
const POUR = `${HEAD}${STROKE}uniform sampler2D src; uniform float amount;
void main(){ float v = texture(src,uv).x; o = vec4(min(1.25, v + amount*hand()*(1.3-v)), 0., 0., 1.); }`;
const DIVERGE = `${HEAD}uniform sampler2D vel; uniform vec2 px;
void main(){ o = vec4(.5*(texture(vel,uv+vec2(px.x,0.)).x-texture(vel,uv-vec2(px.x,0.)).x + texture(vel,uv+vec2(0.,px.y)).y-texture(vel,uv-vec2(0.,px.y)).y),0.,0.,1.); }`;
const PRESSURE = `${HEAD}uniform sampler2D pre, div; uniform vec2 px;
void main(){ o = vec4((texture(pre,uv+vec2(px.x,0.)).x+texture(pre,uv-vec2(px.x,0.)).x+texture(pre,uv+vec2(0.,px.y)).x+texture(pre,uv-vec2(0.,px.y)).x-texture(div,uv).x)*.25,0.,0.,1.); }`;
const PROJECT = `${HEAD}uniform sampler2D vel, pre; uniform vec2 px;
void main(){ o = vec4(texture(vel,uv).xy - .5*vec2(texture(pre,uv+vec2(px.x,0.)).x-texture(pre,uv-vec2(px.x,0.)).x, texture(pre,uv+vec2(0.,px.y)).x-texture(pre,uv-vec2(0.,px.y)).x),0.,1.); }`;

const SHOW = `${HEAD}
uniform sampler2D now, next, ink, vel; uniform vec4 nowAt, nextAt; // scale and offset from screen to photograph
uniform vec2 has, inkPx, origin; uniform float front, time, seed, lean; uniform vec3 page;
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float soft(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float cloud(vec2 p){ return soft(p)*.5+soft(p*2.03+7.)*.25+soft(p*4.1+19.)*.15+soft(p*8.3+31.)*.1; }
vec3 photo(sampler2D t, vec4 at, vec2 q){
  vec2 s = vec2(q.x, 1.-q.y)*at.xy+at.zw;
  float over = max(-s.y, 0.), foot = step(1.001, at.y+at.w)*smoothstep(.80, .985, s.y);
  vec3 c = over>0. ? textureLod(t, vec2(clamp(s.x,.002,.998), .004), min(6., 1.+over*40.)).rgb : texture(t, clamp(s, .001, .999)).rgb;
  return mix(c, page, foot); // where the photograph ends above the bottom of the screen, it runs into the page
}
void main(){
  vec2 k = vec2(aspect,1.), q = uv*k;
  vec2 warp = vec2(cloud(q*1.7+seed), cloud(q*1.7+seed+43.))-.5;
  float n = cloud(q*3.1+warp*1.6+seed+vec2(time*.02,-time*.014))-.5;
  vec2 fray = vec2(cloud(q*5.2+seed+11.+warp), cloud(q*5.2+seed+77.-warp))-.5; // pulls the edge of the ink into threads
  float m = texture(ink,uv+(fray*.17+warp*.13)/k).x;
  vec2 g = vec2(texture(ink,uv+vec2(inkPx.x,0.)).x-texture(ink,uv-vec2(inkPx.x,0.)).x, texture(ink,uv+vec2(0.,inkPx.y)).x-texture(ink,uv-vec2(0.,inkPx.y)).x);
  float byHand = smoothstep(.20,.80, m*(1.+n*1.5));
  float d = length(q-origin*k) - warp.x*.34 - n*.30;
  float byFlood = smoothstep(0.,1.,(front-d)/.34);
  float t = 1.-(1.-byHand)*(1.-byFlood), edge = 4.*t*(1.-t);
  vec2 v = texture(vel,uv).xy, bend = (v*.018 + g*.030*edge)/k; // the water bends what is seen through it
  vec2 still = vec2(lean,0.);
  vec3 a = has.x>0. ? photo(now, nowAt, uv-bend+still) : page, b = has.y>0. ? photo(next, nextAt, uv+bend*.6+still) : a;
  vec3 c = mix(a, b, t);
  c += c*edge*.10;
  c *= 1.-mix(.50,.66,step(aspect,.8))*smoothstep(.34,0.,uv.y); // quiet ground for the name
  c *= 1.-.26*smoothstep(.86,1.02,uv.y);
  o = vec4(c + (h2(gl_FragCoord.xy+fract(time)*61.)-.5)*.018, 1.);
}`;

const box = document.querySelector<HTMLElement>("#open");
const source = document.querySelector("#open-data");
if (box && source) {
  const items: Item[] = JSON.parse(source.textContent!);
  const line = document.querySelector<HTMLAnchorElement>("#now")!;
  const hint = document.querySelector<HTMLElement>("#hint")!;
  const toggle = document.querySelector<HTMLButtonElement>("#drift")!;
  const nextButton = document.querySelector<HTMLButtonElement>("#next")!;
  const first = box.querySelector("img")!;
  const canvas = box.querySelector("canvas")!;
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  let index = 0, paused = reduce.matches, turning = 0;
  const after = (i: number, by = 1) => (i + by) % items.length;
  const caption = (i: number) => {
    clearTimeout(turning);
    line.classList.add("turning");
    turning = window.setTimeout(() => {
      line.textContent = items[i].line; line.href = items[i].href; line.dataset.id = items[i].id;
      line.classList.remove("turning");
    }, 620);
  };
  line.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openPhoto(line.dataset.id!, line);
  });
  const label = () => { toggle.textContent = paused ? "Play" : "Pause"; root.toggleAttribute("data-paused", paused); };
  label();
  toggle.hidden = nextButton.hidden = false;

  const gl = reduce.matches ? null : canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  const floats = gl && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));

  /* ── Without WebGL, or for visitors who asked for less motion: a plain crossfade, on request or on the clock ── */
  const plain = () => {
    box.classList.add("plain");
    hint.hidden = true;
    let top = first, busy = false, clock = 0;
    const turn = async (by = 1) => {
      if (busy) return;
      busy = true;
      const i = after(index, by), it = items[i], im = new Image();
      im.alt = ""; im.className = "late";
      im.style.cssText = `--x:${it.wide.x * 100}%;--y:${it.wide.y * 100}%;--tx:${it.tall.x * 100}%;--ty:${it.tall.y * 100}%`;
      im.sizes = "100vw"; im.srcset = it.files.map(([f, w]) => `${f} ${w}w`).join(", "); im.src = it.files[0][0];
      await im.decode().catch(() => {});
      top.after(im);
      void im.offsetWidth;
      im.classList.remove("late");
      index = i; caption(i);
      window.setTimeout(() => { top.remove(); top = im; busy = false; }, reduce.matches ? 60 : 2000);
      wait();
    };
    const wait = () => { clearTimeout(clock); if (!paused) clock = window.setTimeout(() => (document.hidden || scrollY > innerHeight ? wait() : turn()), HOLD * 1000 + 2000); };
    nextButton.addEventListener("click", () => turn());
    toggle.addEventListener("click", () => { paused = !paused; label(); wait(); });
    box.addEventListener("click", (e) => { if (!(e.target as Element).closest("a, button")) turn(); });
    wait();
  };

  if (!gl || !floats) plain();
  else {
    /* ── GL ── */
    const program = (fs: string) => {
      const p = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
        gl.attachShader(p, s);
      }
      gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
      const at: Record<string, WebGLUniformLocation | null> = {};
      return { p, u: (n: string) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(p, n))) };
    };
    type Program = ReturnType<typeof program>;
    const advect = program(ADVECT), push = program(PUSH), pour = program(POUR), diverge = program(DIVERGE), pressure = program(PRESSURE), project = program(PROJECT), show = program(SHOW);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    interface Field { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number }
    const field = (w: number, h: number): Field => {
      const t = gl.createTexture()!, f = gl.createFramebuffer()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      return { t, f, w, h };
    };
    let W = 1, H = 1, pw = 1, ph = 1, aspect = 1, quality = 1;
    let vel: Field[] = [], ink: Field[] = [], pre: Field[] = [], div: Field;
    const drop = (f?: Field) => { if (f) { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); } };
    const size = () => {
      const was = aspect;
      W = box.clientWidth; H = box.clientHeight; aspect = W / H;
      const dpr = Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.75) * quality;
      pw = Math.max(2, Math.round(W * dpr)); ph = Math.max(2, Math.round(H * dpr));
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      if (vel.length && Math.abs(was - aspect) < 0.02) return;
      [...vel, ...ink, ...pre, div].forEach(drop);
      const w = (h: number) => Math.max(8, Math.round(h * aspect));
      vel = [field(w(VEL_H), VEL_H), field(w(VEL_H), VEL_H)];
      pre = [field(w(VEL_H), VEL_H), field(w(VEL_H), VEL_H)];
      div = field(w(VEL_H), VEL_H);
      ink = [field(w(INK_H), INK_H), field(w(INK_H), INK_H)];
    };
    const bind = (unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
    const run = (p: Program, to: Field | null, set: () => void) => {
      gl.useProgram(p.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
      gl.viewport(0, 0, to ? to.w : pw, to ? to.h : ph);
      gl.uniform1f(p.u("aspect"), aspect);
      set();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* ── photographs: the one showing, the one underneath, and the one after that ── */
    interface Slot { i: number; t: WebGLTexture; ready: boolean; age: number }
    const aniso = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const uploads: (() => void)[] = [];
    const slot = (i: number): Slot => {
      const s: Slot = { i, t: gl.createTexture()!, ready: false, age: 0 };
      const it = items[i], im = new Image();
      const need = Math.max(W, (H * it.w) / it.h) * Math.min(devicePixelRatio || 1, 2) * 0.9;
      im.onload = async () => {
        let pic: TexImageSource = im;
        try { await im.decode(); pic = await createImageBitmap(im); } catch { /* the image itself will do */ }
        uploads.push(() => {
          gl.bindTexture(gl.TEXTURE_2D, s.t);
          try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); } catch { return giveUp(); }
          gl.generateMipmap(gl.TEXTURE_2D);
          for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
          if (pic instanceof ImageBitmap) pic.close();
          s.ready = true;
        });
        wake();
      };
      im.onerror = () => { if (index === i) giveUp(); };
      const fits = it.files.filter(([, w]) => w <= Math.min(aniso, 4096));
      im.src = (fits.find(([, w]) => w >= need) ?? fits[fits.length - 1])[0];
      return s;
    };
    let now: Slot | null = null, next: Slot, then: Slot | null = null;
    /** screen to photograph: fills the screen around the chosen point, with a very slow push in */
    const placed = (s: Slot) => {
      const it = items[s.i], tall = aspect < 0.8, f = tall ? it.tall : it.wide, ar = it.w / it.h;
      const cover = ar > aspect ? [aspect / ar, 1] : [1, ar / aspect], whole = ar > aspect ? [1, ar / aspect] : [aspect / ar, 1];
      const zoom = 1 - 0.05 * (1 - Math.exp(-s.age / 14)), fit = f.fit ?? 0;
      const sx = (cover[0] + (whole[0] - cover[0]) * fit) * zoom, sy = (cover[1] + (whole[1] - cover[1]) * fit) * zoom;
      return [sx, sy, (1 - sx) * f.x, (1 - sy) * f.y];
    };

    /* ── state ── */
    let time = 0, last = 0, raf = 0, visible = true, dead = false;
    let flooding = -1, origin: [number, number] = [0.5, 0.5], seed = 3.1, span = FIRST; // flooding: 0 to 1, or -1
    let sinceTouch = 99, idle = 0, rested = 0, ghost = -1, shownOnce = false, met = false;
    let x = -1, y = -1, lx = -1, ly = -1, wet = false, lean = 0, leanTo = 0; // the hand
    const GX = 24, GY = 14, grid = new Float32Array(GX * GY); // a coarse copy of the ink, to know how much is open

    const giveUp = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); root.classList.remove("ink"); plain(); };
    const begin = (at: [number, number]) => {
      if (flooding >= 0 || !next.ready) return false;
      flooding = 0; origin = at; seed = (seed * 1.7 + 5.3) % 40; next.age = Math.max(next.age, 0);
      if (now) caption(next.i);
      return true;
    };
    const settle = () => { // the one underneath is now the one showing
      if (now) gl.deleteTexture(now.t);
      now = next; index = now.i; flooding = -1; span = FLOOD; idle = rested = 0; grid.fill(0);
      next = then ?? slot(after(index)); then = slot(after(next.i));
      for (const f of ink) { gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); gl.clear(gl.COLOR_BUFFER_BIT); }
      if (!shownOnce) { shownOnce = true; if (!met) hint.classList.add("in"); }
    };

    const stroke = (ax: number, ay: number, bx: number, by: number, dt: number, strength: number) => {
      const size = REACH * Math.min(1, aspect * 1.45);
      const fx = clamp(((bx - ax) * aspect) / dt, -1.6, 1.6), fy = clamp((by - ay) / dt, -1.6, 1.6);
      const hand = (p: Program, s: number) => { gl.uniform4f(p.u("stroke"), ax, ay, bx, by); gl.uniform1f(p.u("size"), s); };
      run(push, vel[1], () => { bind(0, vel[0].t, push.u("src")); hand(push, size * 0.8); gl.uniform2f(push.u("force"), fx * 0.3, fy * 0.3); }); vel.reverse();
      run(pour, ink[1], () => { bind(0, ink[0].t, pour.u("src")); hand(pour, size); gl.uniform1f(pour.u("amount"), strength * (1 - Math.exp(-dt * 11))); }); ink.reverse();
      for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        const qx = ((i + 0.5) / GX - ax) * aspect, qy = (j + 0.5) / GY - ay, dx = (bx - ax) * aspect, dy = by - ay;
        const t = clamp((qx * dx + qy * dy) / Math.max(dx * dx + dy * dy, 1e-6), 0, 1), r = ((qx - dx * t) ** 2 + (qy - dy * t) ** 2) / (size * size);
        const k = j * GX + i; grid[k] = Math.min(1.25, grid[k] + strength * (1 - Math.exp(-dt * 11)) * Math.exp(-r) * (1.3 - grid[k]));
      }
    };

    const step = (dt: number) => {
      time += dt; sinceTouch += dt; rested += dt;
      if (now) now.age += dt;
      lean += (leanTo - lean) * (1 - Math.exp(-dt / 0.9));

      // the water
      const keep = Math.exp(-dt * 1.5), open = flooding >= 0 ? 1 : Math.exp(-dt * (sinceTouch < 0.5 ? HEAL * 0.35 : HEAL));
      run(advect, vel[1], () => { bind(0, vel[0].t, advect.u("vel")); bind(1, vel[0].t, advect.u("src")); gl.uniform1f(advect.u("dt"), dt); gl.uniform1f(advect.u("keep"), keep); }); vel.reverse();
      run(advect, ink[1], () => { bind(0, vel[0].t, advect.u("vel")); bind(1, ink[0].t, advect.u("src")); gl.uniform1f(advect.u("dt"), dt); gl.uniform1f(advect.u("keep"), open); }); ink.reverse();
      for (let i = 0; i < grid.length; i++) grid[i] *= open;

      // the hand
      const ready = now && next.ready && flooding < 0;
      if (wet && lx >= 0 && (x !== lx || y !== ly)) {
        if (ready) stroke(lx, ly, x, y, dt, 0.12 + 0.88 * ease(rested / REST));
        sinceTouch = 0; idle = 0;
        if (ready && !met) { met = true; hint.classList.remove("in"); }
      }
      lx = x; ly = y; wet = false;

      // the first time, an unseen hand shows what is possible
      if (ready && ghost < 2 && !met && !paused && now!.age > 1.4) {
        const from = ghost < 0 ? 0 : ghost, to = Math.min(1, from + dt / 2.1), at = (t: number): [number, number] => { const e = ease(t); return [0.70 - 0.20 * e - 0.05 * Math.sin(e * 3.1), 0.80 - 0.37 * e]; };
        if (from < 1) { const [ax, ay] = at(from), [bx, by] = at(to); stroke(ax, ay, bx, by, dt, 0.8); ghost = to; idle = 0; } else ghost = 2;
      }

      if (ready) {
        idle += dt;
        let sum = 0;
        for (const v of grid) sum += v > 0.42 ? 1 : 0;
        if (sum / grid.length > ENOUGH) begin([x < 0 ? 0.5 : x, y < 0 ? 0.5 : y]);
        else if (!paused && idle > HOLD && sinceTouch > HOLD) { const [u, v] = items[next.i].from; begin([u, 1 - v]); }
      } else if (!now && next.ready) { const [u, v] = items[next.i].from; begin([u, 1 - v]); }
      if (flooding >= 0) { flooding += dt / span; next.age += dt; if (flooding >= 1) settle(); }

      // keep the water from piling up
      const px = [1 / vel[0].w, 1 / vel[0].h];
      run(diverge, div, () => { bind(0, vel[0].t, diverge.u("vel")); gl.uniform2fv(diverge.u("px"), px); });
      for (let i = 0; i < SOLVE; i++) { run(pressure, pre[1], () => { bind(0, pre[0].t, pressure.u("pre")); bind(1, div.t, pressure.u("div")); gl.uniform2fv(pressure.u("px"), px); }); pre.reverse(); }
      run(project, vel[1], () => { bind(0, vel[0].t, project.u("vel")); bind(1, pre[0].t, project.u("pre")); gl.uniform2fv(project.u("px"), px); }); vel.reverse();
    };

    const draw = () => run(show, null, () => {
      const far = Math.max(...[0, 1].flatMap((a) => [0, 1].map((b) => Math.hypot((a - origin[0]) * aspect, b - origin[1])))) + 0.7;
      const t = clamp(flooding, 0, 1), slow = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      bind(0, (now ?? next).t, show.u("now")); bind(1, next.t, show.u("next")); bind(2, ink[0].t, show.u("ink")); bind(3, vel[0].t, show.u("vel"));
      gl.uniform4fv(show.u("nowAt"), placed(now ?? next)); gl.uniform4fv(show.u("nextAt"), placed(next));
      gl.uniform2f(show.u("has"), now ? 1 : 0, next.ready ? 1 : 0);
      gl.uniform2f(show.u("inkPx"), 1 / ink[0].w, 1 / ink[0].h); gl.uniform2fv(show.u("origin"), origin);
      gl.uniform1f(show.u("front"), flooding < 0 ? -2 : -0.32 + slow * (far + 0.32)); gl.uniform1f(show.u("time"), time); gl.uniform1f(show.u("seed"), seed); gl.uniform1f(show.u("lean"), lean);
      gl.uniform3f(show.u("page"), 10 / 255, 11 / 255, 14 / 255);
    });

    let slow = 0, frames = 0;
    const frame = (t: number) => {
      raf = 0;
      if (dead) return;
      const gap = (t - last) / 1000; last = t;
      if (flooding < 0 || !now) uploads.shift()?.(); // never while a photograph is arriving, so nothing stutters
      if (dead) return;
      step(clamp(gap, 0.001, 0.04)); draw();
      if (gap < 0.25) { frames++; if (gap > 0.026) slow++; }
      if (frames >= 90) { if (slow > 55 && quality > 0.5) { quality *= 0.8; size(); } frames = slow = 0; }
      if (visible) raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (!raf && visible && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } };

    /* ── the hand ── */
    const point = (e: PointerEvent | MouseEvent) => { const r = box.getBoundingClientRect(); x = (e.clientX - r.left) / W; y = 1 - (e.clientY - r.top) / H; };
    box.addEventListener("pointermove", (e) => {
      if (lx < 0) { point(e); lx = x; ly = y; }
      point(e); wet = true;
      if (e.pointerType === "mouse") leanTo = (x - 0.5) * -0.010;
    });
    box.addEventListener("pointerdown", (e) => { point(e); lx = x; ly = y; });
    const away = () => { x = y = lx = ly = -1; wet = false; leanTo = 0; };
    box.addEventListener("pointerleave", away); box.addEventListener("pointercancel", away);
    let dx = 0, dy = 0;
    box.addEventListener("pointerdown", (e) => { dx = e.clientX; dy = e.clientY; }, true);
    const meet = () => { met = true; hint.classList.remove("in"); };
    box.addEventListener("click", (e) => { // a click or a tap lets the next one in from right there
      if ((e.target as Element).closest("a, button") || Math.hypot(e.clientX - dx, e.clientY - dy) > 12) return;
      const r = box.getBoundingClientRect();
      if (now && begin([(e.clientX - r.left) / W, 1 - (e.clientY - r.top) / H])) meet();
    });
    nextButton.addEventListener("click", () => { const [u, v] = items[next.i].from; if (now && begin([u, 1 - v])) meet(); });
    toggle.addEventListener("click", () => { paused = !paused; idle = 0; label(); });

    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); giveUp(); });
    root.classList.add("ink");
    size();
    next = slot(0); then = slot(1);
    new ResizeObserver(() => { size(); wake(); }).observe(box);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(box);
    wake();
    // lets the page's own tests see what is going on
    Object.defineProperty(box, "state", { get: () => ({ index, next: next.i, ready: next.ready, flooding, idle, met, paused, open: grid.filter((v) => v > 0.42).length / grid.length }) });
  }
}
