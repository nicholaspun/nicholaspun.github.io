import { setupStudy } from "./study.mjs?v=p19a";
import {
  network,
  motion,
  calibratedHand,
  agePrompt,
} from "./network.mjs?v=p19a";
import { p19, predictP19 } from "./p19-v1.mjs";

const $ = (id) => document.getElementById(id);
const collection = document.body.hasAttribute("data-collection");
const promptTest = document.body.hasAttribute("data-prompt-test");
const sharedPrompt = document.body.hasAttribute("data-shared-prompt");
const standard = sharedPrompt
  ? "0123456789pN"
  : promptTest
    ? "0123456789Dfg"
    : "0123456789DfU";
const primary = "M+";
const stems = { "M+": "mplus", M: "m", "E12-P": "e12p", C4: "temporal" };
// The collection starts with the same prompt as the demo.
const english = [
  ...new Set(
    standard +
      "NkEVcJStBalGrKmipC" +
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  ),
].join("");
const pad = $("pad"),
  ctx = pad.getContext("2d"),
  symbols = collection ? english + "ÇĞİÖŞÜçğıöşü" : standard;
let reviewCount = 0;
function completeCount() {
  const first = pages.findIndex((s) => !valid(s));
  return first === -1 ? pages.length : first;
}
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
  async function asset(descriptor, binary, decoder = network) {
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
    return { meta, net: decoder(meta, weights) };
  }
  const vis = await asset("model.json", "weights.bin");
  const loaded = new Map();
  async function get(name) {
    if (!loaded.has(name)) {
      if (name === "P19-E") {
        const { net } = await asset("p19-v1.json", "p19-v1.bin", p19);
        loaded.set(name, net);
        return net;
      }
      const stem = stems[name];
      const { meta, net } = await asset(stem + ".json", stem + ".bin");
      if (
        meta.staticHash !== vis.meta.sha256 ||
        net.length !== 15 ||
        (name !== "C4" && meta.architecture !== name) ||
        net.some((m) => m.seed !== vis.meta.models[m.static]?.seed)
      )
        throw Error("Incompatible motion encoders");
      loaded.set(name, net);
    }
    return loaded.get(name);
  }
  return { visual: vis.net, temporal: await get(primary), get };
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
    const [x0, y0] = stroke[0];
    // Zero-length paths can disappear even with round line caps. Paint the
    // contact in the preview and raster without inventing movement events.
    if (collection && stroke.every(([x, y]) => x === x0 && y === y0)) {
      c.fillStyle = c.strokeStyle;
      c.arc(x0 * size, y0 * size, c.lineWidth / 2, 0, 2 * Math.PI);
      c.fill();
      continue;
    }
    c.moveTo(x0 * size, y0 * size);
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
    ? "Letter " + (pos - 9) + " of " + (standard.length - 10)
    : "Digit " + (pos + 1) + " of 10";
  $("remaining").textContent = optional
    ? "Optional"
    : standard.length - 10 + " optional letters";
  const label = document.createElement("strong");
  label.textContent = symbols[pos];
  $("prompt").replaceChildren(
    !optional
      ? "Draw "
      : /[A-ZÇĞİÖŞÜ]/.test(symbols[pos])
        ? "Uppercase "
        : "Lowercase ",
    label,
  );
  $("skip").hidden = promptTest || !optional || (sharedPrompt && pos === 11);
  if (promptTest) $("remaining").textContent = pos + 1 + " of 13 characters";
  $("skip").textContent =
    pos === 12 ? "See results with D and f" : "See results with digits only";
  $("next").textContent = pending
    ? "Scoring…"
    : pos === symbols.length - 1
      ? "See results →"
      : "Next →";
  const first = completeCount();
  if (collection) {
    const extra = pos >= english.length;
    const max = extra ? symbols.length : english.length;
    $("meter").max = max;
    $("meter").value = Math.min(max, pages.filter(valid).length);
    $("step").textContent = extra
      ? "Turkish letters"
      : pos < 10
        ? "Digits"
        : pos < 31
          ? "Selected letters"
          : "Remaining letters";
    $("remaining").textContent = pos + 1 + " of " + max;
    $("skip").hidden =
      first < standard.length ||
      first === pages.length ||
      pages.slice(first + 1).some(valid);
    $("skip").textContent = "Review and export " + first + " characters";
    if (!pending) {
      $("next").textContent =
        first === symbols.length
          ? "Review set →"
          : pos < first - 1
            ? "Back to progress →"
            : pos === english.length - 1
              ? "Review set →"
              : "Next →";
    }
  }
  slots.forEach((el, i) => {
    el.disabled = pending || i === pos || i > first;
    el.setAttribute("aria-current", String(i === pos));
    el.setAttribute(
      "aria-label",
      (valid(pages[i]) ? "Edit " : "Draw ") + symbols[i],
    );
    const showInk = i !== pos && valid(pages[i]);
    if (showInk && !el.firstElementChild) el.replaceChildren(preview(i));
    if (!showInk) el.textContent = symbols[i];
  });
  if (collection && !$("play").hidden) {
    const bar = $("strip"),
      current = slots[pos];
    bar.scrollLeft =
      current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2;
  }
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
  const last = pages[pos].at(-1);
  // Preserve dots and umlauts as separate pen contacts.
  const dot = collection && "ijİÖÜöü".includes(symbols[pos]);
  if (!dot && last.length === 2 && !valid([last])) pages[pos].pop();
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
  if (collection) {
    const n = completeCount();
    if (n === pages.length || (n === english.length && pos === n - 1))
      return results(n);
    pos = n;
  } else {
    if (pos === symbols.length - 1) return results(symbols.length);
    pos++;
  }
  refresh();
};
$("skip").onclick = () =>
  results(collection ? completeCount() : pos === 12 ? 12 : 10);
$("info").onclick = () => $("details").showModal();
$("restart").onclick = () => {
  if (
    collection &&
    !window.confirm(
      "Clear these drawings and keep the pairing code for a new set? Save your JSON first.",
    )
  )
    return;
  selected = primary;
  pages.forEach((s) => (s.length = 0));
  $("samples").replaceChildren();
  $("charts").replaceChildren();
  if (collection) $("tool").value = "";
  else for (const field of answers) field.value = "";
  back(0);
};
$("revise").onclick = () =>
  back(collection ? Math.min(reviewCount, pages.length - 1) : 10);
function back(i) {
  current = null;
  study.reset(!collection && i === 0);
  if (collection) $("scores").open = false;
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
  const scored = standard.slice(0, n);
  const motionSymbols =
    sharedPrompt || selected === "M" || selected === "M+"
      ? scored
      : scored.slice(0, 10);
  const prompt =
    "0–9" + (scored.length > 10 ? " + " + [...scored.slice(10)].join(" ") : "");
  study.prepare({
    motionModel: selected,
    ...(promptTest || sharedPrompt
      ? { agePrompt: agePrompt(motionSymbols) }
      : {}),
    ...(sharedPrompt ? { handPrompt: scored } : {}),
    sexPrompt: motionSymbols.slice(0, 12),
    drawings: pages.slice(0, n),
    samples,
    scores,
    input,
    symbols: symbols.slice(0, n),
    ...(collection ? { scoredPrompt: scored } : {}),
  });
  summaryLines = [
    "Inkling · " +
      selected +
      (selected === "P19-E" ? " · " : " + F5 · ") +
      prompt +
      " · " +
      input,
    "Model scores (%)",
  ];
  for (const [key, title, names] of traits) {
    const row = (label, values) =>
      label +
      " (" +
      names.join("/") +
      ") " +
      Array.from(values, (v) => (v * 100).toFixed(1)).join("/");
    if (key === "hand" && scores.handBaseline) {
      summaryLines.push(
        row("Handedness 0–9", scores.handBaseline),
        row("Handedness " + prompt, scores.hand),
      );
    } else if (key === "education" && scores.baseline) {
      summaryLines.push(
        row("Education 0–9", scores.baseline),
        row("Education " + prompt, scores.education),
      );
    } else if (
      key === "sex" &&
      scored.length === 13 &&
      (selected === "M" || selected === "M+")
    )
      summaryLines.push(row(title + " 0–9 + D f", scores[key]));
    else if (promptTest && key === "age")
      summaryLines.push(
        row(title + " " + agePrompt(motionSymbols), scores[key]),
      );
    else summaryLines.push(row(title, scores[key]));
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
function predict(
  drawings,
  fold = null,
  samples = drawings.map(pixels),
  ensemble = models.temporal,
) {
  if (typeof ensemble === "function")
    return predictP19(ensemble, samples, drawings.map(motion), fold);
  const n = sharedPrompt || ensemble[0].calibration ? samples.length : 10;
  const digits = samples.slice(0, n);
  const visual = models.visual.map((m) => digits.map(m.visual));
  const paths = drawings.slice(0, n).map(motion);
  const predictions = ensemble
    .filter((m) => fold === null || m.fold === fold)
    .map((m) =>
      m.classify(visual[m.static], paths, {
        prompt: standard.slice(0, n),
        fullPrompt: sharedPrompt,
      }),
    );
  const handBaseline =
    sharedPrompt && n > 10
      ? calibratedHand(
          aggregate(
            ensemble
              .filter((m) => fold === null || m.fold === fold)
              .map((m) =>
                m.classify(visual[m.static].slice(0, 10), paths.slice(0, 10)),
              ),
            "hand",
          ),
          ensemble[0].calibration,
        )
      : null;
  const tokens = models.visual.map((m) => samples.map(m.token));
  const education = (n) =>
    aggregate(
      models.visual.map((m, i) => m.scores(tokens[i].slice(0, n))),
      "education",
    );
  return {
    sex: aggregate(predictions, "sex"),
    age: aggregate(predictions, "age"),
    hand: calibratedHand(
      aggregate(predictions, "hand"),
      ensemble[0].calibration,
    ),
    education: education(samples.length),
    handBaseline,
    baseline: samples.length > 10 ? education(10) : null,
  };
}

let selected = primary,
  current = null;
const switches = [...document.querySelectorAll("[data-model]")];
function showModel(name, ensemble) {
  const { drawings, samples, scores: cache } = current,
    n = samples.length;
  if (!cache.has(name))
    cache.set(
      name,
      predict(drawings, null, samples.slice(0, standard.length), ensemble),
    );
  const scores = cache.get(name);
  selected = name;
  for (const b of switches)
    b.setAttribute("aria-pressed", String(b.dataset.model === name));
  const isStyle = !!ensemble[0]?.calibration;
  const notes = {
    "P19-E":
      "P19-E uses shape, movement and timing for all four scores, including education.",
    "M+": "M+ gives rare left-handed examples less weight than M. It made fewer false left calls but missed more left-handed writers.",
    M: "M gives left-handed examples more weight than M+. Both models use shape, movement and rhythm, plus a style view of each.",
    "E12-P":
      "E12-P uses movement direction and distance. It uses the same drawings for each task.",
    C4: "C4 uses positions along each stroke. It uses the same drawings for each task.",
  };
  $("modelNote").textContent =
    notes[name] + (name === "P19-E" ? "" : " Education stays on F5.");
  if (!collection) {
    if (sharedPrompt) {
      $("description").textContent =
        n === 10
          ? "All four scores use your digits. Try p and N to compare."
          : "All four scores use 0–9, p and N. Changes for handedness and education show percentage points (pp) from your digits alone.";
    } else if (promptTest) {
      $("description").textContent =
        (isStyle
          ? "Age uses 0, 1, 3, 6, 8, 9, D, f and g. Recorded sex uses all digits plus D and f. Handedness uses digits only."
          : "Recorded sex, age and handedness use digits only.") +
        " Education uses all 13 characters. Changes are in percentage points (pp) from digits alone.";
    } else {
      const letters = n === 12 ? "D and f" : "D, f and U";
      $("description").textContent =
        n === 10
          ? "All four scores use your digits. Try D, f and U to compare."
          : (isStyle
              ? "D and f inform recorded sex, age and education. " +
                (n === 13 ? "U only affects age and education. " : "") +
                "Handedness uses digits only."
              : letters + " only inform education.") +
            " Education changes are in percentage points (pp) from digits alone.";
    }
  }
  $("charts").replaceChildren(
    ...traits.map(([key, title, names]) =>
      chart(
        title,
        names,
        scores[key],
        key === "education"
          ? scores.baseline
          : key === "hand"
            ? scores.handBaseline
            : null,
      ),
    ),
  );
  prepareMessage(scores, n, samples);
}
for (const button of switches)
  button.onclick = async () => {
    const name = button.dataset.model;
    const session = current;
    if (!session || selected === name || session.switching) return;
    session.switching = true;
    $("modelNote").textContent =
      "Loading " + name + "… Showing " + selected + " until ready.";
    try {
      const ensemble = await models.get(name);
      if (session === current) showModel(name, ensemble);
    } catch {
      if (session === current)
        $("modelNote").textContent =
          "Couldn’t load " +
          name +
          ". Still showing " +
          selected +
          ". Tap to retry.";
    } finally {
      session.switching = false;
    }
  };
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
    current = { drawings, samples, scores: new Map() };
    showModel(selected, await models.get(selected));
    $("samples").replaceChildren(
      ...pages.slice(0, n).map((_, i) => {
        const img = preview(i);
        if (!collection) return img;
        const button = document.createElement("button");
        button.setAttribute("aria-label", "Edit " + symbols[i]);
        button.append(img, symbols[i]);
        button.onclick = () => back(i);
        return button;
      }),
    );
    $("revise").textContent = n === 10 ? "Try the letters →" : "Edit samples";
    if (collection) {
      reviewCount = n;
      $("count").textContent = n + " characters";
      $("description").textContent =
        "Tap a sample to edit it. Export the most complete file for each set.";
      $("revise").textContent =
        n === english.length
          ? "Add Turkish letters →"
          : n === pages.length
            ? "Edit samples"
            : "Continue →";
    }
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
