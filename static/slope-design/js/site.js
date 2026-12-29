/* Site response from IS codes. Clause numbers are IS 1893 (Part 1):2016 unless stated.
   No IS code gives wave-propagation (SHAKE type) equations, so none are used here. */
(function (root) {
const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v, PA = 100;
const END = { 1: .40, 2: .55, 3: .67 }, FALL = { 1: 1.00, 2: 1.36, 3: 1.67 }, TAIL = { 1: .25, 2: .34, 3: .42 };
/* Fig. 2B, 5% damping */
const spectrum = (type, T) => T < .1 ? 1 + 15 * T : T <= END[type] ? 2.5 : T <= 4 ? FALL[type] / T : TAIL[type];
const rd = z => z <= 9.15 ? 1 - .00765 * z : z <= 23 ? 1.174 - .0267 * z : null;
const cn = s => Math.min(1.7, Math.sqrt(PA / Math.max(s, 1)));
const fines = f => f <= 5 ? [0, 1] : f < 35 ? [Math.exp(1.76 - 190 / (f * f)), .99 + Math.pow(f, 1.5) / 1000] : [5, 1.2];
const crr75 = n => 1 / (34 - n) + n / 135 + 50 / (10 * n + 45) ** 2 - 1 / 200;
const msf = m => Math.pow(10, 2.24) / Math.pow(m, 2.56);
const PLASTIC = ["MI", "CI", "OI", "MH", "CH", "OH", "Pt", "OL"];

/* o: strata [{from,to,cls,N,g,fc,vs}], dw, Z, zone, pga, Mw, C60, gw, H, Vsf */
function respond(o) {
  const out = { layers: [], notes: [], errors: [] }, gw = o.gw || 9.81, amax = o.pga || o.Z;
  const L = (o.strata || []).map(s => ({ a: num(s.from), b: num(s.to), cls: s.cls || "", N: num(s.N), g: num(s.g), fc: num(s.fc), vs: num(s.vs) }));
  if (!L.length) return null;
  L.forEach((s, i) => { if (!(s.b > s.a) || s.a < 0 || !(s.g > 0) || s.N == null || s.N < 0) out.errors.push(`Layer ${i + 1} needs depths, SPT N and unit weight.`); if (i && s.a !== L[i - 1].b) out.errors.push(`Layers ${i} and ${i + 1} must meet.`); });
  if (L[0].a > 0) out.errors.push("The first layer must start at ground level.");
  if (out.errors.length) return out;
  let sv = 0, nt = 0, t30 = 0, soft = 0, vt = 0, vd = 0;
  for (const s of L) {
    // sub-layers of 1.5 m or less, so stresses and rd follow depth
    const n = Math.ceil((s.b - s.a) / 1.5 - 1e-9), h = (s.b - s.a) / n;
    for (let k = 0; k < n; k++) {
      const z = s.a + (k + .5) * h, tot = sv + s.g * h / 2, u = o.dw == null ? 0 : gw * Math.max(0, z - o.dw), eff = Math.max(tot - u, 1), C = cn(eff), Nc = C * s.N;
      sv += s.g * h;
      const in30 = Math.max(0, Math.min(30, z + h / 2) - (z - h / 2)); nt += Nc * in30; t30 += in30; if (PLASTIC.includes(s.cls)) soft += in30; if (s.vs) { vt += in30 / s.vs; vd += in30; }
      const r = rd(z), q = { z, h, cls: s.cls, N: s.N, tot, eff, C, Nc, r, tau: r == null || !amax ? null : .65 * amax * tot * r, G: s.vs ? s.g / 9.81 * s.vs ** 2 / 1000 : null, vs: s.vs };
      if (!amax) q.why = "Seismic zone missing"; else if (o.dw == null || z <= o.dw) q.why = "Above water table"; else if (/^G/.test(s.cls)) q.why = "Gravel: SPT curve not for this soil"; else if (!/^S|^ML$/.test(s.cls)) q.why = "Fine-grained, not assessed by Annex F"; else if (r == null) q.why = "Deeper than 23 m";
      else {
        const n60 = s.N * (o.C60 || 1) * C, [a, b] = fines(s.fc == null ? 0 : s.fc), cs = a + b * n60;
        q.csr = .65 * amax * tot / eff * r; q.cs = cs;
        if (cs >= 30) q.why = "Dense, not liquefiable";
        else { const ks = z > 15 ? Math.min(1, Math.pow(eff / PA, .6 - 1)) : 1; q.crr = crr75(cs) * msf(o.Mw || 7.5) * ks; q.fs = q.crr / q.csr; }
      }
      out.layers.push(q);
    }
  }
  out.depth = L[L.length - 1].b; out.Navg = nt / t30; out.t30 = t30;
  out.type = soft > t30 / 2 ? 3 : out.Navg > 30 ? 1 : out.Navg >= 10 ? 2 : 3; out.bySoft = soft > t30 / 2;
  if (vd >= t30 - 1e-6) out.Vs = t30 / vt;
  out.amax = amax; out.fromPGA = !!o.pga;
  const f = out.layers.filter(q => q.fs != null); out.minFS = f.length ? Math.min(...f.map(q => q.fs)) : null;
  if (o.H && o.Vsf) { out.T = 2.9 * o.H / o.Vsf; out.Sa = spectrum(out.type, out.T); }
  if (out.depth < 30) out.notes.push(`The borehole stops at ${out.depth} m. The code averages N over the top 30 m, so the soil type is provisional.`);
  if ((o.strata || []).some(s => /^S|^ML/.test(s.cls || "") && num(s.fc) == null)) out.notes.push("Fines content is blank for a sandy layer. It is taken as below 5%, the cautious side.");
  return out;
}
const depthFactor = z => 1 - .5 * Math.min(z, 30) / 30; // cl. 6.4.5
const api = { respond, spectrum, rd, cn, fines, crr75, msf, depthFactor, END };
if (typeof module !== "undefined") module.exports = api; else root.SiteResponse = api;
})(typeof window !== "undefined" ? window : globalThis);
