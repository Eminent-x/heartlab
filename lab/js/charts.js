// Small SVG line charts with uncertainty bands, reference lines and a hover readout.
// No third-party scripts: the spec asks agent sites to keep other JavaScript off the page,
// because it could read the visitor's key.

const NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

function niceTicks(min, max, count = 5) {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || mag * 10;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

/**
 * Draw a line chart into a container, replacing what was there.
 *
 * :param container: The element to draw into.
 * :param spec.series: [{name, x[], y[], color, dash?, width?}]
 * :param spec.bands: [{x[], lo[], hi[], color}]
 * :param spec.yLog: Use a log scale.
 * :param spec.hLines: [{y, label, color}]
 * :param spec.vLines: [{x, label, color}]
 * :param spec.shade: {from, to, label} region on the x axis.
 * :param spec.yFormat / xFormat: Tick formatters.
 * :param spec.label: Accessible description.
 */
export function lineChart(container, spec) {
  const width = 720;
  const height = spec.height || 300;
  const m = { top: 16, right: 18, bottom: 34, left: 58 };
  const w = width - m.left - m.right;
  const h = height - m.top - m.bottom;
  const xs = spec.series.flatMap((s) => s.x);
  const xMin = spec.xMin ?? Math.min(...xs);
  const xMax = spec.xMax ?? Math.max(...xs);
  const ysRaw = [
    ...spec.series.flatMap((s) => s.y),
    ...(spec.bands || []).flatMap((b) => [...b.lo, ...b.hi]),
    ...(spec.hLines || []).map((l) => l.y),
  ].filter((v) => Number.isFinite(v) && (!spec.yLog || v > 0));
  let yMin = spec.yMin ?? Math.min(...ysRaw);
  let yMax = spec.yMax ?? Math.max(...ysRaw);
  if (spec.yLog) {
    yMin = Math.max(spec.yLogFloor ?? 0.1, yMin);
    yMin = 10 ** Math.floor(Math.log10(yMin));
    yMax = 10 ** Math.ceil(Math.log10(yMax));
  } else {
    const pad = (yMax - yMin) * 0.08 || 1;
    yMin = spec.yMin ?? Math.max(0, yMin - pad);
    yMax = spec.yMax ?? yMax + pad;
  }
  const sx = (v) => m.left + ((v - xMin) / (xMax - xMin)) * w;
  const sy = spec.yLog
    ? (v) => m.top + h - ((Math.log10(Math.max(v, yMin)) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin))) * h
    : (v) => m.top + h - ((v - yMin) / (yMax - yMin)) * h;
  const fy = spec.yFormat || ((v) => v.toLocaleString());
  const fx = spec.xFormat || ((v) => String(v));

  const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": spec.label || "Chart", class: "chart-svg" });
  if (spec.shade) {
    const x0 = sx(Math.max(xMin, spec.shade.from));
    const x1 = sx(Math.min(xMax, spec.shade.to));
    svg.append(svgEl("rect", { x: x0, y: m.top, width: Math.max(0, x1 - x0), height: h, class: "chart-shade" }));
    if (spec.shade.label) svg.append(svgEl("text", { x: x0 + 6, y: m.top + 14, class: "chart-note" }, spec.shade.label));
  }
  const yTicks = spec.yLog
    ? Array.from({ length: Math.round(Math.log10(yMax) - Math.log10(yMin)) + 1 }, (_, i) => yMin * 10 ** i)
    : niceTicks(yMin, yMax, 5);
  for (const t of yTicks) {
    svg.append(svgEl("line", { x1: m.left, x2: m.left + w, y1: sy(t), y2: sy(t), class: "chart-grid" }));
    svg.append(svgEl("text", { x: m.left - 8, y: sy(t) + 4, "text-anchor": "end", class: "chart-tick" }, fy(t)));
  }
  for (const t of niceTicks(xMin, xMax, 6)) {
    svg.append(svgEl("text", { x: sx(t), y: m.top + h + 22, "text-anchor": "middle", class: "chart-tick" }, fx(t)));
  }
  svg.append(svgEl("line", { x1: m.left, x2: m.left + w, y1: m.top + h, y2: m.top + h, class: "chart-axis" }));
  for (const band of spec.bands || []) {
    let d = "";
    band.x.forEach((x, i) => { d += `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(band.hi[i]).toFixed(1)}`; });
    for (let i = band.x.length - 1; i >= 0; i -= 1) d += `L${sx(band.x[i]).toFixed(1)},${sy(band.lo[i]).toFixed(1)}`;
    svg.append(svgEl("path", { d: `${d}Z`, fill: band.color, opacity: 0.16 }));
  }
  for (const line of spec.hLines || []) {
    svg.append(svgEl("line", { x1: m.left, x2: m.left + w, y1: sy(line.y), y2: sy(line.y), stroke: line.color || "currentColor", "stroke-dasharray": "5 4", class: "chart-ref" }));
    if (line.label) svg.append(svgEl("text", { x: m.left + w - 4, y: sy(line.y) - 6, "text-anchor": "end", class: "chart-note" }, line.label));
  }
  for (const line of spec.vLines || []) {
    if (line.x < xMin || line.x > xMax) continue;
    svg.append(svgEl("line", { x1: sx(line.x), x2: sx(line.x), y1: m.top, y2: m.top + h, stroke: line.color || "currentColor", "stroke-dasharray": "3 3", class: "chart-ref" }));
    if (line.label) svg.append(svgEl("text", { x: sx(line.x) + 5, y: m.top + h - 8, class: "chart-note" }, line.label));
  }
  for (const s of spec.series) {
    const d = s.x.map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(s.y[i]).toFixed(1)}`).join("");
    svg.append(svgEl("path", { d, fill: "none", stroke: s.color, "stroke-width": s.width || 2.5, "stroke-dasharray": s.dash || "", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }
  // Hover readout: a crosshair and the values of each series at the nearest x.
  const cross = svgEl("line", { y1: m.top, y2: m.top + h, class: "chart-cross", visibility: "hidden" });
  const tip = svgEl("g", { visibility: "hidden" });
  const tipBox = svgEl("rect", { rx: 6, class: "chart-tip" });
  const tipText = svgEl("text", { class: "chart-tip-text" });
  tip.append(tipBox, tipText);
  svg.append(cross, tip);
  const hit = svgEl("rect", { x: m.left, y: m.top, width: w, height: h, fill: "transparent" });
  svg.append(hit);
  const ref = spec.series[0];
  const move = (event) => {
    const box = svg.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * width;
    const xv = xMin + ((px - m.left) / w) * (xMax - xMin);
    let i = 0;
    let best = Infinity;
    ref.x.forEach((x, j) => { const dd = Math.abs(x - xv); if (dd < best) { best = dd; i = j; } });
    const X = sx(ref.x[i]);
    cross.setAttribute("x1", X); cross.setAttribute("x2", X); cross.setAttribute("visibility", "visible");
    tipText.replaceChildren();
    const lines = [`${spec.xTitle || "Year"} ${fx(Math.round(ref.x[i] * 10) / 10)}`, ...spec.series.map((s) => `${s.name}: ${(spec.tipFormat || fy)(s.y[Math.min(i, s.y.length - 1)])}`)];
    lines.forEach((text, k) => tipText.append(svgEl("tspan", { x: 10, dy: k ? 16 : 18 }, text)));
    const tw = Math.max(...lines.map((l) => l.length)) * 7 + 20;
    const th = lines.length * 16 + 10;
    tipBox.setAttribute("width", tw); tipBox.setAttribute("height", th);
    const tx = X + 12 + tw > width ? X - tw - 12 : X + 12;
    tip.setAttribute("transform", `translate(${tx},${m.top + 6})`);
    tip.setAttribute("visibility", "visible");
  };
  hit.addEventListener("pointermove", move);
  hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.setAttribute("visibility", "hidden"); });
  container.replaceChildren(svg);
}

/**
 * Draw horizontal stacked bars, one per row, each segment a share of the row's total.
 *
 * :param rows: [{label, parts: [{name, value, color}]}]
 */
export function stackedBars(container, rows, label) {
  const width = 720;
  const rowH = 38;
  const left = 130;
  const height = rows.length * (rowH + 18) + 10;
  const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label, class: "chart-svg" });
  rows.forEach((row, r) => {
    const y = 8 + r * (rowH + 18);
    const total = row.parts.reduce((s, p) => s + p.value, 0) || 1;
    svg.append(svgEl("text", { x: 0, y: y + rowH / 2 + 5, class: "chart-tick strong" }, row.label));
    let x = left;
    for (const part of row.parts) {
      const pw = ((width - left - 4) * part.value) / total;
      if (pw <= 0) continue;
      const seg = svgEl("rect", { x, y, width: Math.max(0, pw - 2), height: rowH, rx: 3, fill: part.color });
      seg.append(svgEl("title", {}, `${part.name}: ${((part.value / total) * 100).toFixed(1)}%`));
      svg.append(seg);
      if (pw > 54) svg.append(svgEl("text", { x: x + 8, y: y + rowH / 2 + 5, class: "chart-seg" }, `${((part.value / total) * 100).toFixed(0)}%`));
      x += pw;
    }
  });
  container.replaceChildren(svg);
}
