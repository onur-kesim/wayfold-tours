// The picture behind every page of these sites: a place, made of thousands of points of light.
// The tour page also has a dial: the stops stand on it at their hours and slide when the day
// changes. Everything is computed here. No picture, model or library is loaded.
import { Mesh, STRIDE, bus, hotel, museum, restaurant, town } from "./shapes.js";
export { icon } from "./shapes.js";

const BIG = 60000, SMALL = 5000, TAU = Math.PI * 2;
/** The dial holds twelve hours, from eleven in the morning to eleven at night. */
const T0 = 660, T1 = 1380, R = 11.4;
const angle = (t) => ((t - T0) / (T1 - T0)) * TAU;
const MADE = { coach: bus, museum, walk: town, hotel, restaurant };
export const FIELD = { coach: "#0b57e3", museum: "#00705f", walk: "#a65600", hotel: "#5a2be0", restaurant: "#c92a18", missed: "#17060a" };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const M = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; },
  persp(fov, aspect, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); },
  look(e, t) {
    const norm = (v) => { const l = Math.hypot(...v); return v.map((k) => k / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = norm(e.map((v, i) => v - t[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  },
  place(x, y, z, turn, s) { const [a, b] = [Math.cos(turn) * s, Math.sin(turn) * s]; return new Float32Array([a, 0, -b, 0, 0, s, 0, 0, b, 0, a, 0, x, y, z, 1]); },
  apply(m, [x, y, z]) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; },
};

/** Spreads n points over a solid's surface, evenly by area, each with its normal and its brightness. */
function points(make, n, seed) {
  const mesh = new Mesh();
  make(mesh);
  const d = mesh.data, tri = d.length / STRIDE / 3, sum = new Float64Array(tri), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let total = 0;
  for (let i = 0; i < tri; i += 1) {
    const v = [0, 1, 2].map((k) => d.slice((i * 3 + k) * STRIDE, (i * 3 + k) * STRIDE + 3));
    for (const q of v) q.forEach((c, k) => { lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); });
    const [a, b] = [1, 2].map((k) => v[k].map((c, j) => c - v[0][j]));
    total += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) * (d[i * 3 * STRIDE + 11] === 2 ? 3 : 1);
    sum[i] = total;
  }
  const scale = 10 / Math.max((hi[0] - lo[0]) * 0.66, (hi[1] - lo[1]) * 0.92), out = new Float32Array(n * 7);
  let s = seed;
  const random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i += 1) {
    const want = random() * total;
    let [a, b] = [0, tri - 1];
    while (a < b) { const m = (a + b) >> 1; if (sum[m] < want) a = m + 1; else b = m; }
    let [u, w] = [random(), random()];
    if (u + w > 1) [u, w] = [1 - u, 1 - w];
    const at = (k, j) => d[(a * 3 + k) * STRIDE + j];
    for (let j = 0; j < 3; j += 1) {
      out[i * 7 + j] = (at(0, j) + (at(1, j) - at(0, j)) * u + (at(2, j) - at(0, j)) * w - (j === 1 ? lo[1] : (lo[j] + hi[j]) / 2)) * scale;
      out[i * 7 + 3 + j] = at(0, 3 + j);
    }
    out[i * 7 + 6] = at(0, 11) === 2 ? 2 : 0.35 * at(0, 6) + 0.5 * at(0, 7) + 0.15 * at(0, 8);
  }
  return out;
}

const DOTS = [`layout(location=0) in vec3 a;layout(location=1) in vec3 an;layout(location=2) in float al;layout(location=3) in vec3 b;layout(location=4) in vec3 bn;layout(location=5) in float bl;
uniform mat4 VP,Mo;uniform float k,T,px,broken,scan,dim;out float lum;
float r(float i){return fract(sin(i*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID),q=r(i),q2=r(i+.5),q3=r(i+.25);float m=clamp(k*1.7-q*.7,0.,1.);m=m*m*(3.-2.*m);vec3 p=mix(a,b,m),n=normalize(mix(an,bn,m)+1e-4);
float s=sin(m*3.14159);float t=q2*6.283+m*5.;p+=vec3(cos(t),q3*1.6-.2,sin(t))*s*(2.+4.5*q);
if(broken>0.){float c=fract(T*.13+q*.22);float f=smoothstep(.36,1.,c)*step(.45,q2)*broken;p.y=max(p.y-f*f*11.,.02*q3);p.xz+=(vec2(q,q3)-.5)*f*9.;p+=(vec3(q,q2,q3)-.5)*.14*step(.93,fract(T*1.7+q))*broken;}
vec3 N=normalize(mat3(Mo)*n);float L=max(dot(N,normalize(vec3(-.5,.75,.6))),0.);float e=mix(al,bl,m);
lum=e>1.5?1.35:(.16+.95*L)*(.55+.55*e);lum+=.9*smoothstep(.22,.0,abs(p.y-scan))*(1.-s);lum*=dim;
gl_Position=VP*Mo*vec4(p,1.);gl_PointSize=px*(e>1.5?1.35:1.)*(.75+.5*q2)/gl_Position.w*30.;}`,
`in float lum;uniform vec3 bg,ink;out vec4 o;void main(){vec2 c=gl_PointCoord-.5;if(dot(c,c)>.25)discard;o=vec4(mix(bg*.42,ink,clamp(lum,0.,1.)),1.);}`];
// The arcs of the dial are darker than the field, never lighter, so the cream words stay readable on them.
const DIAL = [`layout(location=0) in vec2 p;uniform mat4 VP;out vec2 q;void main(){q=p*24.;gl_Position=VP*vec4(q.x,-.03,q.y,1.);}`,
`in vec2 q;uniform vec3 bg,ink,shade;uniform float turn,R,hours;uniform vec4 arc[6];out vec4 o;const float P=6.2831853;
void main(){float r=length(q);float a=mod(atan(q.x,q.y)+turn+P*4.,P);float w=fwidth(r)*1.2;float v=0.,d=0.;
v+=smoothstep(w,0.,abs(r-R-1.6))*.9;v+=smoothstep(w,0.,abs(r-R+1.9))*.35;
float h=a/P*48.;float near=abs(h-floor(h+.5))/48.*P*r;float major=step(abs(mod(floor(h+.5),4.)),.1);v+=smoothstep(w*1.2,0.,near)*step(R+1.6,r)*step(r,R+2.1+major*.6)*.9;
for(int i=0;i<6;i++){if(arc[i].w<=0.)continue;float x=mod(a-arc[i].x+P,P);d=max(d,step(x,arc[i].y)*step(R-1.9,r)*step(r,R+1.6)*arc[i].z);}
vec3 c=mix(bg,shade,d);c=mix(c,ink,max(v*smoothstep(24.,20.,r),exp(-r*r*.012)*.12));o=vec4(c,1.);}`];

export class Hologram {
  /**
   * :param canvas: The canvas to draw on. It fills its box.
   * :param first: The first place to show.
   * :param options: dial: draw the dial. onField(colour): the field's colour changed.
   *   onPlace(stop, x, y): where a stop stands now. onLost, onBack: the browser took the picture away, or gave it back.
   */
  constructor(canvas, first, { dial = false, onField = () => {}, onPlace = () => {}, onLost = () => {}, onBack = () => {} } = {}) {
    Object.assign(this, { canvas, dial, onField, onPlace, from: first, to: first, k: 1, spin: 0.35, broken: 0, missed: false, turn: 0, want: 0, side: 0, sideWant: 0, stops: [], at: {}, count: BIG, scale: Math.min(devicePixelRatio || 1, 1.75), frames: 0, slow: 0, last: 0, raf: 0, burstAt: 0, vaos: new Map(), big: {}, small: {} });
    this.colour = rgb(FIELD[first]);
    try { this.ready = this.setUp(); } catch { this.ready = false; }
    if (!this.ready) return;
    let held = null;
    canvas.addEventListener("pointerdown", (e) => { held = e.clientX; });
    addEventListener("pointermove", (e) => { if (held === null) return; this.spin += (e.clientX - held) * 0.008; held = e.clientX; if (calm.matches || this.soft) this.wake(); });
    addEventListener("pointerup", () => { held = null; });
    this.holding = () => held !== null;
    addEventListener("resize", () => this.wake());
    calm.addEventListener("change", () => this.wake());
    document.addEventListener("visibilitychange", () => { this.last = 0; this.wake(); });
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.last = 0; this.wake(); }).observe(canvas);
    this.seen = true;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.ready = false; onLost(); });
    canvas.addEventListener("webglcontextrestored", () => {
      Object.assign(this, { big: {}, small: {}, vaos: new Map(), last: 0 });
      try { this.ready = this.setUp(); } catch { this.ready = false; }
      if (this.ready) { onBack(); this.wake(); }
    });
  }

  setUp() {
    const gl = (this.gl = (this.canvas.getContext("webgl2", { antialias: true, alpha: false, failIfMajorPerformanceCaveat: true }) ?? this.byProcessor({ antialias: true, alpha: false })));
    if (!gl) return false;
    const program = ([vs, fs]) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${source}`); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "The picture could not start.");
      const at = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const { name } = gl.getActiveUniform(p, i); at[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
      return { p, at };
    };
    this.dots = program(DOTS);
    this.disc = program(DIAL);
    this.plane = gl.createVertexArray();
    gl.bindVertexArray(this.plane);
    this.store(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return true;
  }

  store(data) { const { gl } = this, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  shape(name, size) { const list = size === BIG ? this.big : this.small; return (list[name] ??= this.store(points(MADE[name], size, 7 + Object.keys(MADE).indexOf(name) + (size === BIG ? 0 : 92)))); }
  pair(a, b, size) {
    const id = `${size}${a}${b}`, { gl } = this;
    if (!this.vaos.has(id)) {
      const buffers = [this.shape(a, size), this.shape(b, size)], v = gl.createVertexArray();
      gl.bindVertexArray(v);
      buffers.forEach((buffer, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); [3, 3, 1].forEach((n, j) => { gl.enableVertexAttribArray(i * 3 + j); gl.vertexAttribPointer(i * 3 + j, n, gl.FLOAT, false, 28, [0, 12, 24][j]); }); });
      this.vaos.set(id, v);
    }
    return this.vaos.get(id);
  }

  /** The stops on the dial: [{stop, start, end, state}]. */
  setStops(stops) {
    this.stops = stops;
    for (const s of stops) this.at[s.stop] ??= { a: angle(s.start), b: 0, s: 0.3 };
    this.wake();
  }

  /** Show one place big, in its own colour. A missed one falls apart on a dark field. */
  show(name, missed = false) {
    if (name !== this.to) { this.from = this.k > 0.5 ? this.to : this.from; this.to = name; this.k = calm.matches || this.paused || this.soft ? 1 : 0; }
    this.missed = missed;
    const s = this.stops.find((x) => x.stop === name);
    if (s) { const want = angle(s.start + (s.end - s.start) / 2); this.want = want + Math.round((this.turn - want) / TAU) * TAU; }
    const field = FIELD[missed ? "missed" : name];
    if (field !== this.field) { this.field = field; this.onField(field); }
    this.wake();
  }
  /** Stop or start all movement. Visitors who asked their system for less motion never see any. */
  pause(on) { this.paused = on; if (on) this.k = 1; this.last = 0; this.wake(); return on; }
  burst() { this.burstAt = performance.now(); this.wake(); }
  /** No graphics card: the processor would draw every point, sixty times a second. It then draws only when something changes. */
  byProcessor(options) { this.soft = true; this.k = 1; this.count = 24000; this.scale = Math.min(this.scale, 1); return this.canvas.getContext("webgl2", options); }
  shift(x) { this.sideWant = x; this.wake(); }
  /** While the visitor works with the assistant, the picture takes a few frames a second and leaves the computer to it. */
  yield(on) { this.quiet = on; this.last = 0; this.frames = this.slow = 0; }
  wake() { if (this.ready && !this.raf && !document.hidden && this.seen !== false) this.raf = requestAnimationFrame((now) => this.frame(now)); }

  use({ p, at }, values) {
    const { gl } = this;
    gl.useProgram(p);
    for (const [k, v] of Object.entries(values)) { const u = at[k]; if (!u) continue; if (typeof v === "number") gl.uniform1f(u, v); else if (v.length === 16) gl.uniformMatrix4fv(u, false, v); else if (v.length === 24) gl.uniform4fv(u, v); else gl.uniform3fv(u, v); }
  }

  frame(now) {
    this.raf = 0;
    if (!this.ready) return;
    const { gl, canvas } = this, still = calm.matches || Boolean(this.paused) || Boolean(this.soft), gap = now - (this.last || now), dt = Math.min(this.quiet ? 0.2 : 0.05, gap / 1000), T = still ? 0 : now / 1000;
    const ease = (v, w, s) => (still ? w : v + (w - v) * Math.min(1, dt * s));
    if (this.last && !still && !this.quiet) {
      // On a slow computer: fewer pixels and fewer points, and if that is not enough, fewer frames.
      this.frames += 1; this.slow += gap;
      if (this.frames >= 30 || this.slow > 500) {
        const mean = this.slow / this.frames;
        this.fps = Math.round(1000 / mean);
        // One slow moment, such as the page still loading, is not a slow computer: three in a row are.
        // A very slow one counts as two.
        this.streak = mean > 26 ? (this.streak ?? 0) + (mean > 80 ? 2 : 1) : 0;
        if (!this.rest && this.streak >= 3) {
          const much = Math.min(1, Math.max(0.12, 20 / mean));
          this.scale = Math.max(0.6, this.scale * Math.sqrt(much));
          this.count = Math.max(8000, Math.round(this.count * much));
          this.weak = (this.weak ?? 0) + 1;
          if (this.weak > 2 && mean > 45) this.rest = 220;
        }
        this.frames = this.slow = 0;
      }
    }
    this.last = now;
    const box = canvas.getBoundingClientRect(), w = Math.max(2, Math.round(box.width * this.scale)), h = Math.max(2, Math.round(box.height * this.scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    this.k = Math.min(1, this.k + dt / 1.5);
    const goal = rgb(FIELD[this.missed ? "missed" : this.to]);
    this.colour = this.colour.map((v, i) => ease(v, goal[i], 3));
    this.broken = ease(this.broken, this.missed && !still ? 1 : 0, 3);
    this.turn = ease(this.turn, this.want, 2.6);
    this.side = ease(this.side, this.sideWant, 3.5);
    if (!still && !this.holding()) this.spin += dt * 0.16;
    const aspect = w / h, tall = aspect < 0.85, far = this.dial ? (tall ? 44 : 33) : tall ? 40 : Math.max(23, 27 - Math.max(0, aspect - 1.6) * 3);
    const eye = [this.side, this.dial ? (tall ? 19 : 13.5) : 9, far], VP = M.mul(M.persp(tall ? 0.86 : 0.62, aspect, 1, 200), M.look(eye, [this.side, this.dial ? (tall ? 1.5 : 2.6) : tall ? 3 : 3.4, 0]));
    const ink = this.missed ? [1, 0.36, 0.3] : [1, 0.957, 0.863], bg = this.colour;
    gl.viewport(0, 0, w, h); gl.clearColor(...bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const burst = this.burstAt && !still ? (now - this.burstAt) / 1700 : 0;
    if (burst >= 1) this.burstAt = 0;
    if (this.dial) {
      const arcs = new Array(24).fill(0);
      this.stops.forEach((s, i) => { const p = this.at[s.stop]; p.a = ease(p.a, angle(s.start), 2.4); p.b = ease(p.b, angle(T0 + Math.max(14, s.end - s.start)), 2.4); arcs.splice(i * 4, 4, p.a, p.b, s.stop === this.to ? 0.62 : s.state === "open" && !still ? 0.32 + 0.14 * Math.sin(T * 5) : 0.24, 1); });
      gl.disable(gl.DEPTH_TEST);
      this.use(this.disc, { VP, bg, ink, shade: this.missed ? [0.62, 0.13, 0.1] : [0.02, 0.01, 0.05], turn: this.turn, R, arc: arcs });
      gl.bindVertexArray(this.plane); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.enable(gl.DEPTH_TEST);
    const px = this.scale * (box.height / 810) * (tall ? 1.35 : 1) * Math.sqrt(BIG / this.count), scan = still ? -9 : ((T * 3.4) % 17) - 2;
    this.use(this.dots, { VP, Mo: M.place(0, burst ? Math.sin(burst * Math.PI) * 1.4 : 0, 0, this.spin, 1), k: this.k, T, px: 2.7 * px, broken: this.broken, scan: burst ? burst * 14 : scan, dim: 1, bg, ink });
    gl.bindVertexArray(this.pair(this.from, this.to, BIG)); gl.drawArrays(gl.POINTS, 0, this.count);
    for (const s of this.stops) {
      const p = this.at[s.stop], a = p.a + p.b / 2 - this.turn, x = Math.sin(a) * R, z = Math.cos(a) * R;
      p.s = ease(p.s, s.stop === this.to ? 0 : 0.3, 4);
      if (p.s > 0.02) {
        this.use(this.dots, { Mo: M.place(x, burst ? 0.6 * Math.abs(Math.sin(burst * 9 + s.start)) : 0, z, a, p.s), k: 1, px: 1.7 * this.scale * (box.height / 810) * (tall ? 1.35 : 1), broken: s.state === "missed" && !still ? 0.35 : 0, scan: burst ? burst * 22 - 3 : -9, dim: s.state === "missed" ? 0.75 : 1 });
        gl.bindVertexArray(this.pair(s.stop, s.stop, SMALL)); gl.drawArrays(gl.POINTS, 0, SMALL);
      }
      const [u, v] = M.apply(VP, [x, 3.6, z]);
      this.onPlace(s.stop, ((u + 1) / 2) * box.width, ((1 - v) / 2) * box.height);
    }
    if (still) return;
    const rest = Math.max(this.rest ?? 0, this.quiet ? 150 : 0);
    if (rest) setTimeout(() => this.wake(), rest); else this.wake();
  }
}
