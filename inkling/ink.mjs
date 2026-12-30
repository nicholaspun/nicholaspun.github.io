export async function asset(descriptor, binary, decoder) {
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

export function raster(collection = false) {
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
  return { paint, pixels };
}
