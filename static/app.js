// Quantum Algorithm & Circuit Optimizer - frontend (plain JavaScript + SVG, no libraries, works offline)
"use strict";

const $ = (id) => document.getElementById(id);

// ================================================================ state + helpers
const state = { nq: 3, gates: [] };   // the circuit in the builder
let nextId = 1;
let parseSeq = 0;                     // ignore out-of-date parse replies
let MAX_QUBITS = 10;                  // overwritten by /api/config
let examples = [];
let R = null;                         // latest optimization results
let sim = null, simError = "";        // ideal results of the circuit in the builder

const COLORS = { ideal: "var(--bar-ideal)", original: "var(--bar-orig)", optimized: "var(--bar-opt)" };   // CSS variables, so the theme switch recolours charts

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
  const alreadyOff = new Set([...document.querySelectorAll("button")].filter((b) => b.disabled));
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  btn.innerHTML = `<span class="spin"></span>${busyLabel}`;
  try { return await fn(); }
  finally {
    btn.innerHTML = saved;
    document.querySelectorAll("button").forEach((b) => (b.disabled = alreadyOff.has(b)));
    busyCount--;
    refreshButtons();
  }
}

// simple OpenQASM syntax colours: keywords violet, gate names cyan, numbers amber
const KEYWORDS = new Set(["OPENQASM", "include", "qreg", "creg", "measure", "barrier", "gate", "opaque", "if", "reset"]);
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function highlight(src) {
  return src.split("\n").map((line) => {
    const ci = line.indexOf("//");
    const code = ci < 0 ? line : line.slice(0, ci), comment = ci < 0 ? "" : line.slice(ci);
    let h = esc(code);
    h = h.replace(/"[^"]*"/g, (m) => `<span class="s">${m}</span>`);   // strings first, so tag attributes are never matched
    h = h.replace(/^(\s*)([A-Za-z_]\w*)/, (m, sp, w) => sp + `<span class="${KEYWORDS.has(w) ? "k" : "g"}">${w}</span>`);
    h = h.replace(/(?<![\w.\[])(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|pi)(?!\w)/g, '<span class="n">$1</span>');
    return h + (comment ? `<span class="c">${esc(comment)}</span>` : "");
  }).join("\n") + "\n";
}

// code box = one gutter of line numbers + a transparent textarea over a coloured copy of the text
function makeCodeBox(host) {
  host.innerHTML = '<div class="codebox"><pre class="gutter"></pre><div class="code-wrap"><pre class="hl" aria-hidden="true"></pre><textarea spellcheck="false" wrap="off"></textarea></div></div>';
  const gutter = host.querySelector(".gutter"), hl = host.querySelector(".hl"), ta = host.querySelector("textarea");
  const syncScroll = () => { gutter.scrollTop = ta.scrollTop; hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; };
  const refresh = () => {
    const n = ta.value.split("\n").length;
    gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
    hl.innerHTML = highlight(ta.value);
    syncScroll();
  };
  ta.addEventListener("input", refresh);
  ta.addEventListener("scroll", syncScroll);
  return { ta, get: () => ta.value, set: (v) => { ta.value = v; refresh(); } };
}
const mainCode = makeCodeBox($("mainCode"));
const origCode = makeCodeBox($("origCode"));
const optCode = makeCodeBox($("optCode"));

function downloadText(text, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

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

// ================================================================ circuit drawing (builder + results)
const LABEL_W = 48, CW = 64, RH = 56, PAD = 12, BW = 44, BH = 38;
const cxOf = (col) => LABEL_W + col * CW + CW / 2;
const cyOf = (row) => PAD + row * RH + RH / 2;
const PALETTE_NAMES = { h: "H", x: "X", z: "Z", rx: "Rx", ry: "Ry", rz: "Rz" };
const METER_SVG = '<svg viewBox="0 0 24 24"><path d="M4 17a8 8 0 0116 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 17l5-7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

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
  const cwire = opt.editable || gates.some((g) => g.name === "measure");   // classical wire "c"
  const rows = nq + (cwire ? 1 : 0);
  const maxCol = gates.reduce((m, g) => Math.max(m, g.column), -1);
  const fill = opt.minWidth ? Math.floor((opt.minWidth - LABEL_W - 28) / CW) : 0;   // wires reach the panel edge
  const cols = Math.max(maxCol + (opt.editable ? 3 : 2), fill, 3);
  host.dataset.cols = cols;
  host.style.width = LABEL_W + cols * CW + 12 + "px";
  host.style.height = PAD * 2 + rows * RH + "px";

  for (let c = 0; c <= cols; c++) div("guide", { left: LABEL_W + c * CW + "px", top: "4px", height: PAD * 2 + rows * RH - 8 + "px" }, host);
  for (let r = 0; r < nq; r++) {
    div("qlabel", { top: cyOf(r) - 9 + "px" }, host, `q[${r}]`);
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
  if (cwire) {
    div("qlabel", { top: cyOf(nq) - 9 + "px" }, host, "c");
    div("cwire", { left: LABEL_W - 4 + "px", width: cols * CW + 4 + "px", top: cyOf(nq) - 3 + "px" }, host);
  }
  const o2 = { ...opt, nq };
  gates.forEach((g, i) => drawGate(host, { ...g, idx: i }, o2));
}

function drawGate(host, g, opt) {
  const x = cxOf(g.column);
  const lo = Math.min(...g.qubits), hi = Math.max(...g.qubits);
  const dashed = opt.editable && !g.supported;              // "shown in code only"
  const tip = opt.editable ? (g.supported ? "Click to delete" : `${g.name}: shown in code only. Click to delete`) : g.name;
  const attach = (node) => {
    node.title = tip;
    if (opt.removed && opt.removed.has(g.idx)) { node.classList.add("removed"); node.title = "Removed by the optimizer"; }
    if (opt.editable) {
      node.addEventListener("click", () => opt.onDelete(g));
      node.addEventListener("dragover", (e) => e.preventDefault());   // dropping on a used spot explains why it fails
      node.addEventListener("drop", (e) => { e.preventDefault(); toast("That slot is already used. Pick an empty one."); });
    }
    return node;
  };
  const angle = g.params.length ? fmtAngle(g.params[0]) : "";

  // measurement: meter box + line down to the classical wire
  if (g.name === "measure") {
    const q = g.qubits[0], top = cyOf(q) + BH / 2, bottom = cyOf(opt.nq) - 4;
    div("mline", { left: x - 1 + "px", top: top + "px", height: bottom - top + "px" }, host);
    div("marrow", { left: x - 5 + "px", top: bottom - 4 + "px" }, host);
    const box = div("node box meas", { left: x - BW / 2 + "px", top: cyOf(q) - BH / 2 + "px", width: BW + "px", height: BH + "px" }, host);
    box.innerHTML = METER_SVG;
    attach(box);
    return;
  }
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
  const kind = dashed ? "unsup" : ["rx", "ry", "rz"].includes(g.name) ? "rot" : "basic";
  g.qubits.forEach((q) => {
    const box = div("node box " + kind, { left: x - BW / 2 + "px", top: cyOf(q) - BH / 2 + "px", width: BW + "px", height: BH + "px" }, host,
      PALETTE_NAMES[g.name] || g.name);
    if (angle) { const s = document.createElement("small"); s.textContent = angle; box.appendChild(s); }
    attach(box);
  });
}

// ================================================================ builder
// the workspace row is just tall enough for the wires (but never shorter than the gate palette)
function fitWorkspace() {
  const bv = $("buildView"), ws = $("workspace");
  if (bv.classList.contains("hidden")) return;
  const wanted = 44 + 8 + PAD * 2 + (state.nq + 1) * RH + 16;
  const palette = document.querySelector(".palette");
  const minH = palette.scrollHeight + 44 + 2;
  ws.style.height = Math.round(Math.max(minH, Math.min(wanted, bv.clientHeight * 0.54))) + "px";
}

function renderBuilder() {
  drawCircuit($("builder"), state.nq, state.gates, {
    editable: true, minWidth: $("canvasScroll").clientWidth,
    onDrop: handleDrop,
    onDelete: (g) => { state.gates = state.gates.filter((x) => x.id !== g.id); commit(); },
  });
  fitWorkspace();
  const es = $("emptyState");
  es.classList.toggle("hidden", state.gates.length > 0);
  es.style.left = 8 + LABEL_W + "px";                               // exactly over the wires
  es.style.width = +$("builder").dataset.cols * CW + "px";
  es.style.top = 8 + PAD + "px";                                   // centred on the qubit wires, not the classical wire
  es.style.height = Math.max(state.nq * RH, 124) + "px";
  const n = state.gates.length;
  $("canvasInfo").textContent = `${state.nq} qubit${state.nq > 1 ? "s" : ""} · ${n} gate${n === 1 ? "" : "s"}`;
}
let resizeTimer;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderBuilder, 150); });

function generateQasm() {
  const hasMeasure = state.gates.some((g) => g.name === "measure");
  const lines = ["OPENQASM 2.0;", 'include "qelib1.inc";', `qreg q[${state.nq}];`];
  if (hasMeasure) lines.push(`creg c[${state.nq}];`);
  const ordered = state.gates.slice().sort((a, b) => a.column - b.column || a.id - b.id);
  for (const g of ordered) {
    if (g.name === "measure") { lines.push(`measure q[${g.qubits[0]}] -> c[${g.qubits[0]}];`); continue; }
    const params = g.params.length ? "(" + g.params.map(fmt).join(",") + ")" : "";
    lines.push(`${g.name}${params} ${g.qubits.map((q) => `q[${q}]`).join(",")};`);
  }
  return lines.join("\n") + "\n";
}

// builder changed -> redraw, rewrite the code box, remember for undo, refresh the live charts
function commit() {
  renderBuilder();
  mainCode.set(generateQasm());
  setBar("codeError", "");
  updateUnsupportedNote();
  pushHistory();
  scheduleSim();
}

function updateUnsupportedNote() {
  const names = [...new Set(state.gates.filter((g) => !g.supported).map((g) => g.name))];
  setBar("codeNote", names.length ? `Shown in code only (not in the palette): ${names.join(", ")}` : "");
}

// ---------------- undo / redo (builder changes)
let history = [], histIdx = -1;
function pushHistory() {
  const snap = JSON.stringify({ nq: state.nq, gates: state.gates });
  if (history[histIdx] === snap) return;
  history = history.slice(0, histIdx + 1);
  history.push(snap);
  if (history.length > 200) history.shift();
  histIdx = history.length - 1;
  refreshButtons();
}
function restoreHistory(i) {
  histIdx = i;
  const snap = JSON.parse(history[i]);
  state.nq = snap.nq;
  state.gates = snap.gates;
  $("qubitCount").value = String(state.nq);
  renderBuilder();
  mainCode.set(generateQasm());
  setBar("codeError", "");
  updateUnsupportedNote();
  refreshButtons();
  scheduleSim();
}
function undo() { if (histIdx > 0) restoreHistory(histIdx - 1); }
function redo() { if (histIdx < history.length - 1) restoreHistory(histIdx + 1); }

function refreshButtons() {
  if (busyCount) return;
  const canUndo = histIdx > 0, canRedo = histIdx < history.length - 1;
  $("undoBtn").disabled = !canUndo;
  $("redoBtn").disabled = !canRedo;
  $("resultsTab").title = R ? "" : "Click Optimize first";
}

// ---------------- drag and drop
document.querySelectorAll(".tile").forEach((t) =>
  t.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", t.dataset.gate)));

// wires a gate occupies in its column (a measurement runs down to the classical wire)
function spanOf(g) {
  const lo = Math.min(...g.qubits);
  return [lo, g.name === "measure" ? state.nq - 1 : Math.max(...g.qubits)];
}
function spanFree(col, lo, hi) {
  return !state.gates.some((g) => { const [a, b] = spanOf(g); return g.column === col && a <= hi && b >= lo; });
}
function addGate(name, qubits, col, params) {
  state.gates.push({ id: nextId++, name, qubits, params: params || [], column: col, supported: true });
  commit();
}
function handleDrop(gate, col, target, slot) {
  if (gate === "measure") {
    if (!spanFree(col, target, state.nq - 1)) return toast("That slot is already used. Pick an empty one.");
    return addGate("measure", [target], col);
  }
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
  const opts = (sel) => others.map((q) => `<option value="${q}"${q === sel ? " selected" : ""}>q[${q}]</option>`).join("");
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
  const sub = ["rx", "ry", "rz"].includes(gate) ? `on q[${target}]` : `target is q[${target}]`;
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
    pushHistory();
    scheduleSim();
  } catch (err) {
    if (seq !== parseSeq) return;
    setBar("codeError", err.message + " (the drawing still shows your last valid circuit)");
  }
}

// ================================================================ menus, tabs, view toggles, shortcuts
$("clearBtn").addEventListener("click", () => { state.gates = []; commit(); });
$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

$("qubitCount").addEventListener("change", () => {
  state.nq = +$("qubitCount").value;
  const before = state.gates.length;
  state.gates = state.gates.filter((g) => g.qubits.every((q) => q < state.nq));
  if (state.gates.length < before) toast("Gates on removed qubits were deleted.");
  commit();
});

function showTab(name) {
  const results = name === "results";
  $("buildView").classList.toggle("hidden", results);
  $("resultsView").classList.toggle("hidden", !results);
  document.querySelectorAll(".seg-btn").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  requestAnimationFrame(() => { if (results) { renderViews(); renderResultCharts(); } else { renderBuilder(); renderPanelA(); renderPanelB(); } });
}
document.querySelectorAll(".seg-btn").forEach((t) => t.addEventListener("click", () => {
  if (t.dataset.tab === "results" && !R) return toast("Click Optimize first.");
  showTab(t.dataset.tab);
}));

document.addEventListener("keydown", (e) => {
  const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName);
  if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); $("optimizeBtn").click(); }
  else if (e.ctrlKey && !typing && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (e.ctrlKey && !typing && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
});

// ================================================================ live simulation + charts
let simTimer = null, simSeq = 0;
function scheduleSim() { clearTimeout(simTimer); simTimer = setTimeout(runSim, 400); }
async function runSim() {
  const seq = ++simSeq;
  try {
    const d = await api("/api/simulate", { qasm: mainCode.get() });
    if (seq !== simSeq) return;
    sim = d; simError = "";
  } catch (err) {
    if (seq !== simSeq) return;
    sim = null; simError = err.message;
  }
  renderPanelA(); renderPanelB();
}
const simMap = (s) => Object.fromEntries(s.states.map((x) => [x.bitstring, x.probability]));

// hover tooltip shared by the charts
const tip = $("chartTip");
function showTip(e, text) {
  tip.textContent = text;
  tip.classList.remove("hidden");
  tip.style.left = Math.min(e.clientX + 12, window.innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = e.clientY + 14 + "px";
}
const hideTip = () => tip.classList.add("hidden");
function chartMessage(host, noteEl, msg) { host.innerHTML = `<div class="chart-msg">${msg}</div>`; if (noteEl) noteEl.textContent = ""; }

// ---- bar chart: series = [{name, color, vals: {bitstring: probability 0..1}}]
function barChart(host, noteEl, n, series) {
  noteEl.textContent = "";
  let states;
  if (n <= 5) {
    states = [...Array(2 ** n).keys()].map((i) => i.toString(2).padStart(n, "0"));
  } else {
    const score = {};
    series.forEach((s) => Object.entries(s.vals).forEach(([k, v]) => (score[k] = Math.max(score[k] || 0, v))));
    states = Object.keys(score).sort((a, b) => score[b] - score[a]).slice(0, 16).sort();
    noteEl.textContent = `Showing top 16 of 2^${n} = ${2 ** n} states`;
  }
  const W = Math.max(host.clientWidth - 16, 240), H = Math.max(host.clientHeight - 6, 120);
  const many = states.length, rot = many > 16 ? 90 : many > 8 ? 45 : 0;
  const labelH = rot === 0 ? 16 : rot === 45 ? n * 5.2 + 12 : n * 7.4 + 8;
  const m = { l: 48, r: 16, t: series.length > 1 ? 28 : 24, b: labelH + 34 };
  const pw = W - m.l - m.r, ph = Math.max(H - m.t - m.b, 40);
  let svg = `<svg width="${W}" height="${H}" role="img" aria-label="Probability bar chart">`;
  for (const g of [0, 25, 50, 75, 100]) {
    const y = m.t + ph - (g / 100) * ph;
    svg += `<line x1="${m.l}" x2="${m.l + pw}" y1="${y}" y2="${y}" style="stroke:${g === 0 ? "var(--sph-line)" : "var(--border)"}"/>
            <text class="svgtext" x="${m.l - 6}" y="${y + 4}" text-anchor="end">${g}</text>`;
  }
  svg += `<text class="svgtext" transform="translate(12 ${m.t + ph / 2}) rotate(-90)" text-anchor="middle">Probability (%)</text>`;
  svg += `<text class="svgtext" x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle"><title>rightmost bit is q[0]</title>Computational basis states</text>`;
  const band = pw / many, gw = Math.min(band * 0.8, 48 * series.length), bw = gw / series.length;
  states.forEach((st, i) => {
    const cx = m.l + i * band + band / 2;
    const ly = m.t + ph + 8;
    svg += rot === 0
      ? `<text class="svgtext mono" x="${cx}" y="${ly + 8}" text-anchor="middle">${st}</text>`
      : `<text class="svgtext mono" transform="translate(${cx + 3} ${ly + 2}) rotate(-${rot})" text-anchor="end">${st}</text>`;
    series.forEach((s, si) => {
      const v = Math.max(0, Math.min(1, s.vals[st] || 0));
      const h = v * ph, x = cx - gw / 2 + si * bw;
      svg += `<rect class="bar" data-tip="|${st}⟩  ${s.name}: ${(v * 100).toFixed(2)}%" x="${x}" y="${m.t + ph - Math.max(h, v > 0 ? 1 : 0)}" width="${Math.max(bw - 1.5, 1)}" height="${Math.max(h, v > 0 ? 1 : 0)}" rx="2" style="fill:${s.color}"/>`;
      if (series.length === 1 && v > 0.01 && band >= 40) svg += `<text class="svgtext strong" x="${x + bw / 2}" y="${m.t + ph - h - 5}" text-anchor="middle">${(v * 100).toFixed(1)}%</text>`;
    });
  });
  if (series.length > 1) {
    let lx = W - m.r;
    [...series].reverse().forEach((s) => {
      const w = s.name.length * 7 + 28;
      lx -= w;
      svg += `<rect x="${lx}" y="6" width="10" height="10" rx="2" style="fill:${s.color}"/><text class="svgtext" x="${lx + 16}" y="16">${s.name}</text>`;
    });
  }
  host.innerHTML = svg + "</svg>";
  host.querySelectorAll(".bar").forEach((b) => {
    b.addEventListener("mousemove", (e) => showTip(e, b.dataset.tip));
    b.addEventListener("mouseleave", hideTip);
  });
}

// ---- Q-sphere: SVG sphere with a 3D look
const phaseColor = (ph) => `hsl(${Math.round((ph / (2 * Math.PI)) * 360)}, 62%, 64%)`;   // slightly muted
function qSphere(host, noteEl, s) {
  const n = s.num_qubits, A = 0.42, sinA = Math.sin(A), cosA = Math.cos(A);     // camera tilt
  let shown = s.states.filter((st) => st.probability > 0.001);
  const limited = n > 6 && shown.length > 16;       // too many dots: keep the 16 most likely
  noteEl.textContent = limited ? `showing 16 most likely of 2^${n} = ${2 ** n} states` : "";   // set before measuring the panel
  const W = Math.max(host.clientWidth, 200), H = Math.max(host.clientHeight - 2, 160);
  const R = Math.max(Math.min(W * 0.36, (H - 26) / 2), 40), cx = W / 2 - 20, cy = H / 2 + 2;
  const sy = (z, d) => cy - z * cosA + d * sinA;
  // position of every basis state: latitude = number of 1s, evenly spread around its ring
  const rank = {}, ringSize = {};
  for (let i = 0; i < 2 ** n; i++) {
    const b = i.toString(2).padStart(n, "0"), k = b.split("1").length - 1;
    rank[b] = ringSize[k] || 0; ringSize[k] = (ringSize[k] || 0) + 1;
  }
  let svg = `<svg width="${W}" height="${H}" role="img" aria-label="Q-sphere">
    <defs><radialGradient id="sph" cx="38%" cy="32%" r="75%"><stop offset="0" style="stop-color:var(--sph-1)"/><stop offset="1" style="stop-color:var(--sph-2)"/></radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="url(#sph)" style="stroke:var(--sph-line)"/>`;
  for (let k = 1; k < n; k++) {                    // faint latitude rings
    const th = (Math.PI * k) / n, rr = R * Math.sin(th);
    svg += `<ellipse cx="${cx}" cy="${sy(R * Math.cos(th), 0)}" rx="${rr}" ry="${rr * sinA}" fill="none" style="stroke:var(--sph-grid)" stroke-width="1" stroke-dasharray="2 4" opacity=".7"/>`;
  }
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="${R}" ry="${R * sinA}" fill="none" style="stroke:var(--sph-line)" stroke-width="1.2"/>
          <line x1="${cx}" y1="${cy - R * cosA}" x2="${cx}" y2="${cy + R * cosA}" style="stroke:var(--sph-grid)" stroke-width="1"/>`;
  if (limited) shown = shown.sort((a, b) => b.probability - a.probability).slice(0, 16);
  const spin = (+$("optRotate").value * Math.PI) / 180;   // rotate slider: spin around the vertical axis
  const pts = shown.map((st) => {
    const k = st.bitstring.split("1").length - 1, th = (Math.PI * k) / n, m = ringSize[k];
    const phi = m === 1 ? 0 : (2 * Math.PI * (rank[st.bitstring] + 0.5)) / m + Math.PI / 2 + spin;
    const x = R * Math.sin(th) * Math.cos(phi), d = R * Math.sin(th) * Math.sin(phi), z = R * Math.cos(th);
    return { ...st, X: cx + x, Y: sy(z, d), d, r: 3 + 7 * Math.sqrt(st.probability) };
  }).sort((a, b) => a.d - b.d);                    // far dots first
  // label every dot when there are at most 16, otherwise only the 12 most likely
  const labelled = new Set([...pts].sort((a, b) => b.probability - a.probability).slice(0, state.nq > 8 ? 6 : state.nq > 6 ? 8 : pts.length <= 16 ? 16 : 12));
  const showLabels = $("optLabels").checked, showPhase = $("optPhase").checked;
  for (const p of pts) svg += `<line x1="${cx}" y1="${cy}" x2="${p.X}" y2="${p.Y}" stroke="${phaseColor(p.phase)}" stroke-width="1" opacity=".4"/>`;
  const placed = [];
  for (const p of pts) {
    svg += `<circle class="dot" data-tip="|${p.bitstring}⟩  ${(p.probability * 100).toFixed(2)}%  phase ${fmtAngle(p.phase)}" cx="${p.X}" cy="${p.Y}" r="${p.r}" fill="${phaseColor(p.phase)}" style="stroke:var(--dot-ring)" stroke-opacity=".7"/>`;
    if (showLabels && labelled.has(p)) {
      const w = (p.bitstring.length + (showPhase ? 6 : 0)) * 7.4, x = p.X + p.r + 4;
      let y = p.Y + 4;
      for (let t = 0; t < 5 && placed.some((q) => Math.abs(q.y - y) < 13 && x < q.x + q.w && q.x < x + w); t++) y += 13;   // nudge labels apart
      placed.push({ x, y, w });
      svg += `<text class="svgtext mono" x="${x}" y="${y}">${p.bitstring}${showPhase ? ` <tspan fill="${phaseColor(p.phase)}">${fmtAngle(p.phase)}</tspan>` : ""}</text>`;
    }
  }
  // phase colour ring (legend): ~40px, labels outside, nothing inside
  const wx = W - 60, wy = H - 52, r1 = 14, r2 = 20;
  for (let i = 0; i < 36; i++) {
    const a0 = (i / 36) * 2 * Math.PI, a1 = ((i + 1.05) / 36) * 2 * Math.PI, P = (r, a) => `${wx + r * Math.cos(a)} ${wy - r * Math.sin(a)}`;
    svg += `<path d="M${P(r1, a0)} L${P(r2, a0)} A${r2} ${r2} 0 0 0 ${P(r2, a1)} L${P(r1, a1)} A${r1} ${r1} 0 0 1 ${P(r1, a0)}Z" fill="${phaseColor(a0)}"/>`;
  }
  svg += `<text class="svgtext" x="${wx + 26}" y="${wy + 4}">0</text><text class="svgtext" x="${wx}" y="${wy - 26}" text-anchor="middle">π/2</text>
          <text class="svgtext" x="${wx - 26}" y="${wy + 4}" text-anchor="end">π</text><text class="svgtext" x="${wx}" y="${wy + 38}" text-anchor="middle">3π/2</text></svg>`;
  host.innerHTML = svg;
  host.querySelectorAll(".dot").forEach((c) => {
    c.addEventListener("mousemove", (e) => showTip(e, c.dataset.tip));
    c.addEventListener("mouseleave", hideTip);
  });
}

// ---- statevector list
function stateList(host, noteEl, s) {
  const rows = s.states.slice(0, 200);
  noteEl.textContent = s.states.length > 200 ? `Showing the first 200 of ${s.states.length} non-zero states` : "";
  host.innerHTML = `<div class="svlist"><table><tr><th>State</th><th>Probability</th><th>Phase</th></tr>${rows.map((x) =>
    `<tr><td class="mono">|${x.bitstring}⟩</td><td><span class="pbar" style="width:${Math.max(2, x.probability * 90)}px"></span>${(x.probability * 100).toFixed(2)}%</td>
     <td><span class="swatch" style="background:${phaseColor(x.phase)}"></span>${fmtAngle(x.phase)}</td></tr>`).join("")}</table></div>`;
}

// ---- bottom panels (Build tab): live
function renderPanelA() {
  const host = $("chartA"), note = $("noteA");
  if ($("buildView").classList.contains("hidden")) return;
  if ($("modeA").value === "noisy") {
    if (!R) return chartMessage(host, note, "Click Optimize to see noisy results");
    barChart(host, note, R.num_qubits, noisySeries(R));
    note.textContent = (note.textContent ? note.textContent + " · " : "") + "from the last Optimize";
    return;
  }
  if (!sim) return chartMessage(host, note, simError ? "Could not simulate this circuit yet." : "Calculating…");
  barChart(host, note, sim.num_qubits, [{ name: "Ideal", color: COLORS.optimized, vals: simMap(sim) }]);
}
function renderPanelB() {
  const host = $("chartB"), note = $("noteB");
  if ($("buildView").classList.contains("hidden")) return;
  if (!sim) return chartMessage(host, note, simError ? "Could not simulate this circuit yet." : "Calculating…");
  if ($("modeB").value === "qsphere") qSphere(host, note, sim); else stateList(host, note, sim);
}
$("modeA").addEventListener("change", renderPanelA);
$("modeB").addEventListener("change", () => { $("sphereCtl").classList.toggle("hidden", $("modeB").value !== "qsphere"); renderPanelB(); });
["optLabels", "optPhase", "optRotate"].forEach((id) => $(id).addEventListener("input", renderPanelB));

const noisySeries = (r) => [
  { name: "Ideal", color: COLORS.ideal, vals: r.counts.ideal },
  { name: "Original (noisy)", color: COLORS.original, vals: r.counts.original },
  { name: "Optimized (noisy)", color: COLORS.optimized, vals: r.counts.optimized },
];

// ---- chart panels of the Results tab
function renderResultCharts() {
  if (!R || $("resultsView").classList.contains("hidden")) return;
  const n = R.simOrig.num_qubits;
  barChart($("resProb"), $("resProbNote"), n, [
    { name: "Original", color: COLORS.original, vals: simMap(R.simOrig) },
    { name: "Optimized", color: COLORS.optimized, vals: simMap(R.simOpt) },
  ]);
  barChart($("resNoisy"), $("resNoisyNote"), n, noisySeries(R));
}

// redraw charts whenever their panel changes size
const redrawAll = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { renderPanelA(); renderPanelB(); renderResultCharts(); }, 80); }; })();
const ro = new ResizeObserver(redrawAll);
["chartA", "chartB", "resProb", "resNoisy"].forEach((id) => ro.observe($(id)));

// ================================================================ results
const STEPS = [
  { key: "orig", label: "Input circuit", title: "Input circuit", desc: "Your circuit exactly as entered." },
  { key: "step1", label: "Remove noisy gates", title: "After removing noisy gates", desc: "Toffoli is broken into simpler gates, gates that undo each other (CNOT-CNOT, H-H) are cancelled, and neighbouring rotations are merged." },
  { key: "step2", label: "Replace with rotation gates", title: "After replacing with rotation gates", desc: "Everything is rewritten using only Rx, Ry, Rz and Rzz (a two-qubit rotation, which single-qubit rotations alone cannot replace)." },
  { key: "final", label: "Optimized circuit", title: "Optimized circuit", desc: "The final circuit: standard OpenQASM that you can download and edit." },
];
let selectedStep = "final";
const parsedCache = {};
async function parsedFor(key, qasm) { parsedCache[key] = await api("/api/parse", { qasm }); }

async function runOptimize(btn, qasm, errBar) {
  setBar(errBar, "");
  return withBusy(btn, "Optimizing…", async () => {
    const first = !R;
    showTab("results");
    $("skeleton").classList.toggle("hidden", !first);
    $("resultBody").classList.toggle("hidden", first);
    $("resultBody").classList.toggle("stale", !first);
    try {
      const data = await api("/api/optimize", { qasm });
      const q = data.steps.map((s) => s.qasm);
      const [simOrig, simOpt] = await Promise.all([
        api("/api/simulate", { qasm: data.original_qasm }), api("/api/simulate", { qasm: data.optimized_qasm }),
        parsedFor("orig", data.original_qasm), parsedFor("step1", q[1]), parsedFor("step2", q[2]), parsedFor("final", data.optimized_qasm),
      ]);
      R = { ...data, simOrig, simOpt, num_qubits: simOrig.num_qubits };
      origCode.set(data.original_qasm);
      optCode.set(data.optimized_qasm);
      selectedStep = "final";
      $("skeleton").classList.add("hidden");
      $("resultBody").classList.remove("hidden", "stale");
      renderAll();
      const rv = $("resultsView");
      rv.classList.remove("enter"); void rv.offsetWidth; rv.classList.add("enter");
      rv.scrollTop = 0;
    } catch (err) {
      $("skeleton").classList.add("hidden");
      if (R) $("resultBody").classList.remove("hidden", "stale"); else showTab("build");
      setBar(errBar, err.message);
      toast(err.message, true);
    }
  });
}

$("showRemoved").addEventListener("change", renderViews);
$("optimizeBtn").addEventListener("click", () => runOptimize($("optimizeBtn"), mainCode.get(), "codeError"));
$("reoptBtn").addEventListener("click", () => runOptimize($("reoptBtn"), origCode.get(), "origErr"));

$("recheckBtn").addEventListener("click", () => {
  setBar("optErr", "");
  return withBusy($("recheckBtn"), "Checking…", async () => {
    $("resultBody").classList.add("stale");
    try {
      const data = await api("/api/verify", { original_qasm: R.original_qasm, optimized_qasm: optCode.get() });
      const [simOpt] = await Promise.all([api("/api/simulate", { qasm: optCode.get() }), parsedFor("final", optCode.get())]);
      Object.assign(R, { stats_before: data.stats_before, stats_after: data.stats_after, checks: data.checks, noise: data.noise, counts: data.counts, optimized_qasm: optCode.get(), simOpt });
      renderAll();
    } catch (err) {
      setBar("optErr", err.message);
      toast(err.message, true);
    } finally {
      $("resultBody").classList.remove("stale");
    }
  });
});
$("downloadBtn").addEventListener("click", () => downloadText(optCode.get(), "optimized_circuit.qasm"));

function renderAll() {
  renderKpis(); renderStepper(); renderViews(); renderReport(); renderChecks(); renderNoise(); renderResultCharts();
  refreshButtons();
}

// ---------------- KPI cards
function kpi(cls, label, before, after, pill, tipText) {
  const info = tipText ? `<span class="info" data-tip="${tipText}">i</span>` : "";
  return `<div class="kpi ${cls}"><div class="label">${label} ${info}</div>
    <div class="value"><span>${before}</span><span class="arrow">→</span><span class="after">${after}</span></div>${pill || ""}</div>`;
}
function renderKpis() {
  const b = R.stats_before, a = R.stats_after, n = R.noise;
  let pill;
  if (b["two-qubit gates"] === 0) pill = `<span class="pill neutral">none before</span>`;
  else {
    const pct = Math.round(((a["two-qubit gates"] - b["two-qubit gates"]) / b["two-qubit gates"]) * 100);
    pill = pct < 0 ? `<span class="pill good">−${-pct}%</span>` : pct === 0 ? `<span class="pill neutral">no change</span>` : `<span class="pill warn">+${pct}%</span>`;
  }
  const d = n.optimized - n.original;
  const pill2 = Math.abs(d) < 0.05 ? `<span class="pill neutral">same</span>`
    : d > 0 ? `<span class="pill good">+${d.toFixed(1)} pts</span>` : `<span class="pill bad">−${(-d).toFixed(1)} pts</span>`;
  const tipText = "Extra single-qubit rotations are cheap; two-qubit gates are what cause noise.";
  $("kpis").innerHTML =
    kpi("hero", "Noisy two-qubit gates", b["two-qubit gates"], a["two-qubit gates"], pill) +
    kpi("hero", "Correct results under noise", n.original.toFixed(1) + "%", n.optimized.toFixed(1) + "%", pill2) +
    kpi("small", "Total gates", b["total gates"], a["total gates"], "", tipText) +
    kpi("small", "Depth", b["depth"], a["depth"], "", tipText);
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
  if (!R || $("resultsView").classList.contains("hidden")) return;
  const step = STEPS.find((s) => s.key === selectedStep);
  const left = parsedCache.orig, right = parsedCache[selectedStep];
  $("viewRightTitle").textContent = step.title;
  const draw = (minWidth) => {
    const removed = $("showRemoved").checked ? new Set(R.report.removed_gate_ids) : null;
    drawCircuit($("viewLeft"), left.num_qubits, left.gates, { editable: false, minWidth, removed });
    drawCircuit($("viewRight"), right.num_qubits, right.gates, { editable: false, minWidth });
  };
  draw(0);
  const half = ($("views").clientWidth - 16) / 2 - 24;     // stack when either drawing is too wide for half the page
  const wide = Math.max($("viewLeft").offsetWidth, $("viewRight").offsetWidth) > half;
  $("views").classList.toggle("stacked", wide);
  draw($("viewLeft").parentElement.clientWidth);
}

// ---------------- optimization report card
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function renderReport() {
  const rep = R.report;
  if (!rep) { $("reportCard").classList.add("hidden"); return; }
  $("reportCard").classList.remove("hidden");
  const sentence = (r) => {
    const n = r.count;
    return `<li class="${n ? "" : "none"}"><b>${n}</b> ${r.name}</li>`;
  };
  $("ruleList").innerHTML = rep.rules.map(sentence).join("") +
    `<li class="note">${plural(rep.removed_gate_ids.length, "gate of your circuit was", "gates of your circuit were")} removed or absorbed (turn on <i>Show removed gates</i> above to see them in red).</li>`;
  const c = rep.comparison, row = (label, f) => `<tr><td>${label}</td><td>${f(c.qiskit)}</td><td>${f(c.ours)}</td></tr>`;
  $("cmpTable").innerHTML = `<tr><th></th><th>Qiskit alone</th><th>Our optimizer</th></tr>` +
    row("Two-qubit gates", (x) => x.two_qubit) + row("Depth", (x) => x.depth) + row("Correct results under noise", (x) => x.noise.toFixed(1) + "%");
  const worse = [];
  if (c.ours.two_qubit > c.qiskit.two_qubit) worse.push("two-qubit gates");
  if (c.ours.depth > c.qiskit.depth) worse.push("depth");
  $("cmpNote").textContent = worse.length ? `On this circuit Qiskit alone is better on ${worse.join(" and ")}.` : "Our optimizer is as good or better on every row here (small differences in the noise score can just be simulation luck).";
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
      good: `Same results. Method: ${R.checks.method === "exact" ? "Exact check" : "Random-input check: 3 random states, all matched"}.`,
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

// ---------------- noise bars (animated)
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
  $("footerInfo").dataset.tip = `Up to 10 qubits. Reliability is checked exactly up to 7 qubits; for 8–10 qubits we compare the circuits on 3 random input states, which is much faster and catches errors with near certainty. Limitation: results are shown on a simulated noisy quantum computer.`;
  try {
    examples = await api("/api/examples");
    const sel = $("exampleSelect");
    let group = null, og = null;
    examples.forEach((e, i) => {
      if (e.group !== group) { group = e.group; og = document.createElement("optgroup"); og.label = group; sel.appendChild(og); }
      og.appendChild(new Option(e.name, i));
    });
    const load = async (ex) => { mainCode.set(ex.qasm); await parseFromCode(); };
    sel.addEventListener("change", async () => { if (sel.value === "") return; const ex = examples[+sel.value]; sel.value = ""; await load(ex); });
  $("themeBtn").addEventListener("click", () => {    // light / dark switch, remembered between visits
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* private window: just don't remember */ }
  });
    document.querySelectorAll(".quick-card").forEach((b) => b.addEventListener("click", () => {
      const ex = examples.find((e) => e.name === b.dataset.example);
      if (ex) load(ex);
    }));
  } catch (e) { toast("Could not load examples: " + e.message, true); }
  commit();
}
init();
