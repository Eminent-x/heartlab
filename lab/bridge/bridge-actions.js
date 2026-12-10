// The actions the lab shares with other agentic sites, through its action bridge. They run
// in a hidden frame on the lab's origin, with the lab's own model code, and return only
// model results: nothing about the visitor.
import { summarize, uncertainty, modelInfo } from "../js/model.js";

const SCENARIO_PROPS = {
  model: { type: "string", enum: ["calibrated", "thesis"], description: "Which version: \"calibrated\" (default; matches Nigeria's WHO IHD death rate) or \"thesis\" (the published thesis values, illustrative deaths)." },
  prevention: { type: "number", minimum: 0, maximum: 0.95, description: "Fraction by which risk-factor spread is cut: 0.5 means a 50% cut." },
  treatment: { type: "number", minimum: 0, maximum: 3, description: "Fractional increase in the treatment rate: 1 means doubled." },
  years: { type: "integer", minimum: 1, maximum: 200, description: "Horizon in years (thesis: 25)." },
};

class BridgeActions {
  /** Every site: the results are model outputs from public equations and parameters. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "run_scenario",
      description: "Run the SEITCR heart-disease model (Nigeria) for one scenario. Returns R0, Rt at the start and end, the resurgence year, symptomatic IHD and IHD deaths per 100,000 people. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", additionalProperties: false, required: ["prevention", "treatment", "years"], properties: SCENARIO_PROPS },
      execute: (args) => summarize(args),
    });
    actions.register({
      name: "run_uncertainty",
      description: "Run a scenario about 150 times with the estimated rates varied, and return percentile ranges for R0, the resurgence year and deaths. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      timeoutMs: 60000,
      inputSchema: { type: "object", additionalProperties: false, required: ["prevention", "treatment", "years"], properties: SCENARIO_PROPS },
      execute: BridgeActions.uncertainty,
    });
    actions.register({
      name: "get_model_info",
      description: "Read the model: groups, equations, R0, parameters with sources, sensitivity, assumptions and key finding. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => modelInfo(),
    });
  }

  static uncertainty(args) {
    const u = uncertainty({ ...args, samples: 150 });
    if (!u.ok) return u;
    const last = u.t.length - 1;
    return {
      ok: true, ...args, samples: u.samples, ranges: u.ranges, r0: u.r0, resurgence: u.resurgence,
      ihdDeathsPer100kStart: u.ihdDeathsPer100kStart,
      symptomaticPer100kAtHorizon: { p5: Math.round(u.symptomatic.p5[last] * 1e5), p50: Math.round(u.symptomatic.p50[last] * 1e5), p95: Math.round(u.symptomatic.p95[last] * 1e5) },
    };
  }
}

export const registerActions = BridgeActions.registerActions;
