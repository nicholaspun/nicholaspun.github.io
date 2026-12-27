import { setupStudy } from "./study.mjs?v=pair1";
import { network, motion } from "./network.mjs";

const $ = (id) => document.getElementById(id);
const pad = $("pad"),
  ctx = pad.getContext("2d"),
  symbols = "0123456789Nk";
const pages = Array.from(symbols, () => []);
const strokeInfo = new WeakMap();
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
function refresh() {
  paint(ctx, pages[pos], 720);
  const optional = pos >= 10;
  $("step").textContent = optional
    ? "Letter " + (pos - 9) + " of 2"
    : "Digit " + (pos + 1) + " of 10";
  $("remaining").textContent = optional ? "Optional" : "2 optional letters";
  const label = document.createElement("strong");
  label.textContent = symbols[pos];
  $("prompt").replaceChildren(
    pos === 10 ? "Uppercase " : pos === 11 ? "Lowercase " : "Draw ",
    label,
  );
  $("skip").hidden = !optional;
  $("next").textContent = pending
    ? "Scoring…"
    : pos === 11
      ? "See results →"
      : "Next →";
  const first = pages.findIndex((s) => !valid(s));
  slots.forEach((el, i) => {
    el.disabled = pending || i === pos || (first >= 0 && i > first);
    el.setAttribute("aria-current", String(i === pos));
    el.setAttribute(
      "aria-label",
      (valid(pages[i]) ? "Edit " : "Draw ") + symbols[i],
    );
    el.replaceChildren(i !== pos && valid(pages[i]) ? preview(i) : symbols[i]);
  });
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
  const stroke = [point(e)];
  const bounds = pad.getBoundingClientRect();
  strokeInfo.set(stroke, {
    pointer:
      e.pointerType === "mouse" ? "mouse/trackpad" : e.pointerType || "unknown",
    canvas_css_px: [bounds.width, bounds.height],
    canvas_px: [pad.width, pad.height],
  });
  pages[pos].push(stroke);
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
  if (pos === 11) return results(12);
  pos++;
  refresh();
};
$("skip").onclick = () => results(10);
$("info").onclick = () => $("details").showModal();
$("restart").onclick = () => {
  pages.forEach((s) => (s.length = 0));
  $("samples").replaceChildren();
  $("charts").replaceChildren();
  for (const field of answers) field.value = "";
  back(0);
};
$("revise").onclick = () => back(10);
function back(i) {
  study.reset(i === 0);
  $("sharing").open = false;
  summaryLines = [];
  $("message").value = "";
  $("copyStatus").textContent = copyHint;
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
const traits = [
  ["sex", "Recorded sex", ["Female", "Male"]],
  ["hand", "Handedness", ["Right", "Left"]],
  ["age", "Age range", ["18–24", "25–44", "45+"]],
  [
    "education",
    "Education",
    ["Elementary", "Middle school", "High school", "Postsecondary"],
  ],
];
const answers = traits.map(([key, title, names]) => {
  const label = document.createElement("label"),
    field = document.createElement("select");
  label.textContent = key === "hand" ? "Usual writing hand" : title;
  field.autocomplete = "off";
  field.id = "answer-" + key;
  field.add(new Option("Skip", ""));
  for (const name of names) field.add(new Option(name));
  if (key === "hand") field.add(new Option("Both"));
  label.append(field);
  $("answers").append(label);
  return field;
});
const study = setupStudy({ traits, answers, strokeInfo });
let summaryLines = [];
const copyHint = $("copyStatus").textContent;
function prepareMessage(scores, n, samples) {
  const tools = new Set(
    pages
      .slice(0, n)
      .flat()
      .map((stroke) => strokeInfo.get(stroke).pointer),
  );
  const input = tools.size === 1 ? [...tools][0] : "mixed";
  study.prepare({
    drawings: pages.slice(0, n),
    samples,
    scores,
    input,
    symbols: symbols.slice(0, n),
  });
  summaryLines = [
    "Inkling · C4 + F5 · " + (n === 12 ? "0–9 + N k" : "0–9") + " · " + input,
    "Model scores (%)",
  ];
  for (const [key, title, names] of traits) {
    const row = (label, values) =>
      label +
      " (" +
      names.join("/") +
      ") " +
      Array.from(values, (v) => (v * 100).toFixed(1)).join("/");
    if (key === "education" && scores.baseline) {
      summaryLines.push(
        row("Education 0–9", scores.baseline),
        row("Education 0–9 + N k", scores.education),
      );
    } else summaryLines.push(row(title, scores[key]));
  }
  updateMessage();
}
function sizeMessage() {
  if (!$("sharing").open) return;
  $("message").style.height = "auto";
  $("message").style.height = $("message").scrollHeight + 2 + "px";
}
function updateMessage() {
  const actual = answers.flatMap((field, i) =>
    field.value ? [traits[i][1] + " — " + field.value] : [],
  );
  $("message").value = [
    ...summaryLines,
    ...(actual.length ? ["", "Self-reported", ...actual] : []),
  ].join("\n");
  $("copyStatus").textContent = copyHint;
  sizeMessage();
}
$("answers").onchange = updateMessage;
$("sharing").ontoggle = () => {
  if ($("sharing").open) {
    sizeMessage();
    $("sharing").scrollIntoView({ block: "start" });
  }
};
window.addEventListener("resize", sizeMessage);
$("copy").onclick = async () => {
  const preview = $("message"),
    text = preview.value;
  try {
    await navigator.clipboard.writeText(text);
    if (text === preview.value)
      $("copyStatus").textContent =
        "Copied. Paste it into a message when you’re ready.";
  } catch {
    if (text !== preview.value) return;
    preview.focus();
    preview.select();
    preview.setSelectionRange(0, text.length);
    $("copyStatus").textContent =
      "Copy the selected preview manually, then paste it into your message.";
  }
};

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
function predict(drawings, fold = null, samples = drawings.map(pixels)) {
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
    education: education(samples.length),
    baseline: samples.length > 10 ? education(10) : null,
  };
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
    const drawings = pages.slice(0, n);
    const samples = drawings.map(pixels);
    const scores = predict(drawings, null, samples);
    $("description").textContent =
      n === 12
        ? "Only education uses N and k. Changes show percentage points (pp) from your digits alone."
        : "Your ten digits inform all four scores. Try N and k to see how the education scores change.";
    $("samples").replaceChildren(
      ...pages.slice(0, n).map((_, i) => preview(i)),
    );
    $("charts").replaceChildren(
      ...traits.map(([key, title, names]) =>
        chart(
          title,
          names,
          scores[key],
          key === "education" ? scores.baseline : null,
        ),
      ),
    );
    prepareMessage(scores, n, samples);
    $("revise").textContent = n === 10 ? "Try the letters →" : "Edit samples";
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
