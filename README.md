# IHD Scenario Lab and Heart Campaign Planner

Two open agentic websites about ischemic heart disease (IHD) in Nigeria, built on the
[Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) specification.

- **IHD Scenario Lab** (`lab/`) turns a graded final-year research model into a live
  website that people and other agents can use. It runs the model in the browser, tests
  prevention and treatment scenarios, and explains the results.
- **Heart Campaign Planner** (`planner/`) is a second, independent site. Its agent asks the
  lab, after a consent card, to score a campaign plan, then works out deaths averted and
  cost per death averted.

Research models usually sit in PDFs that decision-makers never run. Here the model is an
agent that any site can call, and the planning tool owns only its own part: costs and local
choices. The science stays with the lab.

## Live sites

- IHD Scenario Lab: https://ihd-scenario-lab.netlify.app (network URL: https://ihd-scenario-lab.netlify.app/ihd_scenario_lab)
- Heart Campaign Planner: https://heart-campaign-planner.netlify.app (network URL: https://heart-campaign-planner.netlify.app/heart_campaign_planner)

## The model

A SEITCR compartmental model (Susceptible, Exposed to risk factors, symptomatic IHD,
Treated, Chronic, Recovered) from *A Mathematical Model for Ischemic Heart Disease* by
Olawuyi Amen Richard. "Spread" models the social spread of risk factors such as smoking,
poor diet and inactivity, not infection.

The lab offers two versions:

| Version | What it is |
| --- | --- |
| **Thesis model** | Equations (3.0) and Table 3.3 exactly as published. R₀ = 1.88275442140, reproduced to 11 decimal places. Every thesis scenario matches a high-precision solution to within 1e-6, and the thesis's own Python output to within 1%. |
| **Calibrated** (default) | The same equations, with rates solved so the model reproduces Nigeria's IHD death rate (WHO Global Health Estimates 2021, 34.9 per 100,000 per year, all ages) and World Bank 2024 birth and death rates. Two clearly labelled assumptions cover what has no citable Nigerian figure. |

What the lab adds to the thesis:

- **R₀ versus Rₜ.** R₀ describes a fully grown, disease-free population. Rₜ = R₀ · S(t)/S₀
  describes today. In the thesis setup Rₜ starts at 0.41, so the burden falls at first and
  returns around year 51. In the calibrated version Rₜ ≈ 1 today, so IHD in Nigeria is at a
  tipping point, and prevention must cut risk-factor spread by about 70% to bring R₀ below 1.
- **Uncertainty bands.** Each scenario is run many times. The thesis version varies each
  estimated rate by ±25%. The calibrated version re-solves its calibration with the death
  rate ±15%, its assumptions across their ranges, and γ and ψ ±25%.
- **Longer horizons**: 25, 50 or 100 years.

Results are scenarios for planning and teaching, not forecasts or medical advice.

## How it uses the specification

| Spec point | Where |
| --- | --- |
| Public manifest and resolved network, with CORS | `*/agent-manifest.json`, `*/<network>.network.json`, `*/_headers` |
| Browser runtime | `*/runtime/`, copied unchanged from the agentify-website skill |
| Two-agent network | Lab: `lab_guide` answers with one `compare_scenarios` call and delegates "how sure?" questions to `uncertainty_analyst` |
| Site actions with effects | Lab: `compare_scenarios` (baseline plus up to six scenarios in one call), `run_uncertainty`, `get_model_info`, `get_lab_state` (read) and `show_scenario` (write). Planner: `get_plan` (read), `set_plan` and `record_lab_result` (write) |
| Peer site call after consent | The planner lists the lab's network URL in its agent's `tools` and the lab's origin in `allowed_peers` |
| Cross-site actions | The lab's `bridge/bridge-actions.js` shares three read-only actions with every site |
| Pluggable inference (BYOK) | ⚙ AI model settings on each site: Otari, OpenRouter, Groq or any compatible provider |
| Privacy | The lab receives only model inputs: no costs, names or population, and no private context |

The model computes every number; the agents only explain them. The planner refuses a lab
result that does not match its plan or that comes from the uncalibrated version.

## Run it locally

You need Node.js 22 or newer and a checkout of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web). Set
`SKILL_DIR` to its `skills/agentify-website` folder.

```shell
node $SKILL_DIR/scripts/serve_site.mjs lab --port 8090 --open-as 127.0.0.1
node $SKILL_DIR/scripts/serve_site.mjs planner --port 8091 --open-as localhost
```

Open http://localhost:8091/ for the planner and http://127.0.0.1:8090/ for the lab. The planner calls the live lab at https://ihd-scenario-lab.netlify.app/ihd_scenario_lab; to test against a local lab, put its local network URL in the planner's `.hocon` (`tools` and `link_labels`) and `allowed_peers`, and rebuild. Add your
own AI key in **⚙ AI model settings**, preferably one with a spending limit: on localhost the
runtime also keeps it in a cookie that other local pages can read.

## Tests and checks

```shell
cd lab && npm test        # 18 tests: thesis reproduction and calibration
cd planner && npm test    # 5 tests: plan maths and scorecard checks
node $SKILL_DIR/scripts/build_network.mjs lab/ihd_scenario_lab.hocon --manifest lab/agent-manifest.json --check
node $SKILL_DIR/scripts/build_network.mjs planner/heart_campaign_planner.hocon --manifest planner/agent-manifest.json --check
```

`lab/tools/make_references.py` regenerates the reference results the tests use (Python,
numpy and scipy).

## Hosting

Each folder is its own static site, for example two Netlify sites from this one repository
with base directories `lab` and `planner`. Each folder's `_headers` sets the CORS header on
the public agent files and the Content-Security-Policy for the runtime's sandbox worker.

## Data sources

- WHO Global Health Estimates 2021, via Our World in Data (CC BY 4.0): IHD and
  cardiovascular death rates for Nigeria.
- World Bank World Development Indicators: Nigeria's crude birth and death rates, 2024.

## Licence

Apache-2.0. The browser runtime in `*/runtime/` is from the agentify-website skill (nsDeploy),
under its own Apache-2.0 licence.
