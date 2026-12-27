# CadencePath technical notes

## Question and scope

Can a rider choose a sequence of gears before a ride when speeds are ranges and some sections forbid shifting? A gear chart gives ratios. Real drivetrains can coordinate front and rear shifts. Here the missing input to a local choice is the sequence of future restrictions. The output includes the cost of forbidding front shifts and a downloadable plan, with each competing method scored over the same ranges.

The example uses the 34/50 and 11–30 tooth counts listed for [FC-R8100](https://bike.shimano.com/en-SG/products/components/pdp.P-FC-R8100.html) and [CS-R8100-12](https://bike.shimano.com/products/components/pdp.P-CS-R8100-12.html). [SRAM enhanced modes](https://support.sram.com/hc/en-us/articles/6030729480347-What-are-SRAM-eTap-AXS-enhanced-shift-modes-and-how-do-I-enable-them) and [Shimano synchronized shift](https://bike.shimano.com/technologies/details/shimano-synchronized-shift.html) provide context for compensation. These are hardware references only. The speed trace, wheel rollout, target, allowed shifts and trim are illustrative assumptions. No proprietary logic, route recordings or manufacturer artwork are included. There is no comparison to a physical derailleur.

## Method

The CSV parser converts speed to integer tenths of km/h. For integer speed v, rollout W in mm and front and rear counts F and R, cadence in rpm is v × 100000 × R / (60 × W × F). It increases linearly with speed. The maximum distance outside a closed target band is therefore attained at an endpoint. The loss is the larger of the low and high violations or zero, rounded **up** to milli-rpm. Use twice the denominator to handle midpoint half units. Multiplying before integer ceiling avoids floating boundary flips. Numerators before division stay below 2 × 10¹³, each loss below 6 million, and a 10,000-stage sum below 60 billion, all within exact integer range.

The route is fixed in advance. There is no adaptive recourse. Each leg gets equal weight irrespective of time. A step means one front change or one rear index of movement, so one front change plus two rear clicks costs three. The finite graph contains the allowed pairs after trim. Edges are symmetric for a given entry mode and include staying put. This ensures every valid input has a feasible solution.

1. For every stage, gear and **exact** front count, store the minimum achievable peak. Initialise every valid gear at zero shifts with its stage loss. For each later state take the maximum of its loss and the best predecessor peak. Subtract the edge's front change from the destination count when looking up predecessors. The minimum over final states with count at most k gives the curve at k. The first prefix with the full optimum is `critical` (zero based). It can differ from the first worst stage of the reconstructed path.
2. Remove all stage/gear pairs above the full-route peak. Among remaining predecessors minimise steps, then total loss at each fixed front count. At the end minimise steps, front count, then total loss. Additivity makes pruning safe here. Backtrack through byte indices (at most 168 states per stage). Residual ties follow ascending state and predecessor order. Recompute path feasibility and score after reconstruction.

A tempting one-pass approach loses useful prefixes. With rollout 2000, ring 50, cogs 15/16, band 79–81 and speeds 30, 32, 120 km/h, the second entry allows a rear move and the last requires holding. Starting on 16 then moving to 15 keeps the first two stages in range. Starting and remaining on 15 misses by 4 rpm initially. Both finish 219 rpm high. The second path wins with zero steps. The extreme speed makes a deliberate regression case.

For T stages, G gears, maximum incoming degree D and B allowed front shifts, the DP takes O(T G D (B+1)) time and O(T G (B+1)) space including backtracking, plus small fixed hardware graph setup. The web app and CLI use the same solver. The JSON verifier recomputes the complete deterministic report, so an alternative tied path can fail verification. The Python enumerator implements separate feasibility and exact rational scoring. The UI renders at most 24 chart columns and 40 card rows at once. All stages remain in the export.

## Tests and limits

| Gate | Observation |
|---|---|
| Strict peak improvement on ridge vs greedy | Interval 9.536, midpoint 10.190, greedy 16.056 rpm |
| At least 1,200 independent tiny jobs, all four objective fields and the curve equal | 1,824 cases, 780,592 enumerated paths, 7,224 budget points. Seed 20261227, including 24 directed cases |
| At least 100 paired jobs, no lexicographic regression | 128 jobs × 96 stages. All paths rescored. See [measured rows](evidence/benchmark.json) |
| Per strategy at 10,000 stages, ≤3 s and <256 MiB peak RSS | All three passed in fresh Node processes |
| Reject damaged report | [Stage 4 changes gear on hold](evidence/damaged.json). Path audit rejects the transition and CLI verify exits 1 |
| Interactive checks | [Four Chromium widths](evidence/browser.txt), both languages, keyboard, file errors, CSV and JSON, CLI agreement, reload and console. [Axe results](evidence/axe.txt) |

Greedy picks the best currently reachable interval loss, breaking ties by movement, front changes and then proximity to the band centre. Midpoint runs the same two passes using a single central speed, then reports full interval scores. On the example its midpoint-only peak of 1.341 rpm understates its range exposure. Its summed miss of 43.182 rpm beats Interval's 50.154 rpm.

Seeds 401–528 rotate strategy order, vary trim and compensation and include zero-width ranges every eighth seed. Same inputs and time ceiling, one solve per strategy per case. The table counts how often Interval achieved each outcome against the named baseline.

| Baseline | Lower peak | Equal peak | All four tied | More steps | Higher sum |
|---|---:|---:|---:|---:|---:|
| Greedy | 122 | 6 | 0 | 3 | 64 |
| Midpoint | 88 | 40 | 17 | 45 | 57 |

Seed 420 ties the greedy peak. Seed 464 needs more movement than greedy. The optimisation cannot promise fewer shifts or a smaller total breach. Synthetic draws do not establish expected savings for actual riders.

Stress seed 939 uses both rings, 12 cogs, no trim, cap 6 and compensation 3. Linux, AMD EPYC 9V74, Node 24.22.3. Elapsed time covers solve including its path audit. Peak RSS includes the process and subsequent recheck. These are single observations, not latency guarantees.

| Method | ms | KiB peak RSS | Peak miss, rpm |
|---|---:|---:|---:|
| Interval | 192.245 | 48,448 | 21.943 |
| Midpoint | 159.111 | 50,332 | 26.091 |
| Greedy | 25.323 | 42,952 | 48.265 |

## Browser reproduction

Run after the README checks with Python 3.12, npm, and Chromium on PATH as `chromium`. Versions are in runtime.lock. For a deployed copy, add `--live` with a fresh screenshot directory. Local mode also tests recovery from a deliberately corrupted example.

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

A 10,000-line automated textarea fill exceeded 10 seconds in an early test. Large pastes now replace the selected range directly. The 390 px test uses synthetic clipboard events and a separate full CSV import, visits the last page and checks the 10,000-row export. Prefer file import for long routes. Real mobile hardware, native clipboard behaviour and screen readers remain untested. The synchronous solver can briefly block rendering. The WCAG 2.0/2.1 A/AA axe checks found no violations in ten states, with incomplete contrast checks on SVG and dialog text. Static foreground/background checks gave 8.38:1 for selected axis text, 9.87:1 for normal axis text on navy, 15.31:1 for the editor and 6.43:1 for guide copy on white. Automated checks cannot certify accessibility.

The code, generated diagrams and synthetic examples use the project MIT licence. No runtime libraries are bundled. Test tools installed separately include Playwright (Apache-2.0), pyee (MIT), greenlet (MIT and PSF), typing_extensions (PSF) and axe-core (MPL-2.0).
