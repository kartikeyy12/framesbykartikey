import { openPhoto } from "./viewer";

/* The opening screen. Photographs stand on open water like lanterns, under skies cut from the photographs themselves.
   You drift slowly between them, from sunset into night. The pointer moves the camera, touches the water, and brings the
   nearest photograph forward. Everything is eased by springs measured in seconds, so a quick hand never makes a quick picture.

   World units: x to the right, y up from the water, d is distance ahead. A photograph is about 1.7 tall. */

interface Item { id: string; ar: number; line: string; href: string; src: string; color: string }

const SPACING = 2.15; // distance between one photograph and the next
const DRIFT = 0.21; // units per second
const FAR = 17, NEAR = 1.55, PASS = 3.3; // where photographs appear out of the haze, and where they slip past
const HORIZON = 0.56, HORIZON_TALL = 0.42; // share of the screen above the water line; higher up on a phone, where the name needs the bottom
const SKY_AT = [0, 0.27, 0.5, 0.72]; // where along the loop each sky is at its fullest
const CAM = 1.7; // stiffness of the camera, per second; lower is lazier
const RINGS = 12;

const GLSL = `#version 300 es
precision highp float;
`;
const NOISE = `
float grain(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453) - .5; }
`;
const SKY = `
uniform sampler2D skyA, skyB, stars; uniform float mixAB, night, slide, cover;
vec3 sky(vec2 p){ // p.x -1..1 across, p.y 0 at the horizon to 1 at the top
  vec2 uv = vec2(.5 + p.x*.5*cover + slide, 1.-clamp(p.y,0.,1.)*.985);
  vec3 c = mix(texture(skyA,uv).rgb, texture(skyB,uv).rgb, mixAB);
  float s = texture(stars, vec2(.5+p.x*.46+slide*.5, .98-p.y*.95)).r;
  return c + s*night*smoothstep(.04,.4,p.y)*.95;
}`;

const QUAD_VS = `${GLSL}
in vec2 corner; out vec2 ndc; void main(){ ndc = corner*2.-1.; gl_Position = vec4(ndc,0.,1.); }`;
const SKY_FS = `${GLSL}${NOISE}${SKY}
in vec2 ndc; out vec4 o; uniform float hz, flip, lift;
void main(){
  float y = flip>0. ? (hz-ndc.y)/(1.-hz) : (ndc.y-hz)/(1.-hz);
  vec3 c = sky(vec2(ndc.x, y));
  if(flip<=0.) c *= 1.-.34*smoothstep(.55,1.1,y);
  o = vec4(c*lift + grain(gl_FragCoord.xy)/255.*1.5, 1.);
}`;

const PRINT_VS = `${GLSL}
in vec2 corner; out vec2 uv; out float up;
uniform vec4 place; // x, distance, width, height
uniform vec4 pose;  // cos yaw, sin yaw, roll, lift off the water
uniform vec4 cam;   // x, height, fx, fy
uniform float hz, mirror, grow;
void main(){
  vec2 c = (corner-.5)*grow+.5;
  uv = vec2(c.x, 1.-c.y);
  vec2 q = vec2((c.x-.5)*place.z, c.y*place.w);
  q = vec2(q.x*cos(pose.z)-q.y*sin(pose.z), q.x*sin(pose.z)+q.y*cos(pose.z));
  float x = place.x + q.x*pose.x, d = place.y + q.x*pose.y, y = pose.w + q.y;
  up = y;
  if(mirror>0.) y = -y;
  d = max(d,.12);
  gl_Position = vec4(cam.z*(x-cam.x), hz*d + cam.w*(y-cam.y), 0., d);
}`;
const PRINT_FS = `${GLSL}
in vec2 uv; in float up; out vec4 o;
uniform sampler2D tex; uniform vec3 haze, tint; uniform vec4 look; // brightness, haze, alpha, halo strength
uniform float halo, grow;
void main(){
  if(halo>0.){ // light spilling off the edges of the photograph
    vec2 p = abs(uv-.5)-.5; float d = length(max(p*vec2(1.,1.25),0.));
    float g = exp(-d*7.5)*(1.-smoothstep(.3,(grow-1.)*.5,d));
    o = vec4(tint*g*look.w*look.z*(1.-look.y), 0.); return;
  }
  vec2 e = fwidth(uv)*1.1; vec2 a = smoothstep(vec2(0.),e,uv)*smoothstep(vec2(0.),e,1.-uv);
  float alpha = a.x*a.y*look.z;
  vec3 c = mix(texture(tex,uv).rgb*look.x, haze, look.y);
  o = vec4(c*alpha, alpha);
}`;

const WATER_FS = `${GLSL}${NOISE}
in vec2 ndc; out vec4 o;
uniform sampler2D mirrorTex; uniform vec4 cam; uniform float hz, time, calm; uniform vec4 rings[${RINGS}]; uniform vec3 deep, shore; uniform vec2 px;
vec2 wave(vec2 p, vec2 k, float s, float a){ return k*cos(dot(p,k)+time*s)*a; }
void main(){
  if(ndc.y>hz) discard;
  float below = hz-ndc.y;
  float d = cam.w*cam.y/max(below,.002);
  vec2 p = vec2(cam.x + ndc.x*d/cam.z, d);
  float fine = 1./(1.+d*d*.018);
  // slow swell, then smaller chop that dies away with distance
  vec2 n = wave(p,vec2(.55,1.3),.62,.030) + wave(p,vec2(-.9,1.9),.80,.018) + wave(p,vec2(1.7,2.6),1.05,.010)
         + (wave(p,vec2(-3.1,4.3),1.5,.0052) + wave(p,vec2(4.9,5.7),1.9,.0036) + wave(p,vec2(-7.3,8.9),2.5,.0022) + wave(p,vec2(11.,6.7),3.0,.0014))*fine;
  float glint = 0.;
  for(int i=0;i<${RINGS};i++){
    vec4 r = rings[i]; if(r.w<=0.) continue;
    vec2 v = p-r.xy; float l = length(v)+1e-4, front = r.z*.78, w = .22+r.z*.16;
    float env = exp(-pow((l-front)/w,2.))*exp(-r.z*.85)/(1.+l*.7)*smoothstep(0.,.25,r.z);
    float h = cos((l-front)*13.)*env*r.w;
    n += v/l*h*.55; glint += max(h,0.);
  }
  n *= calm;
  float reach = 1./(1.+d*.22);
  vec2 uv = ndc*.5+.5 + vec2(n.x*.42, n.y*.62)*reach;
  uv.y = min(uv.y, hz*.5+.5-.001);
  float blur = .0016+.010*reach;
  vec3 c = texture(mirrorTex,uv).rgb*.36
         + (texture(mirrorTex,uv+vec2(0.,blur)).rgb + texture(mirrorTex,uv-vec2(0.,blur)).rgb)*.2
         + (texture(mirrorTex,uv+vec2(blur*.6,blur*1.9)).rgb + texture(mirrorTex,uv-vec2(blur*.6,blur*1.9)).rgb)*.12;
  float graze = 1.-cam.y/sqrt(cam.y*cam.y+d*d);
  float f = mix(.30,.93,pow(clamp(graze,0.,1.),1.15));
  c = mix(deep, c, f) + c*glint*.55;
  c = mix(c, shore, smoothstep(.36*(1.+hz),0.,ndc.y+1.));
  o = vec4(c + grain(gl_FragCoord.xy+time)/255.*1.5, 1.);
}`;

const box = document.querySelector<HTMLElement>("#water");
const source = document.querySelector("#water-data");
const canvas = box?.querySelector("canvas");
const gl = canvas?.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });

const line = document.querySelector<HTMLAnchorElement>("#now")!;
line.addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  openPhoto(line.dataset.id!, line);
});
if (box && !gl) box.classList.add("flat"); // no WebGL: a still of the same scene
if (box && source && canvas && gl) {
  const items: Item[] = JSON.parse(source.textContent!);
  const N = items.length;
  const LOOP = N * SPACING + 0.95; // a little open water after the last one, so the first screen starts clear
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = document.querySelector<HTMLButtonElement>("#drift")!;
  const mod = (v: number, m: number) => ((v % m) + m) % m;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  /* ── GL helpers ── */
  const program = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "corner");
    gl.linkProgram(p);
    const at: Record<string, WebGLUniformLocation | null> = {};
    return { p, u: (n: string) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(p, n))) };
  };
  const skyP = program(QUAD_VS, SKY_FS), printP = program(PRINT_VS, PRINT_FS), waterP = program(QUAD_VS, WATER_FS);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  const texture = (fill: number[], wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...fill.map((v) => v * 255), 255]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const flat = () => { visible = false; box.classList.remove("on"); box.classList.add("flat"); toggle.hidden = true; }; // the browser won't lend us the pictures
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const load = (t: WebGLTexture, src: string, mips: boolean) => new Promise<void>((done) => {
    const im = new Image();
    im.onload = async () => {
      await im.decode().catch(() => {});
      gl.bindTexture(gl.TEXTURE_2D, t);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); } catch { return flat(); }
      if (mips) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      }
      done();
    };
    im.onerror = () => done();
    im.src = src;
  });

  const skies = [0, 1, 2, 3].map(() => texture([0.2, 0.16, 0.2], gl.MIRRORED_REPEAT));
  const starTex = texture([0, 0, 0], gl.MIRRORED_REPEAT);
  // average colour of each sky near the horizon, for haze and deep water
  const HAZE = [[0.55, 0.36, 0.30], [0.72, 0.52, 0.48], [0.24, 0.29, 0.33], [0.01, 0.10, 0.22]];

  /* ── photographs ── */
  interface Print { it: Item; i: number; tex: WebGLTexture; want: boolean; ready: boolean; seen: number; side: number; near: number; w: number; h: number; tint: number[]; phase: number;
    x: number; d: number; box?: { l: number; r: number; t: number; b: number } }
  const prints: Print[] = items.map((it, i) => {
    const area = it.ar > 1.15 ? 2.35 : 2.0; // equal weight on screen, whatever the shape
    const h = Math.sqrt(area / it.ar), w = h * it.ar;
    const tint = rgb(it.color), top = Math.max(...tint, 0.12);
    // swing left and right down the channel, never quite evenly
    const side = (i % 2 ? 1 : -1) * (1.32 + 0.42 * Math.abs(Math.sin(i * 2.4)) + (it.ar > 1.15 ? 0.34 : 0));
    return { it, i, tex: texture(tint, gl.CLAMP_TO_EDGE), want: false, ready: false, seen: 0, side, near: 0, w, h, tint: tint.map((v) => v / top), phase: i * 1.7, x: 0, d: 0 };
  });

  /* ── reflection buffer ── */
  const mirror = texture([0, 0, 0], gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let W = 1, H = 1, pw = 1, ph = 1, mw = 1, mh = 1, aspect = 1, quality = 1;
  const size = () => {
    W = box.clientWidth; H = box.clientHeight; aspect = W / H;
    horizon = aspect < 0.8 ? HORIZON_TALL : HORIZON; hz = 1 - 2 * horizon;
    const dpr = Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.75) * quality;
    pw = canvas.width = Math.max(2, Math.round(W * dpr)); ph = canvas.height = Math.max(2, Math.round(H * dpr));
    mw = Math.round(pw * 0.6); mh = Math.round(ph * 0.6);
    gl.bindTexture(gl.TEXTURE_2D, mirror);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };

  /* ── state ── */
  let travel = 0, speed = 0, paused = reduce.matches, visible = true, time = 0, last = 0, raf = 0;
  let camV = 0, camX = 0, camH = 1.05, aimX = 0, aimH = 0, arrive = reduce.matches ? 1 : 0;
  let px = -1, py = -1, over = false, hover = -1, touchPan = 0;
  let shown = -1, turning = 0, since = 0;
  const rings: { x: number; d: number; age: number; amp: number }[] = [];
  let sinceRing = 0, sinceLap = 0;
  let horizon = HORIZON, hz = 0; // hz is the same line in GL's -1 to 1
  let fx = 1, fy = 1;

  const ring = (x: number, d: number, amp: number) => { if (rings.length >= RINGS) rings.shift(); rings.push({ x, d, age: 0, amp }); };
  const onWater = (sx: number, sy: number) => { // screen point to a point on the water
    const nx = (sx / W) * 2 - 1, ny = 1 - (sy / H) * 2;
    if (ny > hz - 0.03) return undefined;
    const d = (fy * camH) / (hz - ny);
    return { x: camX + (nx * d) / fx, d };
  };

  const step = (dt: number) => {
    time += dt;
    arrive = Math.min(1, arrive + dt / 3.4);
    // wide screens see a wide channel; a phone sees a narrow one with smaller photographs further ahead
    const narrow = clamp(aspect / 1.55, 0.36, 1.12);
    fy = 2.25 * (aspect < 0.8 ? 0.86 : 1);
    fx = fy / aspect;
    const want = paused ? 0 : ease(arrive) * DRIFT * (hover >= 0 ? 0.12 : 1);
    speed += (want - speed) * (1 - Math.exp(-dt / 1.1));
    travel = mod(travel + speed * dt, LOOP);
    // the camera is a heavy, fully damped spring: it starts as gently as it stops, however fast the pointer went
    camV += (((aimX + touchPan) * narrow - camX) * CAM * CAM - 2 * CAM * camV) * dt;
    camX += camV * dt;
    const k = 1 - Math.exp(-dt / 0.9);
    camH += (1.02 + aimH + (1 - ease(arrive)) * 0.9 + Math.sin(time * 0.42) * 0.025 - camH) * k;

    for (const p of prints) {
      p.d = mod(p.i * SPACING + 4.7 - travel - NEAR, LOOP) + NEAR;
      const held = p.i === hover ? 1 : 0;
      p.near += (held - p.near) * (1 - Math.exp(-dt / 0.42));
      p.x = p.side * narrow;
      if (!p.want && p.d < FAR + 4) { p.want = true; load(p.tex, p.it.src, true).then(() => { p.ready = true; kick(); }); }
      if (p.ready) p.seen = Math.min(1, p.seen + dt / 1.2);
    }
    for (const r of rings) r.age += dt;
    while (rings.length && rings[0].age > 6) rings.shift();
    // each photograph rocks a little, and now and then sends out a ring of its own
    if (!paused && (sinceLap += dt) > 1.5) {
      sinceLap = 0;
      const c = prints.filter((p) => p.d > 2 && p.d < 9);
      const p = c[Math.floor((time * 7.3) % Math.max(1, c.length))];
      if (p) ring(p.x, p.d, 0.055);
    }
  };

  /* where a photograph is right now */
  const pose = (p: Print) => {
    const n = ease(p.near), small = aspect < 0.8 ? 0.68 : clamp(aspect / 1.5, 0.78, 1);
    const s = small * (1 + 0.2 * n);
    const yaw = -Math.sign(p.side) * (0.36 + 0.22 * ease((PASS - p.d) / 1.4)) * (1 - n) * clamp(1.4 - p.d * 0.05, 0.5, 1);
    const roll = Math.sin(time * 0.7 + p.phase) * 0.011 * (1 - n * 0.7);
    const lift = 0.035 + Math.sin(time * 0.9 + p.phase * 1.3) * 0.02 + 0.05 * n;
    // a photograph you're looking at comes towards you and towards the middle
    const d = p.d + (Math.min(p.d, 3.1) - p.d) * 0.3 * n;
    // as it comes level with you it swings out to its own side and leaves the frame whole
    const w = p.w * s, out = Math.sign(p.side) * ((NEAR + 0.25) / fx + w * 0.56) + camX;
    const go = ease((PASS - p.d) / (PASS - NEAR - 0.25)) * (1 - n);
    const base = p.x + (camX - p.x) * 0.14 * n, x = base + (out - base) * go;
    return { x, d, w, h: p.h * s, yaw, roll, lift, n };
  };
  const project = (x: number, y: number, d: number) => [((fx * (x - camX)) / d * 0.5 + 0.5) * W, (0.5 - (hz + (fy * (y - camH)) / d) * 0.5) * H];

  const skyState = () => {
    const at = mod(travel / LOOP + 0.04, 1);
    let a = 3, b = 0, m = 0;
    for (let i = 0; i < 4; i++) {
      const s = SKY_AT[i], e = i < 3 ? SKY_AT[i + 1] : 1;
      if (at >= s && at < e) { a = i; b = (i + 1) % 4; m = ease(((at - s) / (e - s) - 0.35) / 0.6); }
    }
    const night = (a === 3 ? 1 - m : 0) + (b === 3 ? m : 0);
    return { a, b, m, night, haze: HAZE[a].map((v, i) => v + (HAZE[b][i] - v) * m) };
  };

  const bind = (unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };

  const draw = () => {
    const sky = skyState();
    const lift = 0.15 + 0.85 * ease(arrive * 1.5);
    const skyAspect = (W / (H * horizon)) / (1600 / 760);
    const drawSky = (flip: number) => {
      gl.useProgram(skyP.p);
      bind(0, skies[sky.a], skyP.u("skyA")); bind(1, skies[sky.b], skyP.u("skyB")); bind(2, starTex, skyP.u("stars"));
      gl.uniform1f(skyP.u("mixAB"), sky.m); gl.uniform1f(skyP.u("night"), sky.night);
      gl.uniform1f(skyP.u("slide"), camX * 0.02 + Math.sin(time * 0.025) * 0.03); gl.uniform1f(skyP.u("cover"), Math.min(1, skyAspect));
      gl.uniform1f(skyP.u("hz"), hz); gl.uniform1f(skyP.u("flip"), flip); gl.uniform1f(skyP.u("lift"), lift);
      quad();
    };
    const any = prints.reduce((m, p) => Math.max(m, p.near), 0);
    const sorted = prints.filter((p) => p.d < FAR && p.seen > 0).sort((a, b) => b.d - a.d);
    const drawPrints = (flip: number) => {
      gl.useProgram(printP.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(printP.u("cam"), camX, camH, fx, fy);
      gl.uniform1f(printP.u("hz"), hz); gl.uniform1f(printP.u("mirror"), flip); gl.uniform3fv(printP.u("haze"), sky.haze);
      for (const p of sorted) {
        const q = pose(p);
        const fog = ease((p.d - 6.5) / (FAR - 6.5)) * 0.92;
        const alpha = ease((FAR - p.d) / 3.5) * ease((p.d - NEAR) / 0.3) * ease(p.seen) * ease(arrive * 2 - 0.4);
        if (alpha <= 0.002) { p.box = undefined; continue; }
        const dim = 1 - 0.42 * any * (1 - q.n);
        gl.uniform4f(printP.u("place"), q.x, q.d, q.w, q.h);
        gl.uniform4f(printP.u("pose"), Math.cos(q.yaw), Math.sin(q.yaw), q.roll, q.lift);
        gl.uniform4f(printP.u("look"), dim * (0.96 + 0.1 * q.n), fog, alpha, (0.13 + 0.2 * sky.night + 0.2 * q.n) * dim);
        gl.uniform3fv(printP.u("tint"), p.tint);
        bind(0, p.tex, printP.u("tex"));
        gl.uniform1f(printP.u("halo"), 1); gl.uniform1f(printP.u("grow"), 1.8); quad();
        gl.uniform1f(printP.u("halo"), 0); gl.uniform1f(printP.u("grow"), 1); quad();
        if (!flip) {
          const c = Math.cos(q.yaw) * q.w * 0.5, s = Math.sin(q.yaw) * q.w * 0.5;
          const [l, t1] = project(q.x - c, q.lift + q.h, q.d - s), [r, t2] = project(q.x + c, q.lift + q.h, q.d + s), [, b] = project(q.x, q.lift, q.d);
          p.box = alpha > 0.35 && fog < 0.75 ? { l, r, t: Math.min(t1, t2), b } : undefined;
        }
      }
      gl.disable(gl.BLEND);
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, mw, mh);
    drawSky(1); drawPrints(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pw, ph);
    drawSky(0);
    gl.useProgram(waterP.p);
    bind(0, mirror, waterP.u("mirrorTex"));
    gl.uniform4f(waterP.u("cam"), camX, camH, fx, fy); gl.uniform1f(waterP.u("hz"), hz); gl.uniform1f(waterP.u("time"), time); gl.uniform1f(waterP.u("calm"), 1);
    const flat = new Float32Array(RINGS * 4);
    rings.forEach((r, i) => flat.set([r.x, r.d, r.age, r.amp], i * 4));
    gl.uniform4fv(waterP.u("rings"), flat);
    gl.uniform3f(waterP.u("deep"), 0.02 + sky.haze[0] * 0.1, 0.03 + sky.haze[1] * 0.1, 0.05 + sky.haze[2] * 0.13);
    gl.uniform3f(waterP.u("shore"), 10 / 255, 11 / 255, 14 / 255); // the colour of the section below, so the water runs into it
    quad();
    drawPrints(0);
  };

  const find = () => { // photograph under the pointer, nearest first
    if (!over) return -1;
    let best = -1, d = Infinity;
    for (const p of prints) {
      const b = p.box; if (!b) continue;
      const g = p.i === hover ? 18 : 0; // a little slack, so the edge doesn't flicker
      if (px > b.l - g && px < b.r + g && py > b.t - g && py < b.b + g && p.d < d) { d = p.d; best = p.i; }
    }
    return best;
  };
  const caption = () => {
    let i = hover;
    if (i < 0) { // otherwise the photograph that is closest and most in view
      let best = -1;
      for (const p of prints) {
        if (!p.box || p.d < 2.2) continue;
        const s = 1 / p.d - Math.abs((p.box.l + p.box.r) / 2 / W - 0.5) * 0.12;
        if (s > best) { best = s; i = p.i; }
      }
    }
    if (i < 0 || i === shown || (hover < 0 && time - since < 3)) return; // time to read one before the next
    shown = i; since = time;
    clearTimeout(turning);
    line.classList.add("turning");
    turning = window.setTimeout(() => {
      const it = items[shown];
      line.textContent = it.line; line.href = it.href; line.dataset.id = it.id;
      line.classList.remove("turning");
    }, 380);
  };

  /* frame loop, with resolution easing off on slower machines */
  let slow = 0, frames = 0;
  const frame = (now: number) => {
    raf = 0;
    const gap = (now - last) / 1000;
    last = now;
    step(clamp(gap, 0.001, 0.05));
    draw();
    const h = find();
    if (h !== hover) { hover = h; box.classList.toggle("on-photo", h >= 0); }
    caption();
    if (gap < 0.25) { frames++; if (gap > 0.026) slow++; }
    if (frames >= 90) { if (slow > 55 && quality > 0.5) { quality *= 0.8; size(); } frames = slow = 0; }
    if (visible && !(reduce.matches && still())) raf = requestAnimationFrame(frame);
  };
  const still = () => paused && Math.abs(speed) < 0.001 && !rings.length && arrive >= 1 && prints.every((p) => !p.want || p.seen >= 1);
  const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  /* ── pointer ── */
  let lx = 0, ly = 0, downX = 0, downY = 0, panFrom = 0, down = false, moved = 0;
  const point = (e: PointerEvent) => { const r = box.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; };
  box.addEventListener("pointermove", (e) => {
    point(e);
    if (e.pointerType === "mouse") {
      over = true;
      aimX = ((px / W) * 2 - 1) * 0.72;
      aimH = (0.5 - py / H) * 0.3;
    } else if (down) {
      moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
      touchPan = clamp(panFrom - ((e.clientX - downX) / W) * 3.2, -1.7, 1.7);
    }
    const far = Math.hypot(px - lx, py - ly);
    if (far > 34 && time - sinceRing > 0.11) { // the hand trails through the water
      const w = onWater(px, py);
      if (w && w.d < 14) ring(w.x, w.d, clamp(far / 900, 0.035, 0.11));
      lx = px; ly = py; sinceRing = time;
    }
    kick();
  });
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { over = false; aimX *= 0.4; aimH = 0; } });
  box.addEventListener("pointerdown", (e) => {
    point(e); down = true; moved = 0; downX = e.clientX; downY = e.clientY; panFrom = touchPan;
    const w = onWater(px, py);
    if (w && w.d < 16) ring(w.x, w.d, 0.2);
    kick();
  });
  const up = () => { down = false; };
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  box.addEventListener("click", (e) => {
    if (moved > 10 || (e.target as Element).closest("a, button")) return;
    const r = box.getBoundingClientRect();
    px = e.clientX - r.left; py = e.clientY - r.top;
    const was = over; over = true;
    const i = find();
    over = was;
    if (i < 0) return;
    const b = prints[i].box!;
    openPhoto(items[i].id, line, new DOMRect(r.left + b.l, r.top + b.t, b.r - b.l, b.b - b.t));
  });
  const label = () => { toggle.textContent = paused ? "Play" : "Pause"; document.documentElement.toggleAttribute("data-paused", paused); };
  toggle.addEventListener("click", () => { paused = !paused; label(); kick(); });
  label();
  toggle.hidden = false;

  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); visible = false; box.classList.remove("on"); });
  canvas.addEventListener("webglcontextrestored", () => location.reload());

  size();
  new ResizeObserver(() => { size(); kick(); }).observe(box);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(box);
  Promise.all([load(skies[0], "/sky/0.webp", false), load(skies[1], "/sky/1.webp", false)]).then(() => {
    arrive = reduce.matches ? 1 : 0;
    box.classList.add("on");
    kick();
    load(skies[2], "/sky/2.webp", false); load(skies[3], "/sky/3.webp", false); load(starTex, "/sky/stars.webp", false);
  });
  // lets the page's own tests move the scene without waiting for it
  (box as unknown as { drift: (units: number) => void }).drift = (units) => { travel = mod(travel + units, LOOP); kick(); };
  Object.defineProperty(box, "camera", { get: () => [time, camX, travel] });
}
