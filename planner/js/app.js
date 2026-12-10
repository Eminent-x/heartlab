// Campaign Planner page. The plan builder, the scorecard and the assistant all go through
// App.page, so the visitor and the agents share one set of rules.
import { LEVERS, combine, defaultPlan, validatePlan, scorecard } from "./plan.js";

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "text") node.textContent = String(v);
    else if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "checked" || k === "value") node[k] = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const naira = (v) => `₦${Math.round(v).toLocaleString("en-NG")}`;
const nairaShort = (v) => (v >= 1e9 ? `₦${(v / 1e9).toFixed(2)} billion` : v >= 1e6 ? `₦${(v / 1e6).toFixed(1)} million` : naira(v));
const pct = (v) => `${Math.round(v * 1000) / 10}%`;

export class PlannerPage {
  constructor(doc) {
    this.doc = doc;
    this.plan = defaultPlan();
    this.card = null;
  }

  mount() {
    if (!this.doc.querySelector("#plan")) return;
    this.renderLevers();
    const $ = (s) => this.doc.querySelector(s);
    $("#plan-years").addEventListener("change", (e) => this.update({ years: Number(e.target.value) }));
    $("#plan-pop").addEventListener("change", (e) => this.update({ population: Number(String(e.target.value).replace(/[, ]/g, "")) }));
    $("#score-button").addEventListener("click", () => this.askLab());
    this.renderSummary();
  }

  /** The plan as the page shows it, with its combined levers. */
  getPlan() {
    const c = combine(this.plan);
    return {
      name: this.plan.name,
      years: this.plan.years,
      population: this.plan.population,
      prevention: c.prevention,
      treatment: c.treatment,
      totalCostNaira: c.totalCostM * 1e6,
      components: c.chosen.map((x) => ({ name: x.name, kind: x.kind, effect: x.effect, costNaira: x.costM * 1e6 })),
      scorecard: this.card,
      labPage: this.doc.querySelector("#lab-link")?.href || null,
      howToScore: `Ask the IHD Scenario Lab to run two scenarios with its calibrated model over ${this.plan.years} years: the baseline (prevention 0, treatment 0) and this plan (prevention ${c.prevention}, treatment ${c.treatment}).`,
    };
  }

  /** Change the plan from the assistant: years, population, or levers on or off. */
  setPlan({ years, population, levers }) {
    const next = structuredClone(this.plan);
    if (years !== undefined) next.years = years;
    if (population !== undefined) next.population = population;
    for (const [id, on] of Object.entries(levers || {})) {
      if (!next.levers[id]) return { ok: false, reason: `Unknown component "${id}". Use one of: ${LEVERS.map((l) => l.id).join(", ")}.` };
      next.levers[id].on = Boolean(on);
    }
    const check = validatePlan(next);
    if (!check.ok) return check;
    this.plan = next;
    this.card = null;
    this.renderLevers();
    this.renderSummary();
    return { ok: true, ...this.getPlan() };
  }

  /** Show the lab's results as a scorecard, after checking they match this plan. */
  recordLabResult(result) {
    const r = scorecard(this.plan, result);
    if (!r.ok) return r;
    this.card = r.scorecard;
    this.renderScorecard();
    this.doc.querySelector("#scorecard").scrollIntoView({ behavior: "smooth", block: "start" });
    return { ok: true, scorecard: this.card };
  }

  update(patch) {
    const next = { ...structuredClone(this.plan), ...patch };
    const check = validatePlan(next);
    const status = this.doc.querySelector("#plan-status");
    if (!check.ok) {
      status.textContent = check.reason;
      this.renderInputs();
      return;
    }
    status.textContent = "";
    this.plan = next;
    this.card = null;
    this.renderSummary();
  }

  renderInputs() {
    this.doc.querySelector("#plan-years").value = String(this.plan.years);
    this.doc.querySelector("#plan-pop").value = this.plan.population.toLocaleString("en-NG");
  }

  renderLevers() {
    const box = this.doc.querySelector("#levers");
    box.replaceChildren(...["prevention", "treatment"].map((kind) => el("fieldset", { class: "lever-group" }, [
      el("legend", { text: kind === "prevention" ? "Prevention: cut the spread of risk factors" : "Healthcare: treat more people, sooner" }),
      ...LEVERS.filter((l) => l.kind === kind).map((l) => {
        const s = this.plan.levers[l.id];
        const id = `lever-${l.id}`;
        return el("div", { class: `lever ${s.on ? "on" : ""}` }, [
          el("label", { class: "lever-name", for: id }, [
            el("input", { type: "checkbox", id, checked: s.on, onchange: (e) => { const p = structuredClone(this.plan); p.levers[l.id].on = e.target.checked; this.update({ levers: p.levers }); this.renderLevers(); } }),
            el("span", {}, [el("strong", { text: l.name }), el("span", { class: "small muted", text: ` ${l.note}` })]),
          ]),
          el("label", { class: "lever-field" }, [
            el("span", { class: "small muted", text: kind === "prevention" ? "Cuts spread by" : "Raises treatment by" }),
            el("span", { class: "with-unit" }, [el("input", { type: "number", min: 0, max: 60, step: 1, value: String(Math.round(s.effect * 100)), "aria-label": `${l.name} effect in percent`, onchange: (e) => { const p = structuredClone(this.plan); p.levers[l.id].effect = Number(e.target.value) / 100; this.update({ levers: p.levers }); } }), el("span", { text: "%" })]),
          ]),
          el("label", { class: "lever-field" }, [
            el("span", { class: "small muted", text: "Cost (₦ million)" }),
            el("input", { type: "number", min: 0, step: 10, value: String(s.costM), "aria-label": `${l.name} cost in naira millions`, onchange: (e) => { const p = structuredClone(this.plan); p.levers[l.id].costM = Number(e.target.value); this.update({ levers: p.levers }); } }),
          ]),
        ]);
      }),
    ])));
  }

  renderSummary() {
    this.renderInputs();
    const c = combine(this.plan);
    const box = this.doc.querySelector("#plan-summary");
    box.replaceChildren(
      el("div", { class: "sum" }, [el("span", { class: "sum-label", text: "Prevention (cut in spread)" }), el("span", { class: "sum-value", text: pct(c.prevention) })]),
      el("div", { class: "sum" }, [el("span", { class: "sum-label", text: "Treatment rate increase" }), el("span", { class: "sum-value", text: pct(c.treatment) })]),
      el("div", { class: "sum" }, [el("span", { class: "sum-label", text: "Total cost" }), el("span", { class: "sum-value", text: nairaShort(c.totalCostM * 1e6) })]),
    );
    this.doc.querySelector("#request-preview").textContent = `Calibrated model: run the baseline and a plan with prevention ${c.prevention} and treatment ${c.treatment} over ${this.plan.years} years.`;
    this.renderScorecard();
  }

  renderScorecard() {
    const box = this.doc.querySelector("#scorecard-body");
    if (!this.card) {
      box.replaceChildren(el("p", { class: "muted", text: "No score yet. Ask the IHD Scenario Lab to score this plan: its result will appear here." }));
      return;
    }
    const s = this.card;
    const tile = (label, value, note, tone) => el("div", { class: `kpi ${tone || ""}` }, [el("div", { class: "kpi-label", text: label }), el("div", { class: "kpi-value", text: value }), el("div", { class: "kpi-note", text: note })]);
    box.replaceChildren(
      el("div", { class: "kpis" }, [
        tile("R₀ before → after", `${s.r0Before.toFixed(2)} → ${s.r0After.toFixed(2)}`, s.stopsResurgence ? "Below 1: heart disease cannot come back" : "Still above 1: it returns later", s.stopsResurgence ? "good" : "warn"),
        s.stopsResurgence
          ? tile("Resurgence", "Prevented", "R₀ below 1: heart disease cannot return", "good")
          : tile("Resurgence", s.resurgenceAfter ? `Year ${s.resurgenceAfter}` : "Later", s.resurgenceAfter ? (s.resurgenceBefore ? `Without the plan: year ${s.resurgenceBefore}` : "When Rt rises back through 1") : `Not within ${s.years} years, but R₀ is above 1: try 100 years`, "warn"),
        tile(`Deaths averted, ${s.years} years`, s.deathsAverted.toLocaleString("en-NG"), `${s.deathsAvertedPer100k.toLocaleString("en-NG")} per 100,000 × ${s.population.toLocaleString("en-NG")} people`, "good"),
        tile("Cost per death averted", s.costPerDeathAvertedNaira ? naira(s.costPerDeathAvertedNaira) : "—", `Total ${nairaShort(s.totalCostNaira)}`, ""),
      ]),
      el("p", { class: "small muted", text: `Scored by the IHD Scenario Lab, another site, with your consent: prevention ${s.prevention}, treatment ${s.treatment}. ${s.note}` }),
    );
  }

  /** Hand the scoring request to this page's assistant, which asks the lab. */
  askLab() {
    const input = this.doc.querySelector("#ns-input");
    const send = this.doc.querySelector("#ns-send");
    const status = this.doc.querySelector("#score-status");
    if (!input || !send) {
      status.textContent = "The assistant is not ready. Set up your AI model in the settings below, then try again.";
      return;
    }
    input.value = "Score my current campaign plan with the IHD Scenario Lab and show the scorecard.";
    send.click();
    status.textContent = "Sent to the assistant below. Approve the consent card to let it ask the lab.";
    this.doc.querySelector("#assistant").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

PlannerPage.NETWORK_NAME = "heart_campaign_planner";

export class App {
  static page = typeof document !== "undefined" ? new PlannerPage(document) : null;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => App.page.mount());
  else App.page.mount();
}
