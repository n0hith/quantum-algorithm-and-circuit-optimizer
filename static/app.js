// Quantum Algorithm and Circuit Optimizer - frontend (plain JavaScript, no libraries)
"use strict";

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- helpers
const state = { nq: 3, gates: [] };          // the circuit shown in the builder
let nextId = 1;                              // unique id for each placed gate
let lastResult = null;                       // latest /api/optimize result
let parseSeq = 0;                            // ignore out-of-date parse replies

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 2800);
}

async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (!res.ok) {
    const d = data && data.detail;
    throw new Error(typeof d === "string" ? d : "The request was not valid. Please check your circuit.");
  }
  return data;
}

function setBusy(on) {
  $("spinner").classList.toggle("hidden", !on);
  document.querySelectorAll("button").forEach((b) => (b.disabled = on));
}

// A code box = line numbers + textarea
function makeCodeBox(host) {
  host.className = "codebox";
  host.innerHTML = '<pre class="gutter"></pre><textarea spellcheck="false" wrap="off"></textarea>';
  const gutter = host.querySelector(".gutter");
  const ta = host.querySelector("textarea");
  const refresh = () => {
    const n = ta.value.split("\n").length;
    gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  };
  ta.addEventListener("input", refresh);
  ta.addEventListener("scroll", () => (gutter.scrollTop = ta.scrollTop));
  return {
    ta,
    get: () => ta.value,
    set: (v) => { ta.value = v; refresh(); },
  };
}

const mainCode = makeCodeBox($("mainCode"));
const origCode = makeCodeBox($("origCode"));
const optCode = makeCodeBox($("optCode"));

// ---------------------------------------------------------------- angles
// Accepts numbers and "pi" expressions such as pi/2, -pi/4, 2*pi/3
function parseAngle(text) {
  const s = String(text).trim().toLowerCase().replace(/π/g, "pi");
  if (!s || !/^[0-9+\-*/().\s]*$/.test(s.replace(/pi/g, ""))) return null;   // only digits, operators, pi
  try {
    const v = Function('"use strict"; const pi = Math.PI; return (' + s + ");")();
    return Number.isFinite(v) ? v : null;
  } catch (e) { return null; }
}
const fmt = (x) => String(+Number(x).toFixed(10));

// ---------------------------------------------------------------- QASM from builder
function generateQasm() {
  const lines = ['OPENQASM 2.0;', 'include "qelib1.inc";', `qreg q[${state.nq}];`];
  const ordered = state.gates.slice().sort((a, b) => a.column - b.column || a.id - b.id);
  for (const g of ordered) {
    const params = g.params.length ? "(" + g.params.map(fmt).join(",") + ")" : "";
    lines.push(`${g.name}${params} ${g.qubits.map((q) => `q[${q}]`).join(",")};`);
  }
  return lines.join("\n") + "\n";
}

// builder changed -> redraw + rewrite the code box
function commit() {
  renderBuilder();
  mainCode.set(generateQasm());
  $("codeError").textContent = "";
  updateUnsupportedNote();
}

function updateUnsupportedNote() {
  const names = [...new Set(state.gates.filter((g) => !g.supported).map((g) => g.name))];
  $("codeNote").textContent = names.length
    ? `Shown in code only (not in the gate palette): ${names.join(", ")}`
    : "";
}

// ---------------------------------------------------------------- builder drawing
const LABEL_W = 44, CW = 62, RH = 56, PAD = 6;
const LABELS = { h: "H", x: "X", z: "Z", rx: "Rx", ry: "Ry", rz: "Rz" };

function numColumns() {
  const maxCol = state.gates.reduce((m, g) => Math.max(m, g.column), -1);
  return Math.max(9, maxCol + 3);
}
const cx = (col) => LABEL_W + col * CW + CW / 2;     // centre x of a column
const cy = (row) => PAD + row * RH + RH / 2;         // centre y of a wire

function el(cls, style, parent, text) {
  const d = document.createElement("div");
  d.className = cls;
  Object.assign(d.style, style);
  if (text !== undefined) d.textContent = text;
  parent.appendChild(d);
  return d;
}

function renderBuilder() {
  const b = $("builder");
  const cols = numColumns();
  b.innerHTML = "";
  b.style.width = LABEL_W + cols * CW + 10 + "px";
  b.style.height = state.nq * RH + PAD * 2 + "px";

  for (let r = 0; r < state.nq; r++) {
    el("qlabel", { top: cy(r) - 10 + "px" }, b, "q" + r);
    el("wire", { left: LABEL_W - 6 + "px", width: cols * CW + 6 + "px", top: cy(r) - 1 + "px" }, b);
    for (let c = 0; c < cols; c++) {
      const slot = el("slot", { left: LABEL_W + c * CW + 3 + "px", top: PAD + r * RH + 3 + "px",
        width: CW - 6 + "px", height: RH - 6 + "px" }, b);
      slot.addEventListener("dragover", (e) => { e.preventDefault(); slot.classList.add("over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("over"));
      slot.addEventListener("drop", (e) => {
        e.preventDefault();
        slot.classList.remove("over");
        const gate = e.dataTransfer.getData("text/plain");
        if (gate) handleDrop(gate, c, r, slot);
      });
    }
  }
  for (const g of state.gates) drawGate(b, g);
}

function drawGate(b, g) {
  const del = () => { state.gates = state.gates.filter((x) => x.id !== g.id); commit(); };
  const unsup = g.supported ? "" : " unsupported";
  const title = g.supported ? "Click to delete" : `${g.name}: shown in code only. Click to delete`;
  const x = cx(g.column);
  const lo = Math.min(...g.qubits), hi = Math.max(...g.qubits);
  if (g.qubits.length > 1) {
    el("vline" + unsup, { left: x - 1 + "px", top: cy(lo) + "px", height: cy(hi) - cy(lo) + "px" }, b);
  }
  const palette2 = g.supported && ["cx", "cz", "ccx"].includes(g.name);
  g.qubits.forEach((q, i) => {
    const isTarget = i === g.qubits.length - 1;
    let node;
    if (palette2 && !isTarget) {
      node = el("dot", { left: x - 6 + "px", top: cy(q) - 6 + "px" }, b);
    } else if (palette2 && (g.name === "cx" || g.name === "ccx")) {
      node = el("target", { left: x - 13 + "px", top: cy(q) - 13 + "px" }, b);
    } else if (palette2 && g.name === "cz") {
      node = el("dot", { left: x - 6 + "px", top: cy(q) - 6 + "px" }, b);
    } else {
      const label = g.supported ? LABELS[g.name] : g.name;
      node = el("gate" + unsup, { left: x - 20 + "px", top: cy(q) - 17 + "px", width: "40px", height: "34px" }, b, label);
      if (g.params.length) {
        const s = document.createElement("small");
        s.textContent = fmt(g.params[0]).slice(0, 6);
        node.appendChild(s);
      }
    }
    node.title = title;
    node.addEventListener("click", del);
  });
}

// ---------------------------------------------------------------- drag and drop
document.querySelectorAll(".tile").forEach((t) => {
  t.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", t.dataset.gate));
});

// is column `col` free on every qubit between lo and hi?
function spanFree(col, lo, hi) {
  return !state.gates.some((g) => g.column === col &&
    Math.min(...g.qubits) <= hi && Math.max(...g.qubits) >= lo);
}

function addGate(name, qubits, col, params) {
  state.gates.push({ id: nextId++, name, qubits, params: params || [], column: col, supported: true });
  commit();
}

function handleDrop(gate, col, target, slot) {
  if (!spanFree(col, target, target)) return toast("That slot is already used. Pick an empty one.");
  if (["h", "x", "z"].includes(gate)) return addGate(gate, [target], col);
  if (gate === "cx" || gate === "cz") {
    if (state.nq < 2) return toast("Add at least 2 qubits first.");
  }
  if (gate === "ccx" && state.nq < 3) return toast("Toffoli needs at least 3 qubits.");
  openPopup(gate, col, target, slot);
}

// ---------------------------------------------------------------- popup (angle / control qubits)
function closePopup() { $("popup").classList.add("hidden"); }

function openPopup(gate, col, target, slot) {
  const p = $("popup");
  const others = [...Array(state.nq).keys()].filter((q) => q !== target);
  const opts = (sel) => others.map((q) => `<option value="${q}"${q === sel ? " selected" : ""}>q${q}</option>`).join("");
  let html = "";
  if (["rx", "ry", "rz"].includes(gate)) {
    html = `<label>Angle in radians (e.g. 0.5 or pi/2)</label><input type="text" id="pAngle" value="0.5">`;
  } else if (gate === "ccx") {
    html = `<label>Target is q${target}. First control</label><select id="pC1">${opts(others[0])}</select>
            <label>Second control</label><select id="pC2">${opts(others[1])}</select>`;
  } else {
    html = `<label>${gate === "cx" ? "CNOT" : "CZ"} target is q${target}. Control qubit</label><select id="pC1">${opts(others[0])}</select>`;
  }
  p.innerHTML = html + `<p class="error" id="pErr"></p>
    <div class="row"><button class="primary" id="pOk">Add</button><button class="secondary" id="pCancel">Cancel</button></div>`;
  const r = slot.getBoundingClientRect();
  p.style.left = Math.min(r.left, window.innerWidth - 270) + "px";
  p.style.top = Math.min(r.bottom + 6, window.innerHeight - 220) + "px";
  p.classList.remove("hidden");

  const fail = (m) => ($("pErr").textContent = m);
  const ok = () => {
    if (["rx", "ry", "rz"].includes(gate)) {
      const a = parseAngle($("pAngle").value);
      if (a === null) return fail("Please enter a number such as 0.5 or pi/2.");
      closePopup();
      return addGate(gate, [target], col, [a]);
    }
    const controls = [+$("pC1").value];
    if (gate === "ccx") controls.push(+$("pC2").value);
    if (new Set(controls).size !== controls.length) return fail("Pick two different control qubits.");
    const all = [...controls, target];
    if (!spanFree(col, Math.min(...all), Math.max(...all))) return fail("Part of that column is already used. Try another column.");
    closePopup();
    addGate(gate, all, col);   // controls first, target last
  };
  $("pOk").onclick = ok;
  $("pCancel").onclick = closePopup;
  const first = p.querySelector("input, select");
  first.focus();
  p.onkeydown = (e) => { if (e.key === "Enter") ok(); if (e.key === "Escape") closePopup(); };
}
document.addEventListener("mousedown", (e) => {
  if (!$("popup").contains(e.target)) closePopup();
});

// ---------------------------------------------------------------- code -> builder sync
let parseTimer = null;
mainCode.ta.addEventListener("input", () => {
  clearTimeout(parseTimer);
  parseTimer = setTimeout(parseFromCode, 600);
});

async function parseFromCode() {
  const seq = ++parseSeq;
  try {
    const data = await api("/api/parse", { qasm: mainCode.get() });
    if (seq !== parseSeq) return;
    loadParsed(data);
    renderBuilder();
    $("codeError").textContent = "";
    updateUnsupportedNote();
  } catch (err) {
    if (seq !== parseSeq) return;
    $("codeError").textContent = err.message + " (the drawing still shows your last valid circuit)";
  }
}

function loadParsed(data) {
  state.nq = data.num_qubits;
  $("qubitCount").value = String(state.nq);
  state.gates = data.gates.map((g) => ({
    id: nextId++, name: g.name, qubits: g.qubits, params: g.params, column: g.column, supported: g.supported,
  }));
}

// ---------------------------------------------------------------- toolbar
$("qubitCount").addEventListener("change", () => {
  state.nq = +$("qubitCount").value;
  const before = state.gates.length;
  state.gates = state.gates.filter((g) => g.qubits.every((q) => q < state.nq));
  if (state.gates.length < before) toast("Gates on removed qubits were deleted.");
  commit();
});

$("clearBtn").addEventListener("click", () => { state.gates = []; commit(); });

$("exampleSelect").addEventListener("change", async () => {
  const sel = $("exampleSelect");
  if (!sel.value) return;
  const ex = examples[+sel.value];
  mainCode.set(ex.qasm);
  await parseFromCode();
  sel.value = "";
});

let examples = [];
api("/api/examples").then((list) => {
  examples = list;
  list.forEach((e, i) => {
    const o = document.createElement("option");
    o.value = i; o.textContent = e.name;
    $("exampleSelect").appendChild(o);
  });
}).catch((e) => toast("Could not load examples: " + e.message));

// ---------------------------------------------------------------- results
async function runOptimize(qasm, errBox) {
  errBox.textContent = "";
  setBusy(true);
  try {
    const data = await api("/api/optimize", { qasm });
    lastResult = data;
    origCode.set(data.original_qasm);
    optCode.set(data.optimized_qasm);
    showResults(data, data.steps[data.steps.length - 1].svg);
    $("results").classList.remove("hidden");
    $("results").scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    errBox.textContent = err.message;
  } finally {
    setBusy(false);
  }
}

$("optimizeBtn").addEventListener("click", () => runOptimize(mainCode.get(), $("optError")));
$("reoptBtn").addEventListener("click", () => runOptimize(origCode.get(), $("origErr")));

$("recheckBtn").addEventListener("click", async () => {
  $("optErr").textContent = "";
  setBusy(true);
  try {
    const data = await api("/api/verify", {
      original_qasm: lastResult.original_qasm, optimized_qasm: optCode.get(),
    });
    showResults(data, data.svg);
  } catch (err) {
    $("optErr").textContent = err.message;
  } finally {
    setBusy(false);
  }
});

$("downloadBtn").addEventListener("click", () => {
  const blob = new Blob([optCode.get()], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "optimized_circuit.qasm";
  a.click();
  URL.revokeObjectURL(a.href);
});

// draw everything in the results section from an API reply
function showResults(data, finalSvg) {
  if (data.steps) {
    $("svgOrig").innerHTML = data.steps[0].svg;
    $("svgMid").innerHTML = data.steps[1].svg;
  }
  $("svgFinal").innerHTML = finalSvg;
  renderStats(data.stats_before, data.stats_after);
  renderChecks(data);
  renderNoise(data.noise);
}

function renderStats(b, a) {
  const row = (name, key) => `<tr><td>${name}</td><td class="num">${b[key]}</td><td class="num">${a[key]}</td></tr>`;
  $("statsTable").innerHTML =
    "<tr><th></th><th>Original (broken into basic gates)</th><th>Optimized</th></tr>" +
    row("Total gates", "total gates") + row("Two-qubit gates", "two-qubit gates") + row("Depth", "depth");
}

function renderChecks(data) {
  const ALLOWED = ["rx", "ry", "rz", "rzz"];
  const extra = Object.keys(data.stats_after.ops).filter((g) => !ALLOWED.includes(g));
  const n = data.noise;
  const cards = [
    { name: "Reliability", ok: data.checks.reliability,
      good: "Same results — verified mathematically. The optimized circuit does exactly what the original does.",
      bad: "Different results. The optimized circuit no longer does the same thing as the original, so your edit changed what the circuit computes." },
    { name: "Feasibility", ok: data.checks.feasibility,
      good: "The optimized circuit uses only rx, ry, rz and rzz gates.",
      bad: "The circuit still contains other gates (" + extra.join(", ") + "), so it is not in the required rotation-gate form." },
    { name: "Viability", ok: n.optimized >= n.original,
      good: `On a simulated noisy quantum computer the optimized circuit gives correct results ${n.optimized.toFixed(1)}% of the time, versus ${n.original.toFixed(1)}% for the original.`,
      bad: `On a simulated noisy quantum computer the optimized circuit gives correct results ${n.optimized.toFixed(1)}% of the time, which is lower than the original's ${n.original.toFixed(1)}%.` },
  ];
  $("checks").innerHTML = cards.map((c) =>
    `<div class="check ${c.ok ? "ok" : "fail"}"><div class="title">${c.ok ? "✓" : "✗"} ${c.name}</div><p>${c.ok ? c.good : c.bad}</p></div>`
  ).join("");
}

function renderNoise(n) {
  const W = 420, H = 230, base = 190, top = 30, bw = 90;
  const bar = (x, v, color, label) => {
    const h = (v / 100) * (base - top);
    return `<rect x="${x}" y="${base - h}" width="${bw}" height="${h}" rx="6" fill="${color}"/>
      <text x="${x + bw / 2}" y="${base - h - 8}" text-anchor="middle" font-weight="700" font-size="15">${v.toFixed(1)}%</text>
      <text x="${x + bw / 2}" y="${base + 22}" text-anchor="middle" font-size="14" fill="#6b7280">${label}</text>`;
  };
  $("noiseChart").innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"
    aria-label="Original ${n.original.toFixed(1)} percent, optimized ${n.optimized.toFixed(1)} percent">
    <line x1="30" y1="${base}" x2="${W - 20}" y2="${base}" stroke="#c9cdda"/>
    ${bar(80, n.original, "#9aa1b5", "Original")}${bar(240, n.optimized, "#4f46e5", "Optimized")}</svg>`;
}

// ---------------------------------------------------------------- start
commit();
