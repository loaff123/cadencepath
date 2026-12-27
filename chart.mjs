import { rpm } from "./solve.mjs";
const svg = (w, h, s) =>
  '<svg aria-hidden="true" viewBox="0 0 ' + w + " " + h + '">' + s + "</svg>";
const line = (x, y, X, Y, c, th = 1) =>
  '<line x1="' +
  x +
  '" y1="' +
  y +
  '" x2="' +
  X +
  '" y2="' +
  Y +
  '" stroke="' +
  c +
  '" stroke-width="' +
  th +
  '"/>';
const label = (x, y, value, colour = "#bbc9d4", anchor = "middle") =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  colour +
  '" text-anchor="' +
  anchor +
  '">' +
  value +
  "</text>";
const box = (x, y, w, h, c) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" fill="' +
  c +
  '"/>';
const dot = (x, y, r, c) =>
  '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>';
export function chart(j, p, idx, width) {
  const wide = width > 520,
    w = Math.max(245, width),
    h = wide ? 252 : 218,
    axis = w - 51;
  const size = Math.min(j.legs.length, wide ? 24 : 12);
  const start = Math.min(
    j.legs.length - size,
    Math.max(0, idx - Math.floor(size / 2)),
  );
  const seg = j.legs
    .slice(start, start + size)
    .map(([a, b], i) => [
      rpm(j, p.path[start + i], a),
      rpm(j, p.path[start + i], b),
    ]);
  const [low, high] = j.band,
    range = [low, high, ...seg.flat()];
  const tick =
    [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(
      (d) => d * 6 >= Math.max(...range) - Math.min(...range),
    ) || 5000;
  const min = Math.max(0, Math.floor((Math.min(...range) - 1) / tick) * tick),
    max = Math.ceil((Math.max(...range) + 1) / tick) * tick;
  const y = (v) => 14 + ((max - v) / (max - min)) * (h - 44),
    x = (i) => 44 + ((i + 0.5) * axis) / size;
  let s = box(44, y(high), axis, y(low) - y(high), "#214842");
  for (let v = min; v <= max; v += tick)
    s +=
      line(44, y(v), w - 7, y(v), "#ffffff21") +
      label(37, y(v) + 4, v, "#c5d1dd", "end");
  s +=
    line(44, y(high), w - 7, y(high), "#56b69d") +
    line(44, y(low), w - 7, y(low), "#56b69d");
  const mid = seg.map(([a, b], i) => [x(i), y((a + b) / 2)]);
  s += box(
    44 + ((idx - start) * axis) / size,
    8,
    axis / size,
    h - 31,
    "#ffffff10",
  );
  s +=
    '<polyline points="' +
    mid.map((v) => v.join(",")).join(" ") +
    '" fill="none" stroke="#d5e4ee" stroke-width="1.8"/>';
  for (const [i, [a, b]] of seg.entries()) {
    const active = i + start === idx,
      c = active ? "#ffebc8" : "#84e3ca",
      th = active ? 6 : 4;
    const u = x(i);
    s += line(u, y(a), u, y(b), c, th);
    if (a < low) s += line(u, y(a), u, y(Math.min(b, low)), "#ff875e", th);
    if (b > high) s += line(u, y(b), u, y(Math.max(a, high)), "#ff875e", th);
    s += dot(u, mid[i][1], active ? 6 : 3.6, active ? "#ff875e" : "#fff");
    s += dot(u, mid[i][1], active ? 2.6 : 2, "#172432");
    const stride = Math.ceil(38 / (axis / size));
    if (active || (i % stride === 0 && Math.abs(i + start - idx) >= stride))
      s += label(
        Math.min(u, w - 21),
        h - 6,
        start + i + 1,
        active ? "#ffac85" : "#c5d1dd",
      );
  }
  return {
    html: svg(w, h, s),
    at: (px) =>
      start +
      Math.min(size - 1, Math.max(0, Math.floor(((px - 44) * size) / axis))),
  };
}
// Schematic tooth counts and common tangents, with a non-physical centre distance.
export function drive([ring, cog]) {
  function sprocket(x, n, r, color) {
    const coords = [];
    for (let i = 0; i < n; i++)
      for (let t of [0, 0.28, 0.44, 0.86]) {
        const a = (2 * Math.PI * (i + t)) / n,
          d = r + (t < 0.4 ? 2 : -2);
        coords.push([x + Math.cos(a) * d, 65 + Math.sin(a) * d].join(","));
      }
    let s = '<polygon points="' + coords.join(" ") + '" fill="' + color + '"/>';
    s += dot(x, 65, r * 0.8, "#f3f5f5");
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      s += line(
        x,
        65,
        x + r * 0.86 * Math.cos(a),
        65 + r * 0.86 * Math.sin(a),
        color,
        r * 0.14,
      );
    }
    return s + dot(x, 65, r * 0.43, color) + dot(x, 65, r * 0.16, "#f3f5f5");
  }
  const R = (51 * ring) / Math.max(ring, cog),
    r = (R * cog) / ring,
    a = (R - r) / 159,
    b = Math.sqrt(1 - a * a);
  const u = 71 + R * a,
    v = 230 + r * a;
  const path =
    "M" +
    u +
    " " +
    (65 - R * b) +
    " L" +
    v +
    " " +
    (65 - r * b) +
    " A" +
    r +
    " " +
    r +
    (r > R ? " 0 1 1 " : " 0 0 1 ") +
    v +
    " " +
    (65 + r * b) +
    " L" +
    u +
    " " +
    (65 + R * b) +
    " A" +
    R +
    " " +
    R +
    (r > R ? " 0 0 1 " : " 0 1 1 ") +
    u +
    " " +
    (65 - R * b) +
    "Z";
  let s = sprocket(71, ring, R, "#153749") + sprocket(230, cog, r, "#da4c23");
  s +=
    '<path d="' +
    path +
    '" fill="none" stroke="#172432" stroke-width="4"/><path d="' +
    path +
    '" fill="none" stroke="#f8fafa" stroke-width="1.6" stroke-dasharray="2 5"/>';
  return svg(300, 132, s);
}
