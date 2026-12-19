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
from qiskit import qasm2

from examples import get_example_groups, get_examples
from optimizer import optimize
from verify import MAX_QUBITS, get_stats, is_feasible, is_same, make_fair_original, noise_test

STATIC = Path(__file__).parent / "static"
app = FastAPI(title="Quantum Algorithm and Circuit Optimizer")
draw_lock = threading.Lock()  # matplotlib is not thread-safe

# Gates the drag-and-drop builder can show (qiskit name -> builder name)
PALETTE = {"h", "x", "z", "rx", "ry", "rz", "cx", "cz", "ccx"}


class QasmIn(BaseModel):
    qasm: str


class VerifyIn(BaseModel):
    original_qasm: str
    optimized_qasm: str


def fail(message):
    raise HTTPException(status_code=400, detail=message)


def load(qasm, label="circuit"):
    """Parse OpenQASM text into a circuit (measurements removed). Plain-English errors."""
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
    return qc.remove_final_measurements(inplace=False)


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
    return {
        "stats_before": get_stats(make_fair_original(original)),
        "stats_after": get_stats(optimized),
        "checks": {"reliability": bool(is_same(original, optimized)),
                   "feasibility": bool(is_feasible(optimized))},
        "noise": cached_noise(original_qasm, optimized_qasm),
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
    qc = load(body.qasm)
    next_free = [0] * qc.num_qubits
    gates = []
    for inst in qc.data:
        name = inst.operation.name
        if name == "barrier":
            continue
        qubits = [qc.find_bit(q).index for q in inst.qubits]
        span = range(min(qubits), max(qubits) + 1)  # a tall gate blocks every wire it crosses
        column = max(next_free[q] for q in span)
        for q in span:
            next_free[q] = column + 1
        gates.append({"name": name, "qubits": qubits,
                      "params": [float(p) for p in inst.operation.params],
                      "column": column, "supported": name in PALETTE})
    return {"num_qubits": qc.num_qubits, "gates": gates}


@app.post("/api/optimize")
def api_optimize(body: QasmIn):
    original = load(body.qasm)
    try:
        final, steps = optimize(original)
        original_qasm = qasm2.dumps(original)
        optimized_qasm = qasm2.dumps(final)
        result = checks_and_stats(original, final, original_qasm, optimized_qasm)
        result["steps"] = [{"name": n, "qasm": qasm2.dumps(c), "svg": to_svg(c)} for n, c in steps]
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


app.mount("/static", StaticFiles(directory=STATIC), name="static")
