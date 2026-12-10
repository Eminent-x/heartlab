"""Produce the two reference files the tests compare the JavaScript engine against.

thesis-reference.json  : the thesis's own setup (equations 3.0, Table 3.3, 100,000 people,
                         SciPy RK45 with default tolerance, deaths as a left Riemann sum on
                         1,000 points), as in the thesis appendix code.
precise-reference.json : the same model solved with DOP853 at rtol 1e-11, deaths integrated
                         exactly as an extra state.

Run from this folder:  python make_references.py   (needs numpy and scipy)
"""
import json
from pathlib import Path

import numpy as np
from scipy.integrate import solve_ivp

N0 = 100_000
Y0 = [60000, 30000, 8000, 1500, 500, 0]  # S, E, I, T, C, R
BASE = dict(beta1=0.225 / N0, beta2=0.25 / N0, Lambda=0.033 * N0, mu=0.012, tau=0.65,
            delta=0.40, gamma=0.30, psi=0.15, kappa=0.85)
B1, B2 = BASE["beta1"], BASE["beta2"]
SCENARIOS = {
    "baseline": {},
    "prev15": dict(beta1=B1 * .85, beta2=B2 * .85),
    "prev50": dict(beta1=B1 * .5, beta2=B2 * .5),
    "prev75": dict(beta1=B1 * .25, beta2=B2 * .25),
    "treat15": dict(gamma=0.345),
    "treat50": dict(gamma=0.45),
    "treat100": dict(gamma=0.60),
    "combined": dict(beta1=B1 * .5, beta2=B2 * .5, gamma=0.60),
}


def rhs(t, y, p):
    S, E, I, T, C, R = y[:6]
    spread = (p["beta1"] * E + p["beta2"] * I) * S
    return [p["Lambda"] - spread - p["mu"] * S,
            spread - (p["mu"] + p["tau"]) * E,
            p["tau"] * E - (p["mu"] + p["delta"] + p["gamma"]) * I,
            p["gamma"] * I - (p["mu"] + p["psi"] + p["kappa"]) * T,
            p["kappa"] * T - (p["mu"] + p["delta"]) * C,
            p["psi"] * T - p["mu"] * R]


def thesis_style(name, p):
    te = np.linspace(0, 25, 1000)
    s = solve_ivp(rhs, (0, 25), Y0, args=(p,), t_eval=te, method="RK45")
    I, C = s.y[2], s.y[4]
    deaths = np.cumsum(p["delta"] * (I + C)) * (te[1] - te[0])
    return dict(name=name, final=[float(v) for v in s.y[:, -1]], deaths=float(deaths[-1]))


def precise(name, p):
    def full(t, y):
        return rhs(t, y, p) + [p["delta"] * (y[2] + y[4])]
    s = solve_ivp(full, (0, 25), Y0 + [0], method="DOP853", rtol=1e-11, atol=1e-9)
    return dict(name=name, final=[float(v) for v in s.y[:6, -1]], deaths=float(s.y[6, -1]))


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
    runs = {k: dict(BASE, **v) for k, v in SCENARIOS.items()}
    json.dump([thesis_style(k, p) for k, p in runs.items()], open(out / "thesis-reference.json", "w"), indent=1)
    json.dump([precise(k, p) for k, p in runs.items()], open(out / "precise-reference.json", "w"), indent=1)
    print("wrote", out)
