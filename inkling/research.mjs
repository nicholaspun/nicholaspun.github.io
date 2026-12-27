import { motion } from "./network.mjs?v=e12p1";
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
  show(btns[0].dataset[key]);
  btns[0].parentElement.hidden = false;
}
// Counts only. Dot placement does not track individuals across tasks.
const differences = {
  age: [100, "got a different age estimate."],
  sex: [70, "got a different estimate for recorded sex."],
  hand: [28, "got a different handedness estimate."],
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
const { C2b: rhythm } = motion(seven);
const canvas = $("example"),
  ctx = canvas.getContext("2d");
const views = {
  image: [
    "Image · 28 × 28 pixels",
    "What did you draw?",
    "The image network sees the finished digit. It can see the crossbar on this seven, but the image alone cannot tell us when the writer added it.",
  ],
  path: [
    "Path · direction and distance",
    "Which stroke came first?",
    "Follow the dots from light to dark. The network tracks the direction and length of each step. It starts fresh after each lift. Here the writer added the crossbar last.",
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
function display(key) {
  [
    $("kind").textContent,
    $("viewTitle").textContent,
    $("viewText").textContent,
  ] = views[key];
  document
    .querySelectorAll(".inputs span")
    .forEach((s, j) =>
      s.classList.toggle("selected", Object.keys(views)[j] === key),
    );
  canvas.setAttribute("aria-label", views[key][2]);
  ctx.clearRect(0, 0, 600, 460);
  if (key === "image") {
    const pixels = document.createElement("canvas");
    pixels.width = pixels.height = 28;
    draw(pixels.getContext("2d"), 28, blue, 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(pixels, 90, 20, 420, 420);
  } else if (key === "path") {
    ctx.save();
    ctx.translate(90, 20);
    draw(ctx, 420, "#dadff6", 10);
    const points = seven.flat();
    for (const [j, [px, py]] of points.entries()) {
      const x = px * 420,
        y = py * 420;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 2 * Math.PI);
      ctx.fillStyle =
        "hsl(231,62%," + (78 - (j * 46) / (points.length - 1)) + "%)";
      ctx.fill();
    }
    ctx.restore();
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
