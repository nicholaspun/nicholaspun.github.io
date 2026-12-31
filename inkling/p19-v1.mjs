// P19-E uses a single shared trunk per fold and three readouts per trunk.
import { tensorOps, softmax } from "./network.mjs?v=p19a";
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
function gelu(x) {
  // Approximate the normal CDF via erf, absolute error below 2e-7.
  const v = Math.abs(x) / Math.SQRT2,
    t = 1 / (1 + 0.3275911 * v);
  const tail =
    (t *
      (0.254829592 +
        t *
          (-0.284496736 +
            t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
      Math.exp(-v * v)) /
    2;
  return x * (x < 0 ? tail : 1 - tail);
}

function trunkOps(tensors) {
  const { dense, norm, visual, transform, pooledTokens, encode, fuse } =
    tensorOps(tensors);
  const imagePool = tensorOps(tensors, "head.");
  return (images, paths) => {
    const raw = images.map(visual);
    const visualTokens = raw.map((x) => imagePool.transform(x));
    const stream = raw.map((r, i) => {
      const views = [
        norm(r),
        norm(encode(paths[i].polar, "C1b")),
        norm(encode(paths[i].C2b, "C2b")),
      ];
      const styles = ["style", "motion_styles.0", "motion_styles.1"].map(
        (k, j) => norm(dense(views[j], k)),
      );
      const all = views.concat(styles);
      return {
        polar: views[1],
        styles,
        tokens: [...all, fuse(all)].map((x) => transform(x)),
      };
    });
    return (indices) => {
      const rows = indices.map(i => stream[i]);
      const pool = (i) => pooledTokens(rows.map((r) => r.tokens[i]));
      const aligned = new Float32Array(128);
      for (let i = 0; i < 6; i++) {
        const v = norm(dense(pool(i), "fusion.align." + i));
        for (let j = 0; j < 128; j++) aligned[j] += v[j] / 6;
      }
      return {
        visual: imagePool.pooledTokens(indices.map(i => visualTokens[i])),
        indices,
        late: norm(aligned),
        early: norm(pool(6)),
        polar: rows.map((r) => r.polar),
        styles: rows.map((r) => r.styles),
      };
    };
  };
}

function readout(tensors, ids) {
  const { dense, norm } = tensorOps(tensors);
  const keys = ["sex", "age", "hand", "education"];
  const gates = ids.map((id) =>
    keys.map((_, i) => {
      const k = (id * 4 + i) * 4;
      return softmax(tensors["branch.offset"].subarray(k, k + 4));
    }),
  );
  return ({ visual, late, early, styles, indices }) => {
    const hidden = dense(
      dense([...late, ...early, ...norm(visual), 1, 1, 1], "shared.0").map(
        gelu,
      ),
      "shared.2",
    );
    const views = styles.map(([im, polar, rhythm]) => {
      const joint = dense([...polar, ...rhythm], "branch.motion.0").map(
        (v) => v * sigmoid(v),
      );
      return [
        norm(dense(im, "branch.image")),
        norm(dense(polar, "branch.polar")),
        norm(dense(rhythm, "branch.rhythm")),
        norm(dense(joint, "branch.motion.2")),
      ];
    });
    const out = {};
    keys.forEach((key, t) => {
      const pooled = new Float32Array(64);
      views.forEach((row, i) =>
        row.forEach((v, k) => {
          const a = gates[indices[i]][t][k] / views.length;
          for (let j = 0; j < 64; j++) pooled[j] += a * v[j];
        }),
      );
      const style = norm(
        dense(norm(dense(pooled, "branch.traits." + t)), "expand"),
      );
      const g = sigmoid(tensors.gate[t]),
        m = sigmoid(tensors.mix[t]);
      const correction =
        sigmoid(tensors.correction[t]) * sigmoid(tensors.residual[t]);
      const z = late.map((l, j) => {
        const mixed = l + g * (early[j] - l);
        const base =
          t === 3
            ? visual[j] + 0.2 * (hidden[j] + 0.1 * mixed)
            : mixed + hidden[j];
        return base + m * (style[j] - base) + correction * visual[j];
      });
      out[key] = dense(z, "heads." + t);
    });
    return out;
  };
}

export function p19(meta, buffer, adjust = null, route = null) {
  const data = new Float32Array(buffer);
  if (
    meta.architecture !== "P19-E" ||
    meta.prompt !== "0123456789pN" ||
    data.length !== meta.size ||
    meta.folds.length !== 5
  )
    throw Error("Wrong P19-E model");
  const tensors = (layout) =>
    Object.fromEntries(
      Object.entries(layout).map(([k, [offset, n]]) => [
        k,
        data.subarray(offset, offset + n),
      ]),
    );
  const folds = meta.folds.map(({ fold, trunk, readers }) => {
    if (readers.length !== 3) throw Error("Incomplete reader ensemble");
    return {
      fold,
      project: trunkOps(tensors(trunk)),
      heads: readers.map((r) => readout(tensors(r.layers), route?.ids ?? meta.ids)),
    };
  });
  return (images, paths, fold = null) => {
    const extended = images.length === 15 && route;
    if ((!extended && ![10, 12].includes(images.length)) || paths.length !== images.length)
      throw Error("Unexpected reader prompt");
    const indices = images.map((_, i) => i);
    return folds
      .filter((f) => fold === null || f.fold === fold)
      .flatMap((f) => {
        const pool = f.project(images, paths);
        const digits = pool(indices.slice(0, 10));
        const short = images.length === 10 ? digits : pool(indices.slice(0, 12));
        const motion = extended && pool(indices.filter(i => i !== 10 && i !== 11));
        const full = extended && pool(indices);
        return f.heads.map((h, i) => {
          function scores(row, refine = adjust) {
            const out = h(row);
            if (refine)
              refine(
                f.fold,
                i,
                row.polar,
                row.indices.map(j => paths[j]),
                out,
              );
            for (const k of Object.keys(out)) out[k] = softmax(out[k]);
            return out;
          }
          const a = scores(digits);
          if (!extended) return { all: short === digits ? a : scores(short), digits: a };
          const { sex, hand } = scores(motion, route.adjust);
          const { age } = scores(short);
          const { education } = scores(full, null);
          return { all: { sex, hand, age, education }, digits: a };
        });
      });
  };
}
export function predictP19(run, images, paths, fold = null) {
  const rows = run(images, paths, fold);
  const mean = (route, k) =>
    rows[0][route][k].map(
      (_, i) => rows.reduce((sum, r) => sum + r[route][k][i], 0) / rows.length,
    );
  return {
    sex: mean("all", "sex"),
    age: mean("all", "age"),
    hand: mean("all", "hand"),
    education: mean("all", "education"),
    baseline: images.length > 10 ? mean("digits", "education") : null,
    handBaseline: images.length > 10 ? mean("digits", "hand") : null,
  };
}
