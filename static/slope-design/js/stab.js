/* Stability of the reinforced slope. Runs in the page's worker and in Node tests.
   Circles: F = (M_RS + M_RR) / M_D, IS 18591:2024 cl. 43.5.2, with the soil part from the slice equation of IS 7894:1975 App. C:
            sum[c b / cos a + (N - U) tan phi] / sum[W sin a].
   Layer force T: lesser of long-term strength and pull-out (cl. 43.5.2.4, eq. 4-39).
   Earthquake: Ah W at each slice centroid acts on the driving moment only, Av W up or down (cl. 43.9.2).
   Sliding: block on a layer plus a wedge behind it (cl. 43.4.2, 43.5.3). */
(function (root) {
const rad = Math.PI / 180;
/* o: H beta i toe bH bW L Sv Tal wrap, g gs c phi per zone {bf rt fn}, ywR ywF ru, q(static) qe(seismic) load, kh kv, gwt zc */
function model(o) {
  const tb = Math.tan(o.beta * rad), bh = o.bH || o.H, nb = o.bH ? Math.max(0, Math.ceil(o.H / o.bH - 1e-9) - 1) : 0, bw = nb ? o.bW : 0, xc = o.H / tb + nb * bw, ti = Math.tan((o.i || 0) * rad), ts = o.toe ? 1 / o.toe : 0;
  const face = y => y / tb + Math.min(nb, Math.floor(y / bh + 1e-9)) * bw;
  const gr = x => { if (x <= 0) return x * ts; if (x >= xc) return o.H + Math.min(o.H, (x - xc) * ti); const p = bh / tb + bw, k = Math.floor(x / p); return Math.min(o.H, k * bh + Math.min(bh, (x - k * p) * tb)); };
  const lay = []; if (o.Sv > 0) for (let y = o.Sv / 2; y < o.H - 1e-9; y += o.Sv) lay.push([y, face(y)]);
  const back = x => x <= o.L ? 0 : x >= xc + o.L ? Infinity : gr(x - o.L); // fill lies above this level
  return { ...o, xc, face, gr, back, lay, gw: o.gwt || 9.81, t: { bf: Math.tan(o.phi.bf * rad), rt: Math.tan(o.phi.rt * rad), fn: Math.tan(o.phi.fn * rad) } };
}
const seg = (m, z, a, b) => { if (b <= a) return 0; const w = z === "bf" ? m.ywF : m.ywR, s = w == null ? 0 : Math.max(0, Math.min(b, w) - a); return m.g[z] * (b - a - s) + m.gs[z] * s; };
function weight(m, x, y) { // per metre width between y and the ground
  const t = m.gr(x); if (t <= y) return 0; let w = 0;
  if (y < 0) w += seg(m, "fn", y, Math.min(0, t)); const a = Math.max(0, y); if (t <= a) return w;
  const k = Math.min(t, Math.max(a, m.back(x))); return w + seg(m, "rt", a, k) + seg(m, "bf", k, t);
}
const zoneAt = (m, x, y) => y < 0 ? "fn" : y >= m.back(x) ? "bf" : "rt";
const pullout = (m, Le, sv, eq) => Le <= 0 ? 0 : Le * .7 * m.t.bf * .8 * sv * 2 * (eq ? 1.2 : .9); // eq. 4-39: F* = 0.7 tan phi, alpha 0.8, C = 2, Rc = 1
const load = (m, cs, x) => x > m.xc ? cs.q + (m.P && x >= m.P.a && x <= m.P.b ? m.P.p : 0) : 0;

function circle(m, X, Y, R, cs, n, keep) {
  const M = 64, x0 = X - R, w = 2 * R / M; let a = -1, b = -1;
  const d = x => m.gr(x) - Y + Math.sqrt(Math.max(R * R - (x - X) ** 2, 0));
  for (let k = 1; k < M; k++) if (d(x0 + k * w) > 1e-9) { if (a < 0) a = k; else if (b >= 0 && b !== k - 1) return null; b = k; }
  if (a < 1 || d(x0) > 1e-9 || d(x0 + 2 * R) > 1e-9 || b - a < 2) return null; // ends must lie on the lower half; steep exits count
  const ref = (p, q) => { for (let k = 0; k < 24; k++) { const h = (p + q) / 2; d(h) > 1e-9 ? q = h : p = h; } return (p + q) / 2; };
  const xa = ref(x0 + (a - 1) * w, x0 + a * w), xb = ref(x0 + (b + 1) * w, x0 + b * w); if (xa >= m.xc) return null;
  const eq = cs.kh > 0, bw = (xb - xa) / n; let D = 0, S = 0, hm = 0, outF = 0; const rows = keep ? [] : null;
  for (let k = 0; k < n; k++) {
    const x = xa + (k + .5) * bw, y = Y - Math.sqrt(R * R - (x - X) ** 2), t = m.gr(x), h = t - y; if (h > hm) hm = h;
    const s = (x - X) / R, ca = Math.sqrt(1 - s * s), z = zoneAt(m, x, y), W = weight(m, x, y) * bw, q = load(m, cs, x) * bw, V = (W + q) * (1 - cs.kv);
    if (z !== "bf") outF++;
    const cr = m.zc && z === "rt" && x > m.xc && h < m.zc, c = cr ? 0 : m.c[z], tp = cr ? 0 : m.t[z];
    const yw = z === "bf" ? m.ywF : m.ywR, u = m.ru ? m.ru * W / bw : yw == null ? 0 : m.gw * Math.max(0, Math.min(yw, t) - y);
    const N = V * ca, r = c * bw / ca + Math.max(0, N - u * bw / ca) * tp, dr = V * s + cs.kh * (W * (Y - y - h / 2) + q * (Y - t)) / R;
    D += dr; S += r; if (keep) rows.push([x, bw, h, Math.asin(s) / rad, W + q, N, u * bw / ca, r, dr, z]);
  }
  if (hm < .06 * m.H || D <= 0) return null;
  let Rr = 0, Ts = 0;
  for (const [y, xf] of m.lay) {
    if (y >= Y || Y - y >= R) continue; const xs = X + Math.sqrt(R * R - (y - Y) ** 2); if (xs <= xf || m.gr(xs) <= y) continue;
    const Le = xf + m.L - xs; if (Le <= 0) continue;
    let T = Math.min(m.Tal, pullout(m, Le, weight(m, Math.min(xs + Le / 2, xf + m.L), y) * (1 - Math.max(cs.kv, 0)), eq));
    if (!m.wrap) T = Math.min(T, pullout(m, xs - xf, weight(m, (xs + xf) / 2, y) * (1 - Math.max(cs.kv, 0)), eq));
    Ts += T; Rr += T * (Y - y) / R;
  }
  return { F: (S + Rr) / D, X, Y, R, xa, xb, Ts, S: S * R, Rr: Rr * R, D: D * R, kind: outF <= n * .06 ? "internal" : Ts > 0 ? "compound" : "global", rows };
}
function search(m, cases, fine) {
  const H = m.H, B = { internal: [], compound: [], global: [] }, N = fine ? 40 : 26, dx = H / (fine ? 9 : 7), dy = H / (fine ? 7 : 5), dr = H / (fine ? 9 : 7);
  for (const cs of cases) {
    const loc = { internal: [], compound: [], global: [] };
    for (let X = -1.2 * H; X <= 1.8 * H; X += dx) for (let j = -1, Y; (Y = j < 0 ? 1.001 * H : .6 * H + j * dy) <= 4 * H; j++) { // first row: centre level with the crest
      const t = Math.hypot(X, Y); for (let R = .4 * H; R <= 4.8 * H; R += dr) try1(R); try1(t + 1e-6);
      function try1(R) { const r = circle(m, X, Y, R, cs, 20); if (!r) return; const l = loc[r.kind]; if (l.length < 4 || r.F < l[l.length - 1].F) { l.push(r); l.sort((p, q) => p.F - q.F); if (l.length > 4) l.pop(); } }
    }
    for (const k in loc) for (const s of loc[k].slice(0, fine ? 4 : 2)) {
      let p = circle(m, s.X, s.Y, s.R, cs, N) || s, st = H / 9;
      while (st > H / (fine ? 700 : 150)) { let up = false; for (const v of DIR) { const r = circle(m, p.X + st * v[0], p.Y + st * v[1], p.R + st * v[2], cs, N); if (r && r.kind === k && r.R < 6 * H && r.F < p.F - 1e-6) { p = r; up = true; } } if (!up) st /= 2; }
      B[k].push({ ...p, cs });
    }
  }
  const out = {}; for (const k in B) out[k] = B[k].sort((p, q) => p.F - q.F)[0] || null; return out;
}
const DIR = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 1], [1, 0, 1], [1, 0, -1], [1, 1, 1], [1, 1, 0], [1, -1, 0]].flatMap(v => [v, v.map(x => -x)]);

function slideAt(m, cs, y0) {
  const xf = m.face(y0), xb = xf + m.L, mu0 = Math.min(m.t.bf * 2 / 3, y0 < .01 ? m.t.fn : 9), n = 60, hw = m.ywR == null ? 0 : Math.max(0, Math.min(m.ywR, m.H) - y0), uf = m.ywF == null ? 0 : Math.max(0, m.ywF - y0) * m.gw;
  let W1 = 0; for (let i = 0; i < n; i++) { const x = xf + m.L * (i + .5) / n; W1 += (weight(m, x, y0) + load(m, cs, x)) * m.L / n; }
  const W = []; for (let t = 25; t <= 80; t += 1) { const T = Math.tan(t * rad); let xe = xb, st = m.H / 40; while (m.gr(xe) > y0 + (xe - xb) * T && xe < xb + 8 * m.H) xe += st; let w = 0; for (let i = 0; i < 40; i++) { const x = xb + (xe - xb) * (i + .5) / 40; w += (Math.max(0, m.gr(x) - y0 - (x - xb) * T) * m.g.rt + load(m, cs, x)) * (xe - xb) / 40; } W.push([t * rad, w, (xe - xb) / Math.cos(t * rad)]); }
  const net = F => { const f = Math.atan(m.t.rt / F), c = m.c.rt / F; let P = 0;
    for (const [t, w, l] of W) { const U = m.ru ? m.ru * w * Math.cos(t) : .5 * m.gw * hw * hw / Math.sin(t); // force along wedge base, horizontal reaction on the block
      const V = w * (1 - cs.kv), A = V - U * Math.cos(t) - c * l * Math.sin(t), p = A * Math.tan(t - f) + U * Math.sin(t) + cs.kh * w - c * l * Math.cos(t); if (p > P) P = p; }
    const u = m.ru ? m.ru * W1 : uf * m.L; return P + cs.kh * W1 - Math.max(0, W1 * (1 - cs.kv) - u) * mu0 / F; };
  let a = .05, b = 20; if (net(b) < 0) return 20; for (let k = 0; k < 40; k++) { const f = (a + b) / 2; net(f) > 0 ? b = f : a = f; } return (a + b) / 2;
}
function sliding(m, cases) { let best = { F: 99 }; for (const cs of cases) for (const j of [0, .25, .5]) { const k = Math.floor(m.H * j / m.Sv + 1e-9), y = j ? m.Sv * (k + .5) : 0, F = slideAt(m, cs, y); if (F < best.F) best = { F, y, cs }; } return best; }

const casesOf = o => ({ static: [{ kh: 0, kv: 0, q: o.q }], seismic: !o.kh ? [] : o.kv ? [{ kh: o.kh, kv: o.kv, q: o.qe }, { kh: o.kh, kv: -o.kv, q: o.qe }] : [{ kh: o.kh, kv: 0, q: o.qe }] });
function analyse(o, fine = true) {
  const m = model(o), C = casesOf(o), out = {};
  for (const k in C) { if (!C[k].length) continue; out[k] = { ...search(m, C[k], fine), sliding: sliding(m, C[k]) }; }
  if (fine) for (const k in out) for (const w of ["internal", "compound", "global"]) { const r = out[k][w]; if (r) out[k][w] = { ...circle(m, r.X, r.Y, r.R, r.cs, 40, true), cs: r.cs }; }
  return out;
}
/* Smallest margin against the needed values; need = {static:{..}, seismic:{..}} */
function margin(res, need) { let g = 9, at = ""; for (const k in res) for (const w in res[k]) { const r = res[k][w], q = need[k][w]; if (r && q && r.F / q < g) { g = r.F / q; at = k + " " + w; } } return { g, at }; }
/* Shortest length that passes for each grade, then the first grade that works */
function size(o, need, grades, RF, say) {
  let best = null, after = 0; const st = o.H > 15 ? 1 : .5, L0 = Math.ceil(Math.max(.7 * o.H, 3) / st) * st, tried = [];
  for (const T of grades) {
    if (best && ++after > 2) break; let last = "";
    for (let L = L0; L <= 2 * o.H + 1e-9; L += st) {
      const q = { ...o, L, Tal: T / RF }, m = model(q), C = casesOf(q);
      if (Object.keys(C).some(k => C[k].length && sliding(m, C[k]).F < need[k].sliding)) { last = "sliding"; continue; }
      if (say) say(`Trying ${T} kN/m, ${L} m`);
      const c = analyse(q, false), g = margin(c, need); last = g.at; tried.push([T, L, g.g]);
      if (g.g >= 1) { const f = analyse(q, true); if (margin(f, need).g >= 1) { if (!best || T * L < best.T * best.L) best = { T, L, res: f, tried }; last = "ok"; break; } }
      if (/internal/.test(g.at) && L > L0 + 2 * st && tried.length > 2 && tried[tried.length - 2][0] === T && g.g - tried[tried.length - 2][2] < .003) break; // longer layers no longer help
      if (/global/.test(g.at) && g.g < .8 && L > 1.6 * o.H) break;
    }
    if (best) continue; if (last === "sliding" || /global/.test(last)) return { fail: last, tried };
  }
  return best || { fail: "strength", tried };
}
/* How the lowest factors move with length, strength, earthquake and water. Other inputs stay fixed. */
function study(o, say) {
  const low = (q, k) => { const r = analyse(q)[k]; return r ? Math.min(...Object.values(r).filter(Boolean).map(x => x.F)) : null; }, H = o.H, out = {}, seq = (a, b, n) => Array.from({ length: n }, (_, i) => +(a + (b - a) * i / (n - 1)).toFixed(4));
  const run = (id, xs, f, both = true) => { if (say) say("Drawing the " + id + " chart"); out[id] = xs.map(x => { const q = f(x), A = analyse(q), m = k => A[k] ? Math.min(...Object.values(A[k]).filter(Boolean).map(z => z.F)) : null; return [x, both ? m("static") : null, m("seismic")]; }); };
  run("length", seq(.5 * H, Math.max(1.8 * H, 1.1 * o.L), 9), x => ({ ...o, L: x })); run("strength", seq(.3 * o.Tal, 2 * o.Tal, 8), x => ({ ...o, Tal: x }));
  run("earthquake", seq(.02, Math.max(.3, 1.3 * (o.kh || 0)), 8), x => ({ ...o, kh: x, kv: o.kh ? (o.kv || 0) / o.kh * x : 0 }), false);
  if (!o.ru) run("water", seq(-.5 * H, .5 * H, 9), x => ({ ...o, ywR: x, ywF: x }));
  const e = out.earthquake, i = e.findIndex(p => p[2] < 1); out.ky = i < 0 ? null : i === 0 ? 0 : +(e[i - 1][0] + (e[i - 1][2] - 1) / (e[i - 1][2] - e[i][2]) * (e[i][0] - e[i - 1][0])).toFixed(3); out.kyMax = e[e.length - 1][0];
  return out;
}
const api = { study, model, circle, search, sliding, slideAt, analyse, size, margin, weight };
if (typeof module !== "undefined") module.exports = api; else root.Stab = api;
if (typeof importScripts === "function") onmessage = e => {
  const { id, job, o, need, grades, RF } = e.data;
  try { postMessage({ id, out: job === "study" ? study(o, t => postMessage({ id, say: t })) : job === "size" ? size(o, need, grades, RF, t => postMessage({ id, say: t })) : analyse(o) }); } catch (x) { postMessage({ id, err: x.message }); }
};
})(typeof self !== "undefined" ? self : globalThis);
