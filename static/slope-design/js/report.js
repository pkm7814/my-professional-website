/* PDF report. Sections hold any of: rows [label, value, source], table {head, rows, w}, figs, paras. */
window.Report = (function () {
  const T = s => String(s == null ? "" : s).replace(/→/g, "to").replace(/∑/g, "Σ");
  const NAVY = [23, 62, 110], INK = [24, 33, 45], MUTE = [88, 100, 116], LINE = [205, 212, 222], OK = [21, 105, 58], BAD = [176, 30, 30];
  function save(name, blob) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
  }
  /* A drawing on the page becomes a picture: copy the computed colours into the SVG, then paint it on white. */
  async function picture(svg, px = 1500) {
    const c = svg.cloneNode(true), a = [svg, ...svg.querySelectorAll("*")], b = [c, ...c.querySelectorAll("*")], [, , w, h] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    a.forEach((e, i) => { const s = getComputedStyle(e); ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-size", "font-family", "text-anchor", "paint-order"].forEach(k => b[i].style.setProperty(k, s.getPropertyValue(k))); });
    c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.setAttribute("width", w); c.setAttribute("height", h);
    const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(c)); await im.decode();
    const k = document.createElement("canvas"); k.width = px; k.height = Math.round(px * h / w); const g = k.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, k.width, k.height); g.drawImage(im, 0, 0, k.width, k.height);
    return { data: k.toDataURL("image/jpeg", .93), ratio: h / w };
  }
  function pdf(x) {
    const d = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true }), W = 210, M = 16, CW = W - 2 * M, BOT = 278; let y = 0;
    for (const s of ["normal", "bold"]) { d.addFileToVFS("ss-" + s + ".ttf", REPORT_FONTS[s]); d.addFont("ss-" + s + ".ttf", "ss", s); }
    const font = (s, z, c) => { d.setFont("ss", s); d.setFontSize(z); d.setTextColor(...c); }, lh = z => z * .3528 * 1.28;
    const page = () => { d.addPage(); y = 20; }, room = h => { if (y + h > BOT) page(); };
    d.setProperties({ title: "Reinforced soil slope design report", author: "Online design tool", subject: x.place });
    d.setFillColor(...NAVY); d.rect(0, 0, W, 36, "F"); font("bold", 19, [255, 255, 255]); d.text("Reinforced Soil Slope Design Report", M, 15);
    font("normal", 11.5, [222, 231, 243]); d.text(T(x.place), M, 22.5); d.text(T(x.when), M, 28.5); d.text(T(x.site), W - M, 28.5, { align: "right" }); y = 44;
    font("normal", 10.5, INK); const nt = d.splitTextToSize(T(x.notice), CW - 8), nh = nt.length * lh(10.5) + 6; d.setFillColor(253, 243, 224); d.rect(M, y, CW, nh, "F"); d.text(nt, M + 4, y + 6.3); y += nh + 3;
    const head = (t, need) => { room(16 + (need || 0)); y += 5; font("bold", 14, NAVY); d.text(T(t), M, y); y += 2; d.setDrawColor(...NAVY); d.setLineWidth(.4); d.line(M, y, W - M, y); d.setLineWidth(.2); y += 5.5; };
    const para = t => { font("normal", 10.5, INK); const a = d.splitTextToSize(T(t), CW), k = lh(10.5); if (a.length < 8) room(a.length * k); a.forEach(l => { room(k); d.text(l, M, y); y += k; }); y += 1.6; };
    const row = c => {
      const xs = [M, M + 60, M + 122], w = [57, 59, CW - 122], z = [10.5, 10.5, 9.5], st = ["normal", "bold", "normal"], col = [INK, INK, MUTE];
      const L = c.map((t, i) => { font(st[i], z[i], col[i]); return t ? d.splitTextToSize(T(t), w[i]) : []; }), h = Math.max(...L.map((a, i) => a.length * lh(z[i]))) + 1.6;
      room(h); L.forEach((a, i) => { if (a.length) { font(st[i], z[i], col[i]); d.text(a, xs[i], y, { lineHeightFactor: 1.28 }); } }); y += h; d.setDrawColor(...LINE); d.line(M, y - 3.6, W - M, y - 3.6); y += 1;
    };
    const table = t => { // a cell may be text, or [text, "ok" | "bad"]
      const sum = t.w.reduce((a, b) => a + b), ws = t.w.map(a => a / sum * CW), xs = ws.map((_, i) => M + ws.slice(0, i).reduce((a, b) => a + b, 0)), z = t.z || 10.5;
      const line = (r, hd) => {
        const L = r.map((c, i) => { font(hd ? "bold" : "normal", hd ? z - .5 : z, INK); return d.splitTextToSize(T(Array.isArray(c) ? c[0] : c), ws[i] - 3); }), h = Math.max(...L.map(a => a.length)) * lh(z) + 2.6;
        if (y + h > BOT) { page(); if (!hd) line(t.head, true); }
        if (hd) { d.setFillColor(232, 238, 247); d.rect(M, y - 4.4, CW, h, "F"); }
        L.forEach((a, i) => { const c = Array.isArray(r[i]) ? r[i][1] : ""; font(hd || c ? "bold" : "normal", hd ? z - .5 : z, c === "ok" ? OK : c === "bad" ? BAD : INK); d.text(a, xs[i] + 1.5, y, { lineHeightFactor: 1.28 }); });
        y += h; if (!hd) { d.setDrawColor(...LINE); d.line(M, y - 4.4, W - M, y - 4.4); }
      };
      room(24); y += 1; line(t.head, true); t.rows.forEach(r => line(r)); y += 2;
    };
    const keyH = f => (f.key && f.key.length ? 5.5 : 0) + (f.title ? 6 : 0);
    const fig = (f, x0, w, y0) => {
      let q = y0; if (f.title) { font("bold", 11, INK); d.text(T(f.title), x0, q + 1); q += 5; }
      const h = w * f.ratio; d.addImage(f.data, "JPEG", x0, q, w, h, undefined, "FAST"); q += h + 3.5; let kx = x0;
      (f.key || []).forEach(k => { const c = k[1].match(/[\d.]+/g).map(Number); d.setDrawColor(c[0], c[1], c[2]); d.setLineWidth(1); d.line(kx, q - 1.2, kx + 5, q - 1.2); d.setLineWidth(.2); font("normal", 9.5, INK); d.text(T(k[0]), kx + 6.5, q); kx += 11 + d.getTextWidth(T(k[0])); });
    };
    const figs = s => {
      if (s.wide) return s.figs.forEach(f => { const h = CW * f.ratio, w = h > 105 ? CW * 105 / h : CW, H = w * f.ratio + keyH(f) + 5; room(H); fig(f, M, w, y); y += H; });
      const w = (CW - 8) / 2; for (let i = 0; i < s.figs.length; i += 2) { const p = s.figs.slice(i, i + 2), H = Math.max(...p.map(f => w * f.ratio + keyH(f))) + 6; room(H); p.forEach((f, k) => fig(f, M + k * (w + 8), w, y)); y += H; }
    };
    const body = s => { (s.lead || []).forEach(para); if (s.table) table(s.table); (s.rows || []).forEach(row); if (s.figs && s.figs.length) figs(s); (s.paras || []).forEach(para); };
    x.sections.forEach(s => { if (s.newPage && y > 60) page(); head(s.title, s.figs && s.figs.length && !(s.lead || s.table || (s.rows || []).length) ? 60 : 8); body(s); });
    const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); font("normal", 9, MUTE); d.text(`Page ${i} of ${n}`, W - M, 289, { align: "right" }); d.text("Automatic result for design study. A qualified engineer must check it before use.", M, 289); }
    return { blob: d.output("blob"), pages: n };
  }
  return { save, pdf, picture };
})();
