"""Compare solve.mjs with exhaustive enumeration. Run python3 -I -B reference.py."""

import json
import subprocess
from collections import Counter
from fractions import Fraction
from math import ceil
from pathlib import Path
from random import Random

SEED = 20261227
RANDOM_CASES = 1800
FIELDS = ("peak", "steps", "front", "total")


def jobs():
    base = dict(rings=[50], cogs=[15, 16], wheel=2000, band=[75, 95],
                trim=0, comp=0, cap=0)
    # With 15 teeth the cadence is exactly a quarter of the speed integer.
    for lo, hi in [(300, 380), (299, 381), (380, 380), (381, 381), (1, 1200)]:
        yield dict(base, legs=[[lo, hi, "hold"]])
    # Each 99.00049975... rpm stage adds one milli-rpm after rounding.
    yield dict(base, cogs=[21, 22], wheel=2001, band=[75, 99],
               legs=[[283, 283, "hold"] for _ in range(3)])
    # Exactly six front shifts keep every stage at 80 rpm.
    yield dict(base, rings=[30, 50], band=[79, 81], cap=6,
               legs=[[s, s, "open"] for s in [192, 320, 192, 320, 192, 320, 192]])
    # A late unavoidable peak makes earlier changes unnecessary.
    yield dict(base, band=[79, 81], legs=[[300, 300, "open"], [320, 320, "rear"],
                                         [1200, 1200, "hold"]])
    # Repeating decimals, tied ratios, and both hardware limits.
    yield dict(base, cogs=[11, 13], legs=[[1, 1, "open"], [1, 1, "hold"]])
    yield dict(base, rings=[25, 50], cogs=[10, 20], legs=[[250, 250, "rear"]])
    yield dict(base, rings=[20, 70], wheel=1000, cogs=[9, 60], band=[30, 180],
               cap=6, legs=[[s, s, "open"] for s in [1, 1200, 1, 1200, 1, 1200, 1]])
    yield dict(base, rings=[20, 70], wheel=3000, cogs=list(range(9, 21)), trim=5,
               cap=6, comp=3, legs=[[1, 1200, "open"], [1200, 1200, "rear"]])
    # Cross between the ends of the cassette in both directions.
    for comp in range(4):
        for mode in ["hold", "rear", "open"]:
            yield dict(base, rings=[30, 50], cogs=[10, 13, 16, 20], comp=comp,
                       cap=2, band=[79, 81], legs=[[144, 144, "open"],
                       [480, 480, mode], [144, 144, "open"]])

    rng = Random(SEED)
    for _ in range(RANDOM_CASES):
        rings = sorted(rng.sample(range(20, 71), rng.choice([1, 2, 2, 2])))
        n = rng.randint(2, 6)
        cogs = sorted(rng.sample(range(9, 61), n))
        trim = rng.randint(0, (n - 1) // 2) if len(rings) == 2 else 0
        legs = []
        for _ in range(rng.randint(1, 6)):
            lo = rng.randint(1, rng.choice([360, 1200]))
            hi = min(1200, lo + rng.choice([0, rng.randint(1, 60), rng.randint(1, 900)]))
            legs.append([lo, hi, rng.choice(["hold", "rear", "open", "open"])])
        yield dict(rings=rings, cogs=cogs, trim=trim, wheel=rng.randint(1000, 3000),
                   band=sorted(rng.sample(range(30, 181), 2)), comp=rng.randint(0, 3),
                   cap=rng.randint(0, 6), legs=legs)


def loss(job, leg, ring, cog):
    factor = Fraction(100000 * cog, 60 * job["wheel"] * ring)
    lower, upper = job["band"]
    excursion = max(0, lower - leg[0] * factor, leg[1] * factor - upper)
    return ceil(1000 * excursion)


def exhaustive(job):
    """Visit all legal paths without merging prefixes or pruning on cost."""
    gears = []
    for i, ring in enumerate(job["rings"]):
        start = job["trim"] if i == 0 else 0
        stop = len(job["cogs"]) - (job["trim"] if i else 0)
        for j in range(start, stop):
            losses = [loss(job, leg, ring, job["cogs"][j]) for leg in job["legs"]]
            gears.append((ring, j, losses))

    best = None
    by_count = [float("inf")] * (job["cap"] + 1)
    paths = 0

    def visit(k, ring, j, peak, steps, front, total):
        nonlocal best, paths
        if k == len(job["legs"]):
            paths += 1
            score = (peak, steps, front, total)
            if best is None or score < best:
                best = score
            by_count[front] = min(peak, by_count[front])
            return
        mode = job["legs"][k][2]
        for r, c, costs in gears:
            change = int(r != ring)
            distance = abs(c - j)
            if change:
                if mode != "open" or front == job["cap"] or distance > job["comp"]:
                    continue
            elif distance > (0 if mode == "hold" else 1):
                continue
            visit(k + 1, r, c, max(peak, costs[k]), steps + distance + change,
                  front + change, total + costs[k])

    for ring, j, costs in gears:
        visit(1, ring, j, costs[0], 0, 0, costs[0])
    curve = [min(by_count[:b + 1]) for b in range(len(by_count))]
    return best, curve, paths


def check_path(job, path):
    """Rescore the submitted witness, allowing any path tied for the optimum."""
    if not isinstance(path, list) or len(path) != len(job["legs"]):
        raise ValueError("wrong path length")
    front = rear = 0
    costs = []
    for k, (gear, leg) in enumerate(zip(path, job["legs"])):
        if not isinstance(gear, list) or len(gear) != 2 or any(type(x) != int for x in gear):
            raise ValueError(f"invalid gear on leg {k}")
        ring, cog = gear
        i = job["rings"].index(ring)
        j = job["cogs"].index(cog)
        edge = j if i == 0 else len(job["cogs"]) - 1 - j
        if edge < job["trim"]:
            raise ValueError(f"trim violation on leg {k}")
        if k:
            delta = abs(j - prev_j)
            switched = i != prev_i
            if leg[2] == "hold" and gear != path[k - 1]:
                raise ValueError(f"changed gear on hold leg {k}")
            if switched and leg[2] == "rear":
                raise ValueError(f"changed ring on rear leg {k}")
            if delta > (job["comp"] if switched else 1):
                raise ValueError(f"rear movement too large on leg {k}")
            front += switched
            rear += delta
        prev_i, prev_j = i, j
        costs.append(loss(job, leg, ring, cog))
    if front > job["cap"]:
        raise ValueError("exceeded front shift cap")
    return max(costs), rear + front, front, sum(costs)


def main():
    cases = list(jobs())
    driver = """
        import {solve} from './solve.mjs';
        import {readFileSync} from 'node:fs';
        const jobs = JSON.parse(readFileSync(0, 'utf8'));
        process.stdout.write(JSON.stringify(jobs.map(job => {
            try { return solve(job); }
            catch (error) { return {error: String(error)}; }
        })));
    """
    output = subprocess.check_output(
        ["node", "--input-type=module", "-e", driver],
        cwd=Path(__file__).resolve().parent, input=json.dumps(cases), text=True)
    answers = json.loads(output)
    counts = Counter()
    for case, (job, result) in enumerate(zip(cases, answers, strict=True)):
        best, curve, paths = exhaustive(job)
        try:
            score = tuple(result[key] for key in FIELDS)
            if any(type(x) != int for x in score) or score != best:
                raise ValueError("wrong objective")
            if result["frontier"] != curve or any(type(x) != int for x in result["frontier"]):
                raise ValueError("wrong frontier")
            if check_path(job, result["path"]) != best:
                raise ValueError("path fails to attain optimum")
        except (KeyError, TypeError, ValueError) as error:
            raise SystemExit(json.dumps(dict(seed=SEED, case=case, job=job, result=result,
                                             expected=best, frontier=curve, error=str(error))))
        counts["paths"] += paths
        counts["budgets"] += len(curve)
        counts["single_ring"] += len(job["rings"]) == 1
        counts["trimmed"] += job["trim"] > 0
        counts["zero_peak"] += best[0] == 0
        counts["uses_front"] += best[2] > 0
        counts["improves_with_budget"] += curve[-1] < curve[0]
        counts.update(leg[2] for leg in job["legs"][1:])
    print(json.dumps(dict(seed=SEED, cases=len(cases), random=RANDOM_CASES,
                          coverage=counts), sort_keys=True, separators=(",", ":")))


if __name__ == "__main__":
    main()
