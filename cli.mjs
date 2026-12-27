import { statSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { report, parse, card } from "./solve.mjs";
function read(path, n = 500000) {
  const st = statSync(path);
  if (!st.isFile() || st.size > n) throw Error("file size");
  return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
}
try {
  const [op, f, r, ...rest] = process.argv.slice(2);
  if (
    rest.length ||
    !(
      (op === "demo" && f === undefined) ||
      (["card", "solve"].includes(op) && f && r === undefined) ||
      (op === "verify" && f && r)
    )
  )
    throw Error(
      "node cli.mjs demo | solve route.csv | card route.csv | verify route.csv report.json",
    );
  const j = parse(read(f ?? new URL("./examples/ridge.csv", import.meta.url)));
  const out = report(j);
  if (op === "verify") {
    if (!isDeepStrictEqual(out, JSON.parse(read(r, 8000000))))
      throw Error("report mismatch");
    console.log("Verified", j.legs.length, "stages");
  } else
    process.stdout.write(
      op === "card" ? card(j, out.plan) : JSON.stringify(out, null, 2) + "\n",
    );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
