/* Pure calculations and code checks. No page access, so tests/ can run them in Node. */
(function (root) {
const Reco = typeof module !== "undefined" ? require("./reco.js") : root.Reco;
const num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;
const rad = d => d * Math.PI / 180;
const r3 = v => Math.round(v * 1000) / 1000;

function km(a, b, c, d) {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i], [d, e] = r[j];
    if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c;
  }
  return c;
}
function inGeom(lon, lat, g) {
  const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return ps.some(p => inRing(lon, lat, p[0]) && !p.slice(1).some(h => inRing(lon, lat, h)));
}

/* Within lim km of an area's edge. The district map is generalised, so border sites need this. */
function nearGeom(lon, lat, g, lim) {
  const kx = 111.32 * Math.cos(rad(lat)), ky = 110.57;
  return (g.type === "Polygon" ? [g.coordinates] : g.coordinates).some(p => p.some(r => r.some((q, i) => {
    if (!i) return false;
    const ax = (r[i - 1][0] - lon) * kx, ay = (r[i - 1][1] - lat) * ky, dx = (q[0] - lon) * kx - ax, dy = (q[1] - lat) * ky - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) <= lim;
  })));
}

/* Seismic zone for a pin: listed town, then whole-state statement, then cautious estimate. */
function seismicZone(SZ, state, lat, lon) {
  const rank = { II: 2, III: 3, IV: 4, V: 5 };
  const near = SZ.towns.map(t => ({ name: t[0], zone: t[2], km: km(lat, lon, t[3], t[4]) })).sort((a, b) => a.km - b.km);
  const list = near.filter(t => t.km <= SZ.radiusShow).slice(0, 3);
  const out = (zone, basis, confirm) => ({ zone, basis, confirm, near: list });
  for (const z in SZ.wholeState) if (SZ.wholeState[z].includes(state)) return out(z, `The BIS list places all of ${state} in Zone ${z}.`, false);
  if (near[0].km <= SZ.radiusNear) return out(near[0].zone, near[0].km < 1 ? `The pin is in ${near[0].name}, which the BIS town list places in Zone ${near[0].zone}.` : `${near[0].name}, ${Math.round(near[0].km)} km away, is in Zone ${near[0].zone} in the BIS town list.`, false);
  if (SZ.mixedIVV.includes(state)) return out("V", `${state} lies partly in Zone IV and partly in Zone V. The higher zone is taken until you confirm it on the map.`, true);
  const c = near.filter(t => t.km <= SZ.radiusAdopt);
  if (c.length) {
    const m = c.reduce((a, b) => rank[b.zone] > rank[a.zone] ? b : a);
    return out(m.zone, `Highest zone among ${c.length} listed town${c.length > 1 ? "s" : ""} within ${SZ.radiusAdopt} km (${m.name}, ${Math.round(m.km)} km).`, true);
  }
  return out(null, `No listed town within ${SZ.radiusAdopt} km. Read the zone from Fig. 1 of IS 1893 (Part 1):2016.`, true);
}

/* Terrain from the general ground slope, percent. IRC classes: plain to 10, rolling to 25, mountainous to 60, steep above. */
function terrainOf(pct, sea) {
  const p = Math.round(pct);
  if (sea && pct <= 25) return { t: "coastal", why: `Low ground within 5 km of the sea, mean ground slope ${p}%.` };
  return pct <= 10 ? { t: "plain", why: `Mean ground slope ${p}% within 1 km. Plain is up to 10%.` } : pct <= 25 ? { t: "rolling", why: `Mean ground slope ${p}% within 1 km. Rolling is 10 to 25%.` } : { t: "hilly", why: `Mean ground slope ${p}% within 1 km. Mountainous is above 25%.` };
}

const GG = ["ggu", "ggb"], GT = ["wgt", "ngt"], GEO = [...GG, ...GT];
const isGeo = t => GEO.includes(t);

/* Starting value of every field. kind: auto (site data), code, assume, rec (recommended choice), sug (shown, used only once accepted). */
function baseline(R, site, v, acc, strict) {
  let p = {}, x = {};
  for (let i = 0; i < 4; i++) [p, x] = pass(R, site, v, acc || {}, p, strict);
  Object.defineProperty(p, "_extra", { value: x, enumerable: false });
  return p;
}
function pass(R, site, v, acc, prev, strict) {
  const b = {}, set = (k, val, src, note, kind, basis, alt) => { if (val == null) return; alt = !!(strict && (alt || R.nonIS.includes(src))); b[k] = { v: val, src, note, kind: alt ? "sug" : kind || "code", basis: basis || (alt ? "table" : undefined), ...(alt ? { alt } : {}) }; }; // alt: not from an IS code, so with IS codes only it is offered and never filled in
  if (site) {
    if (site.seismic && site.seismic.zone) set("zone", site.seismic.zone, site.seismic.src, site.seismic.basis, "auto");
    if (site.water && site.water.shallow != null) set("dw", site.water.shallow, site.water.src, "Shallowest level on record for the district, taken as the cautious start. Replace with a piezometer reading.", "auto");
  }
  set("bf_phi", R.fillPhiMin.v, "IS18591", "Lowest friction angle allowed for reinforced fill (" + R.fillPhiMin.cl + "), not a test result.");
  set("bf_c", 0, "IS18591", "Cohesion of reinforced fill is neglected (" + R.fillPhiMin.cl + ").");
  set("gw", 9.81, "PHYS", "Unit weight of water.");
  set("smethod", "is18591", "IS18591", "The slope clause gives Z/2 directly (cl. 43.9.2).", "rec", "code");
  set("useKv", "yes", null, "Checking both directions is the cautious choice.", "rec", "judge"); set("ldist", "full", null, "Add one only for a wall, pole or crane near the crest.", "rec", "judge");
  const g = k => { if (v[k] !== undefined && v[k] !== "") return v[k]; const o = b[k] || prev[k]; return o && (o.kind !== "sug" || acc[k]) ? o.v : undefined; };
  const extra = Reco.recommend(R, site, g, set, strict);
  const H = num(g("H")), ty = g("rtype"), po = g("poly"), fs = g("fsize"), ph = g("ph");
  if (H) {
    set("L", r3(Math.max(R.Lratio.v * H, R.Lratio.min)), "IS18591", `Trial only: greater of 0.7H and 3 m (${R.Lratio.cl}). Stability analysis fixes the final length.`);
    set("D", r3(Math.max(R.embed.min, R.embed.ratio[g("toe") || "level"] * H)), "IS18591", `Trial only: ${R.embed.cl}.`);
  }
  set("Sv", g("face") === "wrap" ? R.svWrap.v : R.svMax.v, "IS18591", g("face") === "wrap" ? `Largest primary spacing with wrap-around face (${R.svWrap.cl}).` : `Largest primary spacing (${R.svMax.cl}).`);
  if (isGeo(ty) && po) {
    const u = "Upper, cautious end of the published range. Replace with the certified value for the product.";
    set("RFcr", R.rf.CR[po][1], "FHWA43", `${u} Range ${R.rf.CR[po].join(" to ")} for ${po} (p. 74).`);
    const id = R.rf.ID[GG.includes(ty) ? "gg_" + po : ty][fs];
    set("RFid", id[1], "FHWA43", `${u} Range ${id.join(" to ")} (Table 10, p. 77).`);
    if (po === "PET" && ph === "out") { /* no published value */ }
    else if (po === "PET") set("RFd", R.rf.D[GG.includes(ty) ? "gg_PET" : "gt_PET"][ph], "FHWA43", "Polyester, 100-year life, by soil pH (Table 9, p. 76).");
    else set("RFd", R.rf.D.olefin[1], "FHWA43", `${u} Typical range 1.1 to 2.0 (p. 74). Polyolefins need product antioxidant tests.`);
  }
  set("qL", R.live.v, R.live.src, `Minimum traffic surcharge (${R.live.cl}, walls section).`);
  set("Mw", 7.5, "IS1893_F", "Annex F reference magnitude, for which no scaling is needed. Enter the design magnitude if a hazard study gives one.", "assume"); 
  set("lmeth", "low", "IS1893_F", "Annex F accepts any of the three tests. The lowest is the cautious choice.", "rec", "judge"); set("lsoil", "sand", "IS1893_F", "Annex F is written for sands and silts.", "rec", "code");
  set("ham", "std", "IS1893_F", "C60 may be taken as 1 for a test to IS 2131.", "rec", "code"); set("samp", "std", "IS1893_F", "The standard sampler has no room for liners (Table 11).", "rec", "code"); set("bdia", "100", "IS1893_F", "Standard boring (Table 11 lists 100 to 130 mm).", "rec", "code");
  set("rodc", (g("ham") || "std") === "std" ? "no" : "yes", "IS1893_F", "Not needed for a test to IS 2131. Apply it when the equipment was not standard. The rod is taken as long as the depth.", "rec", "code");
  set("C60", +({ std: 1, rope: .75, trip: 1.33 }[g("ham") || "std"] * { std: 1, nl: 1.1, nd: 1.2, ll: .9, ld: .8 }[g("samp") || "std"] * { 100: 1, 150: 1.05, 200: 1.15 }[g("bdia") || "100"]).toFixed(3), "IS1893_F", "Product of the Table 12 factors chosen here.");
  set("fK", .6, "IS1893_F", "0.6 gives the lowest strength in the range.", "assume"); set("ksw", "15", "IS1893_F", "The annex asks for it where depth is over 15 m. The second choice is more cautious, and IIT Gandhinagar's solved example uses it.", "rec", "code");
  { const w = g("sdw") !== undefined ? g("sdw") : g("dw"); if (num(w) != null) set("ldt", num(w), null, "Same as the design water table. Change it if the borehole was drilled in another season.", "assume"); }
  if (H && !(site && site.water && site.water.shallow != null)) set("dw", H, null, "No groundwater record here. First trial only: water at toe level, which holds only if the drains work. Measure it in a borehole, and try a higher level too.", "sug", "judge");
  if (g("dw") != null) set("sdw", num(g("dw")), null, "Same as the depth in Part 2. Change it if the borehole is not at crest level.", "assume");
  { const T = num(g("Tult")), D = [[40, 271.45], [60, 310.3], [80, 385], [100, 440.25], [120, 470.1], [150, 580.65], [200, 677.75]], r = T && isGeo(g("rtype")) && D.find(x => x[0] >= T); if (r) set("rate", r[1], "DSR23", `Rate for the ${r[0]} kN/m polyester grade, Delhi, April 2023. Update it for your place and date.`, "assume"); set("lap", 10, "JUDGE", "A usual allowance. No code value was found.", "assume"); }
  set("qSeis", R.liveSeis.v, R.liveSeis.src, `Share of live load above 3 kN/m² taken with the earthquake (${R.liveSeis.cl}, written for buildings; confirm on your copy).`, "assume");
  set("I", 1, "IS1893_1", "Table 8 is written for buildings. 1.0 is a starting choice; raise it for lifeline roads as your department directs.", "assume");
  set("Rr", 1, "IS1893_1", "The code gives no R for slopes. 1.0 means no reduction, which is the cautious choice.", "assume");
  set("Sag", "2.5", "IS1893_1", "Flat part of the design spectrum.", "assume");
  set("kvr", 0.667, "IS1893_3", "Two-thirds of the horizontal coefficient. Clause still to be verified. IS 18591 gives no vertical value for slopes in the copy read.", "assume");
  return [b, extra];
}

function derive(R, SZ, v) {
  const o = {}, n = k => num(v[k]);
  const Z = SZ.Z[v.zone];
  if (Z != null) {
    o.Z = Z; const pg = n("pga"), Ze = pg > Z ? pg : Z; if (pg) o.pga = pg;
    if (v.smethod === "is18591") { o.kh = Ze / 2; o.khEq = Ze > Z ? "PGA/2, site study" : "Ah = Z/2"; o.khSrc = "IS18591"; }
    else if (v.smethod === "is1893" && n("I") && n("Rr")) { o.kh = Z / 2 * +v.Sag * n("I") / n("Rr"); o.khEq = "Ah = (Z/2)(Sa/g)(I/R)"; o.khSrc = "IS1893_1"; }
  }
  if (v.smethod === "custom") { o.kh = n("khc"); o.khEq = "Entered"; o.khSrc = "USER"; }
  if (o.kh != null) o.kv = v.useKv !== "yes" ? 0 : v.smethod === "custom" && n("kvc") != null ? n("kvc") : n("kvr") != null ? n("kvr") * o.kh : null;
  if (isGeo(v.rtype)) {
    const f = ["RFcr", "RFid", "RFd", "RFw"].map(n);
    if (f.every(x => x >= 1)) { o.RF = f.reduce((a, b) => a * b, 1); if (n("Tult")) o.Tal = n("Tult") / o.RF; }
  } else o.Tal = n("Tst");
  const H = n("H"), be = n("beta");
  if (H && be > 0 && be < 90) o.run = H / Math.tan(rad(be));
  if (H && n("Sv") > 0) o.layers = Math.floor(H / n("Sv") + 1e-9);
  if (H && v.bench === "berms" && n("bH") > 0) o.berms = Math.max(0, Math.ceil(H / n("bH") - 1e-9) - 1);
  if (v.tc === "manual") o.zc = n("zcm");
  else if (v.tc === "auto" && n("rt_c") != null && n("rt_phi") != null && n("rt_g")) {
    const Ka = Math.tan(rad(45 - n("rt_phi") / 2)) ** 2; o.zc = 2 * n("rt_c") / (n("rt_g") * Math.sqrt(Ka)); o.Ka = Ka;
  }
  if (o.zc && v.tcw === "yes") o.Pw = 0.5 * n("gw") * o.zc ** 2;
  return o;
}

function checks(R, site, v, d, F, ack, strict) {
  const out = [], n = k => num(v[k]), dl = v.drainOn === "no" ? [] : v.drains || [];
  const add = (level, tab, key, msg, src, cl, act) => { const id = key + ":" + (cl || msg.slice(0, 24)); const a = ack && ack[id]; out.push({ id, level: a && level === "warn" ? "ack" : level, reason: a || undefined, tab, key, msg, src, cl, act }); };
  for (const g of F) for (const f of g.fields) {
    if (!visible(f, v)) continue;
    const x = v[f.id];
    if ((f.req) && (x === undefined || x === "")) add("missing", g.id, f.id, `${f.full || f.label} is needed.`);
    else if (f.type === "num" && x !== undefined && x !== "") {
      if (num(x) == null) add("error", g.id, f.id, `${f.full || f.label} must be a number.`);
      else if ((f.min != null && +x < f.min) || (f.max != null && +x > f.max)) add("error", g.id, f.id, `${f.full || f.label} must lie between ${f.min} and ${f.max}${f.unit ? " " + f.unit : ""}.`);
    }
  }
  const H = n("H"), be = n("beta"), ter = site && site.terrain, z = v.zone;
  if (be >= R.slopeMaxDeg.v) add("error", "geo", "beta", `At ${be}° this is a reinforced soil wall. A slope must be flatter than 70°.`, "IS18591", R.slopeMaxDeg.cl);
  else if (be > R.steepDeg.v) {
    const fc = [["Wrap-around", { face: "wrap" }], ["Wire mesh and stone", { face: "mesh" }], ["Gabion", { face: "gabion" }], ["Concrete block", { face: "block" }]];
    v.face && v.face !== "veg" ? add("ok", "reinf", "face", "Steep slope (over 45°): a facing is selected.", "IS18591", R.steepDeg.cl, fc) : add("error", "reinf", "face", "Steep slope (over 45°): a facing is required.", "IS18591", R.steepDeg.cl, fc);
  }
  if (ter === "plain" && be > R.steepDeg.v) add("warn", "geo", "beta", "A face over 45° is unusual on plain terrain. Confirm that land width really is restricted.");
  if (ter === "coastal" && v.wcond === "dry") add("warn", "water", "wcond", "The site is coastal or riverine but the slope is set as dry. Check flood level and drawdown.");
  if (H > R.tall_H.v) add("warn", "geo", "H", "Slopes over 30 m may need finite element or finite difference analysis.", "IS18591", R.tall_H.cl);
  if (strict && v.tc === "auto") add("warn", "load", "tc", "No IS clause for tension crack depth was found. The automatic depth is the Rankine formula, not a code value.", null, "", [["Leave out", { tc: "no" }]]);
  if (n("pga") && d.Z && n("pga") < d.Z) add("info", "resp", "pga", "The site-specific PGA is below the zone factor, so the code value is kept.", "IS1893_F", "cl. 6.4.7");
  const cb = [H > 10 && "height over 10 m", ["IV", "V"].includes(z) && "Seismic Zone " + z].filter(Boolean).join(" and ");
  if (cb) v.cat === "B" ? add("ok", "load", "cat", `Category B investigation is selected: ${cb}.`, "IS18591", R.catB_H.cl, [["Category B", { cat: "B" }], ["Category A", { cat: "A" }]]) : add("error", "load", "cat", `Category B is required: ${cb}.`, "IS18591", R.catB_H.cl, [["Use Category B", { cat: "B" }]]);
  if (v.cat === "B" && (v.inv || []).length < 2) add("warn", "load", "inv", "Category B needs investigation beyond boreholes. Select at least one more item.", "IS18591", R.catB_H.cl);
  if (H > R.catB_H.v) {
    const bo = [["Add berms", { bench: "berms" }], ["No berms", { bench: "none" }]];
    if (v.bench === "berms") add("ok", "geo", "bench", `Berms are included${d.berms ? `: ${d.berms}, each ${n("bW") || "?"} m wide` : ""}.`, "IS18591", "cl. 44.1", bo);
    else if (ter === "hilly" || ter === "rolling") add("warn", "geo", "bench", "High hill slope with no berm. Consider intermediate benches for drainage and access.", "IS18591", "cl. 44.1", bo);
  }
  if (be && n("i") >= be) add("error", "geo", "i", "The ground above the crest cannot be as steep as the slope face.");
  if (n("i") != null && n("rt_phi") != null && n("i") > n("rt_phi") && !(n("rt_c") > 0)) add("error", "geo", "i", "Back slope is steeper than the friction angle of a cohesionless retained soil, so it is unstable by itself.");
  const p = n("bf_phi");
  if (p != null && p < R.fillPhiMin.v) add("error", "soil", "bf_phi", `Reinforced fill needs φ of at least 30°; ${p}° is entered.`, "IS18591", R.fillPhiMin.cl);
  if (p > R.fillPhiCap.v && !strict) add("warn", "soil", "bf_phi", "φ above 34° needs test evidence. For walls IRC caps design φ at 34°, or 38° for qualifying gravels.", "SP102", R.fillPhiCap.cl);
  if (n("bf_c") > 0) add("warn", "soil", "bf_c", "The code neglects cohesion in reinforced fill. Use zero for design.", "IS18591", R.fillPhiMin.cl);
  if (n("bf_pi") > R.fillPI.v) add("error", "soil", "bf_pi", "Plasticity index of reinforced fill must not exceed 20.", "IS18591", R.fillPI.cl);
  if (n("bf_fines") > R.fillFines.v) add("error", "soil", "bf_fines", "Reinforced fill may have at most 50% passing 75 µm.", "IS18591", R.fillFines.cl);
  if (["CH", "MH", "OH", "OI", "OL", "Pt"].includes(v.bf_cls)) add("error", "soil", "bf_cls", `${v.bf_cls} soil is not suitable as reinforced fill (high plasticity or organic).`, "IS18591", R.fillPI.cl);
  if (n("rt_phi") != null && n("rt_phi") <= R.retPhi.v) add("warn", "soil", "rt_phi", "Retained fill should have φ above 25°. For natural ground, carry the measured value into the analysis.", "IS18591", R.retPhi.cl);
  if (n("rt_pi") >= R.retPI.v) add("warn", "soil", "rt_pi", "Retained fill should have a plasticity index below 20.", "IS18591", R.retPI.cl);
  for (const [k, name] of [["bf", "Reinforced fill"], ["rt", "Retained soil"], ["fn", "Foundation soil"]]) {
    if (n(k + "_g") && n(k + "_gs") && n(k + "_gs") < n(k + "_g")) add("error", "soil", k + "_gs", `${name}: saturated unit weight is below the bulk unit weight.`);
    if (n(k + "_c") === 0 && n(k + "_phi") === 0) add("error", "soil", k + "_phi", `${name}: c and φ are both zero, so the soil has no strength.`);
    const c = v[k + "_cls"], f = n(k + "_phi");
    if (/^[GS][WP]$/.test(c || "") && f != null && f < 28) add("warn", "soil", k + "_phi", `${name}: φ of ${f}° looks low for clean ${c} soil. Recheck the test.`);
    if (/^(CH|MH|OH)$/.test(c || "") && f > 30) add("warn", "soil", k + "_phi", `${name}: φ of ${f}° looks high for ${c} soil. Recheck the test.`);
  }
  const lay = v.strata || [];
  lay.forEach((s, j) => {
    if (!(num(s.to) > num(s.from))) add("error", "soil", "strata", `Borehole layer ${j + 1}: the lower depth must exceed the upper depth.`);
    if (j && num(s.from) !== num(lay[j - 1].to)) add("warn", "soil", "strata", `Borehole layers ${j} and ${j + 1} leave a gap or overlap.`);
  });
  const DR = [["With drains", { drainOn: "yes" }], ["Without drains", { drainOn: "no" }]];
  if (v.wcond === "dry" && H && n("dw") != null && n("dw") < H) add("warn", "water", "dw", `Water has been recorded at ${n("dw")} m depth, within the slope height, but the slope is set as dry.`);
  if (v.wcond !== "dry" && !dl.length) add("warn", "water", "drainOn", "Water is present and the design has no drains. Part 5 must then carry the full pore pressure.", "IS18591", "cl. 43.13", DR);
  if (v.drainOn === "yes" && dl.length) add("ok", "water", "drainOn", `Design with drains: ${dl.length} type${dl.length > 1 ? "s" : ""} included.`, "IS18591", "cl. 43.13", DR);
  if (v.wcond === "drawdown" && n("hwl") != null && n("lwl") != null && n("lwl") >= n("hwl")) add("error", "water", "lwl", "Water level after drawdown must be below the level before it.");
  if (n("ru") > 0.5) add("warn", "water", "ru", "ru above 0.5 means water pressure near full submergence. Check the piezometer data.");
  if (site && site.rain && site.rain.value > 1200 && !dl.length) add("warn", "water", "drainOn", `Annual rainfall is about ${site.rain.value} mm. Provide drainage behind and below the reinforced fill.`, site.rain.src, "annual rainfall", DR);
  if (n("Sv") > (v.face === "wrap" ? R.svWrap.v : R.svMax.v)) add("error", "reinf", "Sv", v.face === "wrap" ? "Primary spacing must not exceed 0.5 m with a wrap-around face." : "Primary spacing must not exceed 0.8 m.", "IS18591", v.face === "wrap" ? R.svWrap.cl : R.svMax.cl);
  if (H && n("L") && n("L") < Math.max(R.Lratio.v * H, R.Lratio.min) - 1e-6) add("warn", "reinf", "L", "Shorter than the 0.7H or 3 m trial length. Justify it in the stability analysis.", "IS18591", R.Lratio.cl);
  if (v.face === "wrap" && n("Lw") != null && n("Lw") < R.reembed.v) add("error", "reinf", "Lw", "Wrap-around layers must return at least 1.2 m into the fill.", "IS18591", R.reembed.cl);
  if (isGeo(v.rtype) && v.poly === "PET" && v.ph === "out") add("error", "reinf", "poly", "Polyester has no published durability value below pH 3 or above pH 9. Use HDPE or PP, or product tests.", strict ? null : "FHWA43", "Table 9", [["Use HDPE", { poly: "HDPE" }], ["Use PP", { poly: "PP" }]]);
  if (["ggb", "ngt"].includes(v.rtype)) add("warn", "reinf", "rtype", v.rtype === "ggb" ? "Biaxial geogrids are usually secondary reinforcement. Use uniaxial grids for primary layers unless the design shows otherwise." : "Reinforced non-woven composites suit wet, fine fill. Check their stretch at working load.");
  if (H && n("D") != null && n("D") < R.embed.min) add("warn", "geo", "D", "Embedment is below the 1.0 m minimum used for walls.", "IS18591", R.embed.cl);
  const liq = R.liqN, N = n("fn_N");
  if (N != null && z && ["dry"].indexOf(v.wcond) < 0 || (N != null && n("dw") != null && n("dw") < 15)) if (/^S/.test(v.fn_cls || "") && N < (z === "II" ? liq.II : liq.other)) add("warn", "soil", "fn_N", `Corrected N of ${N} in sandy ground near the water table. See the liquefaction check in Part 4.`, "IS18591", liq.cl);
  if (["IV", "V"].includes(z)) {
    const mo = [["Newmark", { adv: "newmark" }], ["Pseudo-dynamic", { adv: "mpd" }], ["Finite element", { adv: "fem" }], ["None", { adv: "none" }]];
    if (v.adv && v.adv !== "none") add("ok", "load", "adv", "An advanced method will support the pseudo-static result.", "IS18591", "cl. 43.9.3", mo);
    else if (v.imp === "yes") add("warn", "load", "adv", "In Zones IV and V, support the pseudo-static result with an advanced method for important slopes.", "IS18591", "cl. 43.9.3", mo);
  }
  if (v.smethod === "custom" && d.kh != null && d.Z && d.kh < d.Z / 2) add("warn", "load", "khc", `Entered kh is below Z/2 = ${r3(d.Z / 2)}. Record the reason.`, "IS18591", "cl. 43.9.2");
  if (site && site.seismic && site.seismic.confirm && v.zone === site.seismic.zone && !v.zoneOK) add("warn", "load", "zone", "The seismic zone is an estimate. Read it from the IS 1893 map and tick the box to confirm.", "IS1893_1", "Fig. 1");
  const rk = { II: 2, III: 3, IV: 4, V: 5 }, sz = site && site.seismic && site.seismic.zone;
  if (sz && z && rk[z] < rk[sz]) add("warn", "load", "zone", `Zone ${z} is lower than Zone ${sz} from the site data. Record the reason.`, "IS1893_1", "Fig. 1");
  if (d.zc && H && d.zc > H / 2) add("warn", "load", "tc", `Tension crack depth of ${d.zc.toFixed(1)} m is over half the slope height. Check the cohesion used.`);
  const o = { error: 0, missing: 1, warn: 2, info: 3, ack: 4, ok: 5 };
  return out.sort((a, b) => o[a.level] - o[b.level]);
}

/* Turn the answers of the map services into plain text. Each returns null when the service has nothing at the pin. */
const WRB = { Acrisols: "acid clayey soil", Alisols: "acid clayey soil", Andosols: "volcanic ash soil", Arenosols: "deep sand", Calcisols: "lime-rich dry-land soil", Cambisols: "young, weakly developed soil", Chernozems: "dark humus-rich soil", Cryosols: "frozen ground", Ferralsols: "deeply weathered red soil", Fluvisols: "river-laid soil", Gleysols: "wet soil with shallow groundwater", Gypsisols: "gypsum-rich dry-land soil", Histosols: "peat", Kastanozems: "dark dry-grassland soil", Leptosols: "thin soil over rock", Lixisols: "weathered clayey soil", Luvisols: "soil with clay washed down to the subsoil", Nitisols: "deep red clayey soil", Phaeozems: "dark humus-rich soil", Planosols: "coarse layer over dense clay", Plinthosols: "lateritic soil", Podzols: "bleached sandy soil", Regosols: "loose young soil with little development", Solonchaks: "salty soil", Solonetz: "sodic clayey soil", Stagnosols: "soil with trapped surface water", Umbrisols: "dark acid topsoil", Vertisols: "swelling and shrinking clay, as in black cotton soil" };
const title = s => s.toLowerCase().replace(/(^|[^a-z'’])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Of|The)\b/g, m => m.toLowerCase()).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii)\b/g, m => m.toUpperCase());
const read = {
  soil(cls, tex) {
    const p = (cls && cls.wrb_class_probability || []).filter(x => x[1] > 0).slice(0, 3); const g = {}; let t = null;
    if (tex && tex.properties) { for (const l of tex.properties.layers) { const m = l.depths[0].values.mean; if (m != null) g[l.name] = Math.round(m / l.unit_measure.d_factor); } if (g.sand != null && g.clay != null && g.silt != null) t = `At 60 to 100 cm depth: sand ${g.sand}%, silt ${g.silt}%, clay ${g.clay}%` + (g.cfvo != null ? `, stones ${g.cfvo}% by volume.` : "."); }
    if (!p.length && !t) return null;
    return { ...(t ? { tex: { sand: g.sand, silt: g.silt, clay: g.clay, stones: g.cfvo || 0 } } : {}), value: p.length ? p.map((x, i) => `${x[0]}${i ? "" : WRB[x[0]] ? ` (${WRB[x[0]]})` : ""}, ${x[1]}% likely`).join("; ") : t.replace(/\.$/, ""), note: [p.length && t, !t && "No grain-size value at the pin.", "World soil names, 250 m grid. Not a soil classification to IS 1498."].filter(Boolean).join(" ") };
  },
  geology(j) {
    const a = j && j.features && j.features[0] && j.features[0].attributes; if (!a || !(a.index_ || "").trim()) return null;
    const full = s => title(s.trim().replace(/^UNDIFF\.\s*/, "Undifferentiated ").replace(/COASTA\b/, "COASTAL").replace(/\*$/, "…")).replace(/\s*\bSgp\./g, " Supergroup").replace(/\s*\bGp\./g, " Group").replace(/\s*\bFm\./g, " Formation").replace(/ (Group|Supergroup|Formation)\(/g, " $1 (");
    const g = (a.group_ || "").trim(), n = full(a.index_), G = g && !a.index_.includes(g) ? full(g).replace(/ Group$/, "") + " Group" : "";
    return { value: n + (G ? `; ${G}` : ""), note: `Age: ${title(a.age || "not stated").replace(/\s*-\s+|\s+-\s*/g, " to ")}.` + (/ = /.test(n + G) ? " “=” marks names for the same rocks." : "") };
  },
  landform(j) { const a = j && j.features && j.features[0] && j.features[0].attributes, n = a && (a.description_final || "").trim(); return n ? { value: n[0] + n.slice(1).toLowerCase(), note: "" } : null; },
  bhuvan(j) { const a = j && j.features && j.features[0] && j.features[0].properties; if (!a || !a.DESCR_1) return null; const f = s => s.trim().replace(/built\s*-?up/i, "Built-up land"), x = f(a.DESCR_1), y = (a.DESCR_2 || "").trim(); return { value: x + (y && y.toLowerCase() !== x.toLowerCase() ? ", " + y.toLowerCase() : ""), note: "At the pin, 2015-16." }; },
  sentinel(j, year) {
    const c = j && j.histograms && j.histograms[0] && j.histograms[0].counts; if (!c) return null;
    const N = { 1: "water", 2: "trees", 4: "flooded vegetation", 5: "crops", 7: "built-up land", 8: "bare ground", 9: "snow or ice", 11: "grass and scrub" }, r = Object.keys(N).map(k => [N[k], c[k] || 0]), t = r.reduce((s, x) => s + x[1], 0); if (!t) return null;
    const s = r.map(x => [x[0], Math.round(x[1] / t * 100)]).filter(x => x[1] >= 5).sort((p, q) => q[1] - p[1]).slice(0, 4).map(x => `${x[0]} ${x[1]}%`).join(", ");
    return { value: s[0].toUpperCase() + s.slice(1), note: `Share of the land within about 1 km of the pin, ${year}.` };
  },
  power(j) { const v = j && j.properties && j.properties.parameter && j.properties.parameter.PRECTOTCORR; return v && v.ANN > 0 ? { value: Math.round(v.ANN * 365.25), note: "Long-term mean on a coarse grid of about 50 km. It can be far off in hills." } : null; }
};
function visible(f, v) { return !f.show || Object.entries(f.show).every(([k, a]) => a.includes(v[k])); }
const api = { num, km, inGeom, nearGeom, seismicZone, terrainOf, baseline, derive, checks, visible, isGeo, read };
if (typeof module !== "undefined") module.exports = api; else root.Logic = api;
})(typeof window !== "undefined" ? window : globalThis);
