// IHD Scenario Lab page. The controls, the charts and the assistant all call the same
// methods on App.page, so the visitor and the agents share one set of rules.
import {
  THESIS_PARAMS, THESIS_SCENARIOS, PARAM_INFO, COMPARTMENTS, COMPARTMENT_NAMES, MODELS,
  CALIBRATED_PARAMS, CALIBRATED_INITIAL, CALIBRATION_INFO,
  scenarioParams, simulate, summarize, uncertainty, sensitivity, modelInfo, resurgenceYear, round, r0,
} from "./model.js";
import { lineChart, stackedBars } from "./charts.js";

const COLORS = {
  baseline: "#94a3b8",
  scenario: "#be123c",
  band: "#be123c",
  rt: "#7c2d12",
  parts: { S: "#cbd5e1", E: "#fcd34d", I: "#f43f5e", T: "#38bdf8", C: "#7c3aed", R: "#22c55e" },
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "text") node.textContent = String(v);
    else if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const fmt = (v) => Math.round(v).toLocaleString("en-NG");
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * The page object. site-actions.js and the bridge wrap its methods.
 */
export class LabPage {
  constructor(doc) {
    this.doc = doc;
    this.state = { model: "calibrated", prevention: 0, treatment: 0, years: 25, log: true };
    this.bandsFor = null;
    this.bands = null;
    this.bandTimer = null;
  }

  mount() {
    const $ = (s) => this.doc.querySelector(s);
    if (!$("#lab")) return;
    $("#prevention").addEventListener("input", (e) => this.setState({ prevention: Number(e.target.value) / 100 }));
    $("#treatment").addEventListener("input", (e) => this.setState({ treatment: Number(e.target.value) / 100 }));
    for (const b of this.doc.querySelectorAll("[data-years]")) {
      b.addEventListener("click", () => this.setState({ years: Number(b.dataset.years) }));
    }
    $("#log-scale").addEventListener("change", (e) => this.setState({ log: e.target.checked }));
    for (const b of this.doc.querySelectorAll("[data-model]")) {
      b.addEventListener("click", () => this.setState({ model: b.dataset.model }));
    }
    const presets = $("#presets");
    for (const s of THESIS_SCENARIOS) {
      presets.append(el("button", { type: "button", class: "chip-button", "data-preset": s.id, text: s.label, onclick: () => this.setState({ prevention: s.prevention, treatment: s.treatment }) }));
    }
    this.renderModel();
    const params = new URLSearchParams(this.doc.location.search);
    const fromUrl = {
      model: params.get("model") === "thesis" ? "thesis" : "calibrated",
      prevention: params.has("prevention") ? Number(params.get("prevention")) : 0,
      treatment: params.has("treatment") ? Number(params.get("treatment")) : 0,
      years: params.has("years") ? Number(params.get("years")) : 25,
    };
    const ok = summarize(fromUrl);
    this.setState(ok.ok ? fromUrl : {});
  }

  /** What the visitor sees now: the scenario on screen and its headline numbers. */
  getState() {
    const s = this.state;
    return {
      onScreen: summarize({ model: s.model, prevention: s.prevention, treatment: s.treatment, years: s.years }),
      uncertainty: this.bands && this.bandsFor === this.key() ? { r0: this.bands.r0, resurgence: this.bands.resurgence, ihdDeathsPer100kStart: this.bands.ihdDeathsPer100kStart, samples: this.bands.samples } : "still computing or not run",
      thesisScenarios: THESIS_SCENARIOS.map((x) => ({ id: x.id, label: x.label, prevention: x.prevention, treatment: x.treatment })),
    };
  }

  /** Run a scenario without changing the page. */
  runScenario({ model = "calibrated", prevention = 0, treatment = 0, years = 25 }) {
    return summarize({ model, prevention, treatment, years });
  }

  /** Run a scenario and show it on the page. */
  showScenario({ model = "calibrated", prevention = 0, treatment = 0, years = 25 }) {
    const result = summarize({ model, prevention, treatment, years });
    if (!result.ok) return result;
    this.setState({ model, prevention, treatment, years });
    this.doc.querySelector("#lab").scrollIntoView({ behavior: "smooth", block: "start" });
    return result;
  }

  /** Uncertainty for a scenario, without the long time series. */
  runUncertainty({ model = "calibrated", prevention = 0, treatment = 0, years = 25, samples = 150 }) {
    const u = uncertainty({ model, prevention, treatment, years, samples });
    if (!u.ok) return u;
    const last = u.t.length - 1;
    return {
      ok: true, model, prevention, treatment, years, samples: u.samples, ranges: u.ranges,
      r0: u.r0, resurgence: u.resurgence, ihdDeathsPer100kStart: u.ihdDeathsPer100kStart,
      symptomaticPer100kAtHorizon: { p5: Math.round(u.symptomatic.p5[last] * 1e5), p50: Math.round(u.symptomatic.p50[last] * 1e5), p95: Math.round(u.symptomatic.p95[last] * 1e5) },
    };
  }

  modelInfo() {
    return modelInfo();
  }

  key() {
    const s = this.state;
    return `${s.model}|${s.prevention}|${s.treatment}|${s.years}`;
  }

  setState(patch) {
    Object.assign(this.state, patch);
    const s = this.state;
    const $ = (q) => this.doc.querySelector(q);
    $("#prevention").value = Math.round(s.prevention * 100);
    $("#treatment").value = Math.round(s.treatment * 100);
    $("#prevention-out").textContent = s.prevention ? `−${pct(s.prevention)} spread` : "none";
    $("#treatment-out").textContent = s.treatment ? `+${pct(s.treatment)} treatment` : "none";
    $("#log-scale").checked = s.log;
    for (const b of this.doc.querySelectorAll("[data-years]")) b.setAttribute("aria-pressed", String(Number(b.dataset.years) === s.years));
    for (const b of this.doc.querySelectorAll("[data-model]")) b.setAttribute("aria-pressed", String(b.dataset.model === s.model));
    $("#model-note").textContent = s.model === "thesis"
      ? "The thesis model exactly as published: estimated rates, illustrative death counts."
      : "Calibrated to Nigeria's WHO death rate and World Bank birth and death rates. See Calibration below.";
    for (const b of this.doc.querySelectorAll("[data-preset]")) {
      const p = THESIS_SCENARIOS.find((x) => x.id === b.dataset.preset);
      b.setAttribute("aria-pressed", String(p.prevention === s.prevention && p.treatment === s.treatment));
    }
    const url = new URL(this.doc.location.href);
    url.searchParams.set("model", s.model);
    url.searchParams.set("prevention", String(s.prevention));
    url.searchParams.set("treatment", String(s.treatment));
    url.searchParams.set("years", String(s.years));
    history.replaceState(null, "", url.href);
    this.render();
    this.scheduleBands();
  }

  render() {
    const s = this.state;
    const version = MODELS[s.model];
    const every = s.years > 50 ? 0.5 : 0.25;
    const baseRun = simulate({ params: version.params, initial: version.initial, years: s.years, every });
    const params = scenarioParams(s.prevention, s.treatment, version.params);
    const run = simulate({ params, initial: version.initial, years: s.years, every });
    const sum = summarize({ model: s.model, prevention: s.prevention, treatment: s.treatment, years: s.years });
    const baseSum = summarize({ model: s.model, years: s.years });
    this.renderKpis(sum, baseSum);
    this.renderInsight(sum, baseSum);
    const k = 1e5;
    const band = this.bands && this.bandsFor === this.key() ? this.bands : null;
    const isBaseline = !s.prevention && !s.treatment;
    lineChart(this.doc.querySelector("#chart-i"), {
      label: `Symptomatic IHD per 100,000 over ${s.years} years`,
      series: [
        ...(isBaseline ? [] : [{ name: "Baseline", x: baseRun.t, y: baseRun.I.map((v) => v * k), color: COLORS.baseline, dash: "6 5", width: 2 }]),
        { name: isBaseline ? "Baseline" : "Your scenario", x: run.t, y: run.I.map((v) => v * k), color: COLORS.scenario },
      ],
      bands: band ? [{ x: band.t, lo: band.symptomatic.p5.map((v) => v * k), hi: band.symptomatic.p95.map((v) => v * k), color: COLORS.band }] : [],
      yLog: s.log,
      yLogFloor: 0.01,
      xMin: 0, xMax: s.years,
      shade: s.years > 25 && s.model === "thesis" ? { from: 0, to: 25, label: "Thesis horizon (25 years)" } : null,
      vLines: sum.resurgenceYear ? [{ x: sum.resurgenceYear, label: `Rt passes 1 (year ${sum.resurgenceYear})`, color: COLORS.rt }] : [],
      yFormat: (v) => (v >= 1 ? fmt(v) : v.toPrecision(1)),
      tipFormat: (v) => (v >= 10 ? fmt(v) : v.toFixed(2)),
      xFormat: (v) => `${v}y`,
    });
    lineChart(this.doc.querySelector("#chart-rt"), {
      label: "Effective reproduction number Rt over time",
      height: 240,
      series: [
        ...(isBaseline ? [] : [{ name: "Baseline Rt", x: baseRun.t, y: baseRun.Rt, color: COLORS.baseline, dash: "6 5", width: 2 }]),
        { name: isBaseline ? "Baseline Rt" : "Scenario Rt", x: run.t, y: run.Rt, color: COLORS.rt },
      ],
      hLines: [{ y: 1, label: "Rt = 1: above this line, IHD grows", color: "#475569" }],
      xMin: 0, xMax: s.years, yMin: 0,
      shade: s.years > 25 && s.model === "thesis" ? { from: 0, to: 25 } : null,
      yFormat: (v) => v.toFixed(1),
      tipFormat: (v) => v.toFixed(3),
      xFormat: (v) => `${v}y`,
    });
    const last = run.t.length - 1;
    const bl = baseRun.t.length - 1;
    const parts = (r, i) => COMPARTMENTS.map((c) => ({ name: COMPARTMENT_NAMES[c], value: r[c][i], color: COLORS.parts[c] }));
    stackedBars(this.doc.querySelector("#chart-mix"), [
      { label: "Start", parts: parts(run, 0) },
      { label: `Baseline, year ${s.years}`, parts: parts(baseRun, bl) },
      ...(isBaseline ? [] : [{ label: `Scenario, year ${s.years}`, parts: parts(run, last) }]),
    ], "Where people are: share of the population in each group");
    this.renderCompare();
    this.doc.querySelector("#band-status").textContent = band
      ? (s.model === "thesis" ? `Shaded band: 90% of ${band.samples} runs with each estimated rate varied ±25% (births and deaths ±5%).` : `Shaded band: 90% of ${band.samples} runs, each re-calibrated with the death rate ±15%, people living with IHD 0.5–2%, risk-factor share 10–20%, and γ, ψ ±25%.`)
      : "Computing uncertainty band…";
  }

  scheduleBands() {
    clearTimeout(this.bandTimer);
    const key = this.key();
    if (this.bandsFor === key) return;
    this.bandTimer = setTimeout(() => {
      const s = this.state;
      const u = uncertainty({ model: s.model, prevention: s.prevention, treatment: s.treatment, years: s.years, samples: s.years > 50 ? 120 : 160 });
      if (u.ok && this.key() === key) {
        this.bands = u;
        this.bandsFor = key;
        this.render();
      }
    }, 250);
  }

  renderKpis(sum, base) {
    const s = this.state;
    const box = this.doc.querySelector("#kpis");
    const tile = (label, value, note, tone) => el("div", { class: `kpi ${tone || ""}` }, [
      el("div", { class: "kpi-label", text: label }),
      el("div", { class: "kpi-value", text: value }),
      el("div", { class: "kpi-note", text: note }),
    ]);
    const deathsDiff = base.ihdDeathsPer100kStart - sum.ihdDeathsPer100kStart;
    box.replaceChildren(
      tile("Risk propagation number R₀", sum.r0.toFixed(3), sum.endemic ? "Above 1: endemic in the long run" : "Below 1: IHD dies out in the long run", sum.endemic ? "warn" : "good"),
      tile("Rt today", sum.rtStart.toFixed(2), Math.abs(sum.rtStart - 1) < 0.02 ? "About 1: at the tipping point" : sum.rtStart < 1 ? "Below 1: today's burden is falling" : "Above 1: today's burden is growing", Math.abs(sum.rtStart - 1) < 0.02 ? "warn" : sum.rtStart < 1 ? "good" : "warn"),
      tile("Resurgence year", sum.resurgenceYear ? `Year ${sum.resurgenceYear}` : sum.endemic ? (Math.abs(sum.rtStart - 1) < 0.02 && !s.prevention && !s.treatment ? "Now" : "Later") : "None", sum.resurgenceYear ? "When Rt rises back through 1" : sum.endemic ? (Math.abs(sum.rtStart - 1) < 0.02 && !s.prevention && !s.treatment ? "Rt is already about 1 and rising" : `Not within ${sum.years} years, but R₀ is above 1`) : "R₀ below 1: it cannot return", sum.resurgenceYear || sum.endemic ? "warn" : "good"),
      tile(`IHD deaths, ${sum.years} years`, fmt(sum.ihdDeathsPer100kStart), deathsDiff > 0 ? `${fmt(deathsDiff)} fewer than baseline (per 100,000)` : "per 100,000 at the start", deathsDiff > 0 ? "good" : ""),
    );
  }

  renderInsight(sum, base) {
    const s = this.state;
    const parts = [];
    const what = !s.prevention && !s.treatment ? "With no intervention" : `With ${[s.prevention ? `risk-factor spread cut by ${pct(s.prevention)}` : "", s.treatment ? `treatment ${s.treatment >= 1 ? `${(1 + s.treatment).toFixed(1).replace(/\.0$/, "")}×` : `up ${pct(s.treatment)}`}` : ""].filter(Boolean).join(" and ")}`;
    parts.push(`${what}, R₀ is ${sum.r0.toFixed(2)}.`);
    if (sum.endemic && Math.abs(sum.rtStart - 1) < 0.02) {
      parts.push(`Rt is about 1 today: heart disease in Nigeria is at a tipping point. As the population grows, Rt rises to ${sum.rtEnd.toFixed(2)} by year ${s.years}, so the burden grows with it.`);
    } else if (sum.endemic && sum.resurgenceYear) {
      parts.push(`Symptomatic IHD falls to its lowest around year ${sum.lowestSymptomatic.year}, but Rt rises back through 1 in year ${sum.resurgenceYear}, so it returns.`);
    } else if (sum.endemic) {
      parts.push(`Rt stays below 1 for these ${s.years} years, so today's burden keeps falling, but R₀ above 1 means IHD would return later. Try a longer horizon.`);
    } else {
      parts.push("R₀ is below 1, so even as the population grows, IHD cannot sustain itself: this scenario prevents the resurgence.");
    }
    if (s.prevention || s.treatment) {
      parts.push(`Over ${s.years} years it averts about ${fmt(base.ihdDeathsPer100kStart - sum.ihdDeathsPer100kStart)} IHD deaths per 100,000 people compared with doing nothing.`);
    }
    this.doc.querySelector("#insight").textContent = parts.join(" ");
  }

  renderCompare() {
    const years = this.state.years;
    const body = this.doc.querySelector("#compare-body");
    const model = this.state.model;
    const base = summarize({ model, years });
    body.replaceChildren(...THESIS_SCENARIOS.map((sc) => {
      const r = summarize({ model, prevention: sc.prevention, treatment: sc.treatment, years });
      const active = sc.prevention === this.state.prevention && sc.treatment === this.state.treatment;
      return el("tr", { class: active ? "active" : null }, [
        el("td", {}, [el("button", { type: "button", class: "link-button", text: sc.label, onclick: () => this.setState({ prevention: sc.prevention, treatment: sc.treatment }) })]),
        el("td", { text: r.r0.toFixed(3) }),
        el("td", { text: r.resurgenceYear ? `Year ${r.resurgenceYear}` : r.endemic ? "Later / ongoing" : "None" }),
        el("td", { text: fmt(r.ihdDeathsPer100kStart) }),
        el("td", { text: sc.id === "baseline" ? "—" : fmt(base.ihdDeathsPer100kStart - r.ihdDeathsPer100kStart) }),
      ]);
    }));
    this.doc.querySelector("#compare-years").textContent = String(years);
  }

  renderModel() {
    const params = this.doc.querySelector("#param-body");
    if (params) {
      params.replaceChildren(...Object.entries(THESIS_PARAMS).map(([k, v]) => el("tr", {}, [
        el("td", { class: "sym", text: PARAM_INFO[k].symbol }),
        el("td", { text: PARAM_INFO[k].meaning }),
        el("td", { class: "num", text: String(v) }),
        el("td", {}, [el("span", { class: `tag ${PARAM_INFO[k].kind}`, text: PARAM_INFO[k].source })]),
      ])));
    }
    const sens = sensitivity(THESIS_PARAMS);
    const bars = this.doc.querySelector("#sens-bars");
    if (bars) {
      const entries = ["Lambda", "mu", "beta2", "beta1", "tau", "delta", "gamma"].map((k) => [k, sens[k]]);
      bars.replaceChildren(...entries.map(([k, v]) => el("div", { class: "sens-row" }, [
        el("span", { class: "sym", text: PARAM_INFO[k].symbol }),
        el("span", { class: "sens-track" }, [el("span", { class: `sens-fill ${v < 0 ? "neg" : "pos"}`, style: `width:${Math.min(100, Math.abs(v) * 48)}%` })]),
        el("span", { class: "num", text: `${v > 0 ? "+" : ""}${v.toFixed(4)}` }),
      ])));
    }
    const cal = this.doc.querySelector("#calibration-body");
    if (cal) {
      const p = CALIBRATED_PARAMS;
      const i = CALIBRATED_INITIAL;
      cal.replaceChildren(
        el("p", { text: CALIBRATION_INFO.method }),
        el("h4", { text: "Data it reproduces" }),
        el("ul", { class: "tight" }, CALIBRATION_INFO.targets.map((t) => el("li", {}, [el("strong", { text: `${t.what}: ` }), `${t.value}. `, el("a", { href: t.url, text: t.source })]))),
        el("h4", { text: "Assumptions (no citable Nigerian figure found)" }),
        el("ul", { class: "tight" }, CALIBRATION_INFO.assumptions.map((a) => el("li", {}, [el("strong", { text: `${a.what}: ` }), `${a.value}. ${a.why}`]))),
        el("h4", { text: "Resulting values (thesis value in brackets)" }),
        el("div", { class: "table-wrap" }, [el("table", { class: "params" }, [
          el("thead", {}, [el("tr", {}, [el("th"), el("th", { text: "Calibrated" }), el("th", { text: "Thesis" })])]),
          el("tbody", {}, ["delta", "tau", "beta1", "beta2", "Lambda", "mu", "gamma", "psi"].map((k) => el("tr", {}, [
            el("td", { class: "sym", text: PARAM_INFO[k].symbol }), el("td", { class: "num", text: String(round(p[k], 4)) }), el("td", { class: "num muted", text: String(THESIS_PARAMS[k]) }),
          ]))),
        ])]),
        el("p", { class: "small muted", text: `Starting shares: S ${(i.S * 100).toFixed(1)}%, E ${(i.E * 100).toFixed(0)}%, I ${(i.I * 100).toFixed(2)}%, T ${(i.T * 100).toFixed(2)}%, C ${(i.C * 100).toFixed(2)}%. R₀ = ${r0(p).toFixed(2)}; Rt starts at 1.00. Tests check that it reproduces 34.9 IHD deaths per 100,000 in its first year.` }),
      );
    }
    const r0el = this.doc.querySelector("#r0-exact");
    if (r0el) r0el.textContent = sens.r0.toFixed(11);
    const nu = this.doc.querySelector("#network-url");
    if (nu) nu.textContent = new URL(LabPage.NETWORK_NAME, this.doc.baseURI).href;
  }
}

LabPage.NETWORK_NAME = "ihd_scenario_lab";

export class App {
  static page = typeof document !== "undefined" ? new LabPage(document) : null;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => App.page.mount());
  else App.page.mount();
}

export { resurgenceYear, round };
