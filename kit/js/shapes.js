// Every place in the town, built from a few solids in code. No image and no model file is loaded.
// One vertex is: position 3, normal 3, colour 3, uv 2, material 1, place id 1.
// Materials: 0 plain, 1 a wall with windows that light up at night, 2 a light, 3 glass.
export const STRIDE = 13;
const mul = (a, b) => { const o = new Array(12); for (let r = 0; r < 3; r += 1) for (let c = 0; c < 4; c += 1) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return o; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export class Mesh {
  constructor() { this.data = []; this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.id = 0; }
  /** Draw fn's solids moved to x,y,z, turned by ry, then rx, then rz, and scaled. */
  at(x, y, z, fn, { ry = 0, rx = 0, rz = 0, s = 1, sx = s, sy = s, sz = s } = {}) {
    const keep = this.m;
    const [a, b, c, d, e, f] = [Math.cos(ry), Math.sin(ry), Math.cos(rx), Math.sin(rx), Math.cos(rz), Math.sin(rz)];
    this.m = mul(mul(mul(mul(keep, [a, 0, b, x, 0, 1, 0, y, -b, 0, a, z]), [1, 0, 0, 0, 0, c, -d, 0, 0, d, c, 0]), [e, -f, 0, 0, f, e, 0, 0, 0, 0, 1, 0]), [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0]);
    fn(this);
    this.m = keep;
    return this;
  }
  p([x, y, z]) { const m = this.m; return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]]; }
  /** A flat polygon, corners counter-clockwise seen from outside. */
  face(points, color, mat = 0, uvs = null, normals = null) {
    const w = points.map((q) => this.p(q));
    const [u, v] = [[0, 1, 2].map((i) => w[1][i] - w[0][i]), [0, 1, 2].map((i) => w[2][i] - w[0][i])];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((k) => k / l);
    const c = typeof color === "string" ? rgb(color) : color;
    const turned = normals?.map((q) => { const o = this.p([0, 0, 0]); const e = this.p(q).map((k, i) => k - o[i]); const h = Math.hypot(...e) || 1; return e.map((k) => k / h); });
    for (let i = 1; i < w.length - 1; i += 1) for (const j of [0, i, i + 1]) this.data.push(...w[j], ...(turned ? turned[j] : n), ...c, ...(uvs ? uvs[j] : [0, 0]), mat, this.id);
  }
  /** A box standing on y, centred on x and z. */
  box(x, y, z, w, h, d, color, mat = 0, top = null) {
    const [a, b, c, e, f, g] = [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2];
    const side = (l) => [[0, 0], [l, 0], [l, h], [0, h]];
    this.face([[a, c, g], [b, c, g], [b, e, g], [a, e, g]], color, mat, side(w));
    this.face([[b, c, f], [a, c, f], [a, e, f], [b, e, f]], color, mat, side(w));
    this.face([[b, c, g], [b, c, f], [b, e, f], [b, e, g]], color, mat, side(d));
    this.face([[a, c, f], [a, c, g], [a, e, g], [a, e, f]], color, mat, side(d));
    this.face([[a, e, g], [b, e, g], [b, e, f], [a, e, f]], top ?? color, mat === 2 ? 2 : 0);
    return this;
  }
  /** A gable roof: the ridge runs along z. */
  gable(x, y, z, w, h, d, color, end = color) {
    const [a, b, f, g, t] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h];
    this.face([[a, y, g], [b, y, g], [x, t, g]], end);
    this.face([[b, y, f], [a, y, f], [x, t, f]], end);
    this.face([[b, y, g], [b, y, f], [x, t, f], [x, t, g]], color);
    this.face([[a, y, f], [a, y, g], [x, t, g], [x, t, f]], color);
    return this;
  }
  /** A round tower, cone or drum. colors may alternate around it. */
  cyl(x, y, z, r1, r2, h, n, color, mat = 0, cap = null) {
    const list = Array.isArray(color) ? color : [color];
    const at = (i, r, k) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, k, z - Math.sin(a) * r]; };
    const nor = (i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a), (r1 - r2) / h, -Math.sin(a)]; };
    const round = (2 * Math.PI * Math.max(r1, r2)) / n;
    for (let i = 0; i < n; i += 1) {
      const c = list[i % list.length];
      const smooth = list.length === 1 && n > 7;
      this.face([at(i, r1, y), at(i + 1, r1, y), at(i + 1, r2, y + h), at(i, r2, y + h)], c, mat, [[i * round, 0], [(i + 1) * round, 0], [(i + 1) * round, h], [i * round, h]], smooth ? [nor(i), nor(i + 1), nor(i + 1), nor(i)] : null);
      if (r2 > 0.01) this.face([[x, y + h, z], at(i, r2, y + h), at(i + 1, r2, y + h)], cap ?? c, mat === 2 ? 2 : 0);
    }
    return this;
  }
  dome(x, y, z, r, color, mat = 0, up = 1, n = 14) {
    const q = (i, j) => { const [a, b] = [(i / n) * Math.PI * 2, (j / 5) * Math.PI / 2]; return [Math.cos(a) * Math.cos(b), Math.sin(b) * up, -Math.sin(a) * Math.cos(b)]; };
    for (let i = 0; i < n; i += 1) for (let j = 0; j < 5; j += 1) {
      const k = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)];
      const v = k.map((c) => [x + c[0] * r, y + c[1] * r, z + c[2] * r]);
      this.face(up > 0 ? v : v.reverse(), color, mat, null, up > 0 ? k : k.reverse());
    }
    return this;
  }
  get array() { return new Float32Array(this.data); }
}

/** A temple front on steps: six columns, a pediment, a glass dome behind, banners and an anchor. */
export function museum(m) {
  const [stone, light, warm] = ["#efe6d2", "#fbf5e6", "#ffcf7a"];
  for (let i = 0; i < 4; i += 1) m.box(0, i * 0.32, 0.6 - i * 0.24, 15 - i * 0.7, 0.32, 10.6 - i * 0.6, i % 2 ? stone : light);
  m.box(0, 1.28, -0.9, 11.2, 5, 6.4, stone);
  m.box(0, 1.28, 2.32, 2.2, 3.7, 0.12, warm, 2);
  for (const x of [-3.6, 3.6]) m.box(x, 2.1, 2.32, 1.5, 2.4, 0.1, warm, 2);
  for (let i = 0; i < 6; i += 1) {
    const x = -5.1 + i * 2.04;
    m.box(x, 1.28, 3.9, 1.05, 0.25, 1.05, light);
    m.cyl(x, 1.53, 3.9, 0.42, 0.34, 4.4, 14, light);
    m.box(x, 5.93, 3.9, 1.05, 0.35, 1.05, light);
  }
  m.box(0, 6.28, 0.9, 12.2, 0.9, 8.4, light);
  m.gable(0, 7.18, 0.9, 12.8, 2.5, 8.8, "#4fa39a", stone);
  m.cyl(0, 7.9, 5.36, 0.02, 0.02, 0.01, 6, light);
  m.at(0, 8.0, 5.34, (k) => { k.box(0, -0.45, 0, 0.16, 1, 0.1, warm, 2); k.box(0, 0.3, 0, 0.7, 0.14, 0.1, warm, 2); k.at(0, -0.4, 0, (q) => { q.box(0.32, 0, 0, 0.6, 0.15, 0.1, warm, 2); }, { rz: 0.6 }); k.at(0, -0.4, 0, (q) => { q.box(-0.32, 0, 0, 0.6, 0.15, 0.1, warm, 2); }, { rz: -0.6 }); });
  for (const s of [-1, 1]) {
    m.box(s * 8.1, 0, -1.6, 4.6, 4.1, 5.4, stone, 1, "#4fa39a");
    m.box(s * 8.1, 4.1, -1.6, 5, 0.4, 5.8, light);
    m.box(s * 7.0, 1.5, 1.22, 0.9, 2.9, 0.08, s < 0 ? "#e2553d" : "#1f7f86");
  }
}

/** A tall slab with lit rooms, a lower wing, a canopy and a big H on the roof. */
export function hotel(m) {
  const [wall, side, trim, neon] = ["#6f62c4", "#8f84dc", "#efeafe", "#ff9de0"];
  m.box(0, 0, 0, 8.4, 1.6, 7, trim, 1, "#cfc8f2");
  m.box(-0.6, 1.6, -0.6, 5.6, 15.5, 4.6, wall, 1, "#3c3377");
  m.box(3, 1.6, 0.2, 2.6, 10.5, 4, side, 1, "#3c3377");
  for (let i = 0; i < 5; i += 1) m.box(-0.6, 4 + i * 2.9, 1.75, 5.9, 0.14, 0.5, trim);
  m.box(0, 1.5, 4.4, 4.2, 0.22, 2.4, neon, 2);
  for (const x of [-1.8, 1.8]) m.cyl(x, 0, 5.4, 0.1, 0.1, 1.5, 6, trim);
  m.at(-0.6, 17.1, 0.4, (k) => { for (const x of [-1.1, 1.1]) k.box(x, 0.3, 0, 0.55, 3.4, 0.5, neon, 2); k.box(0, 1.75, 0, 2, 0.5, 0.5, neon, 2); });
  m.box(5.4, 0, 3, 2.6, 0.18, 4.2, trim);
  m.box(5.4, 0.18, 3, 2, 0.05, 3.6, "#59d9ff", 2);
}

/** A round kitchen on a pier under a striped roof, with a fork and a knife that light up. */
export function restaurant(m) {
  const [red, cream, wood, neon] = ["#ef5b3a", "#fff1d8", "#9a6a43", "#ffb347"];
  m.box(0, -0.35, 0, 15, 0.45, 12, wood);
  for (const x of [-6.6, -2.2, 2.2, 6.6]) for (const z of [-5, 0, 5]) m.cyl(x, -2.6, z, 0.25, 0.25, 2.3, 6, "#6e4a2d");
  m.cyl(0, 0.1, -1.2, 4, 4, 2.9, 24, "#ffd9a0", 1);
  m.cyl(0, 3, -1.2, 5.3, 0.5, 2.7, 16, [red, cream]);
  m.cyl(0, 5.7, -1.2, 0.5, 0.5, 0.7, 8, red);
  for (const [x, z] of [[-5.4, 3.6], [-1.8, 4.6], [1.9, 4.6], [5.6, 3.4]]) {
    m.cyl(x, 0.1, z, 0.06, 0.06, 1.9, 5, cream);
    m.cyl(x, 1.75, z, 1.25, 0.05, 0.6, 8, [red, cream]);
    m.cyl(x, 0.75, z, 0.65, 0.65, 0.08, 10, cream);
    m.cyl(x, 0.85, z, 0.09, 0.09, 0.2, 6, neon, 2);
  }
  m.at(-6.3, 0.1, -3.2, (k) => { k.box(0, 0, 0, 0.42, 5.2, 0.3, neon, 2); k.box(0, 5, 0, 1.7, 0.4, 0.3, neon, 2); for (const x of [-0.65, 0, 0.65]) k.box(x, 5.4, 0, 0.32, 2.2, 0.3, neon, 2); });
  m.at(6.3, 0.1, -3.2, (k) => { k.box(0, 0, 0, 0.42, 3.2, 0.3, neon, 2); k.box(0.2, 3.2, 0, 0.85, 3.6, 0.3, neon, 2); k.gable(0.2, 6.8, 0, 0.85, 0.8, 0.3, neon); });
}

export function house(m, w, h, d, wall, roof) { m.box(0, 0, 0, w, h, d, wall, 1); m.gable(0, h, 0, w * 1.12, w * 0.55, d * 1.08, roof, wall); }

/** A clock tower and a ring of gabled houses around a square, with lamps on strings. */
export function town(m) {
  const walls = ["#f6d58e", "#f2a07b", "#f7ecd4", "#e8b7a0", "#cfe3d2"];
  const [stone, warm] = ["#f3e3c0", "#ffd98a"];
  m.cyl(0, 0, 0.5, 6.2, 6.2, 0.12, 28, "#d9c6a0");
  m.box(0, 0, -2.4, 2.7, 9.2, 2.7, stone);
  m.box(0, 9.2, -2.4, 3.1, 0.4, 3.1, "#fff6e0");
  m.box(0, 9.6, -2.4, 2.3, 1.7, 2.3, stone);
  m.cyl(0, 11.3, -2.4, 2, 0, 3.4, 4, "#d8573f");
  m.box(0, 1.2, -1.02, 0.9, 1.7, 0.06, warm, 2);
  m.at(0, 7.4, -1.03, (k) => { k.at(0, 0, 0, (q) => q.cyl(0, 0, 0, 0.95, 0.95, 0.1, 18, "#fffbe8", 2), { rx: Math.PI / 2 }); k.box(0, 0, 0.12, 0.1, 0.75, 0.05, "#402a1c"); k.at(0, 0, 0.12, (q) => q.box(0, 0, 0, 0.1, 0.5, 0.05, "#402a1c"), { rz: -1.9 }); });
  [-2.55, -2.05, -1.5, -0.95, -0.5, 0.0, 3.2, 3.7].forEach((a, i) => {
    const [x, z] = [Math.cos(a) * 6.4, Math.sin(a) * 5.4 + 0.5];
    if (Math.abs(x) < 2.6 && z < 0) return;
    m.at(x, 0, z, (k) => house(k, 2.3, 2.6 + (i % 3) * 0.7, 2.7, walls[i % 5], i % 2 ? "#c94f3b" : "#a9443a"), { ry: -a - Math.PI / 2 + Math.PI });
  });
  for (let i = 0; i < 9; i += 1) { const t = i / 8; m.box(-4.6 + t * 9.2, 3.6 - Math.sin(t * Math.PI) * 0.9, 3.2, 0.16, 0.16, 0.16, warm, 2); }
}

export function bus(m) {
  m.box(0, 0.35, 0, 3.3, 1.15, 1.25, "#ff5a36");
  m.box(-0.05, 0.85, 0, 3.1, 0.5, 1.3, "#fff0c2", 2);
  m.box(0, 1.5, 0, 3.2, 0.14, 1.2, "#ffffff");
  for (const x of [-1, 1]) for (const z of [-0.6, 0.6]) m.at(x, 0.35, z, (k) => k.cyl(0, -0.1, 0, 0.35, 0.35, 0.2, 10, "#1b1e2b"), { rx: Math.PI / 2 });
  for (const z of [-0.4, 0.4]) m.box(1.66, 0.6, z, 0.06, 0.24, 0.26, "#fffbe0", 2);
}
/** Icons drawn for these sites, 24 by 24, one path each. */
export const ICONS = {
  airport: "M22 15.5v-2l-8-5V3.2a1.7 1.7 0 0 0-3.4 0v5.3l-8 5v2l8-2.4v5l-2.3 1.7V21l4-1.1 4 1.1v-1.2L14 18.100v-5z",
  coach: "M4 4h16a2 2 0 0 1 2 2v11h-2.100a2.500 2.500 0 0 1-4.900 0H9a2.500 2.500 0 0 1-4.900 0H2V6a2 2 0 0 1 2-2zm0 3v4h5V7zm7 0v4h5V7zm7 0v4h2.500V7z",
  museum: "M12 2 2 7.500V9h20V7.500zM4 10.500h2.600V18H4zm4.700 0h2.600V18H8.700zm4.700 0H16V18h-2.600zm4.600 0h2V18h-2zM2 19.300h20V22H2z",
  walk: "M10 2h4l1.500 4H17v16h-3.500v-4a1.500 1.500 0 0 0-3 0v4H7V6h1.500zm2 6.200a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600zM1.500 13 4 10.500 6 12.500V22H1.500zM18 12.500l2-2 2.500 2.500v9H18z",
  hotel: "M2 5h2.500v8H11V8h7a4 4 0 0 1 4 4v7h-2.500v-3h-15v3H2zm5.200 2.500a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600z",
  restaurant: "M6 2h1.500v6H9V2h1.500v7.500A3 3 0 0 1 8.500 12v10h-2.500V12A3 3 0 0 1 3.500 9.500V2H5v6h1zM19.500 2v20H17v-8h-2.500V8c0-3.500 2-6 5-6z",
};
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ICONS[name]}"/></svg>`;
