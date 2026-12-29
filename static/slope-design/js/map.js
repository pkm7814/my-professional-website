/* Map adapter. createMap() gives {setPin, showDistrict, showState, showIndia, kind}. Google Maps when a key is set, otherwise Leaflet. */
window.createMap = async function (el, D, cb) {
  const key = window.RSS_CONFIG.googleMapsKey;
  if (key) try { return await googleMap(el, D, cb, key); } catch (e) { cb.notice("Google Maps did not load. Check the key and its website restriction. Showing the open map."); el.textContent = ""; }
  return leafletMap(el, D, cb);
};
function bbox(fs) {
  let a = [180, 90, -180, -90];
  const w = c => typeof c[0] === "number" ? (a = [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[0]), Math.max(a[3], c[1])]) : c.forEach(w);
  fs.forEach(f => w(f.geometry.coordinates)); return a;
}
const pick = (D, s, d) => D.districts.features.filter(f => f.properties.s === s && (!d || f.properties.d === d));
/* A sheet over the region with the chosen area cut out, so only that area shows. */
function maskOf(fs, google) {
  const area = r => r.reduce((a, p, i) => i ? a + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : 0, 0), box = [[40, -10], [120, -10], [120, 50], [40, 50], [40, -10]];
  const holes = fs.flatMap(f => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => area(p[0]) > 0 ? p[0].slice().reverse() : p[0]));
  return { type: "Feature", properties: { mask: true }, geometry: { type: "Polygon", coordinates: [box, ...holes] } };
}
const INDIA = [[6.2, 67.6], [37.4, 97.8]];
function leafletMap(el, D, cb) {
  const css = n => { const e = document.createElement("i"); e.style.color = `var(${n})`; el.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const m = L.map(el, { center: [22.5, 82], zoom: 4, minZoom: 3, maxZoom: 18, zoomSnap: .25, preferCanvas: true, maxBounds: INDIA, maxBoundsViscosity: 1 });
  const home = () => m.fitBounds(INDIA, { animate: false }); home();
  const floor = () => { const at = m.getZoom() <= m.getMinZoom() + .01; m.options.minZoom = 1; const z = Math.min(m.getBoundsZoom(INDIA), 5); m.setMinZoom(z); if (at) home(); };
  m.attributionControl.setPrefix(false);
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 18 });
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { attribution: "Imagery © Esri", maxZoom: 18 });
  let ok = false, bad = 0, places = [];
  [osm, sat].forEach(t => { t.on("tileload", () => { if (ok) return; ok = true; cb.notice(""); labels.remove(); }); t.on("tileerror", () => { if (!ok && ++bad === 3) cb.notice("Street and satellite tiles are not reachable here, so the map shows boundaries and post office towns only."); }); });
  osm.addTo(m); L.control.layers({ Street: osm, Satellite: sat }, null, { collapsed: false }).addTo(m); L.control.scale({ imperial: false }).addTo(m);
  L.geoJSON(D.districts, { interactive: false, style: () => ({ color: css("--mapline"), weight: .7, fillColor: css("--mapfill"), fillOpacity: .25 }) }).addTo(m);
  /* The tool uses Indian Standards, so everything outside India is covered. */
  L.geoJSON(maskOf([D.india]), { interactive: false, style: () => ({ stroke: false, fillColor: css("--sunk"), fillOpacity: 1 }) }).addTo(m);
  L.geoJSON(D.india, { interactive: false, style: () => ({ color: css("--mapline"), weight: 1.4, fill: false }) }).addTo(m);
  const labels = L.layerGroup().addTo(m), india = D.seismic.towns.map(t => [t[0], t[3], t[4]]);
  /* Place names are drawn only while street tiles are missing, thinned so they do not overlap. */
  function label() {
    labels.clearLayers(); if (ok) return;
    const used = [], size = m.getSize(), src = places.length ? places : m.getZoom() >= 6 ? india : [];
    for (const t of src) { const q = m.latLngToContainerPoint([t[1], t[2]]); if (q.x < 0 || q.y < 0 || q.x > size.x || q.y > size.y || used.some(u => Math.abs(u.x - q.x) < 95 && Math.abs(u.y - q.y) < 20)) continue; used.push(q); if (used.length > 60) break; L.circleMarker([t[1], t[2]], { radius: 2.5, color: css("--ink"), weight: 1, fillOpacity: 1, interactive: false }).bindTooltip(t[0], { permanent: true, direction: "right", className: "town", offset: [4, 0] }).addTo(labels); }
  }
  m.on("moveend", label);
  let hi = null;
  const pin = L.marker([23, 82], { draggable: true, keyboard: true, title: "Construction site. Drag to move.", icon: L.divIcon({ className: "pin", html: '<svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true"><path d="M14 37C14 37 26 21 26 13.5a12 12 0 1 0-24 0C2 21 14 37 14 37z" fill="#c2410c" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.5" fill="#fff"/></svg>', iconSize: [28, 38], iconAnchor: [14, 37] }) });
  pin.on("dragend", () => { const p = pin.getLatLng(); cb.pin(p.lat, p.lng); });
  m.on("click", e => cb.pin(e.latlng.lat, e.latlng.lng));
  new ResizeObserver(() => { m.invalidateSize(); floor(); }).observe(el);
  const fit = (fs, z) => { const b = bbox(fs); m.fitBounds([[b[1], b[0]], [b[3], b[2]]], { padding: [16, 16], maxZoom: z || 11 }); };
  return {
    kind: "leaflet",
    lock(v) { v ? pin.dragging && pin.dragging.disable() : pin.dragging && pin.dragging.enable(); },
    setPin(a, b, go) { pin.setLatLng([a, b]).addTo(m); if (go || !m.getBounds().contains([a, b])) m.setView([a, b], Math.max(m.getZoom(), 9)); },
    clearPin() { pin.remove(); },
    focus(a, b, z) { m.setView([a, b], z || 12); },
    setPlaces(p) { places = p; label(); },
    showArea(s, d, move) {
      if (hi) hi.remove(); hi = null; m.setMaxBounds(INDIA); const fs = s ? pick(D, s, d) : []; if (!fs.length) { if (move) home(); return; }
      hi = L.layerGroup([L.geoJSON(maskOf(fs), { interactive: false, style: () => ({ stroke: false, fillColor: css("--card"), fillOpacity: .94 }) }), L.geoJSON({ type: "FeatureCollection", features: fs }, { interactive: false, style: () => ({ color: css("--accent"), weight: d ? 3 : 1.4, fill: false }) })]).addTo(m);
      const b = bbox(fs), px = (b[2] - b[0]) * .35 + .05, py = (b[3] - b[1]) * .35 + .05; if (move) fit(fs);
      m.setMaxBounds([[b[1] - py, b[0] - px], [b[3] + py, b[2] + px]]);
    }
  };
}
async function googleMap(el, D, cb, key) {
  if (!(window.google && google.maps)) await new Promise((ok, no) => {
    window.__gm = ok; window.gm_authFailure = () => cb.notice("Google rejected the map key. Check billing and the website restriction.");
    const s = document.createElement("script"); s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=__gm&region=IN&v=quarterly`;
    s.onerror = no; document.head.append(s); setTimeout(() => no(new Error("timeout")), 12000);
  });
  const { Map } = await google.maps.importLibrary("maps"), { Marker } = await google.maps.importLibrary("marker");
  await google.maps.importLibrary("elevation");
  const GI = { latLngBounds: { south: INDIA[0][0], west: INDIA[0][1], north: INDIA[1][0], east: INDIA[1][1] }, strictBounds: false };
  const m = new Map(el, { center: { lat: 23, lng: 82 }, zoom: 4, mapTypeId: "hybrid", streetViewControl: false, restriction: GI, gestureHandling: "cooperative" });
  const pin = new Marker({ draggable: true, title: "Construction site. Drag to move." });
  let locked = false;
  pin.addListener("dragend", () => { const p = pin.getPosition(); cb.pin(p.lat(), p.lng()); });
  m.addListener("click", e => cb.pin(e.latLng.lat(), e.latLng.lng()));
  m.data.setStyle(f => f.getProperty("mask") ? { clickable: false, strokeWeight: 0, fillColor: "#ffffff", fillOpacity: .9 } : { clickable: false, strokeColor: "#ffb020", strokeWeight: 3, fillOpacity: 0 });
  return {
    kind: "google", lock(v) { locked = v; pin.setDraggable(!v); },
    setPin(a, b, go) { const p = { lat: a, lng: b }; pin.setPosition(p); pin.setMap(m); if (go || !(m.getBounds() && m.getBounds().contains(p))) { m.setCenter(p); m.setZoom(Math.max(m.getZoom(), 9)); } },
    clearPin() { pin.setMap(null); },
    focus(a, b, z) { m.setCenter({ lat: a, lng: b }); m.setZoom(z || 12); },
    setPlaces() {},
    showArea(s, d, move) {
      m.data.forEach(f => m.data.remove(f)); const fs = s ? pick(D, s, d) : []; if (!fs.length) { m.setOptions({ restriction: GI }); if (move) { m.setCenter({ lat: 23, lng: 82 }); m.setZoom(4); } return; }
      m.data.addGeoJson({ type: "FeatureCollection", features: [maskOf(fs), ...fs] }); const b = bbox(fs), px = (b[2] - b[0]) * .35 + .05, py = (b[3] - b[1]) * .35 + .05;
      m.setOptions({ restriction: { latLngBounds: { west: b[0] - px, south: b[1] - py, east: b[2] + px, north: b[3] + py }, strictBounds: false } });
      if (move) m.fitBounds({ west: b[0], south: b[1], east: b[2], north: b[3] });
    }
  };
}
