// Registers the lab's page operations with the agent runtime. They wrap App.page. The model
// computes every number. Descriptions are short on purpose: every AI call sends them.
import { App } from "./js/app.js";
import { compareScenarios, modelBrief } from "./js/model.js";

const MODEL = { type: "string", enum: ["calibrated", "thesis"], description: "calibrated (default, matches Nigeria's data) or thesis (as published)." };
const YEARS = { type: "integer", minimum: 1, maximum: 200, description: "Horizon in years (thesis used 25)." };
const PREVENTION = { type: "number", minimum: 0, maximum: 0.95, description: "Cut in risk-factor spread: 0.5 = 50%." };
const TREATMENT = { type: "number", minimum: 0, maximum: 3, description: "Rise in treatment rate: 1 = doubled." };

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "compare_scenarios",
      description: "Run the heart-disease model for the baseline plus up to 6 scenarios in one call. Returns R0, Rt start and end, resurgence year, IHD deaths and deaths averted per 100,000.",
      effect: "read",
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
      timeoutMs: 60000,
      inputSchema: { type: "object", additionalProperties: false, required: ["years"], properties: { model: MODEL, years: YEARS, prevention: PREVENTION, treatment: TREATMENT } },
      execute: (args) => App.page.runUncertainty(args),
    });
    actions.register({
      name: "show_scenario",
      description: "Show a scenario on the page (sliders and charts). Only when the visitor asks to see it.",
      effect: "write",
      inputSchema: { type: "object", additionalProperties: false, required: ["years"], properties: { model: MODEL, years: YEARS, prevention: PREVENTION, treatment: TREATMENT } },
      execute: (args) => App.page.showScenario(args),
    });
    actions.register({
      name: "get_lab_state",
      description: "Read the scenario shown on the page now and its numbers. For \"this\" or \"on screen\".",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "get_model_info",
      description: "Read how the model works: groups, equations, R0 and Rt, parameters and sources, calibration, assumptions.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => modelBrief(),
    });
  }
}

export const registerActions = SiteActions.registerActions;
