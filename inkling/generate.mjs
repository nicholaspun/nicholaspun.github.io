import { jdh } from "./jdh-v1.mjs";
import { pathFeatures } from "./path-v1.mjs";
import { asset, raster } from "./ink.mjs";
import { gan16, sampleStyle, toStrokes, alphabet } from "./gan16.mjs?v=route75";
import { motion } from "./network.mjs?v=p19a";
import { predictP19 } from "./p19-v1.mjs?v=route75";
import { loadP28, segments } from "./p28-v1.mjs?v=route75";

const $ = (id) => document.getElementById(id);
const { pixels } = raster();
const traits = [
  ["sex", "Recorded sex", ["Female", "Male"]],
  ["age", "Age range", ["18–24", "25–44", "45+"]],
  ["hand", "Handedness", ["Right", "Left"]],
  [
    "education",
    "Education",
    ["Elementary", "Middle school", "High school", "Postsecondary"],
  ],
];
const controls = traits.map(([key, name, options]) => {
  const label = document.createElement("label"),
    select = document.createElement("select");
  label.textContent = name;
  select.id = key;
  select.add(new Option("Unspecified", "-1"));
  options.forEach((name, i) => select.add(new Option(name, i)));
  select.onchange = () => generate(!$("lock").checked);
  label.append(select);
  $("labels").append(label);
  return select;
});
let selected = "GAN16", bank, second, plan, shared, take=0;
let generator,
  reader,
  style,
  writer = 0,
  current,
  previous,
  active,
  frame;
const cells = [];
function makeSheet() {
  for (const symbols of [
    "0123456789",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz",
  ]) {
    const row = document.createElement("div");
    row.className = "row";
    for (const symbol of symbols) {
      const button = document.createElement("button"),
        canvas = document.createElement("canvas");
      button.className = "glyph";
      const description = /[a-z]/i.test(symbol)
        ? (symbol === symbol.toUpperCase() ? "uppercase " : "lowercase ") +
          symbol
        : symbol;
      button.setAttribute("aria-label", "Replay " + description);
      button.title = description;
      canvas.width = canvas.height = 156;
      const cell = { symbol, description, button, canvas };
      button.onclick = () => openGlyph(cell);
      cells.push(cell);
      button.append(canvas);
      row.append(button);
    }
    $("sheet").append(row);
  }
}
function generate(fresh) {
  stop();
  if (fresh) {
    style = sampleStyle();
    second = sampleStyle();
    shared = sampleStyle()[2];
    plan = Math.floor(Math.random()*512);
    take = 0;
    writer++;
  }
  previous = fresh ? null : current;
  const labels = controls.map((el) => Number(el.value));
  const traces = selected === "GAN16" ? generator(labels,style) :
    bank.net(labels, [style[0], style[1], take ? second[2] : style[2]], plan, take, shared);
  $("repeat").hidden = selected !== "GAN73JDH";
  $("repeat").textContent = take ? "Show first attempt" : "Show second attempt";
  let duration = 0;
  const glyphs = {};
  for (const cell of cells) {
    const strokes = toStrokes(traces[alphabet.indexOf(cell.symbol)]);
    const time = strokes.at(-1).at(-1)[2];
    glyphs[cell.symbol] = { strokes, time, offset: duration };
    duration += time;
  }
  current = { labels, glyphs, duration };
  $("compare").hidden = !previous;
  if (fresh) $("overlay").checked = false;
  $("writer").textContent = "Writer " + String(writer).padStart(2, "0") + (selected === "GAN73JDH" ? " · Take " + (take+1) : "");
  $("results").hidden = true;
  $("results").replaceChildren();
  $("status").textContent = "";
  $("read").disabled = false;
  $("read").textContent = "Run P28+D8+Path";
  $("playback").disabled = false;
  drawSheet();
}

function ink(ctx, strokes, time, color) {
  const size = ctx.canvas.width;
  ctx.save();
  ctx.translate(size * 0.16, size * 0.16);
  ctx.scale(size * 0.68, size * 0.68);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = 0.066;
  ctx.strokeStyle = color;
  for (const stroke of strokes) {
    if (stroke[0][2] > time) break;
    ctx.beginPath();
    ctx.moveTo(stroke[0][0], stroke[0][1]);
    for (let j = 1; j < stroke.length; j++) {
      const [x, y, t] = stroke[j];
      if (t > time) {
        const [a, b, s] = stroke[j - 1];
        const f = (time - s) / (t - s);
        ctx.lineTo(a + (x - a) * f, b + (y - b) * f);
        break;
      }
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
function paint(canvas, symbol, time = Infinity) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (previous && $("overlay").checked)
    ink(ctx, previous.glyphs[symbol].strokes, Infinity, "#f19461");
  if (time >= 0) ink(ctx, current.glyphs[symbol].strokes, time, "#243aa7");
}
function drawSheet(time = Infinity) {
  for (const cell of cells) {
    const { offset, time: length } = current.glyphs[cell.symbol];
    const local = time - offset;
    const playing = local >= 0 && local < length;
    const phase = playing ? "active" : local < 0 ? "waiting" : "done";
    if (playing || cell.phase !== phase || time === Infinity) {
      paint(cell.canvas, cell.symbol, local);
      cell.button.classList.toggle("active", playing);
      cell.phase = phase;
    }
  }
}
function stop() {
  cancelAnimationFrame(frame);
  active = null;
  $("playback").querySelector("span").textContent = "Play all";
  $("playback").querySelector("path").setAttribute("d", "M6 4L16 10L6 16Z");
}
function play(cell = null) {
  stop();
  active = { cell, time: 0, stamp: performance.now(), paused: false };
  if (!cell) {
    $("playback").querySelector("span").textContent = "Pause";
    $("playback")
      .querySelector("path")
      .setAttribute("d", "M5 4H9V16H5Z M11 4H15V16H11Z");
  }
  tick(active.stamp);
}
function tick(stamp) {
  const { cell } = active;
  active.time +=
    (Math.max(0, stamp - active.stamp) / 1000) *
    (cell ? 1 : Number($("speed").value));
  active.stamp = stamp;
  if (cell) paint($("zoom"), cell.symbol, active.time);
  else drawSheet(active.time);
  if (
    active.time >= (cell ? current.glyphs[cell.symbol].time : current.duration)
  )
    stop();
  else frame = requestAnimationFrame(tick);
}
$("playback").onclick = () => {
  if (!active) return play();
  active.paused = !active.paused;
  $("playback").querySelector("span").textContent = active.paused
    ? "Resume"
    : "Pause";
  $("playback")
    .querySelector("path")
    .setAttribute(
      "d",
      active.paused ? "M6 4L16 10L6 16Z" : "M5 4H9V16H5Z M11 4H15V16H11Z",
    );
  if (active.paused) cancelAnimationFrame(frame);
  else {
    active.stamp = performance.now();
    tick(active.stamp);
  }
};
function openGlyph(cell) {
  stop();
  drawSheet();
  const glyph = current.glyphs[cell.symbol];
  $("symbol").textContent = cell.description;
  $("timing").textContent =
    glyph.strokes.length +
    " stroke" +
    (glyph.strokes.length === 1 ? "" : "s") +
    " · " +
    Math.round(glyph.time * 1000) +
    " ms";
  $("replay").onclick = () => play(cell);
  $("detail").showModal();
  play(cell);
}
$("detail").onclose = stop;
$("close").onclick = () => $("detail").close();
$("overlay").onchange = () => {
  stop();
  drawSheet();
};
$("lock").onchange = () => {
  $("lockHint").textContent = $("lock").checked
    ? "Changing labels keeps the same random choices for every character."
    : "Each label change also draws a new writer style.";
};
$("new").onclick = () => generate(true);

$("repeat").onclick = () => {
  take = 1 - take;
  generate(false);
};
const pens = [...document.querySelectorAll("[data-pen]")];
async function switchPen(name) {
  if (selected === name) return;
  $("settings").disabled = true;
  try {
    if (name === "GAN73JDH" && !bank) {
      $("penNote").textContent = "Loading GAN73JDH (14 MB)…";
      bank = await asset("jdh-v1.json","jdh-v1.bin",jdh);
    }
    selected = name;
    take = 0;
    for (const button of pens) button.setAttribute("aria-pressed", String(button.dataset.pen === name));
    $("penNote").textContent = name === "GAN16"
      ? "The original pen picks a stroke plan for each character."
      : "This pen shares a writer’s habits across attempts. Try the second sheet and overlay the first.";
    generate(false);
  } catch (error) {
    $("penNote").textContent = "Couldn’t load GAN73JDH. GAN16 is still available. Select the pen to retry.";
    console.error(error);
  } finally {
    $("settings").disabled = false;
  }
}
for (const button of pens) button.onclick = async () => {
  await switchPen(button.dataset.pen);
  history.replaceState(null, "", location.pathname + location.search + (selected === "GAN73JDH" ? "#gan73jdh" : ""));
};
addEventListener("hashchange", () => {
  if (generator) switchPen(location.hash === "#gan73jdh" ? "GAN73JDH" : "GAN16");
});

function showComparison(labels, scores) {
  const results = $("results");
  let specified = 0,
    matched = 0;
  results.replaceChildren();
  traits.forEach(([key, title, names], i) => {
    const values = scores[key],
      top = values.indexOf(Math.max(...values));
    const requested = labels[i];
    const block = document.createElement("div");
    block.className = "result";
    const line = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      block.append(el);
      return el;
    };
    line("b", title);
    line("p", requested < 0 ? "Unspecified" : "Asked for " + names[requested]);
    names.forEach((name, j) => {
      const row = line("div", "");
      row.className = "score" + (j === top ? " winner" : "");
      const percent = (values[j] * 100).toFixed(1) + "%";
      const label = document.createElement("span");
      label.textContent = name;
      const number = document.createElement("span");
      number.textContent = percent;
      const bar = document.createElement("div");
      bar.style.width = percent;
      row.append(label, number, bar);
    });
    if (requested >= 0) {
      specified++;
      const match = top === requested;
      if (match) matched++;
      line("p", match ? "Match" : "Different").className = match
        ? "match"
        : "different";
    }
    results.append(block);
  });
  results.hidden = false;
  $("status").textContent = specified
    ? matched +
      " of " +
      specified +
      " requested labels matched the reader’s top choices. Percentages are model scores."
    : "No labels requested. Here are P28+D8+Path’s top choices.";
}
$("read").onclick = async () => {
  const sample = current;
  $("read").disabled = true;
  $("status").textContent = reader
    ? "Reading the strokes…"
    : "Loading P28+D8+Path and reading the strokes…";
  try {
    reader ??= loadP28();
    const { meta, net } = await reader;
    if (current !== sample) return;
    const drawings = Array.from(
      meta.prompt,
      (symbol) => sample.glyphs[symbol].strokes,
    );
    const scores = predictP19(
      net,
      drawings.map(pixels),
      drawings.map((d) => ({ ...motion(d), segments: segments(d), path: pathFeatures(d) })),
    );
    showComparison(sample.labels, scores);
    $("read").textContent = "Read complete";
  } catch (e) {
    reader = null;
    if (current !== sample) return;
    $("status").textContent =
      "P28+D8+Path couldn’t read this sheet. Please try again.";
    $("read").disabled = false;
    console.error(e);
  }
};
try {
  generator = (await asset("gan16-v1.json", "gan16-v1.bin", gan16)).net;
  makeSheet();
  generate(true);
  $("settings").disabled = false;
  if (location.hash === "#gan73jdh") await switchPen("GAN73JDH");
} catch (e) {
  $("failure").hidden = false;
  $("writer").textContent = "Unavailable";
  console.error(e);
}
