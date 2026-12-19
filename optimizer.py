"""The two optimization steps."""
from qiskit import QuantumCircuit, transpile

MAX_QUBITS = 5  # limit of the Streamlit backup app only; the web platform uses verify.MAX_QUBITS


# Design step: prepare the input circuit (remove measurements)
def strip_measurements(qc):
    """Remove measurements so circuits can be compared mathematically."""
    return qc.remove_final_measurements(inplace=False)


# Design step 1: remove noisy gates
def remove_noisy_gates(qc):
    """Step 1: break Toffoli into simple gates, cancel pairs, merge rotations."""
    return transpile(qc, basis_gates=["cx", "rx", "ry", "rz"], optimization_level=3)


# Design step 2: replace with rotation gates
def replace_with_rotations(qc):
    """Step 2: rewrite everything using only rx, ry, rz and rzz."""
    return transpile(qc, basis_gates=["rx", "ry", "rz", "rzz"], optimization_level=3)


# Design flow: Input circuit -> Remove noisy gates -> Replace with rotation gates -> Optimized circuit
def optimize(qc):
    """Returns (final_circuit, steps) where steps = [(name, circuit), ...]."""
    qc = strip_measurements(qc)
    step1 = remove_noisy_gates(qc)
    step2 = replace_with_rotations(step1)
    steps = [
        ("Original", qc),
        ("After removing noisy gates", step1),
        ("After replacing with rotation gates", step2),
    ]
    return step2, steps
