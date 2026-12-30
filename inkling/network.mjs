// F5, E12-P and legacy C4 inference. Channel-major tensors, PyTorch padding and pooling conventions.
function convPool(input, side, w, b) {
  const channels = input.length / (side * side),
    outSide = side >> 1;
  const result = new Float32Array(b.length * outSide * outSide);
  const p = side + 2,
    plane = p * p;
  const padded = new Float32Array(channels * plane);
  for (let c = 0; c < channels; c++)
    for (let y = 0; y < side; y++) {
      const k = (c * side + y) * side;
      padded.set(input.subarray(k, k + side), c * plane + (y + 1) * p + 1);
    }
  for (let o = 0; o < b.length; o++)
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        let v = b[o],
          k = o * channels * 9,
          i = y * p + x;
        for (let c = 0; c < channels; c++, i += plane, k += 9) {
          v +=
            padded[i] * w[k] +
            padded[i + 1] * w[k + 1] +
            padded[i + 2] * w[k + 2] +
            padded[i + p] * w[k + 3] +
            padded[i + p + 1] * w[k + 4] +
            padded[i + p + 2] * w[k + 5] +
            padded[i + 2 * p] * w[k + 6] +
            padded[i + 2 * p + 1] * w[k + 7] +
            padded[i + 2 * p + 2] * w[k + 8];
        }
        if (y >> 1 < outSide && x >> 1 < outSide) {
          const j = (o * outSide + (y >> 1)) * outSide + (x >> 1);
          if (v > result[j]) result[j] = v;
        }
      }
  return result;
}

export function softmax(x) {
  const top = Math.max(...x),
    exp = Array.from(x, (v) => Math.exp(v - top));
  const sum = exp.reduce((a, b) => a + b, 0);
  return exp.map((v) => v / sum);
}

// Use equal ink distance. Ignore time between strokes and keep contact pauses.
export function motion(strokes) {
  const pts = strokes.flat(),
    xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const size = Math.max(xmax - xmin, ymax - ymin);
  let len = 0,
    time = 0;
  const steps = [],
    ends = [];
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      const [x, y, t] = stroke[i - 1],
        next = stroke[i];
      const dx = next[0] - x,
        dy = next[1] - y,
        d = Math.hypot(dx, dy);
      // Browsers may quantize consecutive event timestamps to the same value.
      const dt = Math.max(0.000001, next[2] - t);
      steps.push({ x, y, dx, dy, d, start: len, end: len + d, dt });
      len += d;
      time += dt;
    }
    ends.push(len);
  }
  if (!(len > 0 && time > 0 && size > 0)) throw Error("Incomplete trace");
  const geo = new Float32Array(128),
    rhythm = new Float32Array(128);
  const bin = (v) => Math.min(31, Math.floor((v * 32) / len));
  for (const d of ends.slice(0, -1)) geo[4 * bin(d) + 3]++;
  const times = new Float64Array(32);
  for (const s of steps) {
    if (!s.d) {
      times[bin(s.start)] += s.dt;
      continue;
    }
    for (let b = bin(s.start); b <= bin(s.end); b++) {
      const a = (b * len) / 32,
        c = ((b + 1) * len) / 32;
      times[b] +=
        (Math.max(0, Math.min(s.end, c) - Math.max(s.start, a)) * s.dt) / s.d;
      const mid = (a + c) / 2;
      if (mid >= s.start && mid < s.end) {
        const f = (mid - s.start) / s.d;
        geo[b * 4] = (s.x + f * s.dx - (xmin + xmax) / 2) / size;
        geo[b * 4 + 1] = (s.y + f * s.dy - (ymin + ymax) / 2) / size;
      }
    }
  }
  const total = times.reduce((a, v) => a + Math.max(v, 1e-6), 0);
  for (let b = 0; b < 32; b++)
    rhythm[4 * b + 2] = (0.5 * Math.max(times[b], 1e-6)) / total;
  // Match the native encoder's float32 coordinates before differencing.
  // Direction channels are doubled by encode(). Never bridge a lift.
  const polar = new Float32Array(pts.length * 4);
  let offset = 0;
  for (const stroke of strokes) {
    let lastX, lastY;
    for (const [px, py] of stroke) {
      const x = Math.fround((px - (xmin + xmax) / 2) / size);
      const y = Math.fround((py - (ymin + ymax) / 2) / size);
      if (lastX === undefined) polar[offset + 3] = 1;
      else {
        const dx = Math.fround(x - lastX),
          dy = Math.fround(y - lastY);
        const step = Math.hypot(dx, dy);
        polar[offset] = (0.5 * dx) / Math.max(step, 1e-12);
        polar[offset + 1] = (0.5 * dy) / Math.max(step, 1e-12);
        polar[offset + 2] = step;
      }
      lastX = x;
      lastY = y;
      offset += 4;
    }
  }
  return { C1b: geo, C2b: rhythm, polar };
}

function eventConv(x, w, bias, length) {
  const n = x.length / length,
    y = new Float32Array(length * bias.length);
  for (let o = 0; o < bias.length; o++)
    for (let t = 0; t < length; t++) {
      let sum = bias[o];
      for (let i = 0; i < n; i++) {
        const offset = i * length + t,
          k = (o * n + i) * 5;
        if (t >= 2) sum += x[offset - 2] * w[k];
        if (t >= 1) sum += x[offset - 1] * w[k + 1];
        sum += x[offset] * w[k + 2];
        if (t + 1 < length) sum += x[offset + 1] * w[k + 3];
        if (t + 2 < length) sum += x[offset + 2] * w[k + 4];
      }
      y[o * length + t] = Math.max(0, sum);
    }
  return y;
}

export function tensorOps(tensors, pool = "fusion.pool.") {
  function dense(x, name, relu = false) {
    const w = tensors[name + ".weight"],
      out =
        tensors[name + ".bias"]?.slice() ??
        new Float32Array(w.length / x.length);
    let k = 0;
    for (let i = 0; i < out.length; i++) {
      let s = out[i];
      for (let j = 0; j < x.length; j++) s += x[j] * w[k++];
      out[i] = relu ? Math.max(0, s) : s;
    }
    return out;
  }
  function norm(x, name) {
    const mean = x.reduce((a, b) => a + b, 0) / x.length;
    const sigma = Math.sqrt(
      x.reduce((a, b) => a + (b - mean) ** 2, 0) / x.length + 1e-5,
    );
    if (!name) return x.map((v) => (v - mean) / sigma);
    return x.map(
      (v, i) =>
        ((v - mean) / sigma) * tensors[name + ".weight"][i] +
        tensors[name + ".bias"][i],
    );
  }
  function visual(pixels) {
    if (pixels.length !== 784) throw Error("Expected a 28 by 28 image");
    let z = Float32Array.from(pixels, (v) => v / 255);
    for (const [layer, side] of [
      [0, 28],
      [3, 14],
      [6, 7],
    ]) {
      const name = "encoder." + layer;
      z = convPool(z, side, tensors[name + ".weight"], tensors[name + ".bias"]);
    }
    return dense(z, "encoder.10", true);
  }

  function transform(z) {
    for (const [n, f] of [
      ["norm1", "mix"],
      ["norm2", "ff"],
    ]) {
      const h = dense(norm(z, pool + n), pool + f + ".0", true);
      const delta = dense(h, pool + f + ".3");
      z = z.map((v, i) => v + delta[i]);
    }
    return z;
  }
  function pooledTokens(tokens) {
    const mean = new Float32Array(128);
    for (const t of tokens)
      for (let i = 0; i < 128; i++) mean[i] += t[i] / tokens.length;
    const delta = dense(dense(mean, pool + "post.0", true), pool + "post.2");
    return mean.map((v, i) => v + delta[i]);
  }
  function encode(points, arm) {
    const length = points.length / 4;
    let x = new Float32Array(length * 4);
    for (let j = 0; j < length; j++) {
      x[j] = 2 * points[4 * j];
      x[length + j] = 2 * points[4 * j + 1];
      x[2 * length + j] = Math.log1p(60 * points[4 * j + 2]);
      x[3 * length + j] = points[4 * j + 3];
    }
    const root = "events." + arm + ".";
    for (let j = 0; j < 3; j++) {
      const k = root + "convs." + j;
      x = eventConv(x, tensors[k + ".weight"], tensors[k + ".bias"], length);
    }
    const feat = new Float32Array(240);
    for (let w = 0; w < 4; w++) {
      const start = Math.ceil((w * length) / 4),
        end = Math.ceil(((w + 1) * length) / 4);
      for (let c = 0; c < 48; c++) {
        for (let j = start; j < end; j++) {
          const v = x[c * length + j];
          feat[w * 48 + c] += v / (end - start);
          feat[192 + c] = Math.max(feat[192 + c], v);
        }
      }
    }
    const z = norm(dense(feat, root + "project.0"), root + "project.1");
    return z.map((v) => Math.max(0, v));
  }
  function fuse(views) {
    const tokens = views.map((v, i) =>
      dense(
        v.map((t, j) => t + tensors["fusion.modality"][128 * i + j]),
        "fusion.qkv",
      ),
    );
    const attended = new Float32Array(96);
    // One query per stream for each head. Average their outputs before the projection.
    for (const query of tokens) {
      for (let h = 0; h < 96; h += 24) {
        const weights = softmax(
          tokens.map((key) => {
            let sum = 0;
            for (let j = h; j < h + 24; j++) sum += query[j] * key[96 + j];
            return sum / Math.sqrt(24);
          }),
        );
        for (let j = h; j < h + 24; j++)
          for (let i = 0; i < views.length; i++)
            attended[j] += (weights[i] * tokens[i][192 + j]) / views.length;
      }
    }
    const delta = dense(attended, "fusion.out");
    return norm(
      delta.map(
        (v, j) =>
          v + views.reduce((sum, row) => sum + row[j], 0) / views.length,
      ),
    );
  }
  return { dense, norm, visual, transform, pooledTokens, encode, fuse };
}

export function network(meta, buffer) {
  const data = new Float32Array(buffer);
  if (data.length !== meta.models.length * meta.size)
    throw Error("Incomplete weights");
  return meta.models.map((_, idx) => {
    const tensors = {};
    for (const [name, [start, len]] of Object.entries(meta.layers)) {
      const i = idx * meta.size + start;
      tensors[name] = data.subarray(i, i + len);
    }
    const { dense, norm, visual, transform, pooledTokens, encode, fuse } =
      tensorOps(tensors, meta.staticHash ? "fusion.pool." : "head.");
    function scores(tokens) {
      const pooled = pooledTokens(tokens);
      const head = (name) =>
        softmax(dense(pooled, "head.heads." + name + ".1"));
      return { gender: head("gender"), education: head("education") };
    }
    if (!meta.staticHash)
      return { visual, token: (im) => transform(visual(im)), scores };
    const style = !!meta.calibration;
    const dual = style || meta.architecture === "E12-P";
    function classify(
      visuals,
      paths,
      { legacyFullSex = false, prompt, fullPrompt = false } = {},
    ) {
      if (
        visuals.length !== paths.length ||
        !(style ? [10, 12, 13] : fullPrompt ? [10, 12] : [10]).includes(
          paths.length,
        )
      )
        throw Error("Unsupported motion prompt");
      const streams = [
        visuals,
        paths.map((p) => encode(dual ? p.polar : p.C1b, "C1b")),
        paths.map((p) => encode(p.C2b, "C2b")),
      ].map((stream) => stream.map((v) => norm(v)));
      if (style) {
        for (const [i, name] of [
          "style",
          "motion_styles.0",
          "motion_styles.1",
        ].entries())
          streams.push(streams[i].map((v) => norm(dense(v, name))));
      }
      // Token transforms are per character. Reuse them for all three prompt lengths.
      const tokens = streams.map((stream) => stream.map(transform));
      const mixed = dual
        ? paths.map((_, d) => transform(fuse(streams.map((s) => s[d]))))
        : [];
      function readout(n, indices) {
        const select = (stream) =>
          indices ? indices.map((i) => stream[i]) : stream.slice(0, n);
        const z = new Float32Array(128);
        tokens.forEach((stream, i) => {
          const pooled = pooledTokens(select(stream));
          const aligned = norm(dense(pooled, "fusion.align." + i));
          for (let j = 0; j < 128; j++) z[j] += aligned[j] / streams.length;
        });
        let inputs = [z, z, z];
        if (dual) {
          const early = norm(pooledTokens(select(mixed)));
          const late = norm(z);
          inputs = Array.from(tensors["fusion.offset"], (logit) => {
            const weight = 1 / (1 + Math.exp(-logit));
            return late.map((v, j) => v + weight * (early[j] - v));
          });
        }
        return {
          sex: softmax(dense(inputs[0], "fusion.pool.heads.sex.1")),
          age: softmax(dense(inputs[1], "fusion.age")),
          hand: softmax(dense(inputs[2], "fusion.hand")),
        };
      }
      const ageSymbols = agePrompt(prompt);
      const indices =
        ageSymbols !== prompt
          ? Array.from(ageSymbols, (c) => prompt.indexOf(c))
          : undefined;
      const result = readout(paths.length, indices);
      // The last letter belongs to age and education only.
      // Replay older research exports with their original 13-character readout.
      if (paths.length === 13 && !legacyFullSex) result.sex = readout(12).sex;
      if (paths.length > 10 && !fullPrompt) result.hand = readout(10).hand;
      return result;
    }
    return { ...meta.models[idx], classify, calibration: meta.calibration };
  });
}

// M6a acts once, on the ensemble mean. A zero intercept keeps the decision boundary fixed.
export function calibratedHand(scores, calibration) {
  if (!calibration) return scores;
  const left = scores[1];
  const p = Math.min(1 - 1e-12, Math.max(1e-12, left));
  const slope = left <= 0.5 ? calibration.below : calibration.above;
  const raw = 1 / (1 + Math.exp(-slope * (Math.log(p) - Math.log1p(-p))));
  const q =
    left > 0.5 ? Math.max(0.5 + Number.EPSILON / 2, raw) : Math.min(0.5, raw);
  return [1 - q, q];
}

// A separate age subset for the experimental 13-character page.
export function agePrompt(prompt) {
  return prompt === "0123456789Dfg" ? "013689Dfg" : prompt;
}
