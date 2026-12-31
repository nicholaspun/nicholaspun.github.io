// Rows describe the computation. Long edges run around the outside of the graph.
const graph = document.getElementById("graph");
const inspector = document.getElementById("inspector");
const title = {
  p28: "P28+D8+Path",
  m: "M",
  mplus: "M+",
  p19: "P19-E",
  e12p: "E12-P",
  c4: "C4",
};
const gates = {
  p28: [46, 44.9, 59.1, 50.4],
  m: [46.1, 45.8, 55.5],
  mplus: [46.1, 45.8, 55.4],
  p19: [46, 44.9, 59.1, 50.4],
  e12p: [46.2, 45.9, 56.1],
};
const motion =
  "Three width-5 convolutions produce 24, 32 and 48 channels. Four quarter averages and a global maximum give 240 features. A linear layer, layer normalization and ReLU reduce them to 128.";
const pooling =
  "Two residual blocks transform each character (128 → 256 → 128, ReLU). Average across characters, then apply a smaller residual block (128 → 32 → 128).";
function model(key) {
  const unified = key === "p19" || key === "p28",
    cart = key === "c4",
    style = unified || key === "m" || key === "mplus";
  const views = style ? 6 : 3;
  const blendText = cart
    ? ""
    : gates[key]
        .map(
          (n, i) =>
            ["Sex", "Age", "Hand", "Education"][i] + " " + n.toFixed(1) + "%",
        )
        .join(" · ");
  const nodes = {
    input: [
      "Drawings",
      key === "p28" ? "10, 12 or 15 symbols" : "10 or 12 symbols",
      key === "p28" ? "Start with ten digits. With all five letters, age also uses p and N, recorded sex and hand use d, D and H, and education uses all 15 drawings." : "Each drawing supplies positions and timestamps. Lift the pen and a new stroke begins. The browser processes the ten digits first, then repeats the calculation with p and N if supplied.",
      "One image and two sequences per character",
    ],
    shape: [
      "Image CNN",
      "28 × 28",
      "The original F5 visual path sees a raster of the whole symbol. Each 3 × 3 convolution is followed by ReLU and 2 × 2 max pooling. After 16, 32 and 64 channels the final 3 × 3 grid is flattened.",
      "576 → 128 · linear + ReLU",
    ],
    path: cart
      ? [
          "Position",
          "32 × 4",
          "Take the midpoint of 32 equal lengths of ink. Each bin stores centered x and y, an unused time channel and a lift count. " +
            motion,
          "1D CNN → 128",
        ]
      : [
          "Polar CNN",
          "events × 4",
          "Each event encodes cos θ, sin θ, log(1 + 60r) and a stroke start. Reset the displacement after a lift. Direction and distance vanish during a pause. " +
            motion,
          "Variable length · 1D CNN → 128",
        ],
    time: [
      "Rhythm",
      "32 × 4",
      "Measure the fraction of contact time along each of 32 equal lengths of ink. The only active channel is log(1 + 30 × time share). Pauses count and time in the air drops out. " +
        motion,
      "Fixed length · 1D CNN → 128",
    ],
    views: style
      ? [
          "Originals + style",
          "6 × 128",
          "Keep all three normalized encoder outputs. Apply a different learned 128 × 128 linear map to each and normalize again. The three style projections emphasize habits that recur across characters by the same writer.",
          "3 originals + 3 projections per character",
        ]
      : [
          "Original views",
          "3 × 128",
          "Normalize image, movement and timing separately. Each encoder has its own weights and contributes one vector per character.",
          "3 vectors per character",
        ],
    early: [
      "Early fusion",
      "4 heads × 24",
      "Within one character, add a view identifier to each vector. Four attention heads compare the " +
        views +
        " views. Average their outputs across queries and project 96 features to 128. Add the original view mean and normalize. Pool the characters last.",
      "E · 128 features per set",
    ],
    late: [
      "Late fusion",
      "Pool each view",
      "First summarize all characters within each view. Apply one learned alignment per view and normalize. Average the " +
        views +
        " aligned vectors. " +
        pooling,
      "L · 128 features per set",
    ],
    image: [
      "F5 pool",
      "V · 128",
      "A separate copy of the visual pooling layers reads the original, unnormalized image features across characters. This keeps the paper model’s representation available while other paths learn from movement.",
      "V · 128 features per set",
    ],
    hidden: [
      "Shared update",
      "H · 387 → 128",
      "Concatenate late fusion, early fusion, the normalized image summary and three availability flags. A network with GELU makes a correction that all tasks share.",
      "H · 387 → 128 → 128",
    ],
    blend: [
      "Task blend",
      "B · mix E, L",
      "Every task learns one sigmoid weight w. Its blend B is w × E + (1 − w) × L. The weights stay fixed while you draw. Mean early weights across 15 readers follow.",
      "Early share · " + blendText,
    ],
    style: [
      "Task style",
      "S · 4 × 64",
      "Use the three style projections, plus a joint motion projection (polar and rhythm, 256 → 96 → 64 with SiLU). Each character and trait selects its own four softmax weights. Average over letters and digits, then transform and expand the task code.",
      "S · 64 → 64 → 128",
    ],
    update: [
      "Restore image detail",
      "4 task vectors",
      "Add the shared update H to the task blend B for sex, age and hand. Education starts with the image V + 0.2H + 0.02B. Each task mixes this base with its style S using a learned weight m, then adds another fraction of V. The residual coefficient c is a product of two sigmoid gates.",
      "(1 − m) × base + m × S + c × V",
    ],
    heads: [
      unified ? "Four heads" : "Three heads",
      unified ? "2 + 3 + 2 + 4" : "2 + 3 + 2",
      "Separate linear classifiers and softmax give scores for recorded sex, age and handedness" +
        (unified ? " and education" : "") +
        ". The browser averages probabilities over three seeds in each of five folds." +
        (key === "mplus" || key === "m"
          ? " For hand, inverse frequency has exponent " +
            (key === "mplus" ? "0.75" : "1") +
            ". Calibration rescales the averaged log odds on each side of 50%, preserving the winning class."
          : ""),
      "15 sets of probabilities → mean",
    ],
    f5: [
      "Separate F5",
      "Education",
      "Three F5 image models read the rasterized drawings independently. Each summarizes the set and returns four education scores. Changing the motion model leaves this prediction unchanged.",
      "3 image models → 4 scores",
    ],
  };
  const rows = [["input"], ["shape", "path", "time"], ["views"]];
  const edges = [
    ["input", "shape"],
    ["input", "path"],
    ["input", "time"],
    ["shape", "views"],
    ["path", "views"],
    ["time", "views"],
    ["views", "late"],
  ];
  if (cart) rows.push(["late"]);
  else {
    rows.push(unified ? ["image", "early", "late"] : ["early", "late"]);
    edges.push(["views", "early"], ["early", "blend"], ["late", "blend"]);
    rows.push(unified ? ["hidden", "blend", "style"] : ["blend"]);
  }
  if (unified) {
    rows.push(["update"], ["heads"]);
    edges.push(
      ["shape", "image", "left"],
      ["views", "style", "right"],
      ["image", "hidden"],
      ["early", "hidden"],
      ["late", "hidden"],
      ["hidden", "update"],
      ["blend", "update"],
      ["style", "update"],
      ["image", "update", "left"],
      ["update", "heads"],
    );
  } else {
    rows.push(["f5", "heads"]);
    edges.push(["input", "f5", "left"], [cart ? "late" : "blend", "heads"]);
  }
  if (key === "p28") {
    nodes.heads = [
      "P19-E heads",
      "11 logits",
      "Each task gets a linear classifier. Education goes straight to softmax. Path refines age. Recorded sex and handedness also get a second opinion from the polar features.",
      "2 + 3 + 2 + 4",
    ];
    nodes.ridge = [
      "Polar readout",
      "P28 · 35%",
      "Center the 128 polar features on the training average for each symbol. A ridge classifier reads the mean, spread and individual character slots. Blend its scores with P19-E for recorded sex and hand.",
      "65% neural + 35% polar",
    ];
    nodes.angle = [
      "Direction",
      "D8 · 8 bins",
      "Resample each glyph to 32 points. Ignore jumps across lifts. Each segment in the first four strokes votes by length across eight overlapping compass directions. Training adjusts the centers and widths of the circular curves. The longest prompt sends digits plus d, D and H to the 13-character classifier.",
      "8 votes × 10, 12 or 13 glyphs",
    ];
    nodes.route = [
      "Pen path",
      "Path · 25%",
      "Follow pen-down distance from start to finish, skipping lifts. For each glyph, three sine and cosine pairs summarize horizontal and vertical position. A linear classifier reads the 12 values per glyph and contributes a quarter of the age and recorded sex scores.",
      "12 values per glyph · 10, 12 or 13 glyphs",
    ];
    nodes.final = [
      "Combine scores",
      "15 readers",
      "D8 contributes 35% for hand. Path contributes 25% for age and recorded sex. Education keeps the neural score. Each fold and seed converts its scores to probabilities, then the browser averages all fifteen. When a drawing cannot fit the 32 points, the polar blend alone supplies hand scores.",
      "Hand · 65% P28 + 35% D8",
    ];
    rows.pop();
    rows.push(["ridge", "heads", "angle"], ["route","final"]);
    edges.push(
      ["path", "ridge", "left"],
      ["input", "angle", "right"],
      ["heads", "final"],
      ["ridge", "final"],
      ["angle", "final"],
      ["input", "route", "left"],
      ["route", "final"],
    );
  }
  return { nodes, rows, edges };
}
let redraw = () => {};
new ResizeObserver(() => redraw()).observe(graph);
export function drawArchitecture(key) {
  const { nodes, rows, edges } = model(key);
  graph.dataset.model = key;
  graph.replaceChildren();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  graph.append(svg);
  const buttons = {};
  function inspect(id) {
    const [label, , text, shape] = nodes[id];
    for (const [k, b] of Object.entries(buttons))
      b.setAttribute("aria-pressed", String(k === id));
    inspector.innerHTML =
      "<small>" +
      title[key] +
      " · Layer notes</small><h4>" +
      label +
      "</h4><p>" +
      text +
      "</p><b>" +
      shape +
      "</b>";
    graph.dataset.selected = id;
    redraw();
  }
  for (const ids of rows) {
    const row = document.createElement("div");
    row.className = "node-row";
    graph.append(row);
    for (const id of ids) {
      const b = document.createElement("button");
      const [label, shape] = nodes[id];
      b.dataset.node = id;
      b.setAttribute("aria-controls", "inspector");
      b.innerHTML = label + "<small>" + shape + "</small>";
      b.onclick = () => inspect(id);
      row.append(b);
      buttons[id] = b;
    }
  }
  redraw = () => {
    const rect = graph.getBoundingClientRect();
    if (!rect.width) return;
    const pos = (id) => {
      const r = buttons[id].getBoundingClientRect();
      return {
        x: r.left - rect.left + r.width / 2,
        y: r.top - rect.top,
        end: r.bottom - rect.top,
        left: r.left - rect.left,
        right: r.right - rect.left,
      };
    };
    const lines = edges.map(([a, b, side]) => {
      const s = pos(a),
        t = pos(b),
        active = [a, b].includes(graph.dataset.selected);
      const rail = side === "right" ? rect.width - 10 : 10;
      // Stagger the two incoming buses so the visual pool feeds H alone.
      const level =
        (s.end + t.y) / 2 +
        (b === "hidden" ? -6 : b === "blend" && key === "p19" ? 6 : 0);
      const d = a === "route" && b === "final"
        ? "M" + s.right + " " + (s.y + s.end) / 2 + "H" + (t.left - 3)
        : side
        ? "M" +
          s[side] +
          " " +
          (s.end + s.y) / 2 +
          "H" +
          rail +
          "V" +
          (t.y - 13) +
          "H" +
          t.x +
          "V" +
          (t.y - 3)
        : "M" + s.x + " " + s.end + "V" + level + "H" + t.x + "V" + (t.y - 3);
      return {
        active,
        path:
          '<path class="' +
          (active ? "on" : "off") +
          '" d="' +
          d +
          '" marker-end="url(#arrow' +
          Number(active) +
          ')"/>',
      };
    });
    svg.innerHTML =
      "<defs>" +
      ["#989ebe", "#354bc9"]
        .map(
          (color, i) =>
            '<marker id="arrow' +
            i +
            '" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto"><path fill="' +
            color +
            '" stroke="none" d="M0 0L6 3L0 6Z"/></marker>',
        )
        .join("") +
      "</defs>" +
      lines
        .sort((a, b) => a.active - b.active)
        .map((l) => l.path)
        .join("");
  };
  inspect(
    key === "p28"
      ? "route"
      : key === "p19"
        ? "update"
        : key === "c4"
          ? "late"
          : "blend",
  );
}
