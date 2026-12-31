import { drawArchitecture } from "./architecture.mjs?v=route75";
import { motion } from "./network.mjs?v=six1";
const $ = (id) => document.getElementById(id);
const blue = "#354bc9",
  orange = "#dc642f";
function svg(parent, name, props, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [attr, v] of Object.entries(props)) node.setAttribute(attr, v);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}
function options(key, show) {
  const btns = [...document.querySelectorAll("[data-" + key + "]")];
  for (const btn of btns)
    btn.addEventListener("click", () => {
      for (const item of btns)
        item.setAttribute("aria-pressed", String(item === btn));
      show(btn.dataset[key]);
    });
  show(
    btns.find((b) => b.getAttribute("aria-pressed") === "true").dataset[key],
  );
  btns[0].parentElement.hidden = false;
}
// Counts only. Dot placement does not track individuals across tasks.
const differences = {
  age: [96, "got a different age estimate."],
  sex: [64, "got a different estimate for recorded sex."],
  hand: [19, "got a different handedness estimate."],
};
const dots = Array.from({ length: 251 }, (_, i) =>
  svg($("people"), "circle", {
    cx: 10 + 15 * (i % 23),
    cy: 6 + 11.4 * Math.floor(i / 23),
    r: 4.15,
  }),
);
options("finger", (key) => {
  const [n, description] = differences[key];
  $("changed").textContent = n;
  $("fingerLabel").textContent = description;
  dots.forEach((d, i) => d.setAttribute("fill", i < n ? orange : "#dfe3f4"));
});

// Synthetic two-stroke example in normalized drawing coordinates and seconds.
const seven = [
  [
    [0.2, 0.28, 0],
    [0.22, 0.2, 0.04],
    [0.31, 0.19, 0.07],
    [0.49, 0.17, 0.11],
    [0.67, 0.16, 0.16],
    [0.77, 0.16, 0.2],
    [0.77, 0.16, 0.26],
    [0.68, 0.29, 0.3],
    [0.57, 0.46, 0.34],
    [0.48, 0.62, 0.39],
    [0.41, 0.77, 0.45],
    [0.38, 0.88, 0.49],
  ],
  [
    [0.39, 0.47, 0.65],
    [0.49, 0.46, 0.68],
    [0.62, 0.46, 0.71],
    [0.72, 0.45, 0.76],
  ],
];
const { C1b: cartesian, C2b: rhythm, polar } = motion(seven);
const canvas = $("example"),
  ctx = canvas.getContext("2d");
const views = {
  image: [
    "Image · 28 × 28 pixels",
    "What did you draw?",
    "The image network sees the finished digit. It can see the crossbar on this seven, but the image alone cannot tell us when the writer added it.",
  ],
  path: [
    "Polar coordinates · r and θ",
    "Which way did you move?",
    "The orange arrow shows one step. Its angle θ tells you the direction, clockwise from the right. Its length r tells you how far the finger moved.",
  ],
  time: [
    "Rhythm · 32 time shares",
    "Where did you pause?",
    "Taller bars mean more time spent on that part of the path. The orange peak marks a pause at the top corner of the seven. Time in the air between strokes is ignored.",
  ],
};
function draw(c, size, color, width) {
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = color;
  c.lineWidth = width;
  for (const stroke of seven) {
    c.beginPath();
    for (const [x, y] of stroke) c.lineTo(x * size, y * size);
    c.stroke();
  }
}
const points = seven.flat();
const point = $("point");
point.max = points.length;
point.addEventListener("input", () => {
  selectedPoint[architecture] = point.valueAsNumber;
  display("path");
});
let architecture = "mplus";
const selectedPoint = { p28: 8, p19: 8, mplus: 8, m: 8, e12p: 8, c4: 14 };
const cartesianText = [
  "Cartesian coordinates · x and y",
  "Where was the finger?",
  "C4 places 32 points at equal distances along the ink. The orange guides show one point’s position relative to the center of the drawing.",
];
function cartesianExample() {
  const i = point.valueAsNumber - 1;
  const [x, y, , lift] = cartesian.subarray(i * 4, i * 4 + 4);
  $("pointCount").textContent = "Bin " + (i + 1) + " / 32";
  $("direction").textContent = "x = " + x.toFixed(3);
  $("distance").textContent = "y = " + y.toFixed(3);
  $("stepHint").textContent = lift
    ? "This bin includes the lift before the crossbar. The gap contributes no distance."
    : "Both coordinates use the longer side as one unit. Try bin 27 to find the lift.";
  point.setAttribute(
    "aria-valuetext",
    "Bin " +
      (i + 1) +
      " of 32, x " +
      x.toFixed(3) +
      ", y " +
      y.toFixed(3) +
      (lift ? ", lift" : ""),
  );
  canvas.setAttribute(
    "aria-label",
    "Cartesian positions on a seven. " + point.getAttribute("aria-valuetext"),
  );
  ctx.save();
  ctx.translate(300, 230);
  const scale = 374;
  ctx.strokeStyle = "#c3c4bb";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-234, 0);
  ctx.lineTo(234, 0);
  ctx.moveTo(0, -204);
  ctx.lineTo(0, 204);
  ctx.stroke();
  ctx.fillStyle = "#565854";
  ctx.font = "26px sans-serif";
  ctx.fillText("+x", 239, 8);
  ctx.fillText("+y", 10, 212);
  for (let j = 0; j < 32; j++) {
    ctx.fillStyle = j <= i ? blue : "#b4bae1";
    ctx.beginPath();
    ctx.arc(
      cartesian[j * 4] * scale,
      cartesian[j * 4 + 1] * scale,
      7,
      0,
      2 * Math.PI,
    );
    ctx.fill();
  }
  ctx.strokeStyle = orange;
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(x * scale, 0);
  ctx.lineTo(x * scale, y * scale);
  ctx.lineTo(0, y * scale);
  ctx.stroke();
  ctx.fillStyle = orange;
  ctx.beginPath();
  ctx.arc(x * scale, y * scale, 11, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

function polarExample() {
  const i = point.valueAsNumber - 1;
  const [cx, sy, r, start] = polar.subarray(4 * i, 4 * i + 4);
  const theta = Math.atan2(sy, cx);
  const degrees = (360 + Math.round((theta * 180) / Math.PI)) % 360;
  const step = start ? "Stroke start" : r === 0 ? "Pause" : degrees + "°";
  $("pointCount").textContent = "Point " + (i + 1) + " / " + points.length;
  $("direction").textContent = r ? "θ = " + step : step;
  $("distance").textContent = "r = " + r.toFixed(3);
  point.setAttribute(
    "aria-valuetext",
    "Point " +
      (i + 1) +
      " of " +
      points.length +
      ", " +
      step +
      ", length " +
      r.toFixed(3),
  );
  $("stepHint").textContent = start
    ? i
      ? "The finger lifted. The crossbar begins here, so the step resets."
      : "The first stroke starts here. There is no previous step."
    : !r
      ? "The finger paused. Time passes without a change in position."
      : "The radius is a fraction of the drawing’s longer side. Try point 13 to see the pen lift.";
  ctx.save();
  ctx.translate(4, 10);
  const scale = 435;
  draw(ctx, scale, "#dddeda", 12);
  // Use the same four motion channels as the model. Stroke starts never connect.
  for (let j = 0; j < points.length; j++) {
    const [x, y] = points[j].map((v) => v * scale);
    const starts = polar[j * 4 + 3];
    if (!starts && j <= i) {
      const [px, py] = points[j - 1].map((v) => v * scale);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.strokeStyle = j === i ? orange : blue;
      ctx.lineWidth = j === i ? 14 : 9;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, starts ? 10 : 6, 0, Math.PI * 2);
    ctx.fillStyle = j <= i ? blue : "#a7a99f";
    ctx.fill();
  }
  const [x, y] = points[i].map((v) => v * scale);
  ctx.translate(x, y);
  ctx.fillStyle = orange;
  ctx.strokeStyle = orange;
  if (r) {
    ctx.rotate(theta);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-18, 15);
    ctx.lineTo(-18, -15);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, 2 * Math.PI);
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.restore();
  // Compass with screen coordinates (+y points down). Show the same angle at a fixed scale.
  ctx.save();
  ctx.translate(473, 229);
  ctx.strokeStyle = "#d1d2ca";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-84, 0);
  ctx.lineTo(84, 0);
  ctx.moveTo(0, -84);
  ctx.lineTo(0, 84);
  ctx.stroke();
  ctx.fillStyle = "#62645f";
  ctx.font = "24px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("0°", 105, 8);
  ctx.fillText("90°", 0, 113);
  if (r) {
    ctx.beginPath();
    ctx.arc(0, 0, 39, 0, theta < 0 ? theta + Math.PI * 2 : theta);
    ctx.lineWidth = 4;
    ctx.strokeStyle = blue;
    ctx.stroke();
    ctx.rotate(theta);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(73, 0);
    ctx.lineWidth = 7;
    ctx.strokeStyle = orange;
    ctx.stroke();
    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(64, -12);
    ctx.lineTo(64, 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = blue;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  canvas.setAttribute(
    "aria-label",
    "A seven with a crossbar. " + point.getAttribute("aria-valuetext"),
  );
}

function display(key) {
  const isCartesian = key === "path" && architecture === "c4";
  const info = isCartesian ? cartesianText : views[key];
  [
    $("kind").textContent,
    $("viewTitle").textContent,
    $("viewText").textContent,
  ] = info;
  $("steps").hidden = key !== "path";
  $("exampleNote").textContent = isCartesian
    ? "The dots mark the midpoint of each bin. The center is (0, 0). Moving right increases x and moving down increases y."
    : key === "path"
      ? "The blue line follows the first stroke and then the crossbar. The dial shows direction. Moving the slider changes which of the 16 recorded points you see."
      : key === "time"
        ? "The same two strokes are divided into 32 equal lengths. A pause increases the time share of the bin where it happened."
        : "The image encoder receives a grayscale raster of the finished mark. Each pixel records how much ink covers it.";
  canvas.setAttribute("aria-label", info[2]);
  ctx.clearRect(0, 0, 600, 460);
  if (key === "image") {
    const pixels = document.createElement("canvas");
    pixels.width = pixels.height = 28;
    // Match the site’s 18-pixel centerline span and 4x supersampling.
    const ink = document.createElement("canvas");
    ink.width = ink.height = 112;
    const brush = ink.getContext("2d");
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const mid = (v) => (Math.max(...v) + Math.min(...v)) / 2;
    const span = (v) => Math.max(...v) - Math.min(...v);
    const size = 72 / Math.max(span(xs), span(ys));
    brush.translate(56 - mid(xs) * size, 56 - mid(ys) * size);
    draw(brush, size, blue, 8);
    const raster = pixels.getContext("2d");
    raster.imageSmoothingQuality = "high";
    raster.drawImage(ink, 0, 0, 28, 28);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(pixels, 90, 20, 420, 420);
  } else if (key === "path") {
    if (isCartesian) cartesianExample();
    else polarExample();
  } else {
    const values = Array.from({ length: 32 }, (_, j) => rhythm[4 * j + 2]);
    const peak = Math.max(...values);
    values.forEach((v, i) => {
      const h = (v / peak) * 300;
      ctx.fillStyle = v === peak ? orange : blue;
      ctx.fillRect(45 + i * 16, 370 - h, 12, h);
    });
    ctx.fillStyle = "#484a43";
    ctx.font = "24px sans-serif";
    ctx.fillText("Start", 45, 412);
    ctx.fillText("End", 506, 412);
  }
}
options("view", display);
const architectureButtons = [
  ...document.querySelectorAll("[data-architecture]"),
];
function chooseArchitecture(name) {
  architecture = name;
  for (const b of architectureButtons)
    b.setAttribute("aria-pressed", String(b.dataset.architecture === name));
  for (const item of document.querySelectorAll("[data-for]"))
    item.hidden = !item.dataset.for.split(" ").includes(name);
  drawArchitecture(name);
  const c4 = name === "c4";
  document.querySelector('[data-view="path"]').textContent = c4
    ? "Cartesian path"
    : "Polar motion";
  point.max = c4 ? 32 : points.length;
  point.value = selectedPoint[name];
  display(
    document.querySelector('[data-view][aria-pressed="true"]').dataset.view,
  );
}
for (const button of architectureButtons) {
  button.addEventListener("click", () => {
    const name = button.dataset.architecture;
    chooseArchitecture(name);
    if (location.protocol.startsWith("http"))
      history.replaceState(null, "", "#model-" + name);
  });
}
function fromAnchor() {
  if (location.hash === "#model-p19") chooseArchitecture("p19");
  else if (location.hash === "#model-c4") chooseArchitecture("c4");
  else if (location.hash === "#model-e12p") chooseArchitecture("e12p");
  else if (location.hash === "#model-mplus") chooseArchitecture("mplus");
  else chooseArchitecture(location.hash === "#model-m" ? "m" : "p28");
}
window.addEventListener("hashchange", fromAnchor);
fromAnchor();
$("architectureChoice").hidden = false;

// Correct classifications among 1,200 comparison writers. No single-letter trial.
const letters = "NkEfVcDUJStBalGrKmipC";
const counts = [
  707, 743, 756, 776, 799, 810, 821, 811, 812, 821, 836, 829, 834, 838, 837,
  837, 843, 845, 846, 856, 857,
];
const chart = $("plot").querySelector("svg");
const x = (i) => 42 + i * 17,
  y = (p) => 125 - (p - 55) * 6;
for (const level of [55, 60, 65, 70, 75]) {
  svg(chart, "line", {
    x1: 42,
    x2: 382,
    y1: y(level),
    y2: y(level),
    stroke: "#e4e5e0",
  });
  svg(
    chart,
    "text",
    { x: 0, y: y(level) + 4, fill: "#62645f", "font-size": 12 },
    level + "%",
  );
}
svg(chart, "polyline", {
  points: counts.map((v, i) => x(i) + "," + y(v / 12)).join(" "),
  fill: "none",
  stroke: blue,
  "stroke-width": 2.5,
  "stroke-linejoin": "round",
});
const marker = svg(chart, "circle", {
  r: 5.5,
  fill: orange,
  stroke: "white",
  "stroke-width": 2,
});
function select() {
  const i = $("length").valueAsNumber,
    n = i === 0 ? 0 : i + 1;
  const p = counts[i] / 12;
  $("accuracy").textContent = p.toFixed(1) + "%";
  $("amount").textContent = n;
  $("promptTitle").textContent = n
    ? "10 digits + " + n + " letters"
    : "10 digits alone";
  $("sequence").textContent = letters.slice(0, n) || "0–9";
  $("length").setAttribute(
    "aria-valuetext",
    n + " extra letters, " + p.toFixed(1) + " percent accuracy",
  );
  marker.setAttribute("cx", x(i));
  marker.setAttribute("cy", y(p));
}
$("length").addEventListener("input", select);
select();
$("plot").hidden = false;

// Mean softmax gates of the 15 P19-E readers, indexed by character, trait and view.
const styleGates = [
  [
    [18.2, 24.8, 13.8, 43.3],
    [19.9, 24.0, 22.8, 33.3],
    [23.4, 41.8, 12.1, 22.7],
    [34.2, 24.9, 12.2, 28.6],
  ],
  [
    [15.3, 19.4, 27.1, 38.2],
    [18.4, 23.1, 34.8, 23.8],
    [20.3, 25.4, 22.5, 31.8],
    [19.8, 17.2, 28.6, 34.3],
  ],
  [
    [14.7, 23.6, 25.3, 36.5],
    [16.2, 20.5, 30.7, 32.5],
    [23.0, 24.2, 26.0, 26.9],
    [21.7, 19.1, 21.5, 37.6],
  ],
  [
    [22.0, 19.6, 27.4, 31.0],
    [25.5, 25.6, 23.5, 25.4],
    [26.5, 22.4, 20.7, 30.5],
    [39.1, 18.8, 19.2, 23.0],
  ],
  [
    [18.5, 20.4, 27.9, 33.2],
    [23.2, 21.1, 26.6, 29.1],
    [23.0, 22.7, 28.3, 26.0],
    [25.8, 17.3, 27.4, 29.4],
  ],
  [
    [17.6, 21.4, 24.6, 36.4],
    [18.4, 24.9, 21.4, 35.3],
    [23.3, 31.0, 15.9, 29.8],
    [39.6, 18.5, 16.9, 25.0],
  ],
  [
    [17.6, 29.0, 14.5, 38.9],
    [25.3, 24.3, 19.0, 31.4],
    [29.8, 25.9, 20.4, 23.9],
    [42.1, 22.6, 10.8, 24.5],
  ],
  [
    [14.8, 25.4, 27.0, 32.8],
    [19.0, 19.9, 26.7, 34.3],
    [16.1, 30.2, 18.9, 34.8],
    [26.4, 21.6, 21.4, 30.5],
  ],
  [
    [21.7, 26.3, 20.1, 31.9],
    [20.9, 20.8, 22.9, 35.4],
    [28.1, 22.9, 18.2, 30.8],
    [34.7, 18.9, 13.8, 32.5],
  ],
  [
    [14.6, 20.7, 20.5, 44.3],
    [26.8, 18.0, 22.8, 32.3],
    [27.2, 26.7, 18.3, 27.8],
    [23.9, 16.2, 20.0, 39.9],
  ],
  [
    [18.0, 26.8, 22.4, 32.8],
    [18.1, 36.1, 17.4, 28.4],
    [20.6, 35.2, 19.2, 24.9],
    [19.2, 37.4, 19.5, 23.9],
  ],
  [
    [22.8, 26.3, 21.2, 29.7],
    [30.7, 24.4, 22.7, 22.2],
    [20.8, 32.3, 19.6, 27.3],
    [27.0, 26.1, 22.0, 24.9],
  ],
];
let symbol = "p",
  trait = 1;
function drawWeights() {
  const values = styleGates["0123456789pN".indexOf(symbol)][trait];
  $("styleWeights").replaceChildren(
    ...["Shape", "Polar motion", "Rhythm", "Joint motion"].map((label, i) => {
      const el = document.createElement("div");
      const bar = document.createElement("i");
      bar.style.setProperty("--weight", values[i] + "%");
      const value = document.createElement("b");
      value.textContent = values[i].toFixed(1) + "%";
      el.append(label, bar, value);
      return el;
    }),
  );
}
options("glyph", (g) => {
  symbol = g;
  drawWeights();
});
options("trait", (t) => {
  trait = Number(t);
  drawWeights();
});
