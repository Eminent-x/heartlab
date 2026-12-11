// Registers the planner's page operations with the agent runtime. They wrap App.page.
import { App } from "./js/app.js";
import { LEVERS } from "./js/plan.js";

const RESULT_SIDE = {
  type: "object",
  additionalProperties: false,
  required: ["r0", "ihdDeathsPer100kStart"],
  properties: {
    r0: { type: "number", minimum: 0, maximum: 50, description: "R0 exactly as the lab reported, all decimals kept." },
    resurgenceYear: { type: "number", minimum: 0, maximum: 200, description: "Resurgence year exactly as reported, decimals kept (11.6, not 12); omit if none." },
    ihdDeathsPer100kStart: { type: "number", minimum: 0, maximum: 100000, description: "IHD deaths per 100,000 exactly as reported." },
  },
};

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_plan",
      description: "Read the plan on the page: combined prevention and treatment, years, population, costs, any scorecard, and the exact request for the lab. Call it first in every turn about the plan.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getPlan(),
    });
    actions.register({
      name: "set_plan",
      description: "Change the plan when the visitor asks: years, population, or components on or off by id. Clears the scorecard.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          years: { type: "integer", enum: [25, 50, 100], description: "Horizon in years." },
          population: { type: "integer", minimum: 1000, maximum: 300000000, description: "Population of the area the plan covers." },
          levers: {
            type: "object",
            additionalProperties: false,
            description: "Components to switch on (true) or off (false), by id.",
            properties: Object.fromEntries(LEVERS.map((l) => [l.id, { type: "boolean", description: l.name }])),
          },
        },
      },
      execute: (args) => App.page.setPlan(args),
    });
    actions.register({
      name: "record_lab_result",
      description: "Show the lab's results as a scorecard (deaths averted, cost per death averted). Use numbers copied exactly from the lab's reply. Refused for a different plan.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["model", "years", "prevention", "treatment", "baseline", "plan"],
        properties: {
          model: { type: "string", enum: ["calibrated", "thesis"], description: "The model version the lab ran. Scores need \"calibrated\"." },
          years: { type: "integer", minimum: 1, maximum: 200, description: "Years the lab ran." },
          prevention: { type: "number", minimum: 0, maximum: 0.95, description: "Prevention fraction the lab ran for the plan." },
          treatment: { type: "number", minimum: 0, maximum: 3, description: "Treatment fraction the lab ran for the plan." },
          baseline: RESULT_SIDE,
          plan: RESULT_SIDE,
        },
      },
      execute: (args) => App.page.recordLabResult(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
