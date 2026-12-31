import { examples } from "./stroke-examples.mjs";
import { attempts } from "./attempts.mjs";
import { digits, shared, plans, traces, roundtrip } from "./draws.mjs";

// Preserve bookmarks to the previous one-page results and model guide.
const legacy =
  /^#(model(-mplus|-m|-e12p|-p19|-p28|-c4)?|letters|data|findings|devices|comparison)$/;
function routeBookmark() {
  if (legacy.test(location.hash))
    location.replace("./summary.html" + location.hash);
  if (location.hash === "#generation") location.replace("#reverse");
}
addEventListener("hashchange", routeBookmark);
routeBookmark();
const links = [...document.querySelectorAll(".reading aside a")];
const heads = links.map((a) => document.querySelector(a.hash));
const jump = document.querySelector("#jump select");
for (const link of links) jump.add(new Option(link.textContent, link.hash));
jump.onchange = () => {
  location.hash = jump.value;
  document.querySelector(jump.value).scrollIntoView();
};
jump.parentElement.hidden = false;
let current = -1;
function track() {
  const i = Math.max(
    0,
    heads.findLastIndex(
      (el) => el.getBoundingClientRect().top < innerHeight * 0.26,
    ),
  );
  if (i === current) return;
  links[current]?.removeAttribute("aria-current");
  links[i].setAttribute("aria-current", "location");
  current = i;
  jump.selectedIndex = i;
}
addEventListener("scroll", track, { passive: true });
track();

let stage = "15",
  kind = "strokes";
for (const button of document.querySelectorAll("#sheets button")) {
  button.onclick = () => {
    stage = button.dataset.stage || stage;
    kind = button.dataset.kind || kind;
    for (const b of button.parentNode.children)
      b.setAttribute("aria-pressed", String(b === button));
    const sheet = document.getElementById("alphabetImage");
    sheet.src = "./gan" + stage + "-" + kind + ".png";
    sheet.alt =
      "GAN" +
      stage +
      " · all 62 simulated characters, " +
      kind +
      ". Red marks recognition misses.";
    document.getElementById("alphabetLink").href = sheet.src;
    document.getElementById("sheetNote").textContent =
      stage === "15"
        ? "GAN15 F · 49 of 62 recognized in this draw · 14 × 14 ink"
        : "GAN16 with education loss · 50 of 62 recognized in this draw · 28 × 28 ink";
  };
}

const alphabet =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const viewers = {};
function demo(id, sets, labels, initial, letters = alphabet) {
  const board = document.querySelector("#" + id + " .board");
  const timed = id === "speed" || id === "closing",
    pilot = id === "pilot";
  const keys = Object.keys(sets).filter((key) => key !== "ink");
  board.innerHTML =
    '<div class="tools"><label>Character <select></select></label><button type="button">Replay at ¼ speed</button></div><div class="frames"></div><div class="scrub"><input type="range" min="0" max="1000" value="1000" aria-label="Elapsed contact time"><output></output></div><small>Orange dots mark stroke starts. The clock stops between strokes.</small>';
  const select = board.querySelector("select"),
    slider = board.querySelector("input");
  select.setAttribute("aria-label", id + " replay character");
  for (const ch of letters.slice(0, pilot ? 10 : 62))
    select.add(new Option(ch, ch));
  select.value = initial;
  const frames = board.querySelector(".frames");
  const cards = labels.map((label) => {
    const node = document.createElement("div");
    node.innerHTML =
      "<b>" +
      label +
      '</b><canvas width="420" height="' +
      (timed ? 500 : 420) +
      '"></canvas><small></small>';
    frames.append(node);
    return {
      ctx: node.querySelector("canvas").getContext("2d"),
      caption: node.querySelector("small"),
      label,
    };
  });
  let raf, duration, highestSpeed, index;
  function refresh() {
    cancelAnimationFrame(raf);
    index = select.selectedIndex;
    cards.forEach((card, i) => {
      let elapsed = 0;
      card.path = sets[keys[i]][index].map(([x, y, t, start], j, points) => {
        // GAN32 stores absolute tenths of milliseconds and scaled coordinates.
        // The earlier exports store normalized coordinates and delta seconds.
        const before = elapsed;
        elapsed = timed ? t / 10 : elapsed + t * 1000;
        const speed =
          start || !j
            ? 0
            : Math.hypot(x - points[j - 1][0], y - points[j - 1][1]) /
              Math.max(0.1, elapsed - before);
        const scale = timed ? 0.03 : pilot ? 300 : 316;
        return {
          x: 210 + x * scale,
          y: 210 + y * scale,
          at: elapsed,
          start,
          speed,
        };
      });
      card.caption.textContent =
        card.path.length + " points · " + Math.round(elapsed) + " ms";
      if (id === "breaks") {
        const count = card.path.filter(p => p.start).length;
        const taps = card.path.filter((p, j) =>
          p.start && (j === card.path.length - 1 || card.path[j + 1].start)
        ).length;
        card.caption.textContent = count + (count === 1 ? " stroke" : " strokes") +
          " · " + taps + (taps === 1 ? " tap" : " taps");
      }
      card.ctx.canvas.setAttribute(
        "aria-label",
        card.label +
          " synthetic " +
          select.value +
          ", " +
          card.caption.textContent,
      );
    });
    highestSpeed = Math.max(
      0.001,
      ...cards.flatMap((c) => c.path.map((p) => p.speed)),
    );
    duration = Math.max(1, ...cards.map((c) => c.path.at(-1).at));
    slider.value = 1000;
    draw();
  }
  function draw() {
    const clock = (duration * slider.valueAsNumber) / 1000;
    board.querySelector("output").textContent = Math.round(clock) + " ms";
    slider.setAttribute("aria-valuetext", Math.round(clock) + " milliseconds");
    for (const { ctx: c, path } of cards) {
      c.clearRect(0, 0, 420, 500);
      if (pilot)
        digits.ink[index].forEach((a, j) => {
          c.fillStyle = "rgba(28,34,65," + a / 700 + ")";
          c.fillRect((j % 14) * 30, Math.floor(j / 14) * 30, 30, 30);
        });
      c.lineJoin = c.lineCap = "round";
      c.lineWidth = pilot ? 10 : 11;
      for (const ghost of [true, false]) {
        c.strokeStyle = ghost ? "#dfe3f4" : "#3648c2";
        c.beginPath();
        for (const [i, p] of path.entries()) {
          if (!ghost && p.at > clock) {
            if (i && !p.start) {
              const a = path[i - 1],
                f = (clock - a.at) / (p.at - a.at);
              c.lineTo(a.x + (p.x - a.x) * f, a.y + (p.y - a.y) * f);
            }
            break;
          }
          if (p.start) c.moveTo(p.x, p.y);
          else c.lineTo(p.x, p.y);
        }
        c.stroke();
      }
      path.forEach((p, i) => {
        if (p.at > clock) return;
        c.fillStyle = p.start ? "#e36d31" : "#354bc9";
        if (p.start) {
          c.beginPath();
          c.arc(p.x, p.y, 8, 0, 2 * Math.PI);
          c.fill();
        }
        if (timed) {
          const width = 400 / path.length;
          c.fillRect(
            10 + i * width,
            494,
            width * 0.8,
            p.start ? -72 : -Math.max(2, (72 * p.speed) / highestSpeed),
          );
        }
      });
    }
  }
  select.onchange = refresh;
  slider.oninput = () => {
    cancelAnimationFrame(raf);
    draw();
  };
  board.querySelector("button").onclick = () => {
    cancelAnimationFrame(raf);
    const start = performance.now();
    function frame(now) {
      slider.value = Math.min(1000, ((now - start) * 250) / duration);
      draw();
      if (now - start < duration * 4) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  };
  refresh();
  if (letters === alphabet) viewers[id] = { select, refresh, cards };
}
demo("breaks", examples, ["GAN68", "GAN69C", "GAN70C"], "F", "0IF");
demo("attempts", attempts, ["First attempt", "Same writer", "New writer"], "F");
demo("pilot", digits, ["GAN1", "Control", "GAN3", "GAN13 original"], "5");
demo(
  "writer",
  shared,
  ["GAN10", "More shared style", "Full set + attention"],
  "f",
);
demo(
  "plans",
  plans,
  ["GAN15 F", "Stroke plan", "With deltas", "Education loss"],
  "a",
);
demo("speed", traces, ["Original", "Fixed interval", "Variable interval"], "8");

demo("closing", roundtrip, ["Fixed 32", "Sample count", "Count + speed"], "3");

// Link the individual experiments without equating their random draws or labels.
const strip = document.querySelector("#evolution .strip");
const picker = document.querySelector("#evolution select");
for (const ch of alphabet) picker.add(new Option(ch, ch));
picker.value = "5";
let animation;
function updateStrip() {
  cancelAnimationFrame(animation);
  const digit = picker.selectedIndex < 10;
  for (const [id, viewer] of Object.entries(viewers)) {
    if (!digit && id === "pilot") continue;
    viewer.select.value = picker.value;
    viewer.refresh();
  }
  const columns = [
    ...(digit ? [["pilot", 0, "GAN1", "Reconstruct"]] : []),
    ["writer", 0, "GAN10", "Sample style"],
    ["writer", 2, "GAN11", "Share style"],
    ["plans", 0, "GAN15", "Trace ink"],
    ["plans", 3, "GAN16", "Plan strokes"],
    ["speed", 2, "GAN32", "Learn timing"],
    ["attempts", 0, "GAN73JDH", "Repeat a style"],
  ];
  strip.replaceChildren();
  const entries = columns.map(([id, i, label, note]) => {
    const a = document.createElement("a");
    a.href = "#" + id;
    a.innerHTML =
      "<b>" +
      label +
      '</b><canvas width="240" height="240" aria-hidden="true"></canvas><span>' +
      note +
      "</span>";
    const card = viewers[id].cards[i];
    a.onclick = () => {
      viewers[id].select.value = picker.value;
      viewers[id].refresh();
    };
    strip.append(a);
    return { ctx: a.querySelector("canvas").getContext("2d"), path: card.path };
  });
  function paint(time) {
    for (const { ctx: c, path } of entries) {
      c.setTransform(240 / 420, 0, 0, 240 / 420, 0, 0);
      c.clearRect(0, 0, 420, 420);
      c.lineWidth = 14;
      c.lineCap = c.lineJoin = "round";
      c.strokeStyle = "#354bc9";
      c.beginPath();
      for (const p of path) {
        if (p.at > time) break;
        if (p.start) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      }
      c.stroke();
    }
  }
  paint(Infinity);
  document.querySelector("#evolution button").onclick = () => {
    cancelAnimationFrame(animation);
    const begin = performance.now(),
      end = Math.max(...entries.map((e) => e.path.at(-1).at));
    function tick(now) {
      const t = (now - begin) / 4;
      paint(t);
      if (t < end) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  };
}
picker.onchange = updateStrip;
const original = Object.values(viewers).map((v) => v.select.value);
updateStrip();
Object.values(viewers).forEach((v, i) => {
  v.select.value = original[i];
  v.refresh();
});
