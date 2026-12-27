# CadencePath

[Open CadencePath](https://loaff123.github.io/cadencepath/) · [简体中文](#简体中文)

On the example climb, limiting front shifts to zero puts the worst stage 24.794 rpm outside a 78–96 rpm target. With two front changes, that drops to 9.536 rpm. CadencePath finds the gear sequence behind those numbers, including where to shift **before** a section that requires staying in gear.

Start with **Jump to worst**. On stage 10 the simulated speed is 14–17 km/h. With a 34-tooth ring and 21-tooth cog, cadence ranges from 68.464 to 83.135 rpm. Switch between Interval, Midpoint and Greedy. Try changing an entry to Hold or varying the front shift limit. Edits return to Interval. The chart and shift card follow the selected strategy. The limit curve always describes the best interval plan.

## Run offline

With Node 24, run this from the project directory. No packages, network or GPU required.

```sh
node cli.mjs demo
```

The full JSON includes the input and all three plans. The example interval plan has `peak=9536`, `steps=10`, `front=2` and `total=50154`. Misses are in thousandths of an rpm, rounded up per stage. Each gear is a pair of tooth counts in front, rear order. To edit, export and verify a route, use these commands.

```sh
node cli.mjs solve examples/ridge.csv > ride.json
node cli.mjs verify examples/ridge.csv ride.json
node cli.mjs card examples/ridge.csv > shifts.csv
```

For a local web version run `python3 -m http.server 8000 --bind 127.0.0.1` here and visit http://127.0.0.1:8000/. Use a web server for ES modules and the example CSV. All calculations happen on your device. Export your ride before refreshing. No uploads, account or persistent storage. For long rides, import a full CSV. The chart and table show windows of the route. The download includes every stage.

## Input

Copy [ridge.csv](examples/ridge.csv) or use this short example. Use plain comma-separated UTF-8 without quotes, at most 500,000 bytes.

```csv
rings,34,50
cogs,11,12,13,14,15,16,17,19,21,24,27,30
setup,2105,78,96,2,2,2
low_kmh,high_kmh,entry
22,25,open
18,22,open
16,19,rear
14,17,rear
15,18,hold
```

- Use increasing whole tooth counts for 1–2 rings (20–70) and 2–12 cogs (9–60).
- Setup gives rollout in mm (1000–3000), increasing target rpm limits (30–180), trim, rear compensation (0–3 steps), then the front shift limit (0–6). These are integers. Measure rollout for your wheel and tyre.
- Trim excludes that many smallest cogs on the small ring and largest on the big ring. Set it to zero on a single ring. On a double, trim must be less than half the cog count.
- Supply 1–10,000 stages at 0.1–120 km/h, up to one decimal place. Choose any valid first gear. Thereafter `hold` freezes both gears, `rear` allows at most one rear step and `open` also permits a front shift with up to the specified rear compensation. Positive rear steps move towards bigger cogs.

The model minimises peak miss first, then steps, front changes and summed misses. On the simulated ride Midpoint has a lower sum but a worse peak. The result covers steady pedalling within the supplied speed ranges. It excludes coasting, shift timing, effort, drivetrain compatibility and safety under load. Plan off the bike. There are no field trials or hardware controls.

## Reproduce

```sh
node --test test.mjs
python3 -I -B reference.py
node benchmark.mjs > paired.json
python3 -I -B release.py --site ../site.zip
```

Use fresh archive names. See [technical report](REPORT.md) for validation, browser checks, trade-offs and sources. [MIT](LICENSE).

## 简体中文

在模拟爬坡路线中，若不换前盘，最差路段的踏频会超出 78–96 rpm 目标区间 24.794 rpm。允许两次前盘换挡后，峰值降到 9.536 rpm。CadencePath 根据各段速度范围推算整条路线的挡位，能在锁挡路段到来前提前换挡。

点击“定位最差路段”。第 10 段时速为 14–17 公里，前盘 34 齿、后飞轮 21 齿，踏频为 68.464–83.135 rpm。可在区间规划、中点规划和逐段贪心之间切换，改变前盘上限或锁定某段。改动后回到区间规划。换挡表跟随所选策略，上限对比始终展示区间规划的最小峰值。

安装 Node 24 后，在项目目录运行 `node cli.mjs demo` 即可离线复算。用 `node cli.mjs card examples/ridge.csv > shifts.csv` 导出换挡表，用 `node cli.mjs verify examples/ridge.csv evidence/ridge.json` 复核报告。示例需要 10 个换挡动作，其中 2 次换前盘。JSON 越界量以千分之一 rpm 表示，逐段向上取整。前后齿数依次排列。网页可通过 `python3 -m http.server 8000 --bind 127.0.0.1` 启动，访问 http://127.0.0.1:8000/ 。数据留在浏览器内，刷新前请先导出。

用[样例](examples/ridge.csv)修改。UTF-8 纯逗号分隔文件最多 500,000 字节。前盘 1–2 个，20–70 齿，后飞轮 2–12 片，9–60 齿，均按齿数递增。setup 依次为轮周长毫米数 1000–3000、踏频下上限 30–180、每盘排除片数、换前盘时的后拨补偿步数 0–3、换前盘次数上限 0–6，均为整数。单盘排除数填零。双盘排除数须小于飞轮片数的一半，小盘排除最小几片，大盘排除最大几片。

输入 1–10,000 段，时速 0.1–120 公里，最多一位小数。首段可自由选合法挡位。之后每段进段时，hold 保持，rear 最多动一片后拨，open 还可换前盘并按补偿上限调整后拨。后拨正数代表换向更大的飞轮片。长路线建议导入 CSV，下载会包含所有路段。

先最小化越界峰值，再依次减少动作数、前盘次数和越界总和。样例中中点规划的越界总和更小，峰值更高。模型仅考虑换挡后稳定踩踏，未建模滑行、换挡耗时、踩踏负载或硬件兼容性。未做实车验证，请停车后使用。上方复现命令和[技术报告](REPORT.md)给出完整测试方法。采用 [MIT 许可](LICENSE)。
