import { parse, solve, audit } from "./solve.mjs";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const base = parse(
  readFileSync(new URL("./examples/ridge.csv", import.meta.url), "utf8"),
);
const methods = ["optimal", "midpoint", "greedy"];
function generate(seed, length) {
  let s = seed;
  function rnd(n) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s >>> 8) % n;
  }
  let speed = 180 + rnd(160);
  const legs = Array.from({ length }, (_, i) => {
    speed = Math.max(145, Math.min(440, speed + rnd(101) - 50));
    const spread = seed % 8 === 0 ? 0 : rnd(28);
    const m = rnd(10);
    return [
      speed - spread,
      speed + spread,
      !i || m < 6 ? "open" : m < 9 ? "rear" : "hold",
    ];
  });
  return { ...base, cap: seed % 7, trim: seed % 3, comp: seed % 4, legs };
}
function run(job, m) {
  const t = performance.now(),
    p = solve(job, m),
    ms = +(performance.now() - t).toFixed(3);
  assert(ms <= 3000);
  const { peak, steps, front, total } = audit(job, p.path);
  assert.deepEqual(
    [peak, steps, front, total],
    [p.peak, p.steps, p.front, p.total],
  );
  return { peak, steps, front, total, ms };
}
function compare(a, b) {
  return (
    a.peak - b.peak ||
    a.steps - b.steps ||
    a.front - b.front ||
    a.total - b.total
  );
}
if (process.argv[2]) {
  const j = { ...generate(939, 10000), trim: 0, cap: 6, comp: 3 };
  const result = run(j, process.argv[2]);
  result.rssKiB = process.resourceUsage().maxRSS;
  assert(result.rssKiB < 262144);
  console.log(JSON.stringify(result));
} else {
  const stress = {},
    paired = [];
  const summary = {};
  for (let method of methods) {
    stress[method] = JSON.parse(
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), method], {
        timeout: 8000,
      }),
    );
    assert(compare(stress.optimal, stress[method]) <= 0);
    if (method !== "optimal")
      summary[method] = {
        lowerPeak: 0,
        equalPeak: 0,
        allTied: 0,
        moreSteps: 0,
        higherTotal: 0,
      };
  }
  for (let seed = 401; seed <= 528; seed++) {
    const job = generate(seed, 96),
      row = { seed };
    methods.push(methods.shift());
    for (let m of methods) row[m] = run(job, m);
    const a = row.optimal;
    for (let m of Object.keys(summary)) {
      const b = row[m],
        c = summary[m];
      assert(compare(a, b) <= 0);
      if (!compare(a, b)) c.allTied++;
      c[a.peak < b.peak ? "lowerPeak" : "equalPeak"]++;
      if (a.steps > b.steps) c.moreSteps++;
      if (a.total > b.total) c.higherTotal++;
    }
    paired.push(row);
  }
  assert(summary.midpoint.allTied >= 16 && summary.greedy.lowerPeak > 0);
  console.log(
    JSON.stringify(
      {
        node: process.version,
        cpu: cpus()[0].model,
        platform: process.platform,
        summary,
        stress,
        paired,
      },
      null,
      2,
    ),
  );
}
