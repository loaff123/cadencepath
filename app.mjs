import { parse, report, card, loss, rpm, csv } from "./solve.mjs";
import { chart, drive } from "./chart.mjs";
const $ = (id) => document.getElementById(id);
let example;
try {
  const response = await fetch("./examples/ridge.csv");
  if (!response.ok) throw Error("sample unavailable");
  example = parse(await response.text());
} catch {
  $("studio").innerHTML =
    '<p role="alert">Could not load the example. Check the server and try again. / 样例加载失败，请检查服务器后重试。</p><button id="retry">Retry / 重试</button>';
  $("retry").onclick = () => location.reload();
  $("help").disabled = $("lang").disabled = true;
}
if (example) {
  const keys = ["plan", "midpoint", "greedy"];
  let job = structuredClone(example),
    out = report(job),
    method = "plan",
    idx = 7,
    zh = false,
    pick;
  const t = (a, b) => (zh ? b : a);
  const name = (k) =>
    ({
      plan: t("Interval", "区间规划"),
      midpoint: t("Midpoint", "中点规划"),
      greedy: t("Greedy", "逐段贪心"),
    })[k];
  const mode = (k) =>
    ({
      open: t("Open", "可换前盘"),
      rear: t("Rear only", "仅后拨"),
      hold: t("Hold", "锁挡"),
    })[k];
  const score = (v) => (v / 1000).toFixed(3);
  const segment = (i, p) =>
    job.legs[i]
      .slice(0, 2)
      .map((v) => rpm(job, p.path[i], v).toFixed(1))
      .join("–");
  const speed = (i) =>
    job.legs[i]
      .slice(0, 2)
      .map((v) => v / 10)
      .join("–");
  const gear = (pair) => pair.join(" × ");
  function cue(i, p) {
    if (i === 0) return t("Starting gear", "起步挡位");
    const [a, b] = p.path[i - 1],
      [c, d] = p.path[i];
    const delta = job.cogs.indexOf(d) - job.cogs.indexOf(b);
    return a === c && !delta
      ? t("Keep gear", "保持挡位")
      : [
          a !== c ? t("Front ", "前盘 ") + a + " → " + c : "",
          delta
            ? t("Rear ", "后拨 ") + (delta > 0 ? "+" : "−") + Math.abs(delta)
            : "",
        ]
          .filter(Boolean)
          .join("  ·  ");
  }
  function plot() {
    const view = chart(job, out[method], idx, $("chart").clientWidth);
    $("chart").innerHTML = view.html;
    pick = view.at;
  }
  function show(i) {
    idx = i;
    const p = out[method],
      pair = p.path[idx],
      leg = job.legs[idx],
      v = loss(job, pair, leg);
    plot();
    $("slider").value = i + 1;
    $("prev").disabled = !i;
    $("next").disabled = i === job.legs.length - 1;
    $("stage").textContent =
      t("Stage ", "路段 ") + (i + 1) + " / " + job.legs.length;
    $("mode").textContent = name(method);
    $("drive").innerHTML = drive(pair);
    $("cue").innerHTML = gear(pair) + " T<span>" + cue(idx, p) + "</span>";
    $("numbers").innerHTML = [
      [t("Speed", "速度"), speed(i) + " km/h"],
      [t("Cadence", "踏频"), segment(i, p) + " rpm"],
      [t("Outside target", "最大越界"), score(v) + " rpm"],
    ]
      .map(
        ([title, value], n) =>
          '<div class="row"><span>' +
          title +
          '</span><b class="' +
          (n === 2 && v ? "warn" : "") +
          '">' +
          value +
          "</b></div>",
      )
      .join("");
    $("entry").value = leg[2];
    $("entry").disabled = !idx;
    $("entry").hidden = !idx;
    document.querySelector("label[for=entry]").hidden = !idx;
    if (i < first || i >= first + pageSize) list();
    const old = $("card").querySelector(".current");
    if (old) old.classList.remove("current");
    const row = $("card")
      .querySelector('[data-i="' + idx + '"]')
      ?.closest("tr");
    if (row) {
      row.classList.add("current");
      const sc = $("card"),
        r = row.getBoundingClientRect(),
        b = sc.getBoundingClientRect();
      if (r.top < b.top + 40 || r.bottom > b.bottom)
        sc.scrollTop += r.top - b.top - sc.clientHeight / 2 + r.height / 2;
    }
    $("slider").setAttribute(
      "aria-valuetext",
      $("stage").textContent +
        " · " +
        gear(pair) +
        " · " +
        segment(i, p) +
        " rpm",
    );
  }
  function table(head, body) {
    return (
      "<table><thead><tr>" +
      head.map((h) => '<th scope="col">' + h + "</th>").join("") +
      "</tr></thead><tbody>" +
      body
        .map(
          ([highlight, ...fields]) =>
            '<tr class="' +
            (highlight ? "current" : "") +
            '">' +
            fields.map((v) => "<td>" + v + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>"
    );
  }
  const pageSize = 40;
  let first = -1;
  $("earlier").onclick = () => show(first - pageSize);
  $("later").onclick = () => show(first + pageSize);
  function list() {
    first = Math.floor(idx / pageSize) * pageSize;
    const end = Math.min(first + pageSize, job.legs.length);
    $("pages").hidden = job.legs.length <= pageSize;
    $("range").textContent = first + 1 + "–" + end;
    $("earlier").disabled = first === 0;
    $("later").disabled = end === job.legs.length;
    $("card").scrollTop = 0;
    const p = out[method];
    $("card").innerHTML = table(
      [
        t("Stage", "路段"),
        "km/h",
        t("Entry", "限制"),
        t("Gear", "齿数"),
        t("Action", "操作"),
        "rpm",
        t("Miss · rpm", "越界 · rpm"),
      ],
      job.legs.slice(first, end).map((leg, offset) => {
        const i = offset + first;
        return [
          idx === i,
          '<button data-i="' + i + '">' + (i + 1) + "</button>",
          speed(i),
          i ? mode(leg[2]) : "—",
          gear(p.path[i]),
          cue(i, p),
          segment(i, p),
          score(loss(job, p.path[i], leg)),
        ];
      }),
    );
  }
  function draw() {
    for (const e of document.querySelectorAll("[data-zh]"))
      e.textContent = zh ? e.dataset.zh : e.dataset.en;
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = t(
      "CadencePath · Cycling shift planner",
      "CadencePath · 自行车换挡规划",
    );
    $("lang").textContent = zh ? "English" : "简体中文";
    $("origin").textContent =
      (csv(job) === csv(example)
        ? t("Ridgeline · simulated", "山脊线 · 模拟路线")
        : t("Custom ride", "自定义路线")) +
      " / " +
      job.rings.length +
      " × " +
      job.cogs.length +
      " / " +
      job.legs.length +
      t(" stages", " 段");
    $("legend").innerHTML = [
      job.band.join("–") + " rpm",
      t("Outside target", "越界"),
      t("Midpoint", "区间中点"),
    ]
      .map((v) => "<span><i></i>" + v + "</span>")
      .join("");
    $("selectors").innerHTML = keys
      .map(
        (k) =>
          '<button data-method="' +
          k +
          '" aria-pressed="' +
          (k === method) +
          '">' +
          name(k) +
          "<b>" +
          score(out[k].peak) +
          "</b><small>" +
          t("worst miss · rpm", "最大越界 · rpm") +
          "</small></button>",
      )
      .join("");
    $("unit").textContent = t("Worst miss · rpm", "最大越界 · rpm");
    $("slider").max = job.legs.length;
    $("slider").ariaLabel = t("Stage", "路段");
    $("prev").ariaLabel = t("Previous stage", "上一段");
    $("next").ariaLabel = t("Next stage", "下一段");
    $("entry").innerHTML = ["open", "rear", "hold"]
      .map((k) => '<option value="' + k + '">' + mode(k) + "</option>")
      .join("");
    $("cap").value = job.cap;
    $("curve").innerHTML = out.plan.frontier
      .map(
        (v, i) =>
          '<button data-budget="' +
          i +
          '" aria-pressed="' +
          (job.cap === i) +
          '">' +
          i +
          t(" max", " 次") +
          "<b>" +
          score(v) +
          " rpm</b></button>",
      )
      .join("");
    const critical = out.plan.critical + 1;
    $("why").textContent =
      t(
        "Best possible worst miss by front shift limit. ",
        "各前盘换挡上限下可达到的最小越界峰值。",
      ) +
      (out.plan.peak
        ? t(
            "With misses rounded up to 0.001 rpm, the minimum peak through stage " +
              critical +
              " is " +
              score(out.plan.peak) +
              " rpm.",
            "按 0.001 rpm 向上取整，规划到第 " +
              critical +
              " 段时，最小越界峰值为 " +
              score(out.plan.peak) +
              " rpm。",
          )
        : t("A complete sequence fits the band.", "存在全程不越界的方案。"));
    $("table").innerHTML = table(
      [
        t("Strategy", "策略"),
        t("Worst miss", "最大越界"),
        t("Steps", "动作数"),
        t("Front", "换前盘"),
        t("Sum of misses", "越界总和"),
      ],
      keys.map((k) => [
        k === method,
        name(k),
        score(out[k].peak) + " rpm",
        out[k].steps,
        out[k].front,
        score(out[k].total) + " rpm",
      ]),
    );
    $("about").textContent = t(
      "All three paths are scored over the full speed ranges. Rear +1 moves to a larger cog. The shift card follows the selected strategy.",
      "三种方案都按完整速度区间评分。后拨 +1 表示换向更大的飞轮片。换挡表跟随所选策略。",
    );
    $("sheet").textContent = "↓ " + name(method) + t(" card CSV", "换挡表 CSV");
    $("card").ariaLabel = t("Shift card", "换挡表");
    $("table").ariaLabel = t("Comparison", "策略对比");
    for (const b of document.querySelectorAll(".close"))
      b.ariaLabel = t("Close", "关闭");
    list();
    show(idx);
  }
  function compute() {
    out = report(job);
    method = "plan";
    idx = Math.min(idx, job.legs.length - 1);
    draw();
  }
  $("entry").onchange = (e) => {
    job.legs[idx][2] = e.target.value;
    compute();
  };
  $("cap").innerHTML = Array.from(
    { length: 7 },
    (_, i) => "<option>" + i + "</option>",
  ).join("");
  $("cap").onchange = (e) => {
    job.cap = +e.target.value;
    compute();
  };
  $("curve").onclick = (e) => {
    let b = e.target.closest("button");
    if (!b) return;
    job.cap = +b.dataset.budget;
    compute();
    $("curve")
      .querySelector("[aria-pressed=true]")
      .focus({ preventScroll: true });
  };
  $("selectors").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    method = b.dataset.method;
    draw();
    $("selectors")
      .querySelector("[aria-pressed=true]")
      .focus({ preventScroll: true });
  };
  $("slider").oninput = (e) => show(+e.target.value - 1);
  $("chart").onclick = (e) =>
    show(pick(e.clientX - $("chart").getBoundingClientRect().left));
  $("prev").onclick = () => show(idx - 1);
  $("next").onclick = () => show(idx + 1);
  $("card").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) jump(+b.dataset.i);
  };
  function jump(i) {
    show(i);
    $("slider").focus();
    $("plot").scrollIntoView({ block: "start" });
  }
  $("worst").onclick = () => {
    const p = out[method];
    jump(
      p.path.findIndex((pair, i) => loss(job, pair, job.legs[i]) === p.peak),
    );
  };
  new ResizeObserver(plot).observe($("chart"));
  $("lang").onclick = () => {
    zh = !zh;
    draw();
  };
  $("help").onclick = () => {
    $("copy").innerHTML =
      '<h2 id="guideTitle">' +
      t("Reading a shift plan", "读图指南") +
      "</h2>" +
      [
        t(
          "The simulated ridge ride starts fast, slows for a climb, then accelerates. Try the worst stage, switch strategies, then set the front shift limit to zero.",
          "模拟路线经历快速骑行、爬坡减速和再次加速。定位最差路段，切换策略，再把前盘上限设为零。",
        ),
        t(
          "Each bar is a cadence range for one speed interval. The line connects speed midpoints. Select a bar or use the stage slider. The chart follows the selected stage on longer rides.",
          "竖条为速度区间对应的踏频范围，折线连接中点。点击图表或用滑块选择路段，长路线会自动滚动。",
        ),
        t(
          "Interval minimises the largest miss, then mechanical steps, front changes and summed misses. Midpoint plans at one speed per stage. Greedy only considers the next gear.",
          "区间规划依次最小化越界峰值、动作数、前盘次数和越界总和。中点规划只看中间速度。贪心逐段选择。",
        ),
        t(
          "Rear only allows one rear step or staying put. Open also permits a front change with up to the chosen rear compensation in either direction. Hold keeps both gears. Trim excludes extreme cog pairs on each ring.",
          "仅后拨允许移动一片或不动。开放路段还可切换前盘，同时按补偿上限朝任一方向调后拨。锁挡则保持。排除数控制各盘避开的极端飞轮片数。",
        ),
        t(
          "Editing limits recomputes the interval plan. The first gear is free. This models steady pedalling after a shift. It ignores transients, load and compatibility. Use off the bike only.",
          "修改限制后重新计算区间规划。起步自选。模型只看换挡后的稳定踩踏，不含换挡过程、载荷和兼容性。请在停车后使用。",
        ),
      ]
        .map((v) => "<p>" + v + "</p>")
        .join("");
    $("guide").showModal();
  };
  function download(file, data, type = "text/csv") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  $("csv").onclick = () => download("ride.csv", csv(job));
  $("export").onclick = () =>
    download("cadence.json", JSON.stringify(out, null, 2), "application/json");
  $("sheet").onclick = () =>
    download(method + "-card.csv", card(job, out[method]));
  let stamp = 0,
    draft = null;
  const fields = [
    "rings",
    "cogs",
    "wheel",
    "bottom",
    "top",
    "trim",
    "comp",
    "budget",
  ];
  function error(text) {
    draft = null;
    $("apply").disabled = true;
    $("message").textContent = text;
  }
  function validateDraft() {
    stamp++;
    try {
      const [rings, cogs, ...values] = fields.map((id) => $(id).value);
      if (values.some((v) => !/^\d{1,4}$/.test(v))) throw Error("setup");
      draft = parse(
        [
          "rings," + rings,
          "cogs," + cogs,
          "setup," + values.join(","),
          "low_kmh,high_kmh,entry",
          $("text").value,
        ].join("\n"),
      );
      $("apply").disabled = false;
      $("message").textContent =
        draft.legs.length + t(" stages ready", " 段可计算");
    } catch (e) {
      error(t("Check ", "请检查 ") + e.message);
    }
  }
  function populate(j) {
    const labels = [
      t("Chainrings · teeth", "前盘齿数"),
      t("Cogs · smallest first", "飞轮齿数 · 从小到大"),
      t("Wheel rollout · mm", "轮周长 · mm"),
      t("Low rpm", "踏频下限"),
      t("High rpm", "踏频上限"),
      t("Trim per ring", "每盘排除数"),
      t("Rear compensation", "后拨补偿上限"),
      t("Front shift limit", "前盘换挡上限"),
    ];
    $("fields").innerHTML = fields
      .map((f, i) => "<label>" + labels[i] + '<input id="' + f + '"></label>')
      .join("");
    const values = [j.rings, j.cogs, j.wheel, ...j.band, j.trim, j.comp, j.cap];
    fields.forEach((f, i) => ($(f).value = values[i]));
    $("text").value = csv(j).split("\n").slice(4).join("\n");
    validateDraft();
  }
  $("text").oninput = $("fields").oninput = validateDraft;
  // Avoid processing thousands of separate line edits on a large paste.
  $("text").onpaste = (e) => {
    const value = e.clipboardData?.getData("text/plain");
    if (!value || value.length < 8192) return;
    e.preventDefault();
    const field = e.currentTarget;
    if (
      value.length +
        field.value.length -
        (field.selectionEnd - field.selectionStart) >
      500000
    ) {
      stamp++;
      error(
        t(
          "Paste too large. Edit the draft or reset.",
          "粘贴内容过长。请编辑或重置。",
        ),
      );
      return;
    }
    field.setRangeText(
      value.replace(/\r\n?/g, "\n"),
      field.selectionStart,
      field.selectionEnd,
      "end",
    );
    validateDraft();
  };
  $("edit").onclick = () => {
    $("file").value = "";
    populate(job);
    $("editor").showModal();
  };
  $("reset").onclick = () => {
    $("file").value = "";
    populate(example);
  };
  $("apply").onclick = () => {
    if (!draft) return;
    job = draft;
    compute();
    $("editor").close();
  };
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const current = ++stamp;
    error(t("Loading…", "加载中…"));
    try {
      if (file.size > 500000) throw Error("size");
      const next = parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
      if (stamp === current) populate(next);
    } catch (e) {
      if (stamp === current)
        error(t("Import failed · ", "导入失败 · ") + e.message);
    }
  };
  for (const e of document.querySelectorAll("[data-zh]"))
    e.dataset.en = e.textContent;
  draw();
}
