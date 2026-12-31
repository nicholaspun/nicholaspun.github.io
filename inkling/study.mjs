// Seven random digits in base 31 plus a check digit. No I, L, O, 0 or 1.
const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function withCheck(body) {
  const sum = [...body].reduce(
    (total, ch, i) => total + (i + 1) * alphabet.indexOf(ch),
    0,
  );
  return (
    body.slice(0, 4) + "-" + body.slice(4) + alphabet[sum % alphabet.length]
  );
}
function newCode() {
  const bytes = crypto.getRandomValues(new Uint32Array(7));
  return withCheck(
    Array.from(bytes, (x) => alphabet[x % alphabet.length]).join(""),
  );
}
function normalizedCode(text) {
  const raw = text.toUpperCase().replace(/[\s-]/g, "");
  if (raw.length !== 8 || [...raw].some((ch) => !alphabet.includes(ch)))
    return null;
  const code = withCheck(raw.slice(0, 7));
  return code.endsWith(raw[7]) ? code : null;
}

export function setupStudy({ traits, answers, strokeInfo }) {
  const $ = (id) => document.getElementById(id);
  const codeField = $("pairCode"),
    consent = $("consent"),
    panel = $("study");
  let result = null;
  const code = () => normalizedCode(codeField.value);
  codeField.value = newCode();
  function applyLink() {
    const fromLink = new URLSearchParams(location.hash.slice(1)).get("pair");
    if (fromLink === null) return;
    codeField.value = normalizedCode(fromLink) || "";
    $("paired").hidden = false;
    validate();
    if (location.protocol === "https:" || location.protocol === "http:")
      history.replaceState(null, "", location.pathname + location.search);
  }
  window.addEventListener("hashchange", applyLink);
  const canShare =
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function";
  $("shareStudy").hidden = !canShare;
  function allowExport() {
    const ready = Boolean(result && code() && consent.checked);
    $("downloadStudy").disabled = $("shareStudy").disabled = !ready;
  }
  function clearConsent() {
    consent.checked = false;
    $("fileStatus").textContent = "";
    allowExport();
  }
  function validate() {
    const ok = !!code();
    if (!$("paired").hidden)
      $("paired").textContent = ok
        ? "Pairing code · " + code()
        : "Invalid code. Check your first device.";
    codeField.setAttribute("aria-invalid", String(!ok));
    $("copyPair").disabled = !ok;
    $("pairLink").hidden = true;
    $("pairStatus").textContent = ok
      ? ""
      : "Check the eight characters against your first device.";
    clearConsent();
  }
  codeField.oninput = validate;
  codeField.onchange = () => {
    if (code()) codeField.value = code();
  };
  codeField.onfocus = () => codeField.select();
  $("copyPair").onclick = async () => {
    const id = code();
    if (!id) return;
    const base =
      location.protocol === "file:"
        ? "https://nicholaspun.github.io/inkling/"
        : location.origin + location.pathname;
    const link = base + "#pair=" + id;
    try {
      await navigator.clipboard.writeText(link);
      if (code() === id)
        $("pairStatus").textContent =
          "Link copied. Open it on your other device, then draw the same characters.";
    } catch {
      if (code() !== id) return;
      $("pairLink").value = link;
      $("pairLink").hidden = false;
      $("pairLink").select();
      $("pairStatus").textContent =
        "Copy this link manually or type the code on your other device.";
    }
  };
  consent.onchange = allowExport;
  $("answers").addEventListener("change", clearConsent);
  $("tool").onchange = clearConsent;
  function openPanel(current, other, target) {
    if (!current.open) return;
    other.open = false;
    $(target).append($("answers"));
    current.scrollIntoView({ block: "start" });
  }
  panel.ontoggle = () => {
    openPanel(panel, $("sharing"), "studyAnswers");
    if (!panel.open) clearConsent();
  };
  $("sharing").addEventListener("toggle", () =>
    openPanel($("sharing"), panel, "copyAnswers"),
  );
  function makeFile() {
    const { drawings, samples, scores, input, symbols, sampleId } = result;
    // A redrawn digit can occur later than subsequent digits in prompt order.
    let start = Infinity;
    for (const strokes of drawings)
      for (const path of strokes)
        for (const point of path) start = Math.min(start, point[2]);
    const data = {
      schema: "inkling-research-v1",
      participant_id: code(),
      sample_id: sampleId,
      consent: {
        training: true,
        evaluation: true,
        pairing: true,
        statement: consent.nextElementSibling.textContent,
      },
      prompt: symbols,
      sex_prompt: result.sexPrompt,
      ...(result.agePrompt ? { age_prompt: result.agePrompt } : {}),
      ...(result.scoredPrompt ? { scored_prompt: result.scoredPrompt } : {}),
      pointer: input,
      reported_tool: $("tool").value || null,
      labels: Object.fromEntries(
        traits.map(([key], i) => [key, answers[i].value || null]),
      ),
      models: {
        motion: result.motionModel,
        image: ["P19-E", "P28+D8+Path"].includes(result.motionModel)
          ? result.motionModel
          : "F5",
      },
      ...(result.handPrompt
        ? { hand_prompt: result.handPrompt, education_prompt: result.educationPrompt ?? symbols }
        : {}),
      ...(scores.handBaseline
        ? { digits_only_hand: Array.from(scores.handBaseline) }
        : {}),
      classes: Object.fromEntries(traits.map(([key, , names]) => [key, names])),
      predictions: Object.fromEntries(
        traits.map(([key]) => [key, Array.from(scores[key])]),
      ),
      digits_only_education: Array.from(scores.baseline || scores.education),
      point_format: ["x_normalized", "y_normalized", "elapsed_seconds"],
      raster: "28x28 row-major alpha uint8, base64",
      glyphs: drawings.map((strokes, i) => ({
        symbol: symbols[i],
        alpha: btoa(String.fromCharCode(...samples[i])),
        strokes: strokes.map((path) => ({
          ...strokeInfo.get(path),
          points: path.map(([x, y, t]) => [x, y, t - start]),
        })),
      })),
    };
    const name =
      ["inkling", data.participant_id, input.replace("/", "-"), sampleId].join(
        "-",
      ) + ".json";
    return new File([JSON.stringify(data)], name, { type: "application/json" });
  }
  function download(file) {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function send(useShare) {
    if (!result || !panel.open || !code() || !consent.checked) return;
    const status = $("fileStatus");
    try {
      const file = makeFile();
      if (useShare) {
        const data = { files: [file] };
        if (!navigator.canShare(data)) {
          status.textContent =
            "This browser can’t share JSON files directly. Download the file and attach it to a message.";
          return;
        }
        await navigator.share(data);
        status.textContent = "Use the same pairing code for your next device.";
      } else {
        download(file);
        status.textContent =
          "Attach the downloaded file to a private message. Use the same code on your other device.";
      }
    } catch (e) {
      status.textContent =
        e.name === "AbortError"
          ? "Sharing canceled."
          : useShare
            ? "Sharing failed. Try Download JSON instead."
            : "Couldn’t create the file. Please try again.";
    }
  }
  $("downloadStudy").onclick = () => send(false);
  $("shareStudy").onclick = () => send(true);
  validate();
  applyLink();
  return {
    prepare(data) {
      const sampleId =
        result?.sampleId ??
        Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join("");
      result = { ...data, sampleId };
      $("fileInfo").textContent =
        data.drawings.length +
        " characters · " +
        data.input +
        " · " +
        data.motionModel +
        (["P19-E", "P28+D8+Path"].includes(data.motionModel)
          ? " · JSON"
          : " + F5 · JSON");
      clearConsent();
    },
    reset(restart) {
      result = null;
      panel.open = false;
      if (restart) {
        codeField.value = newCode();
        $("paired").hidden = true;
        $("paired").textContent = "";
        $("pairLink").value = "";
        $("tool").value = "";
      }
      validate();
    },
  };
}
