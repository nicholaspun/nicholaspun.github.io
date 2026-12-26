import { network, motion } from "./network.mjs";

const $ = (id) => document.getElementById(id);
const pad = $("pad"),
  ctx = pad.getContext("2d"),
  symbols = "0123456789NkEfVcDUJStBalGrKmipC";
let lastResult = 0;
const pages = Array.from(symbols, () => []);
let pos = 0,
  active = null,
  pending = false,
  models;
const slots = Array.from(symbols, (s, i) => {
  const el = document.createElement("button");
  el.addEventListener("click", () => {
    if (!pending && active === null) {
      pos = i;
      refresh();
    }
  });
  $("strip").append(el);
  return el;
});

async function load() {
  async function asset(descriptor, binary) {
    const grab = async (file) => {
      const r = await fetch("./" + file);
      if (!r.ok) throw Error("Could not load model");
      return r;
    };
    const [meta, weights] = await Promise.all([
      grab(descriptor).then((r) => r.json()),
      grab(binary).then((r) => r.arrayBuffer()),
    ]);
    if (crypto.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", weights);
      const hex = Array.from(new Uint8Array(digest), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      if (hex !== meta.sha256) throw Error("Incomplete download");
    }
    return { meta, net: network(meta, weights) };
  }
  const [vis, c4] = await Promise.all([
    asset("model.json", "weights.bin"),
    asset("temporal.json", "temporal.bin"),
  ]);
  if (c4.meta.staticHash !== vis.meta.sha256)
    throw Error("Incompatible encoders");
  return { visual: vis.net, temporal: c4.net };
}
let loading;
function ready() {
  return (loading ??= load()
    .then((m) => (models = m))
    .catch((e) => {
      loading = null;
      throw e;
    }));
}
ready().catch(() => {});

function paint(c, strokes, size) {
  c.clearRect(0, 0, size, size);
  c.lineWidth = (size === 112 ? 2 / 28 : 0.043) * size;
  c.lineCap = c.lineJoin = "round";
  c.strokeStyle = "#243aa7";
  for (const stroke of strokes) {
    c.beginPath();
    c.moveTo(stroke[0][0] * size, stroke[0][1] * size);
    for (const [x, y] of stroke) c.lineTo(x * size, y * size);
    c.stroke();
  }
}
function preview(i) {
  const box = document.createElement("canvas");
  box.width = box.height = 100;
  paint(box.getContext("2d"), pages[i], 100);
  const img = new Image();
  img.src = box.toDataURL();
  img.alt = symbols[i];
  return img;
}
function pixels(strokes) {
  // Crop uniformly around all strokes. Normalize the longest centerline to 18px.
  const points = strokes.flat(),
    xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const l = Math.min(...xs),
    t = Math.min(...ys),
    w = Math.max(...xs) - l,
    h = Math.max(...ys) - t;
  const scale = 18 / Math.max(w, h, 0.01);
  const ink = document.createElement("canvas");
  ink.width = ink.height = 112;
  paint(
    ink.getContext("2d"),
    strokes.map((path) =>
      path.map(([x, y]) => [
        0.5 + ((x - l - w / 2) * scale) / 28,
        0.5 + ((y - t - h / 2) * scale) / 28,
      ]),
    ),
    112,
  );
  const out = document.createElement("canvas");
  out.width = out.height = 28;
  const c = out.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(ink, 0, 0, 28, 28);
  return c.getImageData(0, 0, 28, 28).data.filter((_, i) => i % 4 === 3);
}
function valid(strokes) {
  return strokes.some((s) =>
    s.some(([x, y]) => Math.hypot(x - s[0][0], y - s[0][1]) > 0.05),
  );
}
function updateButtons() {
  const disabled = pending || active !== null;
  $("clear").disabled = $("undo").disabled = disabled || !pages[pos].length;
  $("hint").hidden = !!pages[pos].length;
  $("next").disabled = disabled || !valid(pages[pos]);
  $("skip").disabled = disabled;
}
function letter(i) {
  return (
    (symbols[i] === symbols[i].toUpperCase() ? "Uppercase " : "Lowercase ") +
    symbols[i]
  );
}
function refresh() {
  paint(ctx, pages[pos], 720);
  const optional = pos >= 10;
  $("step").textContent = optional
    ? "Letter " + (pos - 9) + " of 21"
    : "Digit " + (pos + 1) + " of 10";
  $("remaining").textContent = optional
    ? pos < 12
      ? "N and k"
      : "Optional"
    : "Then N and k";
  const label = document.createElement("strong");
  label.textContent = symbols[pos];
  $("prompt").replaceChildren(
    optional ? letter(pos).split(" ")[0] + " " : "Draw ",
    label,
  );
  $("skip").hidden = !optional;
  $("skip").textContent =
    pos < 12 ? "See results with digits only" : "Back to previous scores";
  const editing = lastResult > pos;
  $("next").textContent = pending
    ? "Scoring…"
    : pos >= 11 || editing
      ? "See results →"
      : "Next →";
  const first = pages.findIndex((s) => !valid(s));
  slots.forEach((el, i) => {
    el.hidden = i >= Math.max(12, lastResult, pos + 1);
    el.disabled =
      active !== null || pending || i === pos || (first >= 0 && i > first);
    el.setAttribute("aria-current", String(i === pos));
    el.setAttribute(
      "aria-label",
      (valid(pages[i]) ? "Edit " : "Draw ") + symbols[i],
    );
    el.replaceChildren(i !== pos && valid(pages[i]) ? preview(i) : symbols[i]);
  });
  const strip = $("strip");
  strip.scrollLeft =
    slots[pos].offsetLeft - strip.clientWidth / 2 + slots[pos].clientWidth / 2;
  updateButtons();
}
function point(e) {
  const b = pad.getBoundingClientRect();
  const xy = [
    (e.clientX - b.left) / b.width,
    (e.clientY - b.top) / b.height,
  ].map((v) => Math.min(1, Math.max(0, v)));
  return [...xy, e.timeStamp / 1000];
}
pad.onpointerdown = (e) => {
  if (active !== null || pending || e.button !== 0) return;
  active = e.pointerId;
  pad.setPointerCapture(active);
  pages[pos].push([point(e)]);
  updateButtons();
};
pad.onpointermove = (e) => {
  if (active !== e.pointerId) return;
  const batch = e.getCoalescedEvents?.();
  for (const p of batch?.length ? batch : [e]) pages[pos].at(-1).push(point(p));
  paint(ctx, pages[pos], 720);
};
pad.onpointerup = (e) => {
  if (active !== e.pointerId) return;
  pages[pos].at(-1).push(point(e));
  active = null;
  if (pages[pos].at(-1).length === 2 && !valid([pages[pos].at(-1)]))
    pages[pos].pop();
  refresh();
};
pad.onlostpointercapture = pad.onpointercancel = (e) => {
  if (e.pointerId === active) {
    active = null;
    pages[pos].pop();
    refresh();
  }
};
$("undo").onclick = () => {
  pages[pos].pop();
  refresh();
};
$("clear").onclick = () => {
  pages[pos] = [];
  refresh();
};
$("next").onclick = () => {
  if (lastResult > pos) return results(lastResult);
  if (pos >= 11) return results(pos + 1);
  pos++;
  refresh();
};
$("skip").onclick = () => results(pos < 12 ? 10 : pos);
$("extend").onclick = () => back(lastResult);
$("info").onclick = () => $("details").showModal();
$("restart").onclick = () => {
  pages.forEach((s) => (s.length = 0));
  lastResult = 0;
  exportText = "";
  $("manual").value = "";
  $("rows").replaceChildren();
  $("school").replaceChildren();
  $("history").open = false;
  $("samples").replaceChildren();
  $("charts").replaceChildren();
  back(0);
};
$("revise").onclick = () => back(lastResult - 1);
function back(i) {
  $("results").hidden = true;
  $("play").hidden = false;
  pos = i;
  refresh();
  window.scrollTo(0, 0);
}
function aggregate(all, task) {
  return all[0][task].map(
    (_, i) => all.reduce((sum, a) => sum + a[task][i], 0) / all.length,
  );
}
function chart(title, names, now, before) {
  const box = document.createElement("article");
  const heading = document.createElement("h2");
  heading.textContent = title;
  box.append(heading);
  names.forEach((name, i) => {
    const p = document.createElement("p"),
      val = document.createElement("b"),
      delta = document.createElement("small");
    val.textContent = (now[i] * 100).toFixed(1) + "%";
    if (before) {
      const d = Math.round((now[i] - before[i]) * 1000) / 10;
      delta.textContent = "  " + (d > 0 ? "+" : "") + d + " pp";
      val.append(delta);
    }
    p.append(name, val);
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.append(document.createElement("div"));
    bar.firstChild.style.width = now[i] * 100 + "%";
    box.append(p, bar);
  });
  return box;
}
// Only held-out folds participate in the separate offline validation replay.
function predict(drawings, fold = null) {
  const samples = drawings.map(pixels);
  const digits = samples.slice(0, 10);
  const visual = models.visual.map((m) => digits.map(m.visual));
  const paths = drawings.slice(0, 10).map(motion);
  const predictions = models.temporal
    .filter((m) => fold === null || m.fold === fold)
    .map((m) => m.classify(visual[m.static], paths));
  const tokens = models.visual.map((m) => samples.map(m.token));
  const education = (n) =>
    aggregate(
      models.visual.map((m, i) => m.scores(tokens[i].slice(0, n))),
      "education",
    );
  return {
    sex: aggregate(predictions, "sex"),
    age: aggregate(predictions, "age"),
    hand: aggregate(predictions, "hand"),
    history: [
      10,
      ...Array.from(
        { length: Math.max(0, samples.length - 11) },
        (_, j) => 12 + j,
      ),
    ].map((n) => ({ n, scores: education(n) })),
    education: education(samples.length),
    baseline: samples.length > 10 ? education(10) : null,
  };
}

let exportText = "";
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(exportText);
    $("notice").textContent = "Copied all scores. No drawings included.";
  } catch {
    $("manual").value = exportText;
    $("manual").hidden = false;
    $("manual").focus();
    $("manual").select();
    $("notice").textContent = "Select and copy the scores below.";
  }
};
function showHistory(scores) {
  const percent = (v) => (v * 100).toFixed(1);
  const lines = [
    "Inkling · scores (%)",
    "Recorded sex (female, male) " + scores.sex.map(percent).join(" / "),
    "Hand (right, left) " + scores.hand.map(percent).join(" / "),
    "Age (18–24, 25–44, 45+) " + scores.age.map(percent).join(" / "),
    "Education · digits + letters | elementary / middle / high / postsecondary",
  ];
  $("rows").replaceChildren();
  for (const row of scores.history) {
    const tr = document.createElement("tr");
    const added =
      row.n === 10 ? "0–9" : row.n === 12 ? "+Nk" : "+" + symbols[row.n - 1];
    const values = row.scores.map(percent);
    lines.push(
      (symbols.slice(10, row.n) || "0–9") + " | " + values.join(" / "),
    );
    for (const [i, value] of [added, ...values].entries()) {
      const cell = document.createElement(i ? "td" : "th");
      if (!i) cell.scope = "row";
      cell.textContent = value;
      tr.append(cell);
    }
    $("rows").append(tr);
  }
  exportText = lines.join("\n");
  $("notice").textContent = "";
  $("manual").hidden = true;
  $("manual").value = "";
  $("count").textContent = "(" + scores.history.length + ")";
}

async function results(n) {
  if (pending || !pages.slice(0, n).every(valid)) return;
  pending = true;
  $("error").hidden = true;
  refresh();
  try {
    await ready();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const scores = predict(pages.slice(0, n));
    lastResult = n;
    const done = n === symbols.length;
    $("stage").textContent =
      n === 10
        ? "Digits only"
        : "Your results · " + (n - 10) + " of 21 letters";
    $("description").textContent =
      n === 10
        ? "Add N and k to see how the education scores change."
        : n === 12
          ? "Added N and k. Changes are in percentage points (pp) from digits alone."
          : "Added " +
            symbols[n - 1] +
            ". Changes are in percentage points (pp) from the previous result.";
    $("school").replaceChildren(
      chart(
        "Education",
        ["Elementary", "Middle school", "High school", "Postsecondary"],
        scores.education,
        scores.history.at(-2)?.scores,
      ),
    );
    $("extend").hidden = done;
    $("extend").textContent = done
      ? ""
      : n === 10
        ? "Try N and k →"
        : "Add " + symbols[n] + " →";
    $("extend").setAttribute(
      "aria-label",
      done ? "Complete" : n === 10 ? "Try N and k" : "Add " + letter(n),
    );
    showHistory(scores);
    $("samples").replaceChildren(
      ...pages.slice(0, n).map((_, i) => preview(i)),
    );
    $("charts").replaceChildren(
      chart("Recorded sex", ["Female", "Male"], scores.sex),
      chart("Handedness", ["Right", "Left"], scores.hand),
      chart("Age range", ["18–24", "25–44", "45+"], scores.age),
    );
    $("revise").textContent = "Edit samples";
    $("play").hidden = true;
    $("results").hidden = false;
    window.scrollTo(0, 0);
  } catch (e) {
    $("error").textContent =
      "The model could not load. Check your connection and try again. Your drawings are still here.";
    $("error").hidden = false;
  } finally {
    pending = false;
    refresh();
  }
}
refresh();
