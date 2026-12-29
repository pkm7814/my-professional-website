/* Data adapters. Each returns {value, note, src, status}.
   status: "record" (bundled, cited), "live" (read from an official map at the pin), "model" (worldwide
   model or satellite estimate at the pin), "estimate", "none". An item may also carry page, link and also (the CGWB district record).
   Set a URL in config.js to replace a bundled dataset with a live service. */
window.Adapters = (function () {
  const C = window.RSS_CONFIG;
  async function getJSON(url) {
    const k = new AbortController(), t = setTimeout(() => k.abort(), C.timeoutMs);
    try { const r = await fetch(url, { signal: k.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }
  async function live(name, q) {
    const u = C.endpoints[name]; if (!u) return null;
    try {
      const j = await getJSON(u + (u.includes("?") ? "&" : "?") + new URLSearchParams(q));
      return { value: j.value, note: String(j.note || ""), src: j.sourceId || null, shallow: j.shallow, status: "live" };
    } catch (e) { return null; }
  }
  async function elevation(lat, lon) {
    const g = window.google && google.maps && google.maps.ElevationService;
    if (g) try {
      const r = await new google.maps.ElevationService().getElevationForLocations({ locations: [{ lat, lng: lon }] });
      return { v: Math.round(r.results[0].elevation), src: "GOOGLE" };
    } catch (e) { /* fall through to the open service */ }
    try { const j = await getJSON(`${C.elevationUrl}?latitude=${lat}&longitude=${lon}`); return { v: Math.round(j.elevation[0]), src: "COPDEM" }; }
    catch (e) { /* daily limit or no network: read the terrain tiles */ }
    try { const h = await grid(12); return { v: Math.round(await h(lat, lon)), src: "TERTILE" }; } catch (e) { return null; }
  }
  /* Ground heights from open terrain tiles (Terrarium PNG: height = R*256 + G + B/256 - 32768) */
  const tiles = {};
  function tile(z, x, y) {
    const k = [z, x, y].join("/"); return tiles[k] = tiles[k] || (async () => {
      const c = new AbortController(), t = setTimeout(() => c.abort(), C.timeoutMs); let r; try { r = await fetch(`${C.terrainUrl}/${k}.png`, { signal: c.signal }); if (!r.ok) throw new Error("HTTP " + r.status); r = await r.blob(); } finally { clearTimeout(t); }
      const b = await createImageBitmap(r, { colorSpaceConversion: "none", premultiplyAlpha: "none" }), v = document.createElement("canvas"); v.width = v.height = 256; const g = v.getContext("2d", { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, 256, 256).data;
    })().catch(e => { delete tiles[k]; throw e; });
  }
  async function grid(z) { return async (lat, lon) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180), X = Math.floor((lon + 180) / 360 * n), Y = Math.floor((.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n), d = await tile(z, X >> 8, Y >> 8), i = ((Y & 255) * 256 + (X & 255)) * 4; return d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; }; }
  /* Terrain type from the mean ground slope within 1 km (IRC cross-slope classes) and the sea within 5 km. */
  async function terrain(lat, lon) {
    const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110570;
    async function sample(h, step, n) { const jobs = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) jobs.push(h(lat + i * step / ky, lon + j * step / kx)); return Promise.all(jobs); }
    const slope = (a, step, n) => { const w = 2 * n + 1, s = []; for (let i = 1; i < w - 1; i++) for (let j = 1; j < w - 1; j++) if (Math.hypot(i - n, j - n) * step <= 1050) s.push(Math.hypot(a[(i + 1) * w + j] - a[(i - 1) * w + j], a[i * w + j + 1] - a[i * w + j - 1]) / (2 * step) * 100); return s.reduce((p, q) => p + q, 0) / s.length; };
    let pct, sea = false, z0 = null, src = "TERTILE";
    try {
      const a = await sample(await grid(12), 90, 12); pct = slope(a, 90, 12); z0 = a[(a.length - 1) / 2];
      if (z0 <= 30) { const b = await sample(await grid(10), 500, 10); sea = b.filter(x => x <= 0).length / b.length >= .02; }
    } catch (e) {
      const la = [], lo = [], n = 4, st = 250; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { la.push((lat + i * st / ky).toFixed(5)); lo.push((lon + j * st / kx).toFixed(5)); }
      try { const r = await getJSON(`${C.elevationUrl}?latitude=${la}&longitude=${lo}`); if (!r.elevation || r.elevation.length !== 81) return null; pct = slope(r.elevation, st, n); src = "COPDEM"; } catch (x) { return null; }
    }
    return { ...Logic.terrainOf(pct, sea), pct, src };
  }
  /* Map services asked at the pin. Each item has its own source; a service that does not answer is left out, never guessed. */
  const S = C.services, LULC = { "Andaman and Nicobar Islands": "AN", "Andhra Pradesh": "AP", "Arunachal Pradesh": "AR", "Assam": "AS", "Bihar": "BR", "Chandigarh": "CH", "Chhattisgarh": "CG", "Delhi": "DL", "Goa": "GA", "Gujarat": "GJ", "Haryana": "HR", "Himachal Pradesh": "HP", "Jammu and Kashmir": "JK", "Jharkhand": "JH", "Karnataka": "KA", "Kerala": "KL", "Lakshadweep": "LD", "Madhya Pradesh": "MP", "Maharashtra": "MH", "Manipur": "MN", "Meghalaya": "ML", "Mizoram": "MZ", "Nagaland": "NL", "Odisha": "OD", "Puducherry": "PY", "Punjab": "PB", "Rajasthan": "RJ", "Sikkim": "SK", "Tamil Nadu": "TN", "Telangana": "TS", "Tripura": "TR", "Uttar Pradesh": "UP", "Uttarakhand": "UK", "West Bengal": "WB" };
  const quiet = u => getJSON(u).catch(() => null), hit = (x, src, link, status) => x && { ...x, src, link, status: status || "live" };
  const esri = (url, f, lat, lon) => `${url}/query?` + new URLSearchParams({ geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", inSR: 4326, spatialRel: "esriSpatialRelIntersects", outFields: f, returnGeometry: false, f: "json" });
  const viewer = (id, lat, lon) => `https://www.arcgis.com/apps/mapviewer/index.html?layers=${id}&center=${lon},${lat}&level=11`;
  const at = {
    async soil(lat, lon) {
      const a = `${S.soil}/classification/query?lon=${lon}&lat=${lat}&number_classes=5`, b = `${S.soil}/properties/query?lon=${lon}&lat=${lat}&property=sand&property=silt&property=clay&property=cfvo&depth=60-100cm&value=mean`;
      return hit(Logic.read.soil(...await Promise.all([quiet(a), quiet(b)])), "SOILGRIDS", a, "model");
    },
    async geology(lat, lon) { return hit(Logic.read.geology(await quiet(esri(S.geology, "index_,age,supergroup,group_", lat, lon))), "GSI_GEO", viewer("51e82cc8f0d54848b230e9631ab6ef2e", lat, lon)); },
    async physio(lat, lon) { return hit(Logic.read.landform(await quiet(esri(S.landform, "description_final", lat, lon))), "GSI_GM", viewer("b1ce81193ada4bd4a12dda6649b3530e", lat, lon)); },
    async cover(lat, lon, state) {
      const c = LULC[state], d = .001;
      if (c) { const L = `lulc:${c}_LULC50K_1516`, u = f => `${S.cover}?` + new URLSearchParams({ SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo", LAYERS: L, QUERY_LAYERS: L, SRS: "EPSG:4326", BBOX: [lon - d, lat - d, lon + d, lat + d].map(x => x.toFixed(5)), WIDTH: 101, HEIGHT: 101, X: 50, Y: 50, INFO_FORMAT: f }), r = hit(Logic.read.bhuvan(await quiet(u("application/json"))), "BHUVAN", u("text/plain")); if (r) return r; }
      const y = 2024, ky = 1 / 110.57, kx = 1 / (111.32 * Math.cos(lat * Math.PI / 180)), v = `${S.cover2}/computeHistograms?` + new URLSearchParams({ geometryType: "esriGeometryEnvelope", geometry: JSON.stringify({ xmin: lon - kx, ymin: lat - ky, xmax: lon + kx, ymax: lat + ky, spatialReference: { wkid: 4326 } }), time: `${Date.UTC(y, 0, 1)},${Date.UTC(y, 11, 31)}`, f: "json" });
      return hit(Logic.read.sentinel(await quiet(v), y), "S2LC", "", "model");
    },
    async rain(lat, lon) { const u = `${S.rain}?parameters=PRECTOTCORR&community=AG&longitude=${lon}&latitude=${lat}&format=JSON`; return hit(Logic.read.power(await quiet(u)), "POWER", u, "model"); }
  };
  const seen = {}; // one pin is asked once in a visit; a failed answer is asked again
  const ask = (n, lat, lon, st) => { const k = [n, lat, lon, st].join(); return seen[k] = seen[k] || at[n](lat, lon, st).then(r => { if (!r) delete seen[k]; return r; }, () => { delete seen[k]; return null; }); };
  /* loc: {state, district, lat, lon, terrain}; D: loaded data files */
  async function fetchSite(loc, D) {
    const id = Object.keys(D.sites).find(k => D.sites[k].state === loc.state && D.sites[k].district === loc.district);
    const s = id && D.sites[id], src = "CGWB_" + id, q = { lat: loc.lat, lon: loc.lon, state: loc.state, district: loc.district }, la = +(+loc.lat).toFixed(5), lo = +(+loc.lon).toFixed(5);
    const own = ["soil", "geology", "water", "rain", "cover", "seismic"].map(n => live(n, q)), normal = (D.rain[loc.state] || {})[loc.district];
    const [soil, geology, water, rain, cover, seis, pSoil, pGeo, pLand, pCover, pRain] = await Promise.all([...own, ask("soil", la, lo), ask("geology", la, lo), ask("physio", la, lo), ask("cover", la, lo, loc.state), normal ? null : ask("rain", la, lo)]);
    const rec = (value, note) => value == null ? { value: null, status: "none" } : { value, note: note || "", src, page: s.page, status: "record" };
    /* The item's own source leads; the CGWB district record is shown beside it, or alone when the service is silent. */
    const both = (x, r) => !x ? (r.value == null ? { ...r, note: "The map service gave no answer here. Try “Fetch again”." } : { ...r, note: (r.note ? r.note + " " : "") + "The map service did not answer, so this is the district record." }) : r.value == null ? x : { ...x, also: r };
    const rng = a => a ? `${a[0]} to ${a[1]} m` : null;
    let w = { value: null, status: "none" };
    if (s) w = s.dwPre ? { value: `${rng(s.dwPre)} before monsoon, ${rng(s.dwPost)} after`, shallow: Math.min(s.dwPre[0], s.dwPost[0]), note: s.dwNote, src, page: s.page, status: "record" } : { value: "No district range on record", note: s.dwNote, src, page: s.page, status: "record" };
    const z = Logic.seismicZone(D.seismic, loc.state, loc.lat, loc.lon);
    let sz = { ...z, value: z.zone && `Zone ${z.zone}, Z = ${D.seismic.Z[z.zone].toFixed(2)}`, note: z.basis, src: "PIB", status: z.zone ? (z.confirm ? "estimate" : "record") : "none" };
    if (seis && D.seismic.Z[seis.value]) sz = { ...seis, zone: seis.value, basis: seis.note, confirm: false, near: z.near, value: `Zone ${seis.value}, Z = ${D.seismic.Z[seis.value].toFixed(2)}` };
    const imd = normal ? { value: normal, note: "Normal for the district, 1951 to 2000.", src: "IMD", status: "record" } : pRain, r = rec(s && s.rain, s && s.rainNote);
    return {
      record: id || null, page: s ? s.page : "", terrain: loc.terrain, seismic: sz, water: water || w,
      soil: soil || both(pSoil, rec(s && s.soil)), geology: geology || both(pGeo, rec(s && s.geology)), rain: rain || both(imd, r),
      cover: cover || both(pCover, rec(s && s.cover)), physio: both(pLand, rec(s && s.physio))
    };
  }
  /* Place search. Bundled post offices and towns answer first; the online service is asked only on request. */
  const cache = {}, key = s => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const file = n => cache[n] = cache[n] || fetch("data/places/" + n + ".json").then(r => { if (!r.ok) throw new Error(n); return r.json(); }).catch(e => { delete cache[n]; throw e; });
  async function places(state) { const j = await file(state.toLowerCase().replace(/[^a-z0-9]+/g, "-")); return j.p.map(p => ({ name: p[0], pin: p[1], lat: p[2], lon: p[3], district: j.d[p[4]], state, k: p[5], pop: p[6] })); }
  async function search(q, loc, D) {
    const c = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*°?\s*N?[,\s]+(-?\d+(?:\.\d+)?)\s*°?\s*E?\s*$/i);
    if (c && !D.inIndia(+c[1], +c[2])) return Object.assign([], { foreign: `${c[1]}, ${c[2]}` });
    if (c) return [{ name: `${c[1]}°N, ${c[2]}°E`, sub: "Coordinates", lat: +c[1], lon: +c[2], pinIt: true }];
    const Q = key(q); if (Q.length < 2) return [];
    const near = loc.state ? await places(loc.state) : [], ind = await file("india");
    const all = near.concat(ind.p.map(p => { const [s, d] = ind.a[p[4]].split("|"); return { name: p[0], pin: p[1], lat: p[2], lon: p[3], state: s, district: d, k: 1, pop: p[5] }; }).filter(p => p.state !== loc.state));
    const num = /^\d+$/.test(Q), sc = [];
    for (const f of D.districts.features) { const { s, d } = f.properties; if (key(d).startsWith(Q)) sc.push([s === loc.state || !loc.state ? -3 : key(d) === Q ? 1 : 5, { name: d + " district", sub: s, state: s, district: d, area: true }]); }
    for (const p of all) { const k = key(p.name), hit = num ? p.pin.startsWith(Q) : k === Q ? 0 : k.startsWith(Q) ? 1 : Q.length > 3 && k.includes(Q) ? 2 : false; if (hit === false) continue; sc.push([(num ? 0 : hit) * 4 + (p.district === loc.district && p.state === loc.state ? 0 : p.state === loc.state ? 1 : 2.5) - (p.pop ? .8 : p.k ? .4 : 0), p]); }
    const seen = new Set(), out = [];
    for (const [, p] of sc.sort((a, b) => a[0] - b[0])) { const u = p.name + p.district; if (seen.has(u)) continue; seen.add(u); out.push({ ...p, sub: p.sub || `${p.district}, ${p.state}${p.pin ? ", PIN " + p.pin : ""}` }); if (out.length === 8) break; }
    return out;
  }
  async function online(q, D) {
    if (window.google && google.maps && google.maps.importLibrary) { const { Geocoder } = await google.maps.importLibrary("geocoding"), r = await new Geocoder().geocode({ address: q, region: "IN", componentRestrictions: { country: "IN" } }); return r.results.slice(0, 6).map(x => ({ name: x.formatted_address, sub: "Google", lat: x.geometry.location.lat(), lon: x.geometry.location.lng() })); }
    const j = await getJSON("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", countrycodes: "in", limit: 6 }));
    const mine = j.map(x => ({ name: x.display_name, sub: "OpenStreetMap", lat: +x.lat, lon: +x.lon })).filter(x => D.inIndia(x.lat, x.lon)); if (mine.length) return mine;
    await new Promise(r => setTimeout(r, 1100)); // the free service allows one request a second
    const w = (await getJSON("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "jsonv2", limit: 1, "accept-language": "en" }))).filter(x => !D.inIndia(+x.lat, +x.lon));
    return Object.assign([], { foreign: w.length ? w[0].display_name : "" });
  }
  /* One village by name, asked once when it is chosen and has no bundled position. */
  async function village(name, loc) {
    try { const j = await getJSON("https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q: `${name}, ${loc.district}, ${loc.state}`, format: "jsonv2", countrycodes: "in", limit: 1 })); return j.length ? { lat: +j[0].lat, lon: +j[0].lon, how: "OpenStreetMap" } : null; } catch (e) { return null; }
  }
  /* Best known position of a tehsil or village inside a district. */
  async function locate(loc, names, villages) {
    const p = (await places(loc.state)).filter(x => x.district === loc.district), hit = names && p.filter(x => key(x.name) === key(names)).sort((a, b) => b.k - a.k)[0];
    if (hit) return { lat: hit.lat, lon: hit.lon, how: hit.name };
    if (!villages) return null;
    const set = new Set(villages.map(key)), m = p.filter(x => set.has(key(x.name))); if (m.length < 3) return null;
    const mid = k => m.map(x => x[k]).sort((a, b) => a - b)[m.length >> 1]; return { lat: mid("lat"), lon: mid("lon"), how: m.length + " of its villages" };
  }
  return { elevation, terrain, fetchSite, search, online, village, locate, places };
})();
