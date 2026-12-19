"""The two optimization steps."""
from qiskit import QuantumCircuit, transpile

import passes

MAX_QUBITS = 5  # limit of the Streamlit backup app only; the web platform uses verify.MAX_QUBITS


# Design step: prepare the input circuit (remove measurements)
def strip_measurements(qc):
    """Remove measurements so circuits can be compared mathematically."""
    return qc.remove_final_measurements(inplace=False)


# ---- the old two-line pipeline (Qiskit alone). Kept only for the "Qiskit alone vs ours" comparison.
def qiskit_alone(qc):
    qc = strip_measurements(qc)
    step1 = transpile(qc, basis_gates=["cx", "rx", "ry", "rz"], optimization_level=3)
    return transpile(step1, basis_gates=["rx", "ry", "rz", "rzz"], optimization_level=3)


# ---- our rules, run until nothing changes (each counted for the report)
def _our_rules(qc, report, removed=None, use_commute=True):
    while True:
        total = 0
        for rule, key in ((passes.cancel_pairs, "cancel"), (passes.merge_rotations, "merge")):
            qc, n = rule(qc, removed)
            report[key] += n; total += n
        if use_commute:
            qc, n = passes.commute_and_cancel(qc, removed)
            report["commute"] += n; total += n
        if total == 0:
            return qc


# Design step 1: remove noisy gates
def remove_noisy_gates(qc, report=None, removed=None, seed=None):
    """Step 1: our cancel / merge rules, then break Toffoli into basic gates, our rules again,
    then Qiskit's own clean-up as the last word."""
    report = report if report is not None else new_report()
    qc = _our_rules(passes.tag(qc), report, removed)            # on the user's own gates (ids are tracked)
    qc = qc.decompose("ccx") if "ccx" in qc.count_ops() else qc
    qc = transpile(qc, basis_gates=["cx", "rx", "ry", "rz"], optimization_level=0)   # Toffoli etc. -> cx + 1-qubit gates
    qc = _our_rules(qc, report)
    return transpile(qc, basis_gates=["cx", "rx", "ry", "rz"], optimization_level=3, seed_transpiler=seed)


# Design step 2: replace with rotation gates
def replace_with_rotations(qc, report=None, seed=None):
    """Step 2: our CNOT-Rz-CNOT -> RZZ rule first, then Qiskit rewrites the rest into rx, ry, rz, rzz."""
    report = report if report is not None else new_report()
    qc, n = passes.fuse_zz(qc)
    report["fuse"] += n
    qc, n = passes.merge_rzz(qc, commuting=True)
    report["merge_rzz"] += n
    out = transpile(qc, basis_gates=["rx", "ry", "rz", "rzz"], optimization_level=3, seed_transpiler=seed)
    out, n = passes.merge_rzz(out, commuting=True)               # Qiskit may leave rzz pairs next to each other
    report["merge_rzz"] += n
    out, n = passes.merge_rotations(out, commuting=True)
    report["merge"] += n
    par, _ = passes.parallelize_rzz(out)                         # only kept when it really lowers the depth
    if par.depth() < out.depth():
        out = par
        report["parallel"] += 1
    return out


def new_report():
    return {"cancel": 0, "merge": 0, "commute": 0, "fuse": 0, "merge_rzz": 0, "parallel": 0}


def _score(qc):
    ops = qc.count_ops()
    return (sum(ops.get(g, 0) for g in ("cx", "rzz", "ccx")), qc.depth())


# Design flow: Input circuit -> Remove noisy gates -> Replace with rotation gates -> Optimized circuit
def optimize(qc, with_report=False):
    """Returns (final_circuit, steps) where steps = [(name, circuit), ...].
    With with_report=True also returns the optimization report (rule counts, removed gate numbers).
    We run the whole pipeline with Qiskit seeds 0-3 and keep the best one (fewest two-qubit gates, then depth)."""
    qc = strip_measurements(qc)
    best = None
    for seed in range(4):
        report, removed = new_report(), []
        step1 = remove_noisy_gates(qc, report, removed, seed)
        step2 = replace_with_rotations(step1, report, seed)
        if best is None or _score(step2) < _score(best[2]):
            best = (step1, report, step2, removed)
    step1, report, step2, removed = best
    steps = [
        ("Original", qc),
        ("After removing noisy gates", step1),
        ("After replacing with rotation gates", step2),
    ]
    if with_report:
        return step2, steps, {"counts": report, "removed_gate_ids": sorted(set(removed))}
    return step2, steps
