"""FastAPI backend: runs the optimizer and serves the static web page."""
import io
import threading
from functools import lru_cache
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import numpy as np
from qiskit import qasm2
from qiskit.quantum_info import Statevector

from examples import get_example_groups, get_examples
from optimizer import qiskit_alone, optimize
from verify import MAX_QUBITS, check_method, get_stats, is_feasible, is_same, make_fair_original, noise_test

STATIC = Path(__file__).parent / "static"
app = FastAPI(title="Quantum Algorithm and Circuit Optimizer")
draw_lock = threading.Lock()  # matplotlib is not thread-safe

# Gates the drag-and-drop builder can show (qiskit name -> builder name)
PALETTE = {"h", "x", "z", "rx", "ry", "rz", "cx", "cz", "ccx", "measure"}


class QasmIn(BaseModel):
    qasm: str


class VerifyIn(BaseModel):
    original_qasm: str
    optimized_qasm: str


def fail(message):
    raise HTTPException(status_code=400, detail=message)


def load_raw(qasm, label="circuit"):
    """Parse OpenQASM text into a circuit, measurements kept. Plain-English errors."""
    if not qasm or not qasm.strip():
        fail(f"The {label} is empty. Please enter an OpenQASM 2.0 circuit.")
    try:
        qc = qasm2.loads(qasm, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS)
    except Exception as err:
        fail(f"Could not read the {label}. Please check the OpenQASM 2.0 text. Details: {err}")
    if qc.num_qubits > MAX_QUBITS:
        fail(f"The {label} has {qc.num_qubits} qubits. This tool supports at most {MAX_QUBITS}.")
    if qc.num_qubits == 0:
        fail(f"The {label} has no qubits.")
    return qc


def strip_measurements(qc, label="circuit"):
    """Remove final measurements (the maths checks need a measurement-free circuit)."""
    qc = qc.remove_final_measurements(inplace=False)
    if any(inst.operation.name == "measure" for inst in qc.data):
        fail(f"The {label} measures a qubit in the middle of the circuit. Only measurements at the end are supported.")
    return qc


def load(qasm, label="circuit"):
    """Parse OpenQASM text into a measurement-free circuit."""
    return strip_measurements(load_raw(qasm, label), label)


def has_measurements(qc):
    return any(inst.operation.name == "measure" for inst in qc.data)


def to_svg(qc):
    with draw_lock:
        fig = qc.draw("mpl", fold=-1)  # fold=-1: one long line, the page scrolls
        buf = io.StringIO()
        fig.savefig(buf, format="svg", bbox_inches="tight")
        plt.close(fig)
    svg = buf.getvalue()
    return svg[svg.index("<svg"):]


@lru_cache(maxsize=128)
def cached_noise(original_qasm, optimized_qasm):
    original = load(original_qasm)
    optimized = load(optimized_qasm)
    return noise_test(original, optimized)


def checks_and_stats(original, optimized, original_qasm, optimized_qasm):
    if original.num_qubits != optimized.num_qubits:
        fail("The optimized circuit must use the same number of qubits as the original.")
    noise = cached_noise(original_qasm, optimized_qasm)
    return {
        "stats_before": get_stats(make_fair_original(original)),
        "stats_after": get_stats(optimized),
        "checks": {"reliability": bool(is_same(original, optimized)),
                   "feasibility": bool(is_feasible(optimized)),
                   "method": check_method(original)},
        "noise": {k: noise[k] for k in ("original", "optimized")},
        "counts": noise["counts"],
    }


RULE_NAMES = [("cancel", "Cancelled gate pairs"), ("merge", "Merged rotations"),
              ("commute", "Moved gates past each other so they could cancel or merge"),
              ("fuse", "Fused CNOT\u2013Rz\u2013CNOT into RZZ"), ("merge_rzz", "Merged RZZ gates"),
              ("parallel", "Re-ordered RZZ gates to lower the depth")]


def build_report(original, final, rep, result):
    """Rule counts, removed gate numbers and the 'Qiskit alone vs our optimizer' numbers."""
    alone = qiskit_alone(original)
    alone_noise = noise_test(original, alone)["optimized"]
    two = lambda qc: sum(qc.count_ops().get(g, 0) for g in ("cx", "rzz", "ccx"))
    return {
        "rules": [{"name": n, "count": rep["counts"][k]} for k, n in RULE_NAMES],
        "removed_gate_ids": rep["removed_gate_ids"],
        "comparison": {
            "qiskit": {"two_qubit": two(alone), "depth": alone.depth(), "noise": alone_noise},
            "ours": {"two_qubit": two(final), "depth": final.depth(), "noise": result["noise"]["optimized"]},
        },
    }


@app.get("/")
def home():
    return FileResponse(STATIC / "index.html")


@app.get("/api/examples")
def api_examples():
    groups = get_example_groups()
    return [{"name": n, "group": groups[n], "qasm": qasm2.dumps(qc)} for n, qc in get_examples().items()]


@app.get("/api/config")
def api_config():
    return {"max_qubits": MAX_QUBITS}


@app.post("/api/parse")
def api_parse(body: QasmIn):
    """Turn QASM into a gate list (with time-step 'column') for the builder."""
    qc = load_raw(body.qasm)
    next_free = [0] * qc.num_qubits
    gates = []
    for inst in qc.data:
        name = inst.operation.name
        if name == "barrier":
            continue
        qubits = [qc.find_bit(q).index for q in inst.qubits]
        span = range(min(qubits), max(qubits) + 1)  # a tall gate blocks every wire it crosses
        if name == "measure":                       # a measurement line runs down to the classical wire
            span = range(min(qubits), qc.num_qubits)
        column = max(next_free[q] for q in span)
        for q in span:
            next_free[q] = column + 1
        gates.append({"name": name, "qubits": qubits,
                      "params": [float(p) for p in inst.operation.params],
                      "column": column, "supported": name in PALETTE})
    return {"num_qubits": qc.num_qubits, "gates": gates}


@app.post("/api/optimize")
def api_optimize(body: QasmIn):
    raw = load_raw(body.qasm)
    had = has_measurements(raw)                       # put measurements back only if the input had them
    original = strip_measurements(raw)
    out = lambda qc: qasm2.dumps(qc.measure_all(inplace=False) if had else qc)
    try:
        final, steps, rep = optimize(original, with_report=True)
        original_qasm, optimized_qasm = out(original), out(final)
        result = checks_and_stats(original, final, original_qasm, optimized_qasm)
        result["steps"] = [{"name": n, "qasm": out(c), "svg": to_svg(c)} for n, c in steps]
        result["steps"][-1]["qasm"] = optimized_qasm
        result["report"] = build_report(original, final, rep, result)
    except HTTPException:
        raise
    except Exception as err:
        fail(f"Something went wrong while optimizing this circuit: {err}")
    result["original_qasm"] = original_qasm
    result["optimized_qasm"] = optimized_qasm
    return result


@app.post("/api/verify")
def api_verify(body: VerifyIn):
    """Re-check a circuit the user edited by hand."""
    original = load(body.original_qasm, "original circuit")
    optimized = load(body.optimized_qasm, "optimized circuit")
    try:
        result = checks_and_stats(original, optimized, qasm2.dumps(original), qasm2.dumps(optimized))
        result["svg"] = to_svg(optimized)
    except HTTPException:
        raise
    except Exception as err:
        fail(f"Something went wrong while checking this circuit: {err}")
    return result


@app.post("/api/simulate")
def api_simulate(body: QasmIn):
    """Ideal (noise-free) results of a circuit: probability and phase of every basis state."""
    qc = load(body.qasm)
    try:
        amps = Statevector.from_instruction(qc).data
    except Exception as err:
        fail(f"Could not simulate this circuit: {err}")
    probs = np.abs(amps) ** 2
    phases = np.angle(amps)
    # global phase cannot be observed, so measure phases relative to the most likely state
    phases = (phases - phases[int(np.argmax(probs))]) % (2 * np.pi)
    phases[np.isclose(phases, 2 * np.pi, atol=1e-9)] = 0.0
    n = qc.num_qubits
    states = [{"bitstring": format(i, f"0{n}b"), "probability": float(probs[i]), "phase": float(phases[i])}
              for i in range(len(probs)) if probs[i] > 1e-6]   # rightmost bit is q[0]
    return {"num_qubits": n, "states": states}


app.mount("/static", StaticFiles(directory=STATIC), name="static")
