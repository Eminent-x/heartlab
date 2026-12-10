// Campaign Planner logic: turns a heart-health campaign into the two levers the IHD
// Scenario Lab understands, and turns the lab's results into a cost-effectiveness
// scorecard. No DOM, so the page and the Node tests share it.
//
// The effect sizes and costs here are the PLANNER's assumptions, which the visitor edits.
// The lab never sees costs or names: it only gets prevention, treatment and years.

/** Campaign components a planner can switch on, with editable example assumptions. */
export const LEVERS = Object.freeze([
  { id: "tobacco", name: "Tobacco control and taxes", kind: "prevention", effect: 0.12, costM: 900, note: "Cuts the spread of smoking." },
  { id: "diet", name: "Salt and diet campaign", kind: "prevention", effect: 0.1, costM: 650, note: "Media, schools and food labelling." },
  { id: "activity", name: "Community physical activity", kind: "prevention", effect: 0.06, costM: 400, note: "Walking groups, safe spaces, workplaces." },
  { id: "screening", name: "Blood-pressure screening at primary health centres", kind: "treatment", effect: 0.3, costM: 1200, note: "Finds symptomatic people earlier." },
  { id: "drugs", name: "Essential heart drugs at primary health centres", kind: "treatment", effect: 0.35, costM: 1500, note: "Aspirin, statins and blood-pressure drugs in stock." },
  { id: "nurses", name: "Train nurses to manage heart disease", kind: "treatment", effect: 0.2, costM: 700, note: "Task sharing where doctors are few." },
]);

export const LIMITS = Object.freeze({ effect: [0, 0.6], costM: [0, 1e6], population: [1000, 3e8], years: [1, 200] });

/**
 * Combine the chosen levers into the lab's two inputs. Prevention effects combine
 * multiplicatively (each cuts what is left); treatment effects add up.
 *
 * :param plan: {levers: {id: {on, effect, costM}}, years, population}
 * :return: {prevention, treatment, totalCostM, chosen[]}
 */
export function combine(plan) {
  let remaining = 1;
  let treatment = 0;
  let totalCostM = 0;
  const chosen = [];
  for (const lever of LEVERS) {
    const setting = plan.levers[lever.id];
    if (!setting || !setting.on) continue;
    if (lever.kind === "prevention") remaining *= 1 - setting.effect;
    else treatment += setting.effect;
    totalCostM += setting.costM;
    chosen.push({ id: lever.id, name: lever.name, kind: lever.kind, effect: setting.effect, costM: setting.costM });
  }
  return {
    prevention: round(1 - remaining, 4),
    treatment: round(treatment, 4),
    totalCostM: round(totalCostM, 2),
    chosen,
  };
}

/** A plan with every lever off, using the example assumptions. */
export function defaultPlan() {
  const levers = {};
  for (const l of LEVERS) levers[l.id] = { on: ["tobacco", "diet", "screening", "drugs"].includes(l.id), effect: l.effect, costM: l.costM };
  return { name: "State heart-health campaign", levers, years: 25, population: 10000000 };
}

/** Check a plan's numbers. Returns {ok:true} or {ok:false, reason}. */
export function validatePlan(plan) {
  for (const l of LEVERS) {
    const s = plan.levers[l.id];
    if (!s) return { ok: false, reason: `Missing setting for ${l.name}.` };
    if (!inRange(s.effect, LIMITS.effect)) return { ok: false, reason: `${l.name}: effect must be between 0 and ${LIMITS.effect[1] * 100}%.` };
    if (!inRange(s.costM, LIMITS.costM)) return { ok: false, reason: `${l.name}: cost must be zero or more.` };
  }
  if (!inRange(plan.population, LIMITS.population)) return { ok: false, reason: "Population must be between 1,000 and 300 million." };
  if (!Number.isInteger(plan.years) || !inRange(plan.years, LIMITS.years)) return { ok: false, reason: "Years must be a whole number between 1 and 200." };
  return { ok: true };
}

/**
 * Turn the lab's results for the baseline and for this plan into a scorecard.
 *
 * :param plan: The plan as on the page.
 * :param result: {years, prevention, treatment, baseline: {r0, resurgenceYear, ihdDeathsPer100kStart},
 *   plan: {r0, resurgenceYear, ihdDeathsPer100kStart}}, as the lab reported them.
 * :return: {ok:true, scorecard} or {ok:false, reason} when the result does not match the plan.
 */
export function scorecard(plan, result) {
  const levers = combine(plan);
  const near = (a, b) => Math.abs(a - b) <= 0.005;
  if (result.model !== "calibrated") return { ok: false, reason: "Scores need the lab's calibrated model, which matches Nigeria's IHD death rate. Ask the lab again for the calibrated model." };
  if (result.years !== plan.years) return { ok: false, reason: `The lab ran ${result.years} years, but the plan is for ${plan.years}. Ask the lab again with ${plan.years} years.` };
  if (!near(result.prevention, levers.prevention) || !near(result.treatment, levers.treatment)) {
    return { ok: false, reason: `The lab scored prevention ${result.prevention} and treatment ${result.treatment}, but this plan is prevention ${levers.prevention} and treatment ${levers.treatment}. Ask the lab again with the plan's values.` };
  }
  for (const side of ["baseline", "plan"]) {
    const r = result[side];
    if (!r || !Number.isFinite(r.r0) || !Number.isFinite(r.ihdDeathsPer100kStart) || r.ihdDeathsPer100kStart < 0) {
      return { ok: false, reason: `The ${side} result is missing R0 or deaths.` };
    }
  }
  const avertedPer100k = result.baseline.ihdDeathsPer100kStart - result.plan.ihdDeathsPer100kStart;
  const averted = (avertedPer100k * plan.population) / 1e5;
  const costNaira = levers.totalCostM * 1e6;
  return {
    ok: true,
    scorecard: {
      years: plan.years,
      prevention: levers.prevention,
      treatment: levers.treatment,
      r0Before: result.baseline.r0,
      r0After: result.plan.r0,
      stopsResurgence: result.plan.r0 < 1,
      resurgenceBefore: result.baseline.resurgenceYear ?? null,
      resurgenceAfter: result.plan.resurgenceYear ?? null,
      deathsAvertedPer100k: Math.round(avertedPer100k),
      deathsAverted: Math.round(averted),
      population: plan.population,
      totalCostNaira: costNaira,
      costPerDeathAvertedNaira: averted > 0 ? Math.round(costNaira / averted) : null,
      note: "Deaths come from the IHD Scenario Lab's model; costs and effect sizes are this plan's own assumptions. Scenario, not forecast.",
    },
  };
}

function inRange(v, [lo, hi]) {
  return Number.isFinite(v) && v >= lo && v <= hi;
}

export function round(v, d) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
