/* Liquefaction check from IS 1893 (Part 1):2016, Annex F (Amendment 2 only renames chart axes).
   CSR = 0.65 (amax/g)(sv/sv') rd;  CRR = CRR7.5 MSF Ks Ka with Ka = 1;  FS = CRR/CSR.
   CRR7.5 from SPT N (step 6a), CPT qc (6b) or shear wave velocity (6c). Stresses are for free, level ground. */
(function (root) {
const SR = typeof module !== "undefined" ? require("./site.js") : root.SiteResponse, PA = 100;
const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;
/* Step 6b */
const cpt = (qc, fs, tot, eff, effT, n) => { // kPa; effT = effective stress when tested
  const e = effT || eff, k = Math.pow(PA / e, n), Q = (qc - tot) / PA * k, F = 100 * fs / (qc - tot); if (!(Q > 0) || !(F > 0)) return null;
  const Ic = Math.hypot(3.47 - Math.log10(Q), 1.22 + Math.log10(F)), Kc = Ic <= 1.64 ? 1 : -.403 * Ic ** 4 + 5.581 * Ic ** 3 - 21.63 * Ic ** 2 + 33.75 * Ic - 17.88;
  return { Q, F, Ic, Kc, cs: Kc * Math.min(1.7, k) * qc / PA };
};
const crrC = q => q < 50 ? .833 * q / 1000 + .05 : 93 * (q / 1000) ** 3 + .08;
/* Step 6c */
const vlim = f => f <= 5 ? 215 : f >= 35 ? 200 : 215 - .5 * (f - 5);
const crrV = (v, lim) => .022 * (v / 100) ** 2 + 2.8 * (1 / (lim - v) - 1 / lim);
const rodF = L => L <= 3 ? .75 : L <= 4 ? .8 : L <= 6 ? .85 : L <= 10 ? .95 : 1; // Table 12
const inv = t => { let a = 0, b = 29.99; if (SR.crr75(b) < t) return null; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; SR.crr75(m) < t ? a = m : b = m; } return b; };

/* "depth, value, value" lines. A first line without numbers is taken as a heading. */
function readings(text, cols) {
  const rows = [], bad = []; String(text || "").split(/\r?\n/).forEach((l, i) => { const t = l.trim(); if (!t) return; const p = t.split(/[\s,;]+/).map(num); if (p[0] == null) { if (rows.length || bad.length || i > 0) bad.push(i + 1); return; } if (p[1] == null || p.slice(0, cols).some(x => x != null && x < 0)) return bad.push(i + 1); rows.push(p.slice(0, cols)); });
  rows.sort((a, b) => a[0] - b[0]); return { rows, bad };
}

/* o: strata, dw (design water), dt (water when tested), Z, pga, zone, Mw, C60, rod, fK, gw, all, spt, cpt (text), method, need */
function assess(o) {
  const L = (o.strata || []).map(s => ({ a: num(s.from), b: num(s.to), cls: s.cls || "", N: num(s.N), g: num(s.g), fc: num(s.fc), vs: num(s.vs) }));
  if (!L.length) return null;
  const out = { errors: [], notes: [], spt: [], cpt: [], vs: [], screen: [], min: {} }, gw = o.gw || 9.81, amax = Math.max(o.pga || 0, o.Z || 0), Mw = o.Mw || 7.5, need = o.need || 1.2, MSF = SR.msf(Mw);
  L.forEach((s, i) => { if (!(s.b > s.a) || s.a < 0 || !(s.g > 0)) out.errors.push(`Layer ${i + 1} needs depths and unit weight.`); if (i && s.a !== L[i - 1].b) out.errors.push(`Layers ${i} and ${i + 1} must meet.`); });
  if (L[0].a > 0) out.errors.push("The first layer must start at ground level.");
  if (!amax) out.errors.push("Choose the seismic zone in Part 2."); if (o.dw == null) out.errors.push("Enter the water table depth.");
  if (out.errors.length) return out;
  const deep = L[L.length - 1].b, dt = o.dt == null ? o.dw : o.dt, at = z => L.find(s => z >= s.a && z <= s.b), tot = z => L.reduce((t, s) => t + s.g * Math.max(0, Math.min(z, s.b) - s.a), 0), eff = (z, w) => Math.max(tot(z) - gw * Math.max(0, z - w), 1);
  Object.assign(out, { amax, Mw, MSF, need, depth: deep });
  // depth that one reading stands for: half way to its neighbours, below water only
  const trib = (a, i) => { const z = a[i][0], up = i ? z - a[i - 1][0] : a[1] ? a[1][0] - z : 1.5, dn = i + 1 < a.length ? a[i + 1][0] - z : up; return Math.max(0, Math.min(deep, z + dn / 2) - Math.max(o.dw, z - up / 2)); };
  const base = (z, h, s) => { const t = tot(z), e = eff(z, o.dw), r = SR.rd(z); return { z, h, cls: s.cls, fc: s.fc, tot: t, eff: e, effT: eff(z, dt), r, csr: r == null ? null : .65 * amax * t / e * r, ks: z >= 15 || (o.ksAll && e > PA) ? Math.min(1, Math.pow(e / PA, (o.fK || .6) - 1)) : 1 }; };
  const skip = q => q.z <= o.dw ? "Above water table" : q.r == null ? "Deeper than 23 m, outside Annex F" : o.all ? "" : /^G/.test(q.cls) ? "Gravel, not assessed" : !/^S|^ML$/.test(q.cls) ? "Fine-grained, not assessed" : "";
  const done = (q, c75, dense) => { if (dense) { q.why = dense; q.safe = true; } else { q.c75 = c75; q.crr = c75 * MSF * q.ks; q.fs = q.crr / q.csr; } return q; };
  // SPT
  const S = readings(o.spt, 3), sp = [];
  if (S.rows.length) S.rows.forEach((r, i, a) => sp.push([r[0], trib(a, i), r[1], r[2]]));
  else for (const s of L) if (s.N != null) { const n = Math.ceil((s.b - s.a) / 1.5 - 1e-9), h = (s.b - s.a) / n; for (let k = 0; k < n; k++) sp.push([s.a + (k + .5) * h, h, s.N, null, s]); }
  for (const [z, h, N, f, s0] of sp) {
    const s = s0 || at(z); if (!s) { out.notes.push(`SPT reading at ${z} m is below the last layer and is left out.`); continue; }
    const q = base(z, h, s); if (f != null) q.fc = f; q.N = N; q.C = SR.cn(q.effT); q.CR = o.rod ? rodF(z) : 1; q.n1 = N * (o.C60 || 1) * q.CR * q.C; const [a, b] = SR.fines(q.fc == null ? 0 : q.fc); q.cs = a + b * q.n1;
    const w = skip(q); if (w) { q.why = w; out.spt.push(q); continue; }
    if (/^S/.test(q.cls)) { const lim = o.zone === "II" ? 10 : 15; if (q.n1 < lim) out.screen.push({ z, n1: q.n1, lim }); }
    done(q, SR.crr75(q.cs), q.cs >= 30 && "Dense: corrected N is 30 or more");
    const t = inv(need * q.csr / (MSF * q.ks)); if (t == null) q.req = Math.max(0, (30 - a) / b) / (q.C * (o.C60 || 1) * q.CR); else q.req = Math.max(0, (t - a) / b) / (q.C * (o.C60 || 1) * q.CR);
    out.spt.push(q);
  }
  // CPT
  const P = readings(o.cpt, 3); P.rows.forEach((r, i, a) => {
    const z = r[0], s = at(z); if (!s) return out.notes.push(`CPT reading at ${z} m is below the last layer and is left out.`);
    const h = trib(a, i), q = base(z, h, s); q.qc = r[1]; q.fsl = r[2];
    const c = r[2] > 0 ? cpt(r[1] * 1000, r[2], tot(z), q.eff, q.effT, /^S|^G|^ML$|^$/.test(s.cls) ? .5 : 1) : null; if (c) Object.assign(q, c);
    const w = skip(q); if (w) q.why = w; else if (!c) q.why = "Needs sleeve friction, and qc above the overburden"; else done(q, crrC(c.cs), c.cs >= 160 && "Dense: corrected qc is 160 or more"); out.cpt.push(q);
  });
  if (out.cpt.some(q => q.fs != null && q.Ic > 2.6)) out.notes.push("Some CPT readings have a soil index Ic above 2.6, which usually means clay-like soil. Annex F gives no limit for this; check a sample.");
  // Vs
  for (const s of L) if (s.vs) { const n = Math.ceil((s.b - s.a) / 1.5 - 1e-9), h = (s.b - s.a) / n; for (let k = 0; k < n; k++) { const q = base(s.a + (k + .5) * h, h, s); q.vs = s.vs; q.v1 = s.vs * Math.min(1.3, Math.pow(PA / q.effT, .25)); q.lim = vlim(s.fc == null ? 0 : s.fc); const w = skip(q); if (w) q.why = w; else if (q.v1 >= q.lim) done(q, null, "Stiff: Vs1 is above the limit"); else done(q, crrV(q.v1, q.lim)); out.vs.push(q); } }
  S.bad.concat([]).forEach(i => out.notes.push(`SPT readings: line ${i} could not be read.`)); P.bad.forEach(i => out.notes.push(`CPT readings: line ${i} could not be read.`));
  if (L.some(s => /^S|^ML$/.test(s.cls) && s.fc == null) && (!S.rows.length || S.rows.some(r => r[2] == null) || out.vs.length)) out.notes.push("Fines content is blank for a sandy layer. It is taken as 5% or less, the cautious side.");
  const M = ["spt", "cpt", "vs"], has = M.filter(m => out[m].some(q => q.fs != null || q.safe));
  for (const m of M) { const f = out[m].filter(q => q.fs != null); out.min[m] = f.length ? Math.min(...f.map(q => q.fs)) : null; }
  out.has = has; const pick = M.includes(o.method) ? [o.method] : has;
  if (M.includes(o.method) && !has.includes(o.method)) out.notes.push("The chosen method has no usable readings below the water table.");
  const low = pick.filter(m => out.min[m] != null).sort((a, b) => out.min[a] - out.min[b])[0];
  out.by = low || pick.find(m => has.includes(m)) || null; out.minFS = low ? out.min[low] : null; out.assessed = pick.some(m => has.includes(m));
  if (out.by) { const r = out[out.by]; out.worst = r.filter(q => q.fs != null).sort((a, b) => a.fs - b.fs)[0] || null; out.thick = r.filter(q => q.fs < 1).reduce((t, q) => t + q.h, 0); out.thin = r.filter(q => q.fs >= 1 && q.fs < need).reduce((t, q) => t + q.h, 0); }
  out.unread = [...new Set((out.spt.length ? out.spt : out.vs).filter(q => /not assessed/.test(q.why || "")).map(q => q.cls || "unnamed"))];
  return out;
}
const api = { assess, cpt, crrC, crrV, vlim, rodF, readings, inv };
if (typeof module !== "undefined") module.exports = api; else root.Liquefaction = api;
})(typeof window !== "undefined" ? window : globalThis);
