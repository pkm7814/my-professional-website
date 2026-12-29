/* Recommendations. Choices ("rec") are pre-selected; soil values and strengths ("sug") are only shown until the engineer accepts them.
   basis "code" cites a clause, "judge" is engineering judgement written for this tool. */
(function (root) {
const rad = d => d * Math.PI / 180, num = v => (v === "" || v == null || !isFinite(+v)) ? null : +v;
const FINE = ["ML", "CL", "OL", "MI", "CI", "OI", "MH", "CH", "OH", "Pt"], WELL = ["GW", "GM", "GC", "SW", "SM", "SC"];
const NAME = { ggu: "uniaxial geogrid", ggb: "biaxial geogrid", wgt: "woven geotextile", ngt: "reinforced non-woven composite" };

/* Trial horizontal force to hold a planar wedge through the toe, dry cohesionless fill. Per metre run. */
function wedgeForce(H, beta, phi, g, q, FS, kh) {
  const pd = Math.atan(Math.tan(rad(phi)) / FS), cb = beta >= 90 ? 0 : 1 / Math.tan(rad(beta)); let T = 0, th = 0;
  for (let t = 5; t < beta; t += .25) { const w = (1 / Math.tan(rad(t)) - cb) * (g * H * H / 2 + q * H), f = w * (Math.tan(rad(t) - pd) + kh); if (rad(t) - pd < 1.5 && f > T) { T = f; th = t; } }
  return { T, th };
}
const GRADES = [40, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000];

/* Reduction factors for one product, upper end of each range. null when polyester is outside its pH range. */
function rfOf(R, type, poly, fs, ph) {
  const gg = type === "ggu" || type === "ggb", id = R.rf.ID[gg ? "gg_" + poly : type][fs][1];
  const d = poly === "PET" ? (ph === "out" ? null : R.rf.D[gg ? "gg_PET" : "gt_PET"][ph]) : R.rf.D.olefin[1];
  return d == null ? null : { cr: R.rf.CR[poly][1], id, d, all: R.rf.CR[poly][1] * id * d };
}
/* Options ranked for primary layers: a type must suit the duty, then the lowest combined factor wins. */
function geosynthetics(R, c, strict) {
  const list = [];
  for (const [t, ps] of [["ggu", ["PET", "HDPE"]], ["ggb", ["PP"]], ["wgt", ["PET", "PP"]], ["ngt", ["PET"]]]) for (const p of ps) {
    const f = rfOf(R, t, p, c.fsize, c.ph); let fit = 0, why = "";
    if (!f) { fit = -9; why = "Polyester is outside its tested pH range."; }
    else if (t === "ggu") { fit = 3; why = p === "PET" ? "Strength runs in the main direction, for primary layers." : "Same duty, but creeps more. Use where soil pH rules out polyester."; }
    else if (t === "ggb") { fit = 1; why = "Best as short secondary layers near the face."; }
    else if (t === "wgt") { fit = c.steep ? 2 : 2.5; why = c.wrap ? "Holds fine fill in a wrap-around face." : "Suits fine fill and lower strengths."; }
    else { fit = c.fineWet ? 3.5 : .5; why = c.fineWet ? "Drains wet fine-grained fill as well as reinforcing it." : "Useful where the fill is fine and wet."; }
    list.push({ type: t, poly: p, rf: strict ? null : f && f.all, fit, why, name: NAME[t][0].toUpperCase() + NAME[t].slice(1) + ", " + p });
  }
  return list.sort((a, b) => b.fit - a.fit || (a.rf || 99) - (b.rf || 99));
}

/* Soil group from the grain sizes read at the pin. Fines are silt + clay, stones above 2 mm; close to, not the same as, the IS 1498 sieves. */
function groupOf(t) {
  const m = 1 - t.stones / 100, fines = (t.silt + t.clay) * m, sand = t.sand * m;
  if (fines >= 50) return t.clay >= 40 ? "CH" : t.clay >= 15 ? "CL" : "ML";
  return (t.stones > sand ? "G" : "S") + (fines < 12 ? "P" : t.clay >= 20 ? "C" : "M");
}
function recommend(R, site, g, set, strict) {
  const n = k => num(g(k)), ter = site && site.terrain, H = n("H"), be = n("beta"), z = g("zone"), rain = site && site.rain && typeof site.rain.value === "number" ? site.rain.value : null;
  const hill = ter === "hilly", J = (k, v, why) => set(k, v, null, why, "rec", "judge"), C = (k, v, src, why) => set(k, v, src, why, "rec", "code"), S = (k, v, src, why, basis, alt) => set(k, v, src, why, "sug", basis || (src ? "table" : "judge"), alt);
  const D = site && site.record && root.RSS_SITES ? root.RSS_SITES[site.record] : null, B = R.typical;
  // geometry
  if (ter) { S("beta", ter === "plain" ? 45 : 60, null, ter === "plain" ? "45° needs no facing on well-graded fill. Go steeper only if land width is short." : "Common compromise where width is short. Must stay under 70°."); }
  S("i", 0, null, "Level road top. Use the measured ground slope where a hill rises behind the crest.");
  J("toe", hill ? "2" : "level", hill ? "Ground usually falls away below a hill road. Check against the section survey." : "Level ground assumed for this terrain.");
  const tall = H > R.catB_H.v;
  C("bench", tall ? "berms" : "none", "IS18591", tall ? "Over 10 m high: benches give access and carry catch-water drains (cl. 44.1). The 10 m trigger is this tool's judgement." : "Benches are optional in cl. 44.1 and add little under 10 m.");
  if (H) J("bH", Math.round(H / Math.max(2, Math.ceil(H / 6)) * 100) / 100, "Equal lifts of about 6 m or less. The code gives no figure.");
  J("bW", 1.5, "Room for a drain and foot access. The code gives no figure for slopes.");
  // water and drainage
  const wet = ter === "coastal" ? "sub" : hill && (rain == null || rain > 1000) ? "seep" : H && n("dw") != null && n("dw") < H ? "seep" : "dry";
  const unk = !!site && !(site.water && site.water.shallow != null) && (n("dw") == null || n("dw") === H); // no record and no level entered
  J("wcond", wet, { sub: "Coastal or riverine site: check flood level and drawdown.", seep: hill ? "Hill cut with monsoon seepage." : "The water table lies within the slope height.", dry: unk ? "No water level is known here, so this is only a starting choice. Change it once a borehole shows water." : "The water table is below the slope." }[wet]);
  const w = g("wcond"), fineFill = FINE.includes(g("bf_cls")) || n("bf_fines") > 15, needD = w !== "dry" || hill || rain > 1000 || fineFill || unk;
  C("drainOn", needD ? "yes" : "no", "IS18591", needD ? unk && w === "dry" && !hill && !(rain > 1000) && !fineFill ? "The water level is not known here, so drains are the cautious choice (cl. 43.13)." : "Water, hill seepage, high rainfall or fine fill calls for drains (cl. 43.13)." + (rain != null ? ` Rainfall here is about ${Math.round(rain)} mm a year.` : "") : "Dry, free-draining and low rainfall. Surface drains are still good practice.");
  J("drains", w === "sub" || w === "drawdown" ? ["basal", "pipe", "surface"] : needD ? ["chimney", "basal", "pipe", "surface"] : ["surface"], "Drain behind and below the fill, collect in pipes, and keep crest water off the face.");
  // soils
  const tx = site && site.soil && site.soil.tex, at = tx ? groupOf(tx) : null, cls = at || (D ? D.cls : { hilly: "GM", rolling: "SM", plain: "ML", coastal: "SP" }[ter]), cw = at ? `From the grain sizes read at the pin in Part 1: sand ${tx.sand}%, silt ${tx.silt}%, clay ${tx.clay}%, stones ${tx.stones}%. They are a model of the top metre, so confirm with a borehole.${D && D.cls !== at ? ` The district record points to ${D.cls}.` : ""}` : D ? D.clsWhy : "Typical for this terrain type only.";
  if (cls) { S("rt_cls", cls, null, cw); S("fn_cls", cls, null, cw); }
  S("bf_cls", hill || ter === "rolling" ? "GM" : "SM", "IS18591", "Granular fill with some fines that can meet Table 5. Confirm that a borrow source exists.", "judge");
  for (const p of ["bf", "rt", "fn"]) {
    const sp = g(p + "_cls") === "SP", t = sp ? B.SM : B[g(p + "_cls")]; if (!t) continue;
    const gd = (t[0] + t[1]) / 2 * 9.81, wo = (t[2] + t[3]) / 200, m = (sp ? " The table read has no SP row, so its SM row is used." : "") + " Typical of compacted soil in this group; natural ground can be weaker.";
    S(p + "_g", Math.round(gd * (1 + wo) * 2) / 2, "UFC", "Mid-range dry unit weight at optimum moisture." + m);
    S(p + "_gs", Math.round((gd * (1 - 1 / 2.65) + 9.81) * 2) / 2, "UFC", "From the same dry unit weight with a grain specific gravity of 2.65." + m);
    if (p !== "bf" && t[4] != null) { S(p + "_phi", t[4], "UFC", "Table value for " + g(p + "_cls") + "." + m); S(p + "_c", FINE.includes(g(p + "_cls")) ? t[5] : 0, "UFC", FINE.includes(g(p + "_cls")) ? "Saturated cohesion from the table." + m : "Taken as zero for sands and gravels, on the cautious side."); }
  }
  S("test", w !== "dry" || FINE.includes(g("rt_cls")) ? "cu" : "ds", "IS2720", w !== "dry" ? "Water is present, so effective strength with pore pressure is needed." : FINE.includes(g("rt_cls")) ? "Fine-grained soil drains slowly, so pore pressure must be measured in the test." : "Suits free-draining soil.", "judge");
  // reinforcement
  J("ph", "mid", "Most natural soils. Test the fill: saline, lime-treated or ash fill can lie outside this range.");
  J("fsize", /^G/.test(g("bf_cls") || "G") ? "coarse" : "fine", /^G/.test(g("bf_cls") || "G") ? "Gravelly fill damages geosynthetics more during placing." : "Sandy or finer fill.");
  const arid = rain != null && rain < 750, water = w === "sub" || w === "drawdown", steep = be > R.steepDeg.v;
  if (be) {
    if (!steep) C("face", WELL.includes(g("bf_cls")) || !g("bf_cls") ? "veg" : "wrap", "IS18591", WELL.includes(g("bf_cls")) || !g("bf_cls") ? "45° or flatter in well-graded fill: facing is not generally needed (cl. 40.2, 43.10). Use an erosion mat and grass." : "Poorly graded or fine fill needs a facing even at 45° or flatter (cl. 43.10).");
    else if (water) C("face", "gabion", "IS18591", "Listed for steep slopes (cl. 43.10.4). Stone resists scour and drains freely.");
    else if (arid || rain == null) C("face", "mesh", "IS18591", (arid ? "Low rainfall: grass may not survive, and wrap-around lasts only with healthy vegetation" : "Rainfall is not on record, so vegetation cannot be relied on") + " (cl. 43.12.2).");
    else C("face", "wrap", "IS18591", "Enough rain to keep vegetation alive, which wrap-around needs (cl. 43.12.2).");
  }
  const geo = geosynthetics(R, { fsize: g("fsize") || "coarse", ph: g("ph") || "mid", steep, wrap: g("face") === "wrap", fineWet: fineFill && w !== "dry" }, strict), top = geo[0];
  set("rtype", top.type, "IS18591", top.why + (strict ? " Allowed by cl. 42.1. The code gives no ranking, so the choice among allowed types is judgement." : ` Lowest combined reduction factor among suitable types: ${top.rf.toFixed(1)}. Type is allowed by cl. 42.1.`), "rec", "code");
  const own = geo.filter(x => x.type === g("rtype"))[0]; if (own) set("poly", own.poly, strict ? null : "FHWA43", own.type === "ggu" && own.poly === "PET" ? "Polyester creeps least of the three polymers, so more of the strength can be used." : own.why, "rec", strict ? "judge" : "table");
  S("RFw", 1.1, null, "For layers covered within days. Take the certified value for longer exposure.", "judge", true);
  S("Lw", R.reembed.v, "IS18591", "Minimum return into the fill (cl. 43.12.2.3).", "code");
  const o = {};
  if (H && be && n("bf_phi") && n("Sv")) {
    const ga = n("bf_g") || 20, q = (n("qL") || 0) + (n("qD") || 0), qe = (n("qL") || 0) * (n("qSeis") || 0) + (n("qD") || 0), st = wedgeForce(H, be, n("bf_phi"), ga, q, 1.4, 0), kh = root.RSS_Z && z ? root.RSS_Z[z] / 2 : 0, se = wedgeForce(H, be, n("bf_phi"), ga, qe, 1.1, kh);
    const T = Math.max(st.T, se.T), k = H > 6 ? 1.5 : 1, Tm = T * n("Sv") / H * k, rf = ["RFcr", "RFid", "RFd"].reduce((a, x) => a * (n(x) || 1), 1) * (n("RFw") || 1.1);
    o.size = { st: st.T, se: se.T, Tm, need: Tm * rf, gov: se.T > st.T ? "seismic" : "static" };
    if (Tm > 0 && ["RFcr", "RFid", "RFd"].every(x => n(x) >= 1)) { const gr = GRADES.find(x => x >= Tm * rf); const why = `Trial size only. Dry planar wedge, ${o.size.gov} case: ${T.toFixed(0)} kN/m in total, ${Tm.toFixed(1)} kN/m in the most loaded layer. Part 5 must confirm it.`; if (gr) S("Tult", gr, null, why, "judge", true); S("Tst", Math.ceil(Tm / 5) * 5, null, why, "judge", true); }
  }
  // loads and category
  S("qD", 12, null, "About 0.55 m of pavement at 22 kN/m³. Use the real crust thickness.");
  J("tc", n("rt_c") > 0 && !strict ? "auto" : "no", strict ? "No IS clause for crack depth was found, so none is assumed. Enter a depth if cracks are seen on site." : n("rt_c") > 0 ? "Retained soil has cohesion, so a crack can open." : "No cohesion, so no crack.");
  J("tcw", w !== "dry" || rain > 1000 ? "yes" : "no", "Follows the water condition and rainfall.");
  const B2 = tall || ["IV", "V"].includes(z);
  C("cat", B2 ? "B" : "A", "IS18591", B2 ? "Height over 10 m or Seismic Zone IV or V (cl. 13)." : "Up to 10 m high in Zone II or III (cl. 13).");
  J("inv", g("cat") === "B" ? (hill ? ["bh", "geo", "cu", "pz"] : ["bh", "cu", "pz"]) : ["bh"], "Category B needs investigation beyond the standard set. The exact list is this tool's judgement.");
  if (H) S("bhd", Math.round(Math.min(4 * H, 30) * 10) / 10, "IS18591", "Hillside structures: lesser of four times the height and 30 m (Table 2).", "code");
  J("imp", hill && ["IV", "V"].includes(z) ? "yes" : "no", "Hill roads in high seismic zones are often the only access. Your department decides.");
  J("adv", ["IV", "V"].includes(z) && (g("imp") === "yes" || H > 30) ? (H > 30 ? "fem" : "newmark") : "none", ["IV", "V"].includes(z) ? "The code asks for a more advanced method on important slopes (cl. 43.9.3) but names none. Newmark gives a displacement to judge." : "Pseudo-static analysis is enough in Zones II and III.");
  o.geo = geo; return o;
}
const api = { recommend, groupOf, geosynthetics, wedgeForce, rfOf };
if (typeof module !== "undefined") module.exports = api; else root.Reco = api;
})(typeof window !== "undefined" ? window : globalThis);
