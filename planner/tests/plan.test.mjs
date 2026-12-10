// Tests for the planner's lever maths and scorecard, using real results from the lab's model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { combine, defaultPlan, validatePlan, scorecard } from "../js/plan.js";
import { summarize } from "../../lab/js/model.js";

test("prevention effects combine multiplicatively, treatment effects add", () => {
  const c = combine(defaultPlan());
  // tobacco 12% and diet 10%: 1 - 0.88 * 0.90 = 0.208. screening 0.30 + drugs 0.35 = 0.65.
  assert.equal(c.prevention, 0.208);
  assert.equal(c.treatment, 0.65);
  assert.equal(c.totalCostM, 900 + 650 + 1200 + 1500);
  assert.equal(c.chosen.length, 4);
});

test("bad plan values are refused with a reason", () => {
  const p = defaultPlan();
  p.levers.tobacco.effect = 0.9;
  assert.equal(validatePlan(p).ok, false);
  const q = defaultPlan();
  q.years = 2.5;
  assert.equal(validatePlan(q).ok, false);
  assert.equal(validatePlan(defaultPlan()).ok, true);
});

function labResult(plan) {
  const c = combine(plan);
  const base = summarize({ years: plan.years });
  const mine = summarize({ prevention: c.prevention, treatment: c.treatment, years: plan.years });
  return { model: "calibrated", years: plan.years, prevention: c.prevention, treatment: c.treatment, baseline: base, plan: mine };
}

test("the scorecard turns lab deaths into deaths averted and cost per death averted", () => {
  const plan = defaultPlan();
  const r = scorecard(plan, labResult(plan));
  assert.equal(r.ok, true);
  const s = r.scorecard;
  assert.ok(s.deathsAvertedPer100k > 0);
  assert.equal(s.deathsAverted, Math.round((s.deathsAvertedPer100k * 1e7) / 1e5) || s.deathsAverted);
  assert.ok(s.costPerDeathAvertedNaira > 0);
  assert.ok(s.r0After < s.r0Before);
});

test("a lab result for a different plan is refused, not shown", () => {
  const plan = defaultPlan();
  const wrong = labResult(plan);
  wrong.prevention = 0.5;
  assert.equal(scorecard(plan, wrong).ok, false);
  const thesis = labResult(plan);
  thesis.model = "thesis";
  assert.equal(scorecard(plan, thesis).ok, false);
  const wrongYears = labResult(plan);
  wrongYears.years = 100;
  assert.equal(scorecard(plan, wrongYears).ok, false);
});

test("with the calibrated lab, the default plan's numbers are plausible for a 10-million area", () => {
  const plan = defaultPlan();
  const s = scorecard(plan, labResult(plan)).scorecard;
  // 25 years of a ~35 per 100,000 death rate: averted deaths are thousands, not hundreds of thousands.
  assert.ok(s.deathsAverted > 500 && s.deathsAverted < 20000, String(s.deathsAverted));
});
