// SEITCR model of ischemic heart disease (IHD) in Nigeria.
//
// Source: Olawuyi Amen Richard, "A Mathematical Model for Ischemic Heart Disease"
// (final-year project). Equations (3.0), parameters (Table 3.3), R0 (3.93) and the
// sensitivity indices of Section 3.16 are reproduced exactly. The effective reproduction
// number Rt, the resurgence year and the uncertainty bands are additions built on top.
//
// No DOM: the page, the action bridge and the Node tests all use this module.
// States are fractions of the starting population, so "per 100,000" = value × 100,000.

/** Table 3.3, with each value's source as the thesis gives it. */
export const THESIS_PARAMS = Object.freeze({
  Lambda: 0.033, // recruitment rate, World Bank (2023) crude birth rate
  mu: 0.012, // natural death rate, World Bank (2023) crude death rate
  beta1: 0.225, // risk-factor transmission through the Exposed class (estimated)
  beta2: 0.25, // risk-factor transmission through the Infected class (estimated)
  tau: 0.65, // rate the Exposed become Infected (estimated)
  delta: 0.4, // disease-induced death rate for I and C (estimated)
  gamma: 0.3, // treatment rate of the Infected (estimated)
  psi: 0.15, // recovery rate of the Treated (estimated)
  kappa: 0.85, // rate the Treated become Chronic, kappa = 1 - psi (estimated)
});

/** What each parameter means, its unit and where its value comes from. */
export const PARAM_INFO = Object.freeze({
  Lambda: { symbol: "Λ", meaning: "Recruitment into the population (births)", unit: "per year, share of starting population", source: "World Bank (2023)", kind: "data" },
  mu: { symbol: "μ", meaning: "Natural death rate", unit: "per year", source: "World Bank (2023)", kind: "data" },
  beta1: { symbol: "β₁", meaning: "Spread of risk factors through the Exposed", unit: "per year", source: "Estimated", kind: "estimated" },
  beta2: { symbol: "β₂", meaning: "Spread of risk factors through the Infected", unit: "per year", source: "Estimated", kind: "estimated" },
  tau: { symbol: "τ", meaning: "Exposed → symptomatic IHD", unit: "per year", source: "Estimated", kind: "estimated" },
  delta: { symbol: "δ", meaning: "Death from IHD (symptomatic and chronic)", unit: "per year", source: "Estimated", kind: "estimated" },
  gamma: { symbol: "γ", meaning: "Symptomatic → treatment", unit: "per year", source: "Estimated", kind: "estimated" },
  psi: { symbol: "ψ", meaning: "Treated → recovered / managed remission", unit: "per year", source: "Estimated", kind: "estimated" },
  kappa: { symbol: "κ", meaning: "Treated → chronic (κ = 1 − ψ)", unit: "per year", source: "Estimated", kind: "estimated" },
});

/** Starting state used in the thesis simulations: 100,000 people. */
export const THESIS_INITIAL = Object.freeze({ S: 0.6, E: 0.3, I: 0.08, T: 0.015, C: 0.005, R: 0 });

/**
 * Targets for the calibrated version: what it must reproduce for Nigeria today, and the
 * two assumptions where no citable Nigerian figure was found.
 */
export const CALIBRATION_TARGETS = Object.freeze({
  Lambda: 0.03249, // World Bank 2024: crude birth rate 32.49 per 1,000
  mu: 0.01164, // World Bank 2024: crude death rate 11.64 per 1,000
  deathsPerYear: 34.9e-5, // WHO GHE 2021, all ages (derived): 34.9 IHD deaths per 100,000 per year
  prevalence: 0.01, // assumption: 1% living with IHD (symptomatic, treated or chronic)
  exposed: 0.15, // assumption: 15% of the population carry major risk factors
});

export const CALIBRATION_INFO = Object.freeze({
  method: "Keeps the thesis's equations, treatment rate γ = 0.30 and ψ = 0.15 (κ = 1 − ψ). Today is treated as a balanced state (each group's inflow equals its outflow). δ, τ, β₁ and β₂ (with the thesis's β₂/β₁ ratio) and the starting groups are then solved so the model reproduces Nigeria's IHD death rate and the two assumptions.",
  targets: [
    { what: "IHD deaths, all ages", value: "34.9 per 100,000 per year", source: "WHO Global Health Estimates 2021 via Our World in Data (CC BY 4.0). Derived: age-standardised IHD rate 92.2 × (all-ages CVD rate 84.3 ÷ age-standardised CVD rate 222.9), assuming IHD has the age pattern of all cardiovascular disease.", url: "https://ourworldindata.org/grapher/death-rate-from-ischaemic-heart-disease-who-ghe-age-standardized" },
    { what: "Births Λ", value: "32.49 per 1,000 per year (2024)", source: "World Bank, SP.DYN.CBRT.IN", url: "https://data.worldbank.org/indicator/SP.DYN.CBRT.IN?locations=NG" },
    { what: "Natural deaths μ", value: "11.64 per 1,000 per year (2024)", source: "World Bank, SP.DYN.CDRT.IN", url: "https://data.worldbank.org/indicator/SP.DYN.CDRT.IN?locations=NG" },
  ],
  assumptions: [
    { what: "Living with IHD (I + T + C)", value: "1% of the population (range 0.5%–2% in the uncertainty runs)", why: "No citable Nigeria-specific prevalence was found. Deaths over 25 years barely change across this range." },
    { what: "Carrying major risk factors (E)", value: "15% of the population (range 10%–20%)", why: "Roughly half of Nigerians are adults, and about a third of adults have hypertension or high cholesterol." },
    { what: "Today is roughly balanced", value: "Rt ≈ 1 at the start", why: "Inflows equal outflows in every group, so the starting state is consistent with the rates." },
  ],
});

/**
 * Solve the calibrated parameters and starting state from the targets.
 *
 * :return: {params, initial}
 */
export function calibrate({ Lambda, mu, deathsPerYear, prevalence, exposed } = CALIBRATION_TARGETS, { gamma = THESIS_PARAMS.gamma, psi = THESIS_PARAMS.psi } = {}) {
  const kappa = 1 - psi;
  const a = gamma / (mu + psi + kappa); // T = a·I in balance
  // C = kappa·T/(mu + delta); prevalence = I + T + C; deaths = delta·(I + C). Solve delta by bisection.
  const shares = (delta) => {
    const b = (kappa * a) / (mu + delta);
    const I = prevalence / (1 + a + b);
    return { I, T: a * I, C: b * I };
  };
  const gap = (delta) => { const s = shares(delta); return delta * (s.I + s.C) - deathsPerYear; };
  let lo = 1e-6;
  let hi = 5;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (gap(mid) > 0) hi = mid; else lo = mid;
  }
  const delta = (lo + hi) / 2;
  const { I, T, C } = shares(delta);
  const tau = ((mu + delta + gamma) * I) / exposed;
  const S = 1 - exposed - I - T - C;
  const ratio = THESIS_PARAMS.beta2 / THESIS_PARAMS.beta1;
  const beta1 = ((mu + tau) * exposed) / (S * (exposed + ratio * I));
  return {
    params: { Lambda, mu, beta1, beta2: ratio * beta1, tau, delta, gamma, psi, kappa },
    initial: { S, E: exposed, I, T, C, R: 0 },
  };
}

const CALIBRATED = calibrate();
export const CALIBRATED_PARAMS = Object.freeze(CALIBRATED.params);
export const CALIBRATED_INITIAL = Object.freeze(CALIBRATED.initial);

/** The two versions of the model. */
export const MODELS = Object.freeze({
  calibrated: { label: "Calibrated to Nigerian data", params: CALIBRATED_PARAMS, initial: CALIBRATED_INITIAL },
  thesis: { label: "Thesis model (as published)", params: THESIS_PARAMS, initial: THESIS_INITIAL },
});

export const COMPARTMENTS = ["S", "E", "I", "T", "C", "R"];
export const COMPARTMENT_NAMES = {
  S: "Susceptible", E: "Exposed (risk factors)", I: "Symptomatic IHD", T: "Treated", C: "Chronic (e.g. heart failure)", R: "Recovered / remission",
};

/** The thesis's intervention scenarios (Chapter 4). */
export const THESIS_SCENARIOS = Object.freeze([
  { id: "baseline", label: "Baseline (no intervention)", prevention: 0, treatment: 0 },
  { id: "prev15", label: "Prevention, low (−15% spread)", prevention: 0.15, treatment: 0 },
  { id: "prev50", label: "Prevention, moderate (−50% spread)", prevention: 0.5, treatment: 0 },
  { id: "prev75", label: "Prevention, high (−75% spread)", prevention: 0.75, treatment: 0 },
  { id: "treat15", label: "Healthcare, small (+15% treatment)", prevention: 0, treatment: 0.15 },
  { id: "treat50", label: "Healthcare, moderate (+50% treatment)", prevention: 0, treatment: 0.5 },
  { id: "treat100", label: "Healthcare, major (+100% treatment)", prevention: 0, treatment: 1 },
  { id: "combined", label: "Combined (−50% spread, +100% treatment)", prevention: 0.5, treatment: 1 },
]);

/** Ranges allowed for user-supplied values, so a bad input cannot break the solver. */
export const LIMITS = Object.freeze({
  prevention: [0, 0.95],
  treatment: [0, 3],
  years: [1, 200],
  samples: [20, 400],
});

/**
 * Apply an intervention to the thesis parameters, as the thesis does: prevention scales
 * beta1 and beta2 down, treatment scales gamma up.
 *
 * :param prevention: Fraction by which risk-factor spread is cut (0.5 = 50% cut).
 * :param treatment: Fractional increase in the treatment rate (1 = doubled).
 * :param base: Parameter set to start from.
 * :return: A new parameter object.
 */
export function scenarioParams(prevention = 0, treatment = 0, base = THESIS_PARAMS) {
  return {
    ...base,
    beta1: base.beta1 * (1 - prevention),
    beta2: base.beta2 * (1 - prevention),
    gamma: base.gamma * (1 + treatment),
  };
}

/**
 * The model's right-hand side, equations (3.0), plus a 7th state D that accumulates
 * IHD deaths, delta * (I + C).
 */
export function derivatives(p, y) {
  const [S, E, I, T, C, R] = y;
  const spread = (p.beta1 * E + p.beta2 * I) * S;
  return [
    p.Lambda - spread - p.mu * S,
    spread - (p.mu + p.tau) * E,
    p.tau * E - (p.mu + p.delta + p.gamma) * I,
    p.gamma * I - (p.mu + p.psi + p.kappa) * T,
    p.kappa * T - (p.mu + p.delta) * C,
    p.psi * T - p.mu * R,
    p.delta * (I + C),
  ];
}

/**
 * Basic reproduction number, equation (3.93): R0 = Λ(β1·x2 + β2·τ) / (μ·x1·x2),
 * with x1 = μ + τ and x2 = μ + δ + γ.
 */
export function r0(p) {
  const x1 = p.mu + p.tau;
  const x2 = p.mu + p.delta + p.gamma;
  return (p.Lambda * (p.beta1 * x2 + p.beta2 * p.tau)) / (p.mu * x1 * x2);
}

/** Susceptible share at the disease-free equilibrium, S0 = Λ/μ. */
export function diseaseFreeS(p) {
  return p.Lambda / p.mu;
}

/** Effective reproduction number when the susceptible share is S: Rt = R0 · S / S0. */
export function rt(p, S) {
  return (r0(p) * S) / diseaseFreeS(p);
}

/**
 * Normalised sensitivity indices of R0, Υ_P = (∂R0/∂P)·(P/R0), Section 3.16.
 * Analytic derivatives of (3.93).
 */
export function sensitivity(p) {
  const { Lambda, mu, beta1, beta2, tau, delta, gamma } = p;
  const x1 = mu + tau;
  const x2 = mu + delta + gamma;
  const num = beta1 * x2 + beta2 * tau;
  const R = r0(p);
  // R0 = Λ·num / (μ·x1·x2). Derivatives of ln R0:
  const dlnR = {
    Lambda: 1 / Lambda,
    beta1: x2 / num,
    beta2: tau / num,
    mu: beta1 / num - 1 / mu - 1 / x1 - 1 / x2,
    tau: beta2 / num - 1 / x1,
    delta: beta1 / num - 1 / x2,
    gamma: beta1 / num - 1 / x2,
  };
  const out = {};
  for (const [key, d] of Object.entries(dlnR)) {
    out[key] = d * p[key];
  }
  out.r0 = R;
  return out;
}

/**
 * Solve the model with the classic fourth-order Runge-Kutta method.
 *
 * :param options.params: Parameter set (default: thesis).
 * :param options.initial: Starting fractions {S,E,I,T,C,R} (default: thesis).
 * :param options.years: Horizon in years.
 * :param options.dt: Step in years.
 * :param options.every: Keep one point every this many years.
 * :return: {t, S, E, I, T, C, R, D, Rt} arrays of kept points.
 */
export function simulate({ params = THESIS_PARAMS, initial = THESIS_INITIAL, years = 25, dt = 0.005, every = 0.25 } = {}) {
  let y = [initial.S, initial.E, initial.I, initial.T, initial.C, initial.R, 0];
  const steps = Math.round(years / dt);
  const keepEvery = Math.max(1, Math.round(every / dt));
  const out = { t: [], S: [], E: [], I: [], T: [], C: [], R: [], D: [], Rt: [] };
  const S0 = diseaseFreeS(params);
  const R0 = r0(params);
  const keep = (time) => {
    out.t.push(time);
    COMPARTMENTS.forEach((name, i) => out[name].push(y[i]));
    out.D.push(y[6]);
    out.Rt.push((R0 * y[0]) / S0);
  };
  keep(0);
  const add = (a, b, h) => a.map((v, i) => v + h * b[i]);
  for (let n = 1; n <= steps; n += 1) {
    const k1 = derivatives(params, y);
    const k2 = derivatives(params, add(y, k1, dt / 2));
    const k3 = derivatives(params, add(y, k2, dt / 2));
    const k4 = derivatives(params, add(y, k3, dt));
    y = y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    if (n % keepEvery === 0 || n === steps) {
      keep(n * dt);
    }
  }
  return out;
}

/**
 * The first time Rt rises through 1 after the start, by linear interpolation, or null.
 */
/** Rt must first fall below this for a later rise through 1 to count as a resurgence. */
export const RESURGENCE_DIP = 0.98;

export function resurgenceYear(run) {
  // Count only a real return: Rt must first have been clearly below 1. The calibrated
  // baseline starts balanced at Rt = 1, which is not a resurgence.
  let wasBelow = false;
  for (let i = 1; i < run.t.length; i += 1) {
    if (run.Rt[i - 1] < RESURGENCE_DIP) wasBelow = true;
    if (wasBelow && run.Rt[i - 1] < 1 && run.Rt[i] >= 1) {
      const f = (1 - run.Rt[i - 1]) / (run.Rt[i] - run.Rt[i - 1]);
      return run.t[i - 1] + f * (run.t[i] - run.t[i - 1]);
    }
  }
  return null;
}

/**
 * Headline numbers for one scenario: everything an agent or the page needs to explain it.
 *
 * :param prevention: Fraction cut in risk-factor spread.
 * :param treatment: Fractional increase in the treatment rate.
 * :param years: Horizon.
 * :return: Plain JSON with R0, Rt now and at the end, resurgence year, prevalence and deaths.
 */
export function summarize({ model = "calibrated", prevention = 0, treatment = 0, years = 25 } = {}) {
  const check = validateScenario({ model, prevention, treatment, years });
  if (!check.ok) {
    return check;
  }
  const version = MODELS[model];
  const params = scenarioParams(prevention, treatment, version.params);
  const run = simulate({ params, initial: version.initial, years });
  const last = run.t.length - 1;
  const N = COMPARTMENTS.reduce((s, c) => s + run[c][last], 0);
  const per100k = (v) => Math.round(v * 100000);
  const minIndex = run.I.indexOf(Math.min(...run.I));
  return {
    ok: true,
    model,
    modelLabel: version.label,
    prevention,
    treatment,
    years,
    ihdDeathsPer100kFirstYear: Math.round((run.D[Math.min(last, Math.round(1 / (run.t[1] - run.t[0])))] - run.D[0]) * 100000 * 10) / 10,
    parameters: { beta1: round(params.beta1, 5), beta2: round(params.beta2, 5), gamma: round(params.gamma, 5) },
    r0: round(r0(params), 6),
    rtStart: round(run.Rt[0], 3),
    rtEnd: round(run.Rt[last], 3),
    resurgenceYear: (() => { const y = resurgenceYear(run); return y === null ? null : round(y, 1); })(),
    endemic: r0(params) > 1,
    lowestSymptomatic: { year: round(run.t[minIndex], 1), per100k: per100k(run.I[minIndex]) },
    atHorizon: {
      populationPer100kStart: per100k(N),
      symptomaticPer100kStart: per100k(run.I[last]),
      symptomaticPrevalencePct: round((run.I[last] / N) * 100, 4),
      treatedPer100kStart: per100k(run.T[last]),
      chronicPer100kStart: per100k(run.C[last]),
      recoveredPer100kStart: per100k(run.R[last]),
    },
    ihdDeathsPer100kStart: per100k(run.D[last]),
    units: "Counts are per 100,000 people at the start of the simulation; the population grows over time.",
  };
}

/** Check a scenario's inputs, returning {ok:false, reason} for anything out of range. */
export function validateScenario({ model = "calibrated", prevention, treatment, years }) {
  if (!Object.hasOwn(MODELS, model)) return { ok: false, reason: `model must be "calibrated" or "thesis".` };
  const bad = (name, value) => !Number.isFinite(value) || value < LIMITS[name][0] || value > LIMITS[name][1];
  if (bad("prevention", prevention)) return { ok: false, reason: `prevention must be between 0 and ${LIMITS.prevention[1]} (a fraction: 0.5 means a 50% cut).` };
  if (bad("treatment", treatment)) return { ok: false, reason: `treatment must be between 0 and ${LIMITS.treatment[1]} (a fraction: 1 means the treatment rate doubles).` };
  if (bad("years", years)) return { ok: false, reason: `years must be between ${LIMITS.years[0]} and ${LIMITS.years[1]}.` };
  return { ok: true };
}

/**
 * A small, seedable random number generator (mulberry32), so uncertainty runs repeat.
 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far each parameter may vary in the uncertainty analysis (± fraction of its value). */
/** How far the calibrated version's inputs vary: deaths ±15%, ranges for the assumptions. */
export const CALIBRATION_UNCERTAINTY = Object.freeze({ deaths: 0.15, prevalence: [0.005, 0.02], exposed: [0.1, 0.2] });

export const UNCERTAINTY = Object.freeze({
  Lambda: 0.05, mu: 0.05, beta1: 0.25, beta2: 0.25, tau: 0.25, delta: 0.25, gamma: 0.25, psi: 0.25,
});

/**
 * Run the scenario many times with parameters drawn uniformly within UNCERTAINTY, and
 * report 5th, 50th and 95th percentiles over time, plus the spread of R0 and of the
 * resurgence year. kappa stays 1 - psi, as in the thesis.
 */
export function uncertainty({ model = "calibrated", prevention = 0, treatment = 0, years = 25, samples = 200, seed = 7 } = {}) {
  const check = validateScenario({ model, prevention, treatment, years });
  if (!check.ok) return check;
  if (!Number.isFinite(samples) || samples < LIMITS.samples[0] || samples > LIMITS.samples[1]) {
    return { ok: false, reason: `samples must be between ${LIMITS.samples[0]} and ${LIMITS.samples[1]}.` };
  }
  const random = rng(seed);
  const every = years <= 30 ? 0.5 : 1;
  const dt = years <= 50 ? 0.01 : 0.02;
  const runs = [];
  const r0s = [];
  const resurgence = [];
  const deaths = [];
  const vary = (value, spread) => value * (1 + spread * (2 * random() - 1));
  const between = (lo, hi) => lo + (hi - lo) * random();
  for (let s = 0; s < samples; s += 1) {
    let drawn;
    let initial;
    if (model === "thesis") {
      drawn = { ...THESIS_PARAMS };
      for (const [key, spread] of Object.entries(UNCERTAINTY)) drawn[key] = vary(THESIS_PARAMS[key], spread);
      drawn.kappa = 1 - drawn.psi;
      initial = THESIS_INITIAL;
    } else {
      // Re-solve the calibration with its inputs varied, so each run still matches the data.
      const T = CALIBRATION_TARGETS;
      const solved = calibrate(
        { Lambda: vary(T.Lambda, 0.05), mu: vary(T.mu, 0.05), deathsPerYear: vary(T.deathsPerYear, CALIBRATION_UNCERTAINTY.deaths), prevalence: between(...CALIBRATION_UNCERTAINTY.prevalence), exposed: between(...CALIBRATION_UNCERTAINTY.exposed) },
        { gamma: vary(THESIS_PARAMS.gamma, 0.25), psi: vary(THESIS_PARAMS.psi, 0.25) },
      );
      drawn = solved.params;
      initial = solved.initial;
    }
    const params = scenarioParams(prevention, treatment, drawn);
    const run = simulate({ params, initial, years, dt, every });
    runs.push(run.I);
    r0s.push(r0(params));
    resurgence.push(resurgenceYear(run));
    deaths.push(run.D[run.D.length - 1]);
  }
  const t = simulate({ years, dt, every }).t;
  const band = { p5: [], p50: [], p95: [] };
  for (let i = 0; i < t.length; i += 1) {
    const column = runs.map((r) => r[i]).sort((a, b) => a - b);
    band.p5.push(quantile(column, 0.05));
    band.p50.push(quantile(column, 0.5));
    band.p95.push(quantile(column, 0.95));
  }
  const sortedR0 = [...r0s].sort((a, b) => a - b);
  const returned = resurgence.filter((v) => v !== null).sort((a, b) => a - b);
  const sortedDeaths = [...deaths].sort((a, b) => a - b);
  return {
    ok: true,
    samples,
    seed,
    t,
    symptomatic: band,
    r0: { p5: round(quantile(sortedR0, 0.05), 3), p50: round(quantile(sortedR0, 0.5), 3), p95: round(quantile(sortedR0, 0.95), 3), shareAbove1: round(r0s.filter((v) => v > 1).length / samples, 3) },
    resurgence: {
      shareWithinHorizon: round(returned.length / samples, 3),
      p5: returned.length ? round(quantile(returned, 0.05), 1) : null,
      p50: returned.length ? round(quantile(returned, 0.5), 1) : null,
      p95: returned.length ? round(quantile(returned, 0.95), 1) : null,
    },
    ihdDeathsPer100kStart: { p5: Math.round(quantile(sortedDeaths, 0.05) * 1e5), p50: Math.round(quantile(sortedDeaths, 0.5) * 1e5), p95: Math.round(quantile(sortedDeaths, 0.95) * 1e5) },
    model,
    ranges: model === "thesis"
      ? Object.fromEntries(Object.entries(UNCERTAINTY).map(([k, v]) => [k, `±${Math.round(v * 100)}%`]))
      : { ihdDeathRate: "±15%", livingWithIHD: "0.5%–2%", riskFactorShare: "10%–20%", gamma: "±25%", psi: "±25%", Lambda: "±5%", mu: "±5%" },
  };
}

/** Linear-interpolated quantile of a sorted array. */
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function round(v, digits) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** Everything about the model in one plain object, for the page and for agents. */
export function modelInfo() {
  const sens = sensitivity(THESIS_PARAMS);
  return {
    title: "SEITCR model of ischemic heart disease in Nigeria",
    author: "Olawuyi Amen Richard (final-year project, graded A)",
    compartments: COMPARTMENT_NAMES,
    equations: [
      "dS/dt = Λ − (β₁E + β₂I)S − μS",
      "dE/dt = (β₁E + β₂I)S − (μ + τ)E",
      "dI/dt = τE − (μ + δ + γ)I",
      "dT/dt = γI − (μ + ψ + κ)T",
      "dC/dt = κT − (μ + δ)C",
      "dR/dt = ψT − μR",
    ],
    r0Formula: "R0 = Λ(β₁x₂ + β₂τ) / (μ x₁ x₂), with x₁ = μ + τ and x₂ = μ + δ + γ",
    r0: round(sens.r0, 11),
    rtFormula: "Rt = R0 × S(t) / S0, with S0 = Λ/μ (added in this lab)",
    parameters: Object.fromEntries(Object.entries(THESIS_PARAMS).map(([k, v]) => [k, { value: v, ...PARAM_INFO[k] }])),
    sensitivity: Object.fromEntries(Object.entries(sens).filter(([k]) => k !== "r0").map(([k, v]) => [k, round(v, 6)])),
    initial: "100,000 people: S 60,000, E 30,000, I 8,000, T 1,500, C 500, R 0",
    assumptions: [
      "IHD is not infectious: 'spread' models the social spread of risk factors such as smoking, poor diet and inactivity.",
      "People in Treated and Chronic do not spread risk factors.",
      "Recovery (managed remission) is permanent.",
      "Everyone has the same natural death rate μ.",
      "Births exceed deaths (Λ > μ), so the population grows towards Λ/μ = 2.75 times its starting size.",
      "Most rates are estimates, so results are scenarios, not forecasts.",
    ],
    labAdditions: [
      "Effective reproduction number Rt over time, and the year it rises through 1 (resurgence).",
      "Horizons beyond the thesis's 25 years.",
      "Uncertainty bands from varying each estimated rate by ±25% (births and deaths by ±5%).",
    ],
    keyFinding: "Thesis version: Rt starts at about 0.41, so symptomatic IHD falls at first; as the population grows, Rt rises through 1 around year 51 and IHD returns towards the endemic equilibrium predicted by R0 = 1.88.",
    calibrated: {
      label: MODELS.calibrated.label,
      parameters: Object.fromEntries(Object.entries(CALIBRATED_PARAMS).map(([k, v]) => [k, round(v, 6)])),
      initialShares: Object.fromEntries(Object.entries(CALIBRATED_INITIAL).map(([k, v]) => [k, round(v, 6)])),
      r0: round(r0(CALIBRATED_PARAMS), 4),
      method: CALIBRATION_INFO.method,
      targets: CALIBRATION_INFO.targets.map((t) => `${t.what}: ${t.value} (${t.source})`),
      assumptions: CALIBRATION_INFO.assumptions.map((a) => `${a.what}: ${a.value}. ${a.why}`),
      keyFinding: "Calibrated version: about 35 IHD deaths per 100,000 a year today, with Rt ≈ 1, so IHD in Nigeria is at a tipping point. R0 ≈ 3.3, so as the population grows IHD grows with it; prevention must cut risk-factor spread by roughly 70% to bring R0 below 1.",
    },
    defaultModel: "calibrated",
  };
}

/**
 * Run the baseline and up to six scenarios in one call, with only the numbers an agent
 * needs. One tool call instead of one per scenario keeps each question cheap.
 *
 * :param model: "calibrated" or "thesis".
 * :param years: Horizon for every scenario.
 * :param scenarios: [{prevention, treatment}], the baseline is added automatically.
 * :return: {ok, model, years, baseline, scenarios[]} or {ok:false, reason}.
 */
export function compareScenarios({ model = "calibrated", years = 25, scenarios = [] } = {}) {
  if (!Array.isArray(scenarios) || scenarios.length > 6) {
    return { ok: false, reason: "Give between 0 and 6 scenarios; the baseline is always included." };
  }
  const base = summarize({ model, years });
  if (!base.ok) return base;
  const brief = (r) => ({ r0: round(r.r0, 3), rtStart: r.rtStart, rtEnd: r.rtEnd, resurgenceYear: r.resurgenceYear, deaths: r.ihdDeathsPer100kStart });
  const out = [];
  for (const sc of scenarios) {
    const r = summarize({ model, years, prevention: sc.prevention ?? 0, treatment: sc.treatment ?? 0 });
    if (!r.ok) return r;
    out.push({ prevention: r.prevention, treatment: r.treatment, ...brief(r), deathsAverted: base.ihdDeathsPer100kStart - r.ihdDeathsPer100kStart });
  }
  return {
    ok: true,
    model,
    years,
    baseline: brief(base),
    scenarios: out,
    note: "deaths = IHD deaths per 100,000 people (at the start) over the horizon; resurgenceYear null = no return of Rt through 1 within the horizon.",
  };
}

/** A short description of the model for agents: the essentials, without the long lists. */
export function modelBrief() {
  const info = modelInfo();
  return {
    title: info.title,
    author: info.author,
    groups: info.compartments,
    equations: info.equations,
    r0Formula: info.r0Formula,
    rtFormula: info.rtFormula,
    thesis: { r0: info.r0, keyFinding: info.keyFinding, parameters: Object.fromEntries(Object.entries(info.parameters).map(([k, v]) => [k, `${v.value} (${v.source})`])) },
    calibrated: { r0: info.calibrated.r0, keyFinding: info.calibrated.keyFinding, targets: info.calibrated.targets, assumptions: info.calibrated.assumptions },
    sensitivityOfR0: info.sensitivity,
    assumptions: info.assumptions,
  };
}
