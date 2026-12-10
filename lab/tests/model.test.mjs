// Checks the JavaScript engine against the thesis: its R0, its sensitivity indices, and
// the results of its own Python code (thesis-reference.json, produced with SciPy's RK45
// on the thesis equations, parameters and starting values).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  THESIS_PARAMS, THESIS_SCENARIOS, r0, sensitivity, simulate, scenarioParams, summarize,
  resurgenceYear, uncertainty, validateScenario, modelInfo,
  CALIBRATED_PARAMS, CALIBRATED_INITIAL, CALIBRATION_TARGETS, derivatives, calibrate,
} from "../js/model.js";

const reference = JSON.parse(readFileSync(new URL("./fixtures/thesis-reference.json", import.meta.url), "utf8"));
const precise = JSON.parse(readFileSync(new URL("./fixtures/precise-reference.json", import.meta.url), "utf8"));
const close = (actual, expected, rel, what) => {
  const err = Math.abs(actual - expected) / Math.max(Math.abs(expected), 1e-12);
  assert.ok(err <= rel, `${what}: got ${actual}, expected ${expected} (relative error ${err.toExponential(2)})`);
};

test("R0 matches the thesis to 11 decimal places", () => {
  assert.equal(r0(THESIS_PARAMS).toFixed(11), "1.88275442140");
});

test("sensitivity indices match Section 3.16", () => {
  const s = sensitivity(THESIS_PARAMS);
  const thesis = { Lambda: 1, beta1: 0.49643631856, beta2: 0.50356368144, mu: -1.02661391656, tau: -0.47830943034, delta: -0.28290094463, gamma: -0.21217570847 };
  for (const [key, value] of Object.entries(thesis)) {
    assert.ok(Math.abs(s[key] - value) < 1e-9, `${key}: ${s[key]} vs ${value}`);
  }
});

test("every thesis scenario matches a high-precision solution (SciPy DOP853, rtol 1e-11)", () => {
  for (const scenario of THESIS_SCENARIOS) {
    const ref = precise.find((r) => r.name === scenario.id);
    const run = simulate({ params: scenarioParams(scenario.prevention, scenario.treatment), years: 25 });
    const last = run.t.length - 1;
    ["S", "E", "I", "T", "C", "R"].forEach((c, i) => close(run[c][last] * 1e5, ref.final[i], 1e-6, `${scenario.id} ${c}`));
    close(run.D[last] * 1e5, ref.deaths, 1e-6, `${scenario.id} deaths`);
  }
});

test("every thesis scenario is within 1% of the thesis's own Python output", () => {
  // The thesis code uses SciPy's default tolerance (rtol 1e-3) and sums deaths with a
  // left Riemann sum, so it differs slightly from the precise solution.
  for (const scenario of THESIS_SCENARIOS) {
    const ref = reference.find((r) => r.name === scenario.id);
    const run = simulate({ params: scenarioParams(scenario.prevention, scenario.treatment), years: 25 });
    const last = run.t.length - 1;
    ["S", "E", "I", "T", "C", "R"].forEach((c, i) => close(run[c][last] * 1e5, ref.final[i], 1e-2, `${scenario.id} ${c}`));
    close(run.D[last] * 1e5, ref.deaths, 1e-2, `${scenario.id} deaths`);
  }
});

test("Rt starts near 0.41 and rises through 1 around year 51 (the lab's key finding)", () => {
  const run = simulate({ years: 100 });
  assert.equal(Math.round(run.Rt[0] * 1000) / 1000, 0.411);
  const year = resurgenceYear(run);
  assert.ok(year > 51 && year < 52, `resurgence at ${year}`);
});

test("prevention lowers R0 and delays or prevents the resurgence", () => {
  const base = summarize({ model: "thesis", years: 100 });
  const strong = summarize({ model: "thesis", prevention: 0.75, years: 100 });
  assert.ok(strong.r0 < 1 && base.r0 > 1);
  assert.equal(strong.resurgenceYear, null);
  assert.ok(base.resurgenceYear > 51);
});

test("bad inputs are refused with a reason, before any solving", () => {
  assert.equal(validateScenario({ prevention: 2, treatment: 0, years: 25 }).ok, false);
  assert.equal(summarize({ prevention: 0, treatment: -1, years: 25 }).ok, false);
  assert.equal(summarize({ prevention: 0, treatment: 0, years: 5000 }).ok, false);
  assert.equal(summarize({ prevention: Number.NaN }).ok, false);
});

test("uncertainty bands bracket the central run and repeat with the same seed", () => {
  const a = uncertainty({ model: "thesis", samples: 60, years: 25, seed: 3 });
  const b = uncertainty({ model: "thesis", samples: 60, years: 25, seed: 3 });
  assert.deepEqual(a.r0, b.r0);
  const i = a.t.length - 1;
  assert.ok(a.symptomatic.p5[i] <= a.symptomatic.p50[i] && a.symptomatic.p50[i] <= a.symptomatic.p95[i]);
  assert.ok(a.r0.p5 < 1.883 && a.r0.p95 > 1.883);
});

test("results stay small enough for an agent (runtime limit 64 KB)", () => {
  assert.ok(JSON.stringify(summarize({ years: 100 })).length < 4000);
  assert.ok(JSON.stringify(modelInfo()).length < 12000);
});

// ---- Calibrated version ----

test("calibrated version reproduces Nigeria's IHD death rate (34.9 per 100,000 a year) and its assumptions", () => {
  const first = summarize({ years: 25 });
  assert.equal(first.model, "calibrated");
  assert.ok(Math.abs(first.ihdDeathsPer100kFirstYear - 34.9) < 0.3, `first-year deaths ${first.ihdDeathsPer100kFirstYear}`);
  const living = CALIBRATED_INITIAL.I + CALIBRATED_INITIAL.T + CALIBRATED_INITIAL.C;
  assert.ok(Math.abs(living - CALIBRATION_TARGETS.prevalence) < 1e-12);
  assert.equal(CALIBRATED_INITIAL.E, CALIBRATION_TARGETS.exposed);
  assert.equal(CALIBRATED_PARAMS.Lambda, 0.03249);
  assert.equal(CALIBRATED_PARAMS.mu, 0.01164);
});

test("calibrated starting state is balanced: E, I, T and C do not move at t = 0", () => {
  const y = ["S", "E", "I", "T", "C", "R"].map((c) => CALIBRATED_INITIAL[c]).concat(0);
  const d = derivatives(CALIBRATED_PARAMS, y);
  [1, 2, 3, 4].forEach((i) => assert.ok(Math.abs(d[i]) < 1e-12, `compartment ${i} derivative ${d[i]}`));
  assert.ok(Math.abs(simulate({ params: CALIBRATED_PARAMS, initial: CALIBRATED_INITIAL, years: 1 }).Rt[0] - 1) < 1e-9);
});

test("calibrated deaths over 25 years barely depend on the prevalence assumption", () => {
  const deaths = [0.005, 0.01, 0.02].map((prevalence) => {
    const c = calibrate({ ...CALIBRATION_TARGETS, prevalence });
    const run = simulate({ params: c.params, initial: c.initial, years: 25 });
    return run.D.at(-1) * 1e5;
  });
  assert.ok(Math.max(...deaths) - Math.min(...deaths) < 15, deaths.join(", "));
});

test("calibrated: about a 70% prevention cut is needed to bring R0 below 1", () => {
  assert.ok(summarize({ prevention: 0.65, years: 25 }).r0 > 1);
  assert.ok(summarize({ prevention: 0.7, years: 25 }).r0 < 1);
});

test("calibrated uncertainty re-solves the calibration and keeps deaths near the data", () => {
  const u = uncertainty({ samples: 60, years: 25, seed: 5 });
  assert.equal(u.ok, true);
  assert.ok(u.ihdDeathsPer100kStart.p5 > 600 && u.ihdDeathsPer100kStart.p95 < 1200, JSON.stringify(u.ihdDeathsPer100kStart));
});

test("an unknown model name is refused", () => {
  assert.equal(summarize({ model: "other" }).ok, false);
});

// ---- One-call comparison for agents ----
import { compareScenarios, modelBrief } from "../js/model.js";

test("compare_scenarios runs the baseline and several scenarios in one call, matching summarize", () => {
  const c = compareScenarios({ years: 100, scenarios: [{ prevention: 0.5 }, { treatment: 1 }, { prevention: 0.7 }] });
  assert.equal(c.ok, true);
  assert.equal(c.scenarios.length, 3);
  const direct = summarize({ years: 100, prevention: 0.5 });
  assert.equal(c.scenarios[0].deaths, direct.ihdDeathsPer100kStart);
  assert.equal(c.scenarios[0].deathsAverted, c.baseline.deaths - direct.ihdDeathsPer100kStart);
  assert.ok(c.scenarios[2].r0 < 1);
});

test("compare_scenarios refuses more than six scenarios and bad values", () => {
  assert.equal(compareScenarios({ years: 25, scenarios: Array(7).fill({}) }).ok, false);
  assert.equal(compareScenarios({ years: 25, scenarios: [{ prevention: 2 }] }).ok, false);
});

test("agent-facing results stay small, so each question stays cheap", () => {
  const c = compareScenarios({ years: 100, scenarios: [{ prevention: 0.5 }, { treatment: 1 }, { prevention: 0.5, treatment: 1 }] });
  assert.ok(JSON.stringify(c).length < 1200, String(JSON.stringify(c).length));
  assert.ok(JSON.stringify(modelBrief()).length < 3500);
});

test("a tiny dip below Rt = 1 is not reported as a resurgence (calibrated, treatment doubled)", () => {
  const c = compareScenarios({ years: 100, scenarios: [{ treatment: 1 }, { prevention: 0.5 }] });
  assert.equal(c.scenarios[0].resurgenceYear, null, `got ${c.scenarios[0].resurgenceYear}`);
  assert.ok(c.scenarios[1].resurgenceYear > 50);
});
