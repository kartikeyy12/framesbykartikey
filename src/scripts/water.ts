import { openPhoto } from "./viewer";

/* The opening screen: a sea you can sail into. Every photograph is the sail of a small boat, under skies cut from the
   photographs themselves. Left alone it drifts. Hold (or scroll, or press W) to sail, move the pointer to steer. The far
   side of the sea is lost in mist, and the mist lets you out at the shore you started from.

   World units: x to the right, z out to sea, y up from the water. A photograph is about 1.4 tall. Positions are turned
   into camera space on the CPU (c for across, d for distance ahead) and projected in the shaders. */

interface Item { id: string; ar: number; line: string; href: string; small: string; src: string; color: string }

const COLS = 6, COL = 3.0, ROW = 2.7; // the fleet is laid out in rows, one behind the other
const SHORE = 9.3; // where the first row waits
const OPEN = 5.6; // empty water after the last row
const DRIFT = 0.6, SAIL = 2.9, REVERSE = -1.5; // units per second
const TURN = 0.52; // how far you can turn from straight ahead, in radians
const FAR = 18, NEAR = 1.5, PASS = 4.0; // where boats appear out of the haze, and where they give way to you
const HORIZON = 0.52, HORIZON_TALL = 0.42; // share of the screen above the water line; higher up on a phone, where the name needs the bottom
const SKY_AT = [0, 0.3, 0.44, 0.66]; // where on the crossing each sky is at its fullest
const RINGS = 16;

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
  float s = texture(stars, vec2(.5+p.x*.4+slide*.8, .98-p.y*.95)).r;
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

const PLACE = `
uniform vec4 place; // across, distance, width, height
uniform vec4 pose;  // cos yaw, sin yaw, roll, height off the water
uniform vec4 lens;  // camera height, fx, fy, horizon
uniform float mirror;
vec4 put(vec3 q, out float up){ // q: along the boat, up, across the boat
  q.xy = vec2(q.x*cos(pose.z)-q.y*sin(pose.z), q.x*sin(pose.z)+q.y*cos(pose.z));
  float x = place.x + q.x*pose.x - q.z*pose.y, d = max(place.y + q.x*pose.y + q.z*pose.x, .12), y = pose.w + q.y;
  up = y;
  if(mirror>0.) y = -y;
  return vec4(lens.y*x, lens.w*d + lens.z*(y-lens.x), 0., d);
}`;
const PRINT_VS = `${GLSL}${PLACE}
in vec2 corner; out vec2 uv; out float up; uniform float grow, sill;
void main(){
  vec2 c = (corner-.5)*grow+.5; uv = vec2(c.x, 1.-c.y);
  gl_Position = put(vec3((c.x-.5)*place.z, sill + c.y*place.w, 0.), up);
}`;
const PRINT_FS = `${GLSL}
in vec2 uv; in float up; out vec4 o;
uniform sampler2D tex; uniform vec3 haze, tint; uniform vec4 look; // brightness, haze, alpha, halo strength
uniform float halo, grow;
void main(){
  if(up<0.) discard;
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

// The hull: a long canoe with both ends drawn up, painted with the colour of the photograph it carries.
const HULL_VS = `${GLSL}${PLACE}
in vec3 corner; in vec3 normal; out vec3 n; out float up, rim, along; uniform vec3 hull; // length, height, beam
void main(){
  n = normalize(normal/hull); n.xz = vec2(n.x*pose.x-n.z*pose.y, n.x*pose.y+n.z*pose.x);
  rim = normal.y; along = corner.x;
  gl_Position = put(corner*hull, up);
}`;
const HULL_FS = `${GLSL}
in vec3 n; in float up, rim, along; out vec4 o;
uniform vec3 haze, tint; uniform vec4 look; uniform float inside, lamp;
void main(){
  if(up<0.) discard;
  vec3 m = normalize(n); if(inside>0.) m = -m;
  vec3 wood = mix(vec3(.085,.062,.05), tint*.20, .35);
  float sideOn = clamp(-m.z,0.,1.), sky = clamp(m.y*.5+.5,0.,1.);
  vec3 c = wood*(.35+haze*2.1*sky) + haze*pow(1.-sideOn,3.)*.22;
  float stripe = smoothstep(.055,.075,up)*(1.-smoothstep(.115,.135,up));
  c = mix(c, tint*(.16+dot(haze,vec3(.33))*.75), stripe*(inside>0.?0.:.8)*(1.-smoothstep(.72,.8,abs(along))));
  c *= smoothstep(-.03,.10,up)*.55+.45;
  c += vec3(1.,.62,.28)*lamp*(inside>0.?.5:.10);
  o = vec4(mix(c,haze,look.y)*look.z, look.z);
}`;

const WATER_FS = `${GLSL}${NOISE}
in vec2 ndc; out vec4 o;
uniform sampler2D mirrorTex; uniform vec4 lens, eye; uniform float time; uniform vec4 rings[${RINGS}]; uniform vec3 deep;
vec2 wave(vec2 p, vec2 k, float s, float a){ return k*cos(dot(p,k)+time*s)*a; }
void main(){
  float hz = lens.w;
  if(ndc.y>hz) discard;
  float d = lens.z*lens.x/max(hz-ndc.y,.002), c0 = ndc.x*d/lens.y;
  vec2 p = vec2(eye.x + c0*eye.z + d*eye.w, eye.y - c0*eye.w + d*eye.z); // back to the open sea, so the water stays put as you cross it
  float fine = 1./(1.+d*d*.018);
  // slow swell, then smaller chop that dies away with distance
  vec2 n = wave(p,vec2(.55,1.3),.62,.030) + wave(p,vec2(-.9,1.9),.80,.018) + wave(p,vec2(1.7,2.6),1.05,.010)
         + (wave(p,vec2(-3.1,4.3),1.5,.0052) + wave(p,vec2(4.9,5.7),1.9,.0036) + wave(p,vec2(-7.3,8.9),2.5,.0022) + wave(p,vec2(11.,6.7),3.0,.0014))*fine;
  float glint = 0.;
  for(int i=0;i<${RINGS};i++){
    vec4 r = rings[i]; if(r.w<=0.) continue;
    vec2 v = p-r.xy; float l = length(v)+1e-4, front = r.z*.78, w = .22+r.z*.16;
    if(abs(l-front)>w*2.6) continue;
    float env = exp(-pow((l-front)/w,2.))*exp(-r.z*.85)/(1.+l*.7)*smoothstep(0.,.25,r.z);
    float h = cos((l-front)*13.)*env*r.w;
    n += v/l*h*.55; glint += max(h,0.);
  }
  n = vec2(n.x*eye.z-n.y*eye.w, n.x*eye.w+n.y*eye.z);
  float reach = 1./(1.+d*.22);
  vec2 uv = ndc*.5+.5 + vec2(n.x*.42, n.y*.62)*reach;
  uv.y = min(uv.y, hz*.5+.5-.001);
  float blur = .0016+.010*reach;
  vec3 c = texture(mirrorTex,uv).rgb*.36
         + (texture(mirrorTex,uv+vec2(0.,blur)).rgb + texture(mirrorTex,uv-vec2(0.,blur)).rgb)*.2
         + (texture(mirrorTex,uv+vec2(blur*.6,blur*1.9)).rgb + texture(mirrorTex,uv-vec2(blur*.6,blur*1.9)).rgb)*.12;
  float graze = 1.-lens.x/sqrt(lens.x*lens.x+d*d);
  float f = mix(.30,.93,pow(clamp(graze,0.,1.),1.15));
  c = mix(deep, c, f) + c*glint*.55;
  o = vec4(c + grain(gl_FragCoord.xy+fract(time))/255.*1.5, 1.);
}`;

// Mist at the edge of the sea. It comes in from the horizon and leaves the same way.
const MIST_FS = `${GLSL}${NOISE}
in vec2 ndc; out vec4 o; uniform float amount, time, hz; uniform vec3 mist; uniform vec2 pan;
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float soft(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 p = vec2(ndc.x*1.6+pan.x, (ndc.y-hz)*3.2) ;
  float s = soft(p*1.3+vec2(time*.10,0.))*.55 + soft(p*2.9-vec2(time*.16,.7))*.3 + soft(p*6.1+vec2(time*.2,3.))*.15;
  float band = exp(-abs(ndc.y-hz)*1.5);
  float a = clamp(pow(amount,1.5)*2.35 - (1.-s)*.75 - (1.-band)*.55, 0., 1.); a = a*a*(3.-2.*a);
  vec3 c = mix(mist*(.86+.2*s), vec3(1.,.86,.70), exp(-abs(ndc.y-hz)*2.6)*exp(-ndc.x*ndc.x*.9)*.75);
  o = vec4((c + grain(gl_FragCoord.xy)/255.*1.5)*a, a);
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
if (box && !gl) box.parentElement!.classList.add("flat"); // no WebGL: a still of the same scene
if (box && source && canvas && gl) {
  const items: Item[] = JSON.parse(source.textContent!);
  const open = box.parentElement!; // taller than the screen: scrolling through it sails you out before the page moves on
  const hint = document.querySelector<HTMLElement>("#hint")!;
  const LOOP = SHORE + (Math.ceil(items.length / COLS) - 1) * ROW + OPEN;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const toggle = document.querySelector<HTMLButtonElement>("#drift")!;
  const mod = (v: number, m: number) => ((v % m) + m) % m;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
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
    gl.bindAttribLocation(p, 1, "normal");
    gl.linkProgram(p);
    const at: Record<string, WebGLUniformLocation | null> = {};
    return { p, u: (n: string) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(p, n))) };
  };
  const skyP = program(QUAD_VS, SKY_FS), printP = program(PRINT_VS, PRINT_FS), hullP = program(HULL_VS, HULL_FS), waterP = program(QUAD_VS, WATER_FS), mistP = program(QUAD_VS, MIST_FS);

  const flatQuad = gl.createVertexArray();
  gl.bindVertexArray(flatQuad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  /* hull mesh, from -1 to 1 along its length. The far half is drawn before the photograph and the near half after it. */
  const LONG = 26, ROUND = 10;
  const hullAt = (t: number, a: number) => { // t along, a from 0 (far gunwale) under the keel to PI (near gunwale)
    const e = Math.abs(t), beam = Math.pow(1 - Math.pow(e, 2.6), 0.75), top = 0.5 + 0.62 * Math.pow(e, 3.2), keel = -0.35 + 1.38 * Math.pow(e, 5);
    return [t, top - (top - keel) * Math.pow(Math.sin(a), 0.75), Math.cos(a) * beam];
  };
  const verts: number[] = [];
  for (let i = 0; i <= LONG; i++) for (let j = 0; j <= ROUND; j++) {
    const t = -1 + (2 * i) / LONG, a = (Math.PI * j) / ROUND, s = 0.004;
    const q = hullAt(t, a), q1 = hullAt(clamp(t + s, -1, 1), a), q0 = hullAt(clamp(t - s, -1, 1), a), r1 = hullAt(t, Math.min(a + s, Math.PI)), r0 = hullAt(t, Math.max(a - s, 0));
    const u = q1.map((v, k) => v - q0[k]), v = r1.map((w, k) => w - r0[k]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((w) => -w), l = Math.hypot(...m) || 1;
    verts.push(...q, ...m.map((w) => w / l));
  }
  const tris: number[] = [];
  for (let j = 0; j < ROUND; j++) for (let i = 0; i < LONG; i++) { const a = i * (ROUND + 1) + j, b = a + ROUND + 1; tris.push(a, b, a + 1, a + 1, b, b + 1); }
  const HALF = tris.length / 2;
  const hullMesh = gl.createVertexArray();
  gl.bindVertexArray(hullMesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tris), gl.STATIC_DRAW);
  gl.bindVertexArray(flatQuad);

  const texture = (fill: number[], wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...fill.map((v) => v * 255), 255]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const flat = () => { visible = false; box.classList.remove("on"); open.classList.add("flat"); toggle.hidden = hint.hidden = true; }; // the browser won't lend us the pictures
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const uploads: (() => void)[] = []; // one a frame, so a batch of arrivals never makes the sea stutter
  /** Loads a picture into a new texture, scaled down first if it is larger than it will ever be seen. */
  const load = (src: string, wrap: number, mips: boolean, max: number) => new Promise<WebGLTexture | undefined>((done) => {
    const im = new Image();
    im.onload = async () => {
      let pic: HTMLImageElement | ImageBitmap = im;
      const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      try {
        await im.decode();
        if (mips) pic = await createImageBitmap(im, { resizeWidth: Math.round(im.naturalWidth * s), resizeHeight: Math.round(im.naturalHeight * s), resizeQuality: "high" });
      } catch { pic = im; }
      uploads.push(() => {
        const t = texture([0, 0, 0], wrap);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); } catch { flat(); return done(undefined); }
        if ("close" in pic) pic.close();
        if (mips) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        }
        done(t);
      });
      kick();
    };
    im.onerror = () => done(undefined);
    im.src = src;
  });

  const skies = [0, 1, 2, 3].map(() => texture([0.2, 0.16, 0.2], gl.MIRRORED_REPEAT));
  let starTex = texture([0, 0, 0], gl.MIRRORED_REPEAT);
  // average colour of each sky near the horizon, for haze and deep water
  const HAZE = [[0.55, 0.36, 0.30], [0.72, 0.52, 0.48], [0.24, 0.29, 0.33], [0.03, 0.12, 0.25]];

  /* ── the fleet ── */
  interface Boat { it: Item; i: number; small?: WebGLTexture; big?: WebGLTexture; asked: number; bigAsked: boolean; seen: number; near: number; side: number;
    w: number; h: number; tint: number[]; paint: number[]; phase: number; x: number; z: number; pace: number; c: number; d: number; off: number;
    box?: { l: number; r: number; t: number; b: number } }
  const ORDER = [-0.5, 0.5, -1.5, 1.5, -2.5, 2.5]; // the first photograph of a row gets the middle
  const wob = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) - 0.5; };
  const boats: Boat[] = items.map((it, i) => {
    const row = Math.floor(i / COLS), k = i % COLS;
    const area = it.ar > 1.15 ? 2.0 : 1.62; // equal weight on screen, whatever the shape
    const h = Math.sqrt(area / it.ar), w = h * it.ar;
    const tint = rgb(it.color), top = Math.max(...tint, 0.12), grey = (tint[0] + tint[1] + tint[2]) / 3;
    return {
      it, i, asked: 0, bigAsked: false, seen: 0, near: 0, side: 1, w, h, phase: i * 1.7,
      tint: tint.map((v) => v / top), paint: tint.map((v) => clamp((grey + (v - grey) * 1.9) / Math.max(top, 0.3), 0.04, 1)),
      x: (ORDER[k] + (row % 2 ? 0.42 : 0)) * COL + (row ? wob(i + 1) * 0.7 : 0), z: SHORE + row * ROW + (row ? wob(i + 50) * 0.9 : k % 2),
      pace: (row % 2 ? 1 : -1) * (0.09 + 0.05 * (row % 3)), // a whole row sails one way at one speed, so no two boats meet
      c: 0, d: 0, off: 0,
    };
  });

  /* ── reflection buffer ── */
  const mirror = texture([0, 0, 0], gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let W = 1, H = 1, pw = 1, ph = 1, mw = 1, mh = 1, aspect = 1, quality = 1, tall = false, spread = 1;
  let horizon = HORIZON, hz = 0; // hz is the same line in GL's -1 to 1
  const size = () => {
    W = box.clientWidth; H = box.clientHeight; aspect = W / H; tall = aspect < 0.8;
    horizon = tall ? HORIZON_TALL : HORIZON; hz = 1 - 2 * horizon;
    spread = clamp(aspect / 1.5, 0.46, 1.1); // a phone sees a narrower sea, so its boats sail closer together
    const dpr = Math.min(devicePixelRatio || 1, W < 720 ? 2 : 1.75) * quality;
    pw = canvas.width = Math.max(2, Math.round(W * dpr)); ph = canvas.height = Math.max(2, Math.round(H * dpr));
    mw = Math.round(pw * 0.6); mh = Math.round(ph * 0.6);
    gl.bindTexture(gl.TEXTURE_2D, mirror);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };

  /* ── state ── */
  const START = 3.2; // just off the shore, clear of the mist
  let travel = START, sailed = START, speed = 0, gust = 0, owed = 0, paused = reduce.matches, visible = true, time = 0, last = 0, raf = 0, fleet = 0;
  let camX = 0, camH = 1.05, turn = 0, turnV = 0, aimH = 0, arrive = reduce.matches ? 1 : 0;
  let px = -1, py = -1, over = false, hover = -1;
  let mouseSteer = 0, dragSteer = 0, down = false, held = 0; // held: seconds the finger or button has been down
  const keys = new Set<string>();
  let shown = -1, turning = 0, since = 0, used = 0, looped = false, said = "";
  const rings: { x: number; z: number; age: number; amp: number }[] = [];
  let sinceRing = 0, sinceLap = 0, sinceBow = 0;
  let fx = 1, fy = 1, cosT = 1, sinT = 0;

  const HOLD = 0.16; // a press shorter than this is a click on a photograph
  const pushing = () => down && held > HOLD;
  const ring = (x: number, z: number, amp: number) => { if (rings.length >= RINGS) rings.shift(); rings.push({ x, z, age: 0, amp }); };
  const toSea = (c: number, d: number) => ({ x: camX + c * cosT + d * sinT, z: sailed - c * sinT + d * cosT });
  const onWater = (sx: number, sy: number) => { // screen point to a point on the water
    const nx = (sx / W) * 2 - 1, ny = 1 - (sy / H) * 2;
    if (ny > hz - 0.03) return undefined;
    const d = (fy * camH) / (hz - ny);
    return { ...toSea((nx * d) / fx, d), d };
  };
  /** 0 in clear air, 1 where the two ends of the sea meet */
  const mist = () => { const s = Math.min(travel, LOOP - travel); return 1 - ease((s - 0.35) / 2.7); };

  const step = (dt: number) => {
    time += dt;
    arrive = Math.min(1, arrive + dt / 2.6);
    if (down) held += dt;

    // how hard you are sailing
    const key = (keys.has("w") ? SAIL : 0) + (keys.has("s") ? REVERSE : 0);
    const push = pushing() ? SAIL : key;
    const wind = clamp(owed * 1.7, -3.4, 3.4); // distance still owed to the scroll wheel, paid back smoothly
    owed -= wind * dt;
    if (Math.abs(owed) < 0.01) owed = 0;
    const idle = paused ? 0 : ease(arrive) * DRIFT * (hover >= 0 && !push ? 0.55 : 1);
    const want = push ? push : idle;
    speed += (want - speed) * (1 - Math.exp(-dt / (Math.abs(want) > Math.abs(speed) ? 0.55 : 1.1))); // quick to catch the wind, slow to lose it
    gust += (wind - gust) * (1 - Math.exp(-dt / 0.22));
    const v = speed + gust, go = v * dt;

    // which way you are heading: a sprung rudder, so it leans in and out of every turn
    const keySteer = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0);
    const steer = clamp(keySteer || (down && dragSteer) || mouseSteer, -1, 1) * TURN;
    turnV += ((steer - turn) * 6.8 - 5.2 * turnV) * dt;
    turn += turnV * dt;
    cosT = Math.cos(turn); sinT = Math.sin(turn);
    camX += go * sinT; sailed += go * cosT;
    const was = travel;
    travel = mod(travel + go * cosT, LOOP);
    if (Math.abs(travel - was) > LOOP / 2) { // through the mist and back at the shore, with the first boats where you first saw them
      camX = 0; fleet = 0; sailed = travel; rings.length = 0; looped = true;
    }
    if (looped && mist() === 0) looped = false;
    if (push || Math.abs(gust) > 0.4) used += Math.abs(go);

    // wide screens see a wide sea
    fy = (tall ? 1.72 : 2.02) * (1 - 0.05 * clamp(Math.abs(v) / SAIL, 0, 1));
    fx = fy / aspect;
    camH += (1.0 + aimH + (1 - ease(arrive)) * 0.9 + Math.sin(time * 0.8) * (0.02 + 0.018 * Math.abs(v)) - camH) * (1 - Math.exp(-dt / 0.5));
    if (!paused) fleet += dt;

    const span = COLS * COL;
    for (const b of boats) {
      // the fleet repeats sideways, and the repeat is centred on where you are looking, so its edge is never in view
      const dz = mod(b.z - travel + 4, LOOP) - 4, axis = (clamp(dz, 0, FAR) * sinT) / cosT;
      const from = mod(b.x + b.pace * fleet - (camX + axis) / spread + span / 2, span) - span / 2, dx = from * spread + axis;
      b.c = dx * cosT - dz * sinT; b.d = dx * sinT + dz * cosT;
      b.off = ease((span / 2 - Math.abs(from)) / 0.8);
      if (b.d > PASS || Math.abs(b.c) > 2.4) b.side = b.c < 0 ? -1 : 1;
      const on = b.i === hover && !push ? 1 : 0;
      b.near += (on - b.near) * (1 - Math.exp(-dt / 0.3));
      const inView = b.d > 0 && Math.abs(b.c) * fx < b.d * 1.7 + 2;
      if (!b.asked && b.d < FAR + 6 && b.d > -1) { b.asked = 1; load(b.it.small, gl.CLAMP_TO_EDGE, true, 512).then((t) => { b.small = t; kick(); }); }
      if (!b.bigAsked && inView && b.d < 6.5) { b.bigAsked = true; load(b.it.src, gl.CLAMP_TO_EDGE, true, W < 720 ? 860 : 1100).then((t) => { if (b.bigAsked) b.big = t; else if (t) gl.deleteTexture(t); kick(); }); }
      if (b.bigAsked && (b.d < -2.5 || b.d > 9)) { b.bigAsked = false; if (b.big) { gl.deleteTexture(b.big); b.big = undefined; } } // give the memory back
      if (b.small || b.big) b.seen = Math.min(1, b.seen + dt / 0.9);
    }

    for (const r of rings) r.age += dt;
    while (rings.length && rings[0].age > 6) rings.shift();
    if (!paused && (sinceLap += dt) > 0.55) { // the nearer boats leave rings behind them
      sinceLap = 0;
      const near = boats.filter((b) => b.d > 1.8 && b.d < 9 && Math.abs(b.c) * fx < b.d * 1.2);
      const b = near[Math.floor((time * 7.3) % Math.max(1, near.length))];
      if (b) { const s = toSea(b.c - Math.sign(b.pace) * b.w * 0.55 * spread, b.d); ring(s.x, s.z, 0.07); }
    }
    if (Math.abs(v) > 0.9 && (sinceBow += dt) > 0.42 / Math.abs(v)) { // and so do you
      sinceBow = 0;
      const s = toSea((Math.floor(time * 5) % 2 ? 0.5 : -0.5) * (0.6 + Math.abs(Math.sin(time * 3))), 2.1);
      ring(s.x, s.z, 0.045 + 0.02 * Math.abs(v));
    }
  };

  /* where a boat is on screen right now */
  const pose = (b: Boat) => {
    const n = ease(b.near), s = (tall ? 0.78 : clamp(aspect / 1.5, 0.84, 1)) * (1 + 0.1 * n);
    const w = b.w * s, h = b.h * s;
    // sails turn a little to face whoever is passing
    const yaw = turn * 0.45 - Math.atan2(b.c, Math.max(b.d, 1)) * 0.6 * (1 - 0.3 * n) + Math.sin(b.phase * 3.1) * 0.1 * (1 - n);
    const roll = (Math.sin(time * 0.9 + b.phase) * 0.026 + Math.sin(time * 1.7 + b.phase * 2.3) * 0.008) * (1 - 0.6 * n);
    const lift = Math.sin(time * 1.1 + b.phase * 1.3) * 0.022 + 0.01;
    // a boat dead ahead gives way: it slides to its own side and leaves the frame whole
    const out = (NEAR + 0.3) / fx + w * 0.72, clear = ease((PASS - b.d) / (PASS - NEAR - 0.3));
    const c = b.side * Math.max(b.side * b.c, mix(b.side * b.c, out, clear));
    return { c, d: b.d, w, h, yaw, roll, lift, n, s };
  };
  const project = (c: number, y: number, d: number) => [((fx * c) / d * 0.5 + 0.5) * W, (0.5 - (hz + (fy * (y - camH)) / d) * 0.5) * H];

  const skyState = () => {
    const at = travel / LOOP, dawn = (LOOP - 2.4) / LOOP;
    let a = 3, b = 0, m = 0;
    if (at >= dawn) m = ease((at - dawn) / (1 - dawn) / 0.85); // night gives way to the first sunset behind the mist
    else for (let i = 0; i < 4; i++) {
      const s = SKY_AT[i], e = i < 3 ? SKY_AT[i + 1] : 2;
      if (at >= s && at < e) { a = i; b = (i + 1) % 4; m = i < 3 ? ease(((at - s) / (e - s) - 0.3) / 0.65) : 0; }
    }
    const night = (a === 3 ? 1 - m : 0) + (b === 3 ? m : 0);
    return { a, b, m, night, haze: HAZE[a].map((v, i) => mix(v, HAZE[b][i], m)) };
  };

  const bind = (unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const SILL = 0.11; // the photograph stands in the boat, this far off the water

  const draw = () => {
    const sky = skyState();
    const bright = 0.15 + 0.85 * ease(arrive * 1.5);
    const cover = Math.min(0.62, (W / (H * horizon)) / (1600 / 760));
    const slide = Math.tan(turn) * fx * 0.5; // the picture is wide enough to turn across without reaching its edge
    const drawSky = (flip: number) => {
      gl.useProgram(skyP.p);
      bind(0, skies[sky.a], skyP.u("skyA")); bind(1, skies[sky.b], skyP.u("skyB")); bind(2, starTex, skyP.u("stars"));
      gl.uniform1f(skyP.u("mixAB"), sky.m); gl.uniform1f(skyP.u("night"), sky.night);
      gl.uniform1f(skyP.u("slide"), slide * cover); gl.uniform1f(skyP.u("cover"), cover);
      gl.uniform1f(skyP.u("hz"), hz); gl.uniform1f(skyP.u("flip"), flip); gl.uniform1f(skyP.u("lift"), bright);
      quad();
    };
    const any = boats.reduce((m, b) => Math.max(m, b.near), 0);
    const list = boats.filter((b) => { b.box = undefined; return b.d > NEAR && b.d < FAR && b.seen > 0; }).sort((a, b) => b.d - a.d).map((b) => {
      const q = pose(b);
      const fog = ease((b.d - 7) / (FAR - 6)) * 0.94;
      const alpha = ease((FAR - b.d) / 4) * ease((b.d - NEAR) / 0.25) * ease(b.seen) * ease(arrive * 2 - 0.4) * b.off;
      return { b, q, fog, alpha };
    }).filter(({ q, alpha }) => alpha > 0.003 && (Math.abs(q.c) - q.w) * fx < q.d + 0.3);

    const shared = (p: typeof printP, flip: number) => {
      gl.uniform4f(p.u("lens"), camH, fx, fy, hz); gl.uniform1f(p.u("mirror"), flip); gl.uniform3fv(p.u("haze"), sky.haze);
    };
    const drawFleet = (flip: number) => {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(hullP.p); shared(hullP, flip);
      gl.useProgram(printP.p); shared(printP, flip); gl.uniform1f(printP.u("sill"), SILL);
      for (const { b, q, fog, alpha } of list) {
        const dim = 1 - 0.2 * any * (1 - q.n);
        const place = (p: typeof printP) => {
          gl.uniform4f(p.u("place"), q.c, q.d, q.w, q.h);
          gl.uniform4f(p.u("pose"), Math.cos(q.yaw), Math.sin(q.yaw), q.roll, q.lift);
          gl.uniform4f(p.u("look"), dim * (0.97 + 0.09 * q.n), fog, alpha, (0.10 + 0.22 * sky.night + 0.24 * q.n) * dim);
        };
        const hull = (half: number) => {
          gl.useProgram(hullP.p); gl.bindVertexArray(hullMesh);
          if (!half) { place(hullP); gl.uniform3f(hullP.u("hull"), q.w * 0.5 + 0.34 * q.s, 0.32 * q.s, 0.2 * q.s); gl.uniform3fv(hullP.u("tint"), b.paint); gl.uniform1f(hullP.u("lamp"), sky.night * 0.55); }
          gl.uniform1f(hullP.u("inside"), half ? 0 : 1);
          gl.drawElements(gl.TRIANGLES, HALF, gl.UNSIGNED_SHORT, half * HALF * 2);
          gl.bindVertexArray(flatQuad);
        };
        hull(0);
        gl.useProgram(printP.p); place(printP);
        gl.uniform3fv(printP.u("tint"), b.tint);
        bind(0, b.big ?? b.small!, printP.u("tex"));
        if (b.d < 11) { gl.uniform1f(printP.u("halo"), 1); gl.uniform1f(printP.u("grow"), 1.8); quad(); }
        gl.uniform1f(printP.u("halo"), 0); gl.uniform1f(printP.u("grow"), 1); quad();
        hull(1);
        if (!flip && alpha > 0.35 && fog < 0.8) {
          const c = Math.cos(q.yaw) * q.w * 0.5, s = Math.sin(q.yaw) * q.w * 0.5, y = q.lift + SILL;
          const [l, t1] = project(q.c - c, y + q.h, q.d - s), [r, t2] = project(q.c + c, y + q.h, q.d + s), [, bot] = project(q.c, y, q.d);
          b.box = { l, r, t: Math.min(t1, t2), b: bot };
        }
      }
      gl.disable(gl.BLEND);
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, mw, mh);
    drawSky(1); drawFleet(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pw, ph);
    drawSky(0);
    gl.useProgram(waterP.p);
    bind(0, mirror, waterP.u("mirrorTex"));
    gl.uniform4f(waterP.u("lens"), camH, fx, fy, hz); gl.uniform4f(waterP.u("eye"), camX, sailed, cosT, sinT); gl.uniform1f(waterP.u("time"), time);
    const all = new Float32Array(RINGS * 4);
    rings.forEach((r, i) => all.set([r.x, r.z, r.age, r.amp], i * 4));
    gl.uniform4fv(waterP.u("rings"), all);
    gl.uniform3f(waterP.u("deep"), 0.02 + sky.haze[0] * 0.1, 0.03 + sky.haze[1] * 0.1, 0.05 + sky.haze[2] * 0.13);
    quad();
    drawFleet(0);
    const m = mist();
    if (m > 0.002) {
      gl.useProgram(mistP.p); gl.enable(gl.BLEND);
      gl.uniform1f(mistP.u("amount"), m * bright); gl.uniform1f(mistP.u("time"), time); gl.uniform1f(mistP.u("hz"), hz);
      gl.uniform2f(mistP.u("pan"), slide * 2, 0);
      gl.uniform3f(mistP.u("mist"), mix(sky.haze[0], 0.94, 0.62), mix(sky.haze[1], 0.80, 0.62), mix(sky.haze[2], 0.72, 0.62));
      quad(); gl.disable(gl.BLEND);
    }
  };

  const find = () => { // photograph under the pointer, nearest first
    if (!over) return -1;
    let best = -1, d = Infinity;
    for (const b of boats) {
      const r = b.box; if (!r) continue;
      const g = b.i === hover ? 14 : 0; // a little slack, so the edge doesn't flicker
      if (px > r.l - g && px < r.r + g && py > r.t - g && py < r.b + g && b.d < d) { d = b.d; best = b.i; }
    }
    return best;
  };
  const caption = () => {
    let i = hover;
    if (i < 0) { // otherwise the photograph that is closest and most in view
      let best = -1;
      for (const b of boats) {
        if (!b.box || b.d < 2.4) continue;
        const s = 1 / b.d - Math.abs((b.box.l + b.box.r) / 2 / W - 0.5) * 0.12;
        if (s > best) { best = s; i = b.i; }
      }
    }
    if (i >= 0 && i !== shown && (hover >= 0 || time - since > 1.8)) { // time to read one before the next
      shown = i; since = time;
      clearTimeout(turning);
      line.classList.add("turning");
      turning = window.setTimeout(() => {
        const it = items[shown];
        line.textContent = it.line; line.href = it.href; line.dataset.id = it.id;
        line.classList.remove("turning");
      }, 260);
    }
    // the hint stays until you have sailed a little; then it only speaks when the sea brings you back
    const say = looped && mist() > 0.15 ? "home" : used < 5 && arrive >= 1 ? "how" : "";
    if (say !== said) {
      said = say;
      if (say) hint.textContent = say === "home" ? hint.dataset.home! : matchMedia("(pointer: coarse)").matches ? hint.dataset.touch! : hint.dataset.mouse!;
      hint.classList.toggle("in", !!say);
    }
  };

  /* frame loop, with resolution easing off on slower machines */
  let slow = 0, frames = 0;
  const frame = (now: number) => {
    raf = 0;
    const gap = (now - last) / 1000;
    last = now;
    uploads.shift()?.();
    step(clamp(gap, 0.001, 0.05));
    draw();
    const h = pushing() ? -1 : find();
    if (h !== hover) { hover = h; box.classList.toggle("on-photo", h >= 0); }
    caption();
    if (gap < 0.25) { frames++; if (gap > 0.026) slow++; }
    if (frames >= 90) { if (slow > 55 && quality > 0.5) { quality *= 0.8; size(); } frames = slow = 0; }
    if (visible && !(reduce.matches && still())) raf = requestAnimationFrame(frame);
  };
  const still = () => paused && !down && !keys.size && !owed && !uploads.length && Math.abs(speed) + Math.abs(gust) + Math.abs(turnV) < 0.002 && !rings.length && arrive >= 1 && boats.every((b) => !b.asked || b.seen >= 1);
  const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  /* ── pointer: move to steer, hold to sail, click a photograph to open it ── */
  let lx = 0, ly = 0, downX = 0, downY = 0, moved = 0, pressed = 0;
  const point = (e: PointerEvent) => { const r = box.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; };
  const letGo = () => { pressed = held; down = false; held = 0; dragSteer = 0; box.classList.remove("sailing"); };
  box.addEventListener("pointermove", (e) => {
    point(e);
    if (e.pointerType === "mouse") {
      over = true;
      const s = clamp((px / W) * 2 - 1, -1, 1);
      mouseSteer = Math.sign(s) * ease((Math.abs(s) - 0.08) / 0.92) * (down ? 1 : 0.62); // calm in the middle, firmer at the edges
      aimH = (0.5 - py / H) * 0.24;
    }
    if (down) {
      moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
      if (e.pointerType !== "mouse") dragSteer = clamp((e.clientX - downX) / Math.min(W * 0.3, 150), -1, 1);
      if (moved > 10) held = Math.max(held, HOLD + 0.01);
    }
    const far = Math.hypot(px - lx, py - ly);
    if (far > 40 && time - sinceRing > 0.14) { // the hand trails through the water
      const w = onWater(px, py);
      if (w && w.d < 12) ring(w.x, w.z, clamp(far / 900, 0.035, 0.1));
      lx = px; ly = py; sinceRing = time;
    }
    kick();
  });
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !down) { over = false; mouseSteer = 0; aimH = 0; } });
  box.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as Element).closest("a, button")) return;
    point(e); down = true; held = pressed = moved = 0; downX = e.clientX; downY = e.clientY; dragSteer = 0;
    if (e.pointerType === "mouse") { box.setPointerCapture(e.pointerId); mouseSteer /= 0.62; }
    box.classList.add("sailing");
    const w = onWater(px, py);
    if (w && w.d < 16) ring(w.x, w.z, 0.18);
    kick();
  });
  box.addEventListener("pointerup", letGo);
  box.addEventListener("pointercancel", letGo);
  addEventListener("blur", () => { letGo(); keys.clear(); });
  box.addEventListener("contextmenu", (e) => { if (!(e.target as Element).closest("a")) e.preventDefault(); }); // a long press means sail
  box.addEventListener("click", (e) => {
    if (moved > 10 || pressed > HOLD + 0.14 || (e.target as Element).closest("a, button")) return;
    const r = box.getBoundingClientRect();
    px = e.clientX - r.left; py = e.clientY - r.top;
    const was = over; over = true;
    const i = find();
    over = was;
    if (i < 0) return;
    const b = boats[i].box!;
    openPhoto(items[i].id, line, new DOMRect(r.left + b.l, r.top + b.t, b.r - b.l, b.b - b.t));
  });

  /* ── keys: W A S D, and left and right arrows. Up and down still scroll, which sails you too. ── */
  const KEY: Record<string, string> = { w: "w", a: "a", s: "s", d: "d", arrowleft: "a", arrowright: "d" };
  addEventListener("keydown", (e) => {
    const k = KEY[e.key.toLowerCase()];
    if (!k || !visible || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
    keys.add(k); kick();
  });
  addEventListener("keyup", (e) => { const k = KEY[e.key.toLowerCase()]; if (k) keys.delete(k); });

  /* ── scrolling the first stretch of the page sails you forward, and back again ── */
  let scrolled = scrollY;
  addEventListener("scroll", () => {
    const run = Math.max(0, open.offsetHeight - box.offsetHeight), y = clamp(scrollY, 0, run);
    if (visible) { owed = clamp(owed + ((y - scrolled) / innerHeight) * 9, -5, 5); kick(); }
    scrolled = y;
  }, { passive: true });

  const label = () => { toggle.textContent = paused ? "Play" : "Pause"; document.documentElement.toggleAttribute("data-paused", paused); };
  toggle.addEventListener("click", () => { paused = !paused; label(); kick(); });
  label();
  toggle.hidden = false;

  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); visible = false; box.classList.remove("on"); });
  canvas.addEventListener("webglcontextrestored", () => location.reload());

  size();
  new ResizeObserver(() => { size(); kick(); }).observe(box);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); else { letGo(); keys.clear(); owed = gust = 0; } }).observe(box);
  const skyInto = (i: number) => load(`/sky/${i}.webp`, gl.MIRRORED_REPEAT, false, 4096).then((t) => { if (t) skies[i] = t; });
  Promise.all([skyInto(0), skyInto(1)]).then(() => {
    arrive = reduce.matches ? 1 : 0;
    box.classList.add("on");
    skyInto(2); skyInto(3); load("/sky/stars.webp", gl.MIRRORED_REPEAT, false, 4096).then((t) => { if (t) starTex = t; });
    kick();
  });
  kick();
  // lets the page's own tests look at the scene and move it without waiting
  Object.assign(box, { drift: (units: number) => { travel = mod(travel + units, LOOP); sailed += units; kick(); } });
  Object.defineProperty(box, "camera", { get: () => ({ time, camX, travel, turn, speed: speed + gust, loop: LOOP, boats: boats.filter((b) => b.box && b.box.r > 0 && b.box.l < W).length, shown: boats.filter((b) => b.box).map((b) => [b.it.id, b.box!.l, b.box!.r, b.box!.t, b.box!.b, b.d]), big: boats.filter((b) => b.big).length }) });
}
