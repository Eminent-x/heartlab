// Registers the lab's page operations with the agent runtime. They wrap App.page, so the
// assistant and the controls share one set of rules. The model computes every number.
import { App } from "./js/app.js";

const SCENARIO_PROPS = {
  model: { type: "string", enum: ["calibrated", "thesis"], description: "Which version: \"calibrated\" (default; matches Nigeria's WHO IHD death rate) or \"thesis\" (the published thesis values, illustrative deaths)." },
  prevention: { type: "number", minimum: 0, maximum: 0.95, description: "Fraction by which risk-factor spread (beta1 and beta2) is cut: 0.5 means a 50% cut. 0 for none." },
  treatment: { type: "number", minimum: 0, maximum: 3, description: "Fractional increase in the treatment rate gamma: 1 means doubled. 0 for none." },
  years: { type: "integer", minimum: 1, maximum: 200, description: "Horizon in years. The thesis used 25; use 100 to see the long-run return of IHD." },
};

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_lab_state",
      description: "Read the scenario the visitor sees on the page now, its headline numbers and uncertainty if computed, and the list of thesis scenarios. Call it when the visitor says \"this\", \"on screen\" or \"the chart\". Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "run_scenario",
      description: "Run the SEITCR heart-disease model for one scenario without changing the page. Returns R0, Rt at the start and end, the resurgence year (when Rt rises back through 1, or null), the lowest point of symptomatic IHD, the state at the horizon and IHD deaths, all per 100,000 people at the start. Call it once per scenario you compare; for the baseline use prevention 0 and treatment 0.",
      effect: "read",
      inputSchema: { type: "object", additionalProperties: false, required: ["prevention", "treatment", "years"], properties: SCENARIO_PROPS },
      execute: (args) => App.page.runScenario(args),
    });
    actions.register({
      name: "run_uncertainty",
      description: "Run a scenario about 150 times with each estimated rate varied by plus or minus 25% (births and deaths 5%), and return the 5th, 50th and 95th percentiles of R0, the resurgence year, deaths and symptomatic cases at the horizon. Call it when the visitor asks how sure the results are. Takes a second or two. Changes nothing.",
      effect: "read",
      timeoutMs: 60000,
      inputSchema: { type: "object", additionalProperties: false, required: ["prevention", "treatment", "years"], properties: SCENARIO_PROPS },
      execute: (args) => App.page.runUncertainty(args),
    });
    actions.register({
      name: "show_scenario",
      description: "Set the page's sliders and horizon to a scenario and redraw its charts, replacing what the visitor sees. Call it only when the visitor asks to see or show a scenario on the page. Returns the same numbers as run_scenario.",
      effect: "write",
      inputSchema: { type: "object", additionalProperties: false, required: ["prevention", "treatment", "years"], properties: SCENARIO_PROPS },
      execute: (args) => App.page.showScenario(args),
    });
    actions.register({
      name: "get_model_info",
      description: "Read the model itself: its six groups, equations, R0 formula and exact value, the Rt formula, each parameter with its meaning and source, the sensitivity indices of R0, the assumptions, what this lab adds to the thesis, and its key finding. Call it before explaining how the model works or why a parameter matters. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.modelInfo(),
    });
  }
}

export const registerActions = SiteActions.registerActions;
