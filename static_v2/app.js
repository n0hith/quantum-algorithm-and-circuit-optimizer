// Quantum Algorithm & Circuit Optimizer - frontend (plain JavaScript, no libraries, works offline)
"use strict";

const $ = (id) => document.getElementById(id);

// ================================================================ helpers
const state = { nq: 3, gates: [] };   // the circuit in the builder
let nextId = 1;
let parseSeq = 0;                     // ignore out-of-date parse replies
let MAX_QUBITS = 10;                  // overwritten by /api/config
let examples = [];
let R = null;                         // latest results (see showResults)

function toast(msg, isError) {
  const t = document.createElement("div");
  t.className = "toast" + (isError ? " error" : "");
  t.textContent = msg;
  $("toasts").appendChild(t);
  setTimeout(() => t.remove(), 4200);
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

// show/hide an inline message bar
function setBar(id, msg) {
  const b = $(id);
  b.textContent = msg || "";
  b.classList.toggle("hidden", !msg);
}

// disable every button while a request runs; show a spinner on the one clicked
let busyCount = 0;
async function withBusy(btn, busyLabel, fn) {
  if (busyCount) return;
  busyCount++;
  const saved = btn.innerHTML;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  btn.innerHTML = `<span class="spin"></span>${busyLabel}`;
  try { return await fn(); }
  finally {
    btn.innerHTML = saved;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    busyCount--;
  }
}

// code box = line numbers + textarea
function makeCodeBox(host) {
  host.innerHTML = '<div class="codebox"><pre class="gutter"></pre><textarea spellcheck="false" wrap="off"></textarea></div>';
  const gutter = host.querySelector(".gutter"), ta = host.querySelector("textarea");
  const refresh = () => {
    const n = ta.value.split("\n").length;
    gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  };
  ta.addEventListener("input", refresh);
  ta.addEventListener("scroll", () => (gutter.scrollTop = ta.scrollTop));
  return { ta, get: () => ta.value, set: (v) => { ta.value = v; refresh(); } };
}
const mainCode = makeCodeBox($("mainCode"));
const origCode = makeCodeBox($("origCode"));
const optCode = makeCodeBox($("optCode"));

// ================================================================ angles
// Accepts numbers and "pi" expressions such as pi/2, -pi/4, 2*pi/3
function parseAngle(text) {
  const s = String(text).trim().toLowerCase().replace(/π/g, "pi");
  if (!s || !/^[0-9+\-*/().\s]*$/.test(s.replace(/pi/g, ""))) return null;
  try {
    const v = Function('"use strict"; const pi = Math.PI; return (' + s + ");")();
    return Number.isFinite(v) ? v : null;
  } catch (e) { return null; }
}
const fmt = (x) => String(+Number(x).toFixed(10));   // for QASM text

// short label for drawings: multiples of pi nicely, otherwise 2 decimals
function fmtAngle(v) {
  if (Math.abs(v) < 1e-9) return "0";
  const r = v / Math.PI;
  for (const d of [1, 2, 3, 4, 6, 8]) {
    const n = Math.round(r * d);
    if (n !== 0 && Math.abs(r * d - n) < 1e-6) {
      const num = Math.abs(n) === 1 ? "" : String(Math.abs(n));
      return (n < 0 ? "−" : "") + num + "π" + (d === 1 ? "" : "/" + d);
    }
  }
  return (v < 0 ? "−" : "") + Math.abs(v).toFixed(2);
}

// ================================================================ circuit drawing (shared by builder and results)
const LABEL_W = 36, CW = 58, RH = 52, PAD = 12, BW = 38, BH = 34;
const cxOf = (col) => LABEL_W + col * CW + CW / 2;
const cyOf = (row) => PAD + row * RH + RH / 2;
const PALETTE_NAMES = { h: "H", x: "X", z: "Z", rx: "Rx", ry: "Ry", rz: "Rz" };

function div(cls, style, parent, text) {
  const d = document.createElement("div");
  d.className = cls;
  Object.assign(d.style, style);
  if (text !== undefined) d.textContent = text;
  parent.appendChild(d);
  return d;
}

// opt: { editable, minWidth, onDrop(gateName, col, row, slotEl), onDelete(g) }
function drawCircuit(host, nq, gates, opt) {
  host.innerHTML = "";
  host.classList.toggle("editable", !!opt.editable);
  const maxCol = gates.reduce((m, g) => Math.max(m, g.column), -1);
  const fill = opt.minWidth ? Math.floor((opt.minWidth - LABEL_W - 28) / CW) : 0;   // make wires reach the panel edge
  const cols = Math.max(maxCol + (opt.editable ? 3 : 2), fill, 3);
  host.style.width = LABEL_W + cols * CW + 12 + "px";
  host.style.height = PAD * 2 + nq * RH + "px";

  for (let c = 0; c <= cols; c++) div("guide", { left: LABEL_W + c * CW + "px", top: "4px", height: PAD * 2 + nq * RH - 8 + "px" }, host);
  for (let r = 0; r < nq; r++) {
    div("qlabel", { top: cyOf(r) - 9 + "px" }, host, "q" + r);
    div("wire", { left: LABEL_W - 4 + "px", width: cols * CW + 4 + "px", top: cyOf(r) - 1 + "px" }, host);
    if (!opt.editable) continue;
    for (let c = 0; c < cols; c++) {
      const slot = div("slot", { left: LABEL_W + c * CW + 3 + "px", top: PAD + r * RH + 3 + "px", width: CW - 6 + "px", height: RH - 6 + "px" }, host);
      slot.addEventListener("dragover", (e) => { e.preventDefault(); slot.classList.add("over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("over"));
      slot.addEventListener("drop", (e) => {
        e.preventDefault();
        slot.classList.remove("over");
        const gate = e.dataTransfer.getData("text/plain");
        if (gate) opt.onDrop(gate, c, r, slot);
      });
    }
  }
  for (const g of gates) drawGate(host, g, opt);
}

function drawGate(host, g, opt) {
  const x = cxOf(g.column);
  const lo = Math.min(...g.qubits), hi = Math.max(...g.qubits);
  const inPalette = g.supported;
  const dashed = opt.editable && !inPalette;              // "shown in code only"
  const tip = opt.editable ? (inPalette ? "Click to delete" : `${g.name}: shown in code only. Click to delete`) : g.name;
  const attach = (node) => {
    node.title = tip;
    if (opt.editable) {
      node.addEventListener("click", () => opt.onDelete(g));
      node.addEventListener("dragover", (e) => e.preventDefault());   // dropping on a used spot explains why it fails
      node.addEventListener("drop", (e) => { e.preventDefault(); toast("That slot is already used. Pick an empty one."); });
    }
    return node;
  };
  const angle = g.params.length ? fmtAngle(g.params[0]) : "";

  // controlled gates: dots + vertical line (standard notation)
  if (["cx", "cz", "ccx"].includes(g.name)) {
    div("vline", { left: x - 1 + "px", top: cyOf(lo) + "px", height: cyOf(hi) - cyOf(lo) + "px" }, host);
    g.qubits.forEach((q, i) => {
      const isTarget = i === g.qubits.length - 1;
      if (isTarget && g.name !== "cz") attach(div("node target", { left: x - 13 + "px", top: cyOf(q) - 13 + "px", width: "26px", height: "26px" }, host));
      else attach(div("node dot", { left: x - 6 + "px", top: cyOf(q) - 6 + "px", width: "12px", height: "12px" }, host));
    });
    return;
  }
  // rzz (and any other 2-qubit rotation): one box spanning both wires
  if (g.name === "rzz" || (g.qubits.length === 2 && g.params.length)) {
    const label = g.name === "rzz" ? "ZZ" : g.name.toUpperCase();
    const box = div("node box " + (dashed ? "unsup" : "multi"), { left: x - BW / 2 + "px", top: cyOf(lo) - BH / 2 + "px", width: BW + "px", height: cyOf(hi) - cyOf(lo) + BH + "px" }, host, label);
    if (angle) { const s = document.createElement("small"); s.textContent = angle; box.appendChild(s); }
    attach(box);
    return;
  }
  // everything else: one box per qubit (joined by a line when it has several qubits)
  if (g.qubits.length > 1) div("vline" + (dashed ? " unsup" : ""), { left: x - 1 + "px", top: cyOf(lo) + "px", height: cyOf(hi) - cyOf(lo) + "px" }, host);
  const kind = dashed ? "unsup" : PALETTE_NAMES[g.name] === undefined ? "basic" : ["rx", "ry", "rz"].includes(g.name) ? "rot" : "basic";
  g.qubits.forEach((q) => {
    const box = div("node box " + kind, { left: x - BW / 2 + "px", top: cyOf(q) - BH / 2 + "px", width: BW + "px", height: BH + "px" }, host,
      PALETTE_NAMES[g.name] || g.name);
    if (angle) { const s = document.createElement("small"); s.textContent = angle; box.appendChild(s); }
    attach(box);
  });
}

// ================================================================ builder
function renderBuilder() {
  drawCircuit($("builder"), state.nq, state.gates, {
    editable: true, minWidth: $("canvasScroll").clientWidth,
    onDrop: handleDrop,
    onDelete: (g) => { state.gates = state.gates.filter((x) => x.id !== g.id); commit(); },
  });
  $("emptyState").classList.toggle("hidden", state.gates.length > 0);
  $("canvasInfo").textContent = `${state.nq} qubit${state.nq > 1 ? "s" : ""} · ${state.gates.length} gate${state.gates.length === 1 ? "" : "s"}`;
}
window.addEventListener("resize", () => { clearTimeout(renderBuilder.t); renderBuilder.t = setTimeout(renderBuilder, 150); });

function generateQasm() {
  const lines = ["OPENQASM 2.0;", 'include "qelib1.inc";', `qreg q[${state.nq}];`];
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
  setBar("codeError", "");
  updateUnsupportedNote();
}

function updateUnsupportedNote() {
  const names = [...new Set(state.gates.filter((g) => !g.supported).map((g) => g.name))];
  setBar("codeNote", names.length ? `Shown in code only (not in the palette): ${names.join(", ")}` : "");
}

// ---------------- drag and drop
document.querySelectorAll(".tile").forEach((t) =>
  t.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", t.dataset.gate)));

function spanFree(col, lo, hi) {   // is column `col` free on every wire from lo to hi?
  return !state.gates.some((g) => g.column === col && Math.min(...g.qubits) <= hi && Math.max(...g.qubits) >= lo);
}
function addGate(name, qubits, col, params) {
  state.gates.push({ id: nextId++, name, qubits, params: params || [], column: col, supported: true });
  commit();
}
function handleDrop(gate, col, target, slot) {
  if (!spanFree(col, target, target)) return toast("That slot is already used. Pick an empty one.");
  if (["h", "x", "z"].includes(gate)) return addGate(gate, [target], col);
  if ((gate === "cx" || gate === "cz") && state.nq < 2) return toast("Add at least 2 qubits first.");
  if (gate === "ccx" && state.nq < 3) return toast("Toffoli needs at least 3 qubits.");
  openPopover(gate, col, target, slot);
}

// ---------------- popover (angle / control qubits)
function closePopover() { $("popover").classList.add("hidden"); }
function openPopover(gate, col, target, slot) {
  const p = $("popover");
  const others = [...Array(state.nq).keys()].filter((q) => q !== target);
  const opts = (sel) => others.map((q) => `<option value="${q}"${q === sel ? " selected" : ""}>q${q}</option>`).join("");
  const names = { rx: "Rx", ry: "Ry", rz: "Rz", cx: "CNOT", cz: "CZ", ccx: "Toffoli" };
  let body;
  if (["rx", "ry", "rz"].includes(gate)) {
    body = `<label>Angle in radians (e.g. 0.5 or pi/2)</label><input type="text" id="pAngle" value="0.5">`;
  } else if (gate === "ccx") {
    body = `<label>First control qubit</label><select id="pC1">${opts(others[0])}</select>
            <label>Second control qubit</label><select id="pC2">${opts(others[1])}</select>`;
  } else {
    body = `<label>Control qubit</label><select id="pC1">${opts(others[0])}</select>`;
  }
  const sub = ["rx", "ry", "rz"].includes(gate) ? `on q${target}` : `target is q${target}`;
  p.innerHTML = `<div class="title">${names[gate]} <span class="muted small">${sub}</span></div>${body}
    <p class="err" id="pErr"></p><div class="row"><button class="btn primary" id="pOk">Add</button><button class="btn ghost" id="pCancel">Cancel</button></div>`;
  const r = slot.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 280)) + "px";
  p.style.top = Math.max(8, Math.min(r.bottom + 8, window.innerHeight - 260)) + "px";
  p.classList.remove("hidden");

  const fail = (m) => ($("pErr").textContent = m);
  const ok = () => {
    if (["rx", "ry", "rz"].includes(gate)) {
      const a = parseAngle($("pAngle").value);
      if (a === null) return fail("Please enter a number such as 0.5 or pi/2.");
      closePopover();
      return addGate(gate, [target], col, [a]);
    }
    const controls = [+$("pC1").value];
    if (gate === "ccx") controls.push(+$("pC2").value);
    if (new Set(controls).size !== controls.length) return fail("Pick two different control qubits.");
    const all = [...controls, target];
    if (!spanFree(col, Math.min(...all), Math.max(...all))) return fail("Part of that column is used. Try another column.");
    closePopover();
    addGate(gate, all, col);          // controls first, target last
  };
  $("pOk").onclick = ok;
  $("pCancel").onclick = closePopover;
  p.querySelector("input, select").focus();
  p.onkeydown = (e) => { if (e.key === "Enter") ok(); if (e.key === "Escape") closePopover(); };
}
document.addEventListener("mousedown", (e) => { if (!$("popover").contains(e.target)) closePopover(); });

// ---------------- code -> builder sync (after ~600 ms of no typing)
let parseTimer = null;
mainCode.ta.addEventListener("input", () => { clearTimeout(parseTimer); parseTimer = setTimeout(parseFromCode, 600); });

async function parseFromCode() {
  const seq = ++parseSeq;
  try {
    const data = await api("/api/parse", { qasm: mainCode.get() });
    if (seq !== parseSeq) return;
    state.nq = data.num_qubits;
    $("qubitCount").value = String(state.nq);
    state.gates = data.gates.map((g) => ({ id: nextId++, name: g.name, qubits: g.qubits, params: g.params, column: g.column, supported: g.supported }));
    renderBuilder();
    setBar("codeError", "");
    updateUnsupportedNote();
  } catch (err) {
    if (seq !== parseSeq) return;
    setBar("codeError", err.message + " (the drawing still shows your last valid circuit)");
  }
}

// ---------------- top bar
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
  mainCode.set(examples[+sel.value].qasm);
  sel.value = "";
  await parseFromCode();
});
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); $("optimizeBtn").click(); }
});

// ================================================================ results
const STEPS = [
  { key: "orig", label: "Input circuit", title: "Input circuit", desc: "Your circuit exactly as entered." },
  { key: "step1", label: "Remove noisy gates", title: "After removing noisy gates", desc: "Toffoli is broken into simpler gates, gates that undo each other (CNOT-CNOT, H-H) are cancelled, and neighbouring rotations are merged." },
  { key: "step2", label: "Replace with rotation gates", title: "After replacing with rotation gates", desc: "Everything is rewritten using only Rx, Ry, Rz and Rzz (a two-qubit rotation, which single-qubit rotations alone cannot replace)." },
  { key: "final", label: "Optimized circuit", title: "Optimized circuit", desc: "The final circuit: standard OpenQASM that you can download and edit." },
];
let selectedStep = "final";

const parsedCache = {};
async function parsedFor(key, qasm) {
  parsedCache[key] = await api("/api/parse", { qasm });
}

async function runOptimize(btn, qasm, errBar) {
  setBar(errBar, "");
  return withBusy(btn, "Optimizing…", async () => {
    const res = $("results");
    const first = res.classList.contains("hidden");
    res.classList.remove("hidden");
    $("skeleton").classList.toggle("hidden", !first);
    $("resultBody").classList.toggle("hidden", first);
    $("resultBody").classList.toggle("stale", !first);
    if (first) res.scrollIntoView({ behavior: "smooth", block: "start" });
    try {
      const data = await api("/api/optimize", { qasm });
      const q = data.steps.map((s) => s.qasm);
      R = { origQasm: data.original_qasm, step1Qasm: q[1], step2Qasm: q[2], ...data };
      origCode.set(data.original_qasm);
      optCode.set(data.optimized_qasm);
      await Promise.all([parsedFor("orig", data.original_qasm), parsedFor("step1", q[1]),
                         parsedFor("step2", q[2]), parsedFor("final", data.optimized_qasm)]);
      selectedStep = "final";
      $("skeleton").classList.add("hidden");
      $("resultBody").classList.remove("hidden", "stale");
      renderAll();
      res.classList.remove("enter"); void res.offsetWidth; res.classList.add("enter");
      res.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      $("skeleton").classList.add("hidden");
      if (R) { $("resultBody").classList.remove("hidden", "stale"); } else { res.classList.add("hidden"); }
      setBar(errBar, err.message);
      toast(err.message, true);
    }
  });
}

$("optimizeBtn").addEventListener("click", () => runOptimize($("optimizeBtn"), mainCode.get(), "codeError"));
$("reoptBtn").addEventListener("click", () => runOptimize($("reoptBtn"), origCode.get(), "origErr"));

$("recheckBtn").addEventListener("click", () => {
  setBar("optErr", "");
  return withBusy($("recheckBtn"), "Checking…", async () => {
    $("resultBody").classList.add("stale");
    try {
      const data = await api("/api/verify", { original_qasm: R.original_qasm, optimized_qasm: optCode.get() });
      await parsedFor("final", optCode.get());
      Object.assign(R, { stats_before: data.stats_before, stats_after: data.stats_after, checks: data.checks, noise: data.noise, optimized_qasm: optCode.get() });
      renderAll();
    } catch (err) {
      setBar("optErr", err.message);
      toast(err.message, true);
    } finally {
      $("resultBody").classList.remove("stale");
    }
  });
});

$("downloadBtn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([optCode.get()], { type: "text/plain" }));
  a.download = "optimized_circuit.qasm";
  a.click();
  URL.revokeObjectURL(a.href);
});

function renderAll() {
  renderKpis();
  renderStepper();
  renderViews();
  renderChecks();
  renderNoise();
}

// ---------------- KPI cards
function kpi(cls, label, before, after, pill, tip) {
  const info = tip ? `<span class="info" data-tip="${tip}">i</span>` : "";
  return `<div class="kpi ${cls}"><div class="label">${label} ${info}</div>
    <div class="value"><span>${before}</span><span class="arrow">→</span><span class="after">${after}</span></div>${pill || ""}</div>`;
}
function renderKpis() {
  const b = R.stats_before, a = R.stats_after, n = R.noise;
  // noisy two-qubit gates
  let pill;
  if (b["two-qubit gates"] === 0) pill = `<span class="pill neutral">none before</span>`;
  else {
    const pct = Math.round(((a["two-qubit gates"] - b["two-qubit gates"]) / b["two-qubit gates"]) * 100);
    pill = pct < 0 ? `<span class="pill good">−${-pct}%</span>` : pct === 0 ? `<span class="pill neutral">no change</span>` : `<span class="pill warn">+${pct}%</span>`;
  }
  const hero1 = kpi("hero", "Noisy two-qubit gates", b["two-qubit gates"], a["two-qubit gates"], pill);
  // correct results under noise
  const d = n.optimized - n.original;
  const pill2 = Math.abs(d) < 0.05 ? `<span class="pill neutral">same</span>`
    : d > 0 ? `<span class="pill good">+${d.toFixed(1)} pts</span>` : `<span class="pill bad">−${(-d).toFixed(1)} pts</span>`;
  const hero2 = kpi("hero", "Correct results under noise", n.original.toFixed(1) + "%", n.optimized.toFixed(1) + "%", pill2);
  const tip = "Extra single-qubit rotations are cheap; two-qubit gates are what cause noise.";
  $("kpis").innerHTML = hero1 + hero2 +
    kpi("small", "Total gates", b["total gates"], a["total gates"], "", tip) +
    kpi("small", "Depth", b["depth"], a["depth"], "", tip);
}

// ---------------- stepper + circuit views
function renderStepper() {
  $("stepper").innerHTML = STEPS.map((s, i) =>
    (i ? '<span class="step-arrow">→</span>' : "") +
    `<button class="step${s.key === selectedStep ? " active" : ""}" data-key="${s.key}"><span class="num">${i + 1}</span>${s.label}</button>`
  ).join("");
  $("stepper").querySelectorAll(".step").forEach((b) =>
    b.addEventListener("click", () => { selectedStep = b.dataset.key; renderStepper(); renderViews(); }));
  $("stepDesc").textContent = STEPS.find((s) => s.key === selectedStep).desc;
}

function renderViews() {
  const step = STEPS.find((s) => s.key === selectedStep);
  const left = parsedCache.orig, right = parsedCache[selectedStep];
  $("viewRightTitle").textContent = step.title;
  const draw = (minWidth) => {
    drawCircuit($("viewLeft"), left.num_qubits, left.gates, { editable: false, minWidth });
    drawCircuit($("viewRight"), right.num_qubits, right.gates, { editable: false, minWidth });
  };
  draw(0);
  // stack the two drawings when either is too wide for half the page
  const half = ($("views").clientWidth - 16) / 2 - 24;
  const wide = Math.max($("viewLeft").offsetWidth, $("viewRight").offsetWidth) > half;
  $("views").classList.toggle("stacked", wide);
  draw($("viewLeft").parentElement.clientWidth);
}

// ---------------- verification cards
const ICONS = {
  reliability: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  feasibility: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg>',
  viability: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h3l2-6 4 12 3-9 2 3h4"/></svg>',
};
function renderChecks() {
  const ALLOWED = ["rx", "ry", "rz", "rzz"];
  const extra = Object.keys(R.stats_after.ops).filter((g) => !ALLOWED.includes(g));
  const n = R.noise;
  const cards = [
    { key: "reliability", name: "Reliability", ok: R.checks.reliability,
      good: "Same results — verified mathematically. The optimized circuit does exactly what the original does.",
      bad: "Different results. The optimized circuit no longer does the same thing as the original, so the edit changed what the circuit computes." },
    { key: "feasibility", name: "Feasibility", ok: R.checks.feasibility,
      good: "The optimized circuit uses only rx, ry, rz and rzz gates.",
      bad: `The circuit still contains other gates (${extra.join(", ")}), so it is not in the required rotation-gate form.` },
    { key: "viability", name: "Viability", ok: n.optimized >= n.original,
      good: `Under simulated noise the optimized circuit gives correct results ${n.optimized.toFixed(1)}% of the time, versus ${n.original.toFixed(1)}% for the original.`,
      bad: `Under simulated noise the optimized circuit gives correct results ${n.optimized.toFixed(1)}% of the time, which is lower than the original's ${n.original.toFixed(1)}%.` },
  ];
  $("checks").innerHTML = cards.map((c) => `<div class="check ${c.ok ? "ok" : "fail"}">
    <div class="icon">${ICONS[c.key]}</div>
    <div><div class="name">${c.name} <span class="badge">${c.ok ? "✓ Pass" : "✗ Fail"}</span></div><p>${c.ok ? c.good : c.bad}</p></div></div>`).join("");
}

// ---------------- noise chart (animated horizontal bars)
function renderNoise() {
  const n = R.noise;
  const row = (cls, name, v) => `<div class="barrow"><div class="name">${name}</div>
    <div class="track"><div class="fill ${cls}" data-w="${v}">${v.toFixed(1)}%</div></div></div>`;
  $("noiseChart").innerHTML = `<div class="bars">${row("orig", "Original", n.original)}${row("opt", "Optimized", n.optimized)}</div>`;
  requestAnimationFrame(() => requestAnimationFrame(() =>
    $("noiseChart").querySelectorAll(".fill").forEach((f) => (f.style.width = f.dataset.w + "%"))));
}

// ================================================================ start-up
async function init() {
  try { MAX_QUBITS = (await api("/api/config")).max_qubits; } catch (e) { /* keep default */ }
  $("maxQ").textContent = MAX_QUBITS;
  for (let i = 1; i <= MAX_QUBITS; i++) $("qubitCount").add(new Option(i, i, false, i === 3));
  try {
    examples = await api("/api/examples");
    const groups = {};
    examples.forEach((e, i) => {
      if (!groups[e.group]) {
        groups[e.group] = document.createElement("optgroup");
        groups[e.group].label = e.group;
        $("exampleSelect").appendChild(groups[e.group]);
      }
      groups[e.group].appendChild(new Option(e.name, i));
    });
  } catch (e) { toast("Could not load examples: " + e.message, true); }
  commit();
}
init();
