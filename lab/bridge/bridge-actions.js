// The actions the lab shares with other agentic sites, through its action bridge. They run
// in a hidden frame on the lab's origin with the lab's own model code, and return only model
// results: nothing about the visitor.
import { compareScenarios, uncertainty, modelBrief } from "../js/model.js";

const MODEL = { type: "string", enum: ["calibrated", "thesis"], description: "calibrated (default, matches Nigeria's data) or thesis (as published)." };
const YEARS = { type: "integer", minimum: 1, maximum: 200, description: "Horizon in years (thesis used 25)." };
const PREVENTION = { type: "number", minimum: 0, maximum: 0.95, description: "Cut in risk-factor spread: 0.5 = 50%." };
const TREATMENT = { type: "number", minimum: 0, maximum: 3, description: "Rise in treatment rate: 1 = doubled." };

class BridgeActions {
  /** Every site: the results come from public equations and parameters. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "compare_scenarios",
      description: "Run the heart-disease model for the baseline plus up to 6 scenarios in one call. Returns R0, Rt start and end, resurgence year, IHD deaths and deaths averted per 100,000.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object", additionalProperties: false, required: ["years", "scenarios"],
        properties: {
          model: MODEL, years: YEARS,
          scenarios: { type: "array", maxItems: 6, items: { type: "object", additionalProperties: false, properties: { prevention: PREVENTION, treatment: TREATMENT } }, description: "Scenarios besides the baseline; [] for the baseline only." },
        },
      },
      execute: (args) => compareScenarios(args),
    });
    actions.register({
      name: "run_uncertainty",
      description: "How sure: run one scenario ~150 times with uncertain inputs varied; returns 5th/50th/95th percentiles of R0, resurgence year and deaths.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      timeoutMs: 60000,
      inputSchema: { type: "object", additionalProperties: false, required: ["years"], properties: { model: MODEL, years: YEARS, prevention: PREVENTION, treatment: TREATMENT } },
      execute: BridgeActions.uncertainty,
    });
    actions.register({
      name: "get_model_info",
      description: "Read how the model works: groups, equations, R0 and Rt, parameters and sources, calibration, assumptions.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => modelBrief(),
    });
  }

  static uncertainty({ model = "calibrated", years, prevention = 0, treatment = 0 }) {
    const u = uncertainty({ model, years, prevention, treatment, samples: 150 });
    if (!u.ok) return u;
    return { ok: true, model, years, prevention, treatment, samples: u.samples, r0: u.r0, resurgence: u.resurgence, deaths: u.ihdDeathsPer100kStart };
  }
}

export const registerActions = BridgeActions.registerActions;
