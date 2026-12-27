import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  audit,
  parse,
  report,
  solve,
  validate,
  card,
  csv,
  loss,
  rpm,
} from "./solve.mjs";
import { chart, drive } from "./chart.mjs";
const file = "examples/ridge.csv",
  sample = readFileSync(file, "utf8"),
  ride = parse(sample);
const expected = JSON.parse(readFileSync("evidence/ridge.json"));
const cli = (...args) =>
  spawnSync(process.execPath, ["cli.mjs", ...args], { encoding: "utf8" });
const simple = {
  rings: [50],
  cogs: [15, 16],
  wheel: 2000,
  band: [79, 81],
  trim: 0,
  comp: 0,
  cap: 0,
  legs: [
    [300, 300, "open"],
    [320, 320, "rear"],
    [1200, 1200, "hold"],
  ],
};
test("demo and both challengers are reproducible", () => {
  assert.deepEqual(report(ride), expected);
  assert.deepEqual(JSON.parse(cli("demo").stdout), expected);
  assert.deepEqual(JSON.parse(cli("solve", file).stdout), expected);
  assert.deepEqual(
    [expected.plan.peak, expected.midpoint.peak, expected.greedy.peak],
    [9536, 10190, 16056],
  );
  assert(expected.midpoint.total < expected.plan.total);
  assert.equal(expected.midpoint.midpointPeak, 1341);
});
test("a single plausible but forbidden change on entry 4 invalidates the file", () => {
  const bad = JSON.parse(readFileSync("evidence/damaged.json"));
  assert.throws(() => audit(ride, bad.plan.path), /transition 4/);
  assert.equal(cli("verify", file, "evidence/ridge.json").status, 0);
  const r = cli("verify", file, "evidence/damaged.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /report mismatch/);
});
test("card is consistent and uses CRLF", () => {
  const raw = card(ride, expected.plan);
  assert.equal(cli("card", file).stdout, raw);
  const rows = raw.trim().split("\r\n");
  assert.equal(rows.length, 19);
  assert.equal(rows[10], "10,14,17,rear,34,21,0,68.464,83.135,9536");
  assert.equal(rows[8].split(",")[6], "-1");
});
test("input formatting and precision", () => {
  assert.equal(csv(parse("\ufeff" + sample.replaceAll("\n", "\r\n"))), sample);
  assert.deepEqual(parse(sample.replace("28,31", "0.1,120.0")).legs[0], [
    1,
    1200,
    "open",
  ]);
  for (const bad of [
    "0,1",
    "1,0",
    "1.01,2",
    "10,120.1",
    "1,",
    "2e0,3",
    "-1,2",
    "1,2,3",
  ])
    assert.throws(() => parse(sample.replace("28,31", bad)), /stage 1/);
});
test("reject ambiguous or oversized routes", () => {
  for (const bad of [
    "",
    " ".repeat(500001),
    "é".repeat(250001),
    sample.replace("entry", "mode"),
    sample.replace("open", "coast"),
    sample.replace("2105", "02105"),
    sample + "1,2,rear\n".repeat(10000),
  ])
    assert.throws(() => parse(bad), RangeError);
  assert.equal(cli("verify", file).status, 1);
});
test("hardware and policy limits", () => {
  for (const fields of [
    { rings: [50, 34] },
    { rings: [19] },
    { cogs: [12, 12] },
    { cogs: Array(2) },
    { cogs: [9, 61] },
    { band: [80, 80] },
    { band: [30, 181] },
    { wheel: 3001 },
    { wheel: 2000.1 },
    { trim: 6 },
    { comp: 4 },
    { cap: 7 },
    { cap: -1 },
    { legs: [] },
    { legs: Array(1) },
  ])
    assert.throws(() => validate({ ...ride, ...fields }), RangeError);
  assert.throws(() => solve({ ...simple, trim: 1 }), /trim/);
  assert.throws(() => solve(ride, "unknown"), /method/);
});
test("cadence units and directed rounding", () => {
  assert.equal(rpm(simple, [50, 16], 300), 80);
  assert.equal(loss(simple, [50, 16], [300, 300]), 0);
  assert.equal(loss(simple, [50, 16], [300, 304]), 67);
  assert.equal(loss(simple, [50, 16], [300, 304], true), 0);
  assert.equal(loss(simple, [50, 15], [316, 324]), 0);
  assert.equal(loss(simple, [50, 15], [315, 325]), 250);
});
test("a late bottleneck makes a previously inferior prefix optimal", () => {
  const full = solve(simple);
  assert.equal(full.steps, 0);
  assert.deepEqual(full.path, [
    [50, 15],
    [50, 15],
    [50, 15],
  ]);
  assert.equal(solve({ ...simple, legs: simple.legs.slice(0, 2) }).steps, 1);
  assert.equal(full.critical, 2);
});
test("budget curve and first binding prefix", () => {
  const { plan } = expected;
  assert.deepEqual(plan.frontier, [24794, 19039, 9536]);
  plan.frontier.forEach((v, cap) =>
    assert.equal(solve({ ...ride, cap }).peak, v),
  );
  assert.equal(plan.critical, 12);
  for (let end = 1; end <= 18; end++)
    assert.equal(
      solve({ ...ride, legs: ride.legs.slice(0, end) }).peak === plan.peak,
      end >= 13,
    );
});
test("trimmed, unknown and missing gears", () => {
  const j = { ...ride, legs: ride.legs.slice(0, 1) };
  for (const gear of [
    [34, 11],
    [50, 30],
    [34, 23],
    [50, 16, 1],
  ])
    assert.throws(() => audit(j, [gear]), /gear 1/);
  assert.throws(() => audit(j, []), /path/);
});
test("rear movement and front compensation have separate bounds", () => {
  const pair = [
    [34, 19],
    [50, 16],
  ];
  const j = {
    ...ride,
    legs: [
      [220, 240, "hold"],
      [300, 340, "open"],
    ],
  };
  assert.equal(audit(j, pair).steps, 3);
  assert.throws(() => audit({ ...j, cap: 0 }, pair), /front budget/);
  assert.throws(() => audit({ ...j, comp: 1 }, pair), /transition/);
  assert.throws(
    () =>
      audit(j, [
        [50, 19],
        [50, 16],
      ]),
    /transition/,
  );
  j.legs[1][2] = "rear";
  assert.throws(() => audit(j, pair), /transition/);
  assert.equal(
    audit(j, [
      [50, 19],
      [50, 17],
    ]).steps,
    1,
  );
});
test("no speed uncertainty yields identical optimised paths", () => {
  const j = { ...ride, legs: ride.legs.map(([v, , m]) => [v, v, m]) };
  assert.deepEqual(solve(j, "midpoint").path, solve(j).path);
});
test("one gear through all holds, first gear is free", () => {
  const j = { ...ride, legs: ride.legs.map(([a, b]) => [a, b, "hold"]) };
  for (const m of ["greedy", "midpoint", "optimal"])
    assert.equal(solve(j, m).steps, 0);
});
test("one stage, tied gears, first stable choice", () => {
  const j = { ...simple, band: [70, 90], legs: [[300, 300, "rear"]], cap: 6 };
  const p = solve(j);
  assert.deepEqual(p.path, [[50, 15]]);
  assert.deepEqual(p.frontier, Array(7).fill(0));
  assert.equal(p.critical, 0);
});
test("maximum state index and loss range are representable", () => {
  const j = {
    ...ride,
    rings: [20, 70],
    wheel: 1000,
    cogs: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 60],
    trim: 0,
    cap: 6,
    comp: 3,
    legs: [[1, 1200, "open"]],
  };
  assert.equal(loss(j, [20, 60], j.legs[0]), 5904000);
  assert(Number.isSafeInteger(10000 * 5904000));
  assert.equal(solve(j).front, 0);
});
test("chart hit testing clamps to the visible window", () => {
  for (const w of [260, 700]) {
    const c = chart(ride, expected.plan, 17, w);
    assert.equal(c.at(-30), w === 260 ? 6 : 0);
    assert.equal(c.at(w), 17);
    assert.doesNotMatch(c.html, /NaN|Infinity/);
  }
  assert.match(drive([30, 36]), / 0 1 1 .* 0 0 1 /);
});
