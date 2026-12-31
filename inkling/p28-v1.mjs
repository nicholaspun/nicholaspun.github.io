import { pathScores } from "./path-v1.mjs";
import { asset } from "./ink.mjs";
import { p19 } from "./p19-v1.mjs?v=route75";
import { softmax } from "./network.mjs?v=p19a";

// Reserve endpoints, then distribute the remaining points in proportion to
// ink length. Never draw a segment across a lift.
export function segments(strokes) {
  const parts = strokes
    .filter((s) => s.length)
    .map((s) => {
      const d = [0];
      for (let i = 1; i < s.length; i++)
        d.push(
          d.at(-1) + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]),
        );
      return { s, d, len: d.at(-1), n: d.at(-1) > 0 ? 2 : 1 };
    });
  const total = parts.reduce((a, b) => a + b.len, 0);
  let left = 32 - parts.reduce((a, b) => a + b.n, 0);
  if (!total || left < 0) return null;
  for (const p of parts) {
    const share = (left * p.len) / total;
    p.n += Math.floor(share);
    p.rem = share % 1;
  }
  left = 32 - parts.reduce((a, b) => a + b.n, 0);
  for (const p of [...parts].sort((a, b) => b.rem - a.rem).slice(0, left))
    p.n++;
  const moves = [];
  let distance = 0;
  parts.forEach(({ s, d, len, n }, order) => {
    let j = 1,
      [x, y] = s[0];
    for (let i = 1; i < n; i++) {
      const target = (len * i) / (n - 1);
      while (j < d.length - 1 && d[j] <= target) j++;
      const t = d[j] === d[j - 1] ? 1 : (target - d[j - 1]) / (d[j] - d[j - 1]);
      const u = s[j - 1][0] + t * (s[j][0] - s[j - 1][0]),
        v = s[j - 1][1] + t * (s[j][1] - s[j - 1][1]);
      const mass = Math.hypot(u - x, v - y);
      if (order < 4 && mass) moves.push([Math.atan2(v - y, u - x), mass]);
      distance += mass;
      x = u;
      y = v;
    }
  });
  return distance && moves.length
    ? moves.map(([a, m]) => [a, m / distance])
    : null;
}

function direction(t, paths) {
  const n = paths.length,
    bins = new Float64Array(n * 8),
    step = Math.PI / 4;
  const centers = t[n + "centers"].map(
    (c, i) => c + 0.75 * step * Math.tanh(t[n + "shift"][i]),
  );
  const widths = t[n + "width"].map(
    (w) => (0.58 * step * Math.exp(Math.min(1, Math.max(-1, w)))) ** 2,
  );
  for (let j = 0; j < n; j++) {
    if (!paths[j].segments) return null;
    for (const [angle, mass] of paths[j].segments) {
      const votes = softmax(
        centers.map((c, i) => (Math.cos(angle - c) - 1) / widths[i]),
      );
      for (let i = 0; i < 8; i++) bins[8 * j + i] += mass * votes[i];
    }
  }
  return t[n + "linear.bias"].map((b, i) =>
    bins.reduce(
      (v, x, j) => v + x * t[n + "linear.weight"][i * bins.length + j],
      b,
    ),
  );
}

export function augment(meta, buffer, base, path = null) {
  const data = new Float32Array(buffer);
  if (
    meta.base !== base.sha256 ||
    meta.size !== data.length ||
    !([base.prompt, base.prompt + "dDH"].includes(meta.prompt)) ||
    meta.members.length !== 15
  )
    throw Error("Incompatible P28 reader");
  const members = meta.members.map(({ fold, seed, tensors }, i) => {
    if (
      fold !== Math.floor(i / 3) ||
      seed !== base.folds[fold].readers[i % 3].seed
    )
      throw Error("Wrong P28 fold");
    return Object.fromEntries(
      Object.entries(tensors).map(([k, [a, n]]) => [
        k,
        data.subarray(a, a + n),
      ]),
    );
  });
  return (fold, index, polar, paths, out) => {
    const t = members[fold * 3 + index],
      n = polar.length;
    const x = new Float64Array(t.w.length / 4);
    for (let j = 0; j < 128; j++) {
      let sum = 0,
        sq = 0;
      for (let i = 0; i < n; i++) {
        const v =
          Math.max(
            -5,
            Math.min(5, (polar[i][j] - t.mu[i * 128 + j]) / t.sd[j]),
          ) / Math.sqrt(128);
        sum += v;
        sq += v * v;
        x[(i + 2) * 128 + j] = v / Math.sqrt(n);
      }
      x[j] = sum / n;
      x[128 + j] = Math.sqrt(Math.max(0, sq / n - x[j] * x[j]));
    }
    const z = t.bias.map((b, i) =>
      x.reduce((y, v, j) => y + v * t.w[i * x.length + j], b),
    );
    const h = direction(t, paths);
    for (let i = 0; i < 2; i++) {
      out.sex[i] = 0.65 * out.sex[i] + 0.35 * z[i];
      out.hand[i] = 0.65 * out.hand[i] + 0.35 * z[i + 2];
      if (h) out.hand[i] = 0.65 * out.hand[i] + 0.35 * h[i];
    }
    const extra = path && pathScores(path[n][fold], paths);
    if (extra) {
      for (let i = 0; i < 2; i++) out.sex[i] = 0.75 * out.sex[i] + 0.25 * extra[i];
      for (let i = 0; i < 3; i++) out.age[i] = 0.75 * out.age[i] + 0.25 * extra[2+i];
    }
  };
}
export function routedReader(base, extra, path, route) {
  if (route.meta.prompt !== "0123456789pNdDH" ||
      route.meta.ids.join() !== "0,1,2,3,4,5,6,7,8,9,25,49,13,39,43")
    throw Error("Wrong routing order");
  return p19(base.meta, base.net, augment(extra.meta, extra.net, base.meta, path), {
    ids: route.meta.ids,
    adjust: augment(route.meta, route.net, base.meta, {13: route.meta.path}),
  });
}
export async function loadP28() {
  const [base, path, extra, route] = await Promise.all([
    asset("p19-v1.json", "p19-v1.bin", (_, b) => b),
    fetch("./path-v1.json").then(r => {
      if (!r.ok) throw Error("Missing Path model");
      return r.json();
    }),
    asset("p28-v1.json", "p28-v1.bin", (_, b) => b),
    asset("route75-v1.json", "route75-v1.bin", (_, b) => b),
  ]);
  return {
    meta: {...route.meta, architecture: "P28 Combined + P37D8 + Path"},
    net: routedReader(base, extra, path, route),
  };
}
