// Registers the planner's page operations with the agent runtime. They wrap App.page.
import { App } from "./js/app.js";
import { LEVERS } from "./js/plan.js";

const RESULT_SIDE = {
  type: "object",
  additionalProperties: false,
  required: ["r0", "ihdDeathsPer100kStart"],
  properties: {
    r0: { type: "number", minimum: 0, maximum: 50, description: "R0 exactly as the lab reported it." },
    resurgenceYear: { type: "number", minimum: 0, maximum: 200, description: "The lab's resurgence year. Leave it out when the lab reported none (null)." },
    ihdDeathsPer100kStart: { type: "number", minimum: 0, maximum: 100000, description: "IHD deaths per 100,000 exactly as the lab reported them." },
  },
};

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_plan",
      description: "Read the campaign plan on the page: its components with their assumed effects and costs, the combined prevention and treatment fractions, horizon, area population, total cost, any scorecard shown, and the exact request to send to the IHD Scenario Lab. Call it first in every turn about the plan: the visitor can change it on the page. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getPlan(),
    });
    actions.register({
      name: "set_plan",
      description: "Change the plan on the page when the visitor asks: the horizon in years, the area population, or switch components on or off by id. Clears the old scorecard. Returns the updated plan, or ok false with a reason.",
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
      description: "Show the IHD Scenario Lab's results on the page as a scorecard with deaths averted and cost per death averted. Call it only with numbers copied exactly from the lab's reply, for the baseline and for this plan, with the prevention, treatment and years the lab ran. The page refuses results for a different plan.",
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
