function check(ok, field) {
  if (!ok) throw new RangeError(field);
}
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const asc = (v, a, b) =>
  Array.isArray(v) &&
  v.length <= 12 &&
  [...v].every((x, i) => int(x, a, b) && (!i || x > v[i - 1]));
export function validate(j) {
  check(asc(j.rings, 20, 70) && int(j.rings.length, 1, 2), "rings");
  check(asc(j.cogs, 9, 60) && int(j.cogs.length, 2, 12), "cogs");
  check(asc(j.band, 30, 180) && j.band.length === 2, "band");
  check(int(j.wheel, 1000, 3000), "wheel");
  check(
    int(
      j.trim,
      0,
      j.rings.length === 1 ? 0 : Math.floor((j.cogs.length - 1) / 2),
    ),
    "trim",
  );
  check(int(j.comp, 0, 3), "comp");
  check(int(j.cap, 0, 6), "cap");
  check(Array.isArray(j.legs) && int(j.legs.length, 1, 10000), "stages");
  for (let i = 0; i < j.legs.length; i++) {
    const x = j.legs[i];
    check(
      Array.isArray(x) &&
        x.length === 3 &&
        int(x[0], 1, 1200) &&
        int(x[1], x[0], 1200) &&
        ["open", "hold", "rear"].includes(x[2]),
      "stage " + (i + 1),
    );
  }
  return j;
}
export function parse(text) {
  check(
    typeof text === "string" &&
      text.length <= 500000 &&
      new TextEncoder().encode(text).length <= 500000,
    "size",
  );
  let rows = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r\n?|\n/)
    .map((l) => l.split(",").map((v) => v.trim()));
  const read = (i, key, len) => {
    const [name, ...values] = rows[i] || [];
    check(
      name === key &&
        (!len || values.length === len) &&
        values.every((v) => /^\d{1,4}$/.test(v)),
      key,
    );
    return values.map(Number);
  };
  const rings = read(0, "rings"),
    cogs = read(1, "cogs"),
    [wheel, lo, hi, trim, comp, cap] = read(2, "setup", 6);
  check(rows[3]?.join(",") === "low_kmh,high_kmh,entry", "header");
  const legs = rows.slice(4).map((row, i) => {
    check(
      row.length === 3 &&
        row.slice(0, 2).every((v) => /^\d{1,3}(\.\d)?$/.test(v)),
      "stage " + (i + 1),
    );
    return [Math.round(row[0] * 10), Math.round(row[1] * 10), row[2]];
  });
  return validate({
    rings,
    cogs,
    wheel,
    band: [lo, hi],
    trim,
    comp,
    cap,
    legs,
  });
}
export function csv(j) {
  validate(j);
  return (
    [
      ["rings", ...j.rings],
      ["cogs", ...j.cogs],
      ["setup", j.wheel, ...j.band, j.trim, j.comp, j.cap],
      ["low_kmh", "high_kmh", "entry"],
      ...j.legs.map(([a, b, m]) => [a / 10, b / 10, m]),
    ]
      .map((r) => r.join(","))
      .join("\n") + "\n"
  );
}
function gears(j) {
  return j.rings.flatMap((ring, r) =>
    j.cogs.flatMap((cog, i) =>
      (r === 0 ? i < j.trim : i >= j.cogs.length - j.trim) ? [] : [[ring, cog]],
    ),
  );
}
export function rpm(j, [ring, cog], v) {
  return (v * 100000 * cog) / (60 * j.wheel * ring);
}
export function loss(j, [ring, cog], [a, b], mid = false) {
  // Twice the numerator and denominator also represent half-step midpoints.
  const d = 120 * j.wheel * ring,
    u = 100000 * cog;
  const diff = Math.max(
    0,
    j.band[0] * d - u * (mid ? a + b : 2 * a),
    u * (mid ? a + b : 2 * b) - j.band[1] * d,
  );
  return Math.floor((diff * 1000 + d - 1) / d);
}
function graph(j, g) {
  const result = { open: [], rear: [], hold: [] };
  for (const [mode, rows] of Object.entries(result)) {
    for (let k = 0; k < g.length; k++) {
      const adjacent = [];
      for (let i = 0; i < g.length; i++) {
        const front = Number(g[i][0] !== g[k][0]);
        const rear = Math.abs(
          j.cogs.indexOf(g[i][1]) - j.cogs.indexOf(g[k][1]),
        );
        if (
          front
            ? mode === "open" && rear <= j.comp
            : rear <= (mode === "hold" ? 0 : 1)
        )
          adjacent.push({ i, front, steps: front + rear });
      }
      rows.push(adjacent);
    }
  }
  return result;
}
const better = (a, b) =>
  a.some((v, i) => v < b[i] && a.slice(0, i).every((x, k) => x === b[k]));
export function audit(j, path) {
  validate(j);
  const g = gears(j),
    adj = graph(j, g);
  check(Array.isArray(path) && path.length === j.legs.length, "path");
  let peak = 0,
    steps = 0,
    front = 0,
    total = 0,
    prev = -1;
  for (let t = 0; t < j.legs.length; t++) {
    const pair = path[t],
      k = g.findIndex(
        ([r, c]) =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          r === pair[0] &&
          c === pair[1],
      );
    check(k >= 0, "gear " + (t + 1));
    if (t) {
      const edge = adj[j.legs[t][2]][k].find((e) => e.i === prev);
      check(edge, "transition " + (t + 1));
      steps += edge.steps;
      front += edge.front;
    }
    const v = loss(j, g[k], j.legs[t]);
    peak = Math.max(peak, v);
    total += v;
    prev = k;
  }
  check(front <= j.cap, "front budget");
  return { peak, steps, front, total, path };
}
export function solve(j, method = "optimal") {
  validate(j);
  check(["optimal", "midpoint", "greedy"].includes(method), "method");
  const g = gears(j),
    adj = graph(j, g),
    n = g.length,
    size = (j.cap + 1) * n,
    T = j.legs.length;
  if (method === "greedy") {
    let f = 0,
      k = 0,
      path = [];
    j.legs.forEach((leg, t) => {
      const edges = t
        ? adj[leg[2]][k]
        : g.map((_, i) => ({ i, front: 0, steps: 0 }));
      let best;
      for (let e of edges) {
        if (f + e.front > j.cap) continue;
        const score = [
          loss(j, g[e.i], leg),
          e.steps,
          e.front,
          Math.abs(rpm(j, g[e.i], leg[0] + leg[1]) - j.band[0] - j.band[1]),
        ];
        if (!best || better(score, best.score)) best = { score, e };
      }
      k = best.e.i;
      f += best.e.front;
      path.push(g[k]);
    });
    return audit(j, path);
  }
  const costs = new Int32Array(T * n);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < n; k++)
      costs[t * n + k] = loss(j, g[k], j.legs[t], method === "midpoint");
  // Pass one tracks the best bottleneck for each (gear, exact number of front moves).
  let prev = new Float64Array(size).fill(Infinity),
    next = prev.slice();
  prev.set(costs.subarray(0, n));
  const prefix = [];
  for (let t = 0; t < T; t++) {
    if (t) {
      const rows = adj[j.legs[t][2]];
      for (let s = 0; s < size; s++) {
        const k = s % n,
          base = s - k;
        let b = Infinity;
        for (const e of rows[k]) {
          const p = base + e.i - e.front * n;
          if (p >= 0 && prev[p] < b) b = prev[p];
        }
        next[s] = Math.max(costs[t * n + k], b);
      }
      [prev, next] = [next, prev];
    }
    prefix.push(Math.min(...prev));
  }
  const frontier = Array.from({ length: j.cap + 1 }, (_, i) =>
    Math.min(...prev.subarray(0, (i + 1) * n)),
  );
  const bound = frontier.at(-1);
  // A low prefix peak may be erased by a later climb. Reoptimise additive
  // costs over the whole subgraph that survives the final bound.
  const back = new Uint8Array(T * size);
  prev.fill(Infinity);
  let sum = new Float64Array(size),
    work = sum.slice();
  for (let k = 0; k < n; k++)
    if (costs[k] <= bound) {
      prev[k] = 0;
      sum[k] = costs[k];
    }
  for (let t = 1; t < T; t++) {
    const rows = adj[j.legs[t][2]];
    next.fill(Infinity);
    for (let s = 0; s < size; s++) {
      const k = s % n,
        v = costs[t * n + k],
        base = s - k;
      if (v > bound) continue;
      let b = Infinity,
        z = Infinity,
        from = 0;
      for (const e of rows[k]) {
        const p = base + e.i - e.front * n;
        if (p < 0 || prev[p] === Infinity) continue;
        const steps = prev[p] + e.steps;
        if (steps < b || (steps === b && sum[p] < z)) {
          b = steps;
          z = sum[p];
          from = p;
        }
      }
      next[s] = b;
      work[s] = z + v;
      back[t * size + s] = from;
    }
    [prev, next] = [next, prev];
    [sum, work] = [work, sum];
  }
  let best, at;
  for (let s = 0; s < size; s++) {
    const score = [prev[s], Math.floor(s / n), sum[s]];
    if (!best || better(score, best)) {
      best = score;
      at = s;
    }
  }
  const path = new Array(T);
  for (let t = T - 1; t >= 0; t--) {
    path[t] = g[at % n];
    at = back[t * size + at];
  }
  const result = audit(j, path);
  if (method === "midpoint") return { ...result, midpointPeak: bound };
  check(
    result.peak === bound &&
      result.steps === best[0] &&
      result.front === best[1] &&
      result.total === best[2],
    "reconstruction",
  );
  return { ...result, frontier, critical: prefix.indexOf(bound) };
}
export function report(j) {
  return {
    format: "CadencePath/1",
    job: j,
    plan: solve(j),
    greedy: solve(j, "greedy"),
    midpoint: solve(j, "midpoint"),
  };
}
export function card(j, plan) {
  audit(j, plan.path);
  const rows = [
    "stage,low_kmh,high_kmh,entry,ring,cog,rear_index_delta,rpm_low,rpm_high,breach_millirpm",
  ];
  plan.path.forEach((pair, i) => {
    const [a, b, m] = j.legs[i];
    rows.push(
      [
        i + 1,
        a / 10,
        b / 10,
        m,
        ...pair,
        i ? j.cogs.indexOf(pair[1]) - j.cogs.indexOf(plan.path[i - 1][1]) : 0,
        rpm(j, pair, a).toFixed(3),
        rpm(j, pair, b).toFixed(3),
        loss(j, pair, j.legs[i]),
      ].join(","),
    );
  });
  return rows.join("\r\n") + "\r\n";
}
