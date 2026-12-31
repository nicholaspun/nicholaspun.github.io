// Inference for gan16/model.py. A style lock reuses every random input.
import { tensorOps, softmax } from "./network.mjs?v=p19a";
export const alphabet =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function sampleStyle() {
  const normal = () =>
    Math.sqrt(-2 * Math.log(1 - Math.random())) *
    Math.cos(2 * Math.PI * Math.random());
  return [
    Array.from({ length: 62 }, Math.random),
    Array.from({ length: 12 }, normal),
    Array.from({ length: 62 * 12 }, normal),
  ];
}

function polar(p, starts, controls) {
  const xy = [];
  for (let i = 0; i < 32; i++) {
    const t = (i * 9) / 31,
      j = Math.floor(t),
      f = t - j;
    const adjust = (offset) =>
      Math.tanh(
        controls[offset + j] * (1 - f) +
          controls[offset + Math.min(9, j + 1)] * f,
      );
    const angle = 0.44 * adjust(0),
      logLength = 0.32 * adjust(10);
    const [x, y] = [p[i * 2], p[i * 2 + 1]];
    if (starts[i]) xy.push([x + 0.2 * angle, y + 0.2 * logLength]);
    else {
      const dx = x - p[i * 2 - 2],
        dy = y - p[i * 2 - 1],
        c = Math.cos(angle) * Math.exp(logLength),
        s = Math.sin(angle) * Math.exp(logLength);
      xy.push([xy[i - 1][0] + dx * c - dy * s, xy[i - 1][1] + dx * s + dy * c]);
    }
  }
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const span = Math.max(
    1e-5,
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
  return xy.map(([x, y]) => [(x - cx) / span, (y - cy) / span]);
}

// The clock predicts time per equal-distance bin. Interpolate at each actual
// point, skipping the distance between strokes as in gan/evaluate.py.
function events(xy, starts, lengths, clock) {
  const shares = softmax(clock.slice(0, 32)).map((v) => Math.max(0.01, v * 32));
  const cumulative = [0];
  for (const v of shares) cumulative.push(cumulative.at(-1) + v);
  const duration = Math.exp(Math.min(3, Math.max(-5, clock[32])));
  const total = lengths.reduce((a, b) => a + b, 0);
  let progress = 0,
    previous = 0;
  return xy.map(([x, y], i) => {
    progress += lengths[i];
    const pos = (32 * progress) / total,
      j = Math.min(31, Math.floor(pos));
    const elapsed =
      (duration * (cumulative[j] + (pos - j) * shares[j])) / cumulative[32];
    const dt = elapsed - previous;
    previous = elapsed;
    return [x, y, dt, starts[i]];
  });
}

export function gan16(meta, buffer) {
  const data = new Float32Array(buffer);
  if (
    meta.architecture !== "GAN16-anchor" ||
    meta.alphabet !== alphabet ||
    data.length !== meta.size
  )
    throw Error("Wrong generator");
  return makePen(meta, buffer);
}

export function makePen(meta, buffer) {
  const data = new Float32Array(buffer);
  const weights = Object.fromEntries(
    Object.entries(meta.tensors).map(([name, [a, n]]) => [
      name,
      data.subarray(a, a + n),
    ]),
  );
  const { dense } = tensorOps(weights);
  const net = (name, input) =>
    dense(
      dense(input, name + ".0").map((x) => x / (1 + Math.exp(-x))),
      name + ".2",
    );
  const { prob, center, basis, starts } = weights;
  return (labels, [u, w, z], plan = null) => {
    const condition = [2, 3, 2, 4].flatMap((size, i) =>
      Array.from({ length: size }, (_, j) =>
        labels[i] === -1 ? 0 : 3 * (Number(labels[i] === j) - 1 / size),
      ),
    );
    return Array.from(alphabet, (_, i) => {
      const row = prob.subarray(i * 8, i * 8 + 8);
      let q = i * 8,
        threshold = u[i] * row.reduce((a, b) => a + b, 0);
      while (q < i * 8 + 7 && threshold >= prob[q] && prob[q + 1] > 0)
        threshold -= prob[q++];
      if (plan) q = i * 8 + plan[i];
      const st = starts.subarray(q * 32, q * 32 + 32);
      const base = Array.from(center.subarray(q * 97, q * 97 + 97), (v, j) => {
        let residual = 0;
        for (let k = 0; k < 12; k++)
          residual +=
            Math.min(2.4, Math.max(-2.4, z[i * 12 + k])) *
            basis[(q * 12 + k) * 97 + j];
        return v + 0.84 * residual;
      });
      const common = [
        ...weights["char.weight"].subarray(i * 24, i * 24 + 24),
        ...condition,
        ...w,
      ];
      const p = base.slice(0, 64);
      const xy = polar(
        p,
        st,
        net("shape", [...common, ...p.map((v) => 2 * v), ...st]),
      );
      const lengths = xy.map(([x, y], j) =>
        st[j] ? 0 : Math.hypot(x - xy[j - 1][0], y - xy[j - 1][1]),
      );
      const clock = net("clock", [
        ...common,
        ...xy.flat().map((v) => 2 * v),
        ...st,
        ...lengths.map((v) => v * 10),
      ]);
      return events(
        xy,
        st,
        lengths,
        base.slice(64).map((v, j) => v / 0.12 + 0.55 * Math.tanh(clock[j])),
      );
    });
  };
}

export function toStrokes(events) {
  let seconds = 0;
  const strokes = [];
  for (const [x, y, dt, start] of events) {
    if (start) strokes.push([]);
    seconds += dt;
    strokes.at(-1).push([x + 0.5, y + 0.5, seconds]);
  }
  return strokes;
}
