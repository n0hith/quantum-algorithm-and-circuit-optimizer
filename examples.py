"""Built-in example circuits."""
from math import pi
from qiskit import QuantumCircuit


# Input: built-in example circuit
def toffoli_circuit():
    qc = QuantumCircuit(3)
    qc.h(0)
    qc.h(1)
    qc.ccx(0, 1, 2)
    return qc


# Input: built-in example circuit
def repeated_cnots():
    qc = QuantumCircuit(2)
    qc.h(0)
    for _ in range(3):
        qc.cx(0, 1)
        qc.cx(0, 1)  # undoes the line above
    qc.cx(0, 1)      # this one stays
    return qc


# Input: built-in example circuit (main demo)
def messy_demo():
    """Deliberately wasteful circuit: lots of gates that cancel or merge."""
    qc = QuantumCircuit(4)
    qc.h(0)
    qc.h(1)
    qc.h(1)                 # H-H cancels
    qc.ccx(0, 1, 2)         # Toffoli
    for _ in range(3):      # CNOT pairs that cancel
        qc.cx(0, 3)
        qc.cx(0, 3)
    qc.cx(1, 2)
    qc.cx(1, 2)
    qc.cx(2, 3)
    qc.cx(2, 3)
    qc.rz(0.3, 0)           # split rotations that merge
    qc.rz(0.4, 0)
    qc.rx(0.2, 3)
    qc.rx(0.5, 3)
    qc.h(2)
    qc.h(2)
    qc.cx(0, 2)
    qc.cx(0, 2)
    for _ in range(3):      # more wasteful CNOT pairs
        qc.cx(1, 3)
        qc.cx(1, 3)
        qc.cx(0, 1)
        qc.cx(0, 1)
    return qc


# Input: built-in algorithm example
def ghz_state():
    qc = QuantumCircuit(3)
    qc.h(0)
    qc.cx(0, 1)
    qc.cx(1, 2)
    return qc


# Input: built-in algorithm example
def grover_2q():
    """Grover search for the state |11> on 2 qubits (one round)."""
    qc = QuantumCircuit(2)
    qc.h([0, 1])
    qc.cz(0, 1)                 # oracle marks |11>
    qc.h([0, 1])                # diffusion
    qc.x([0, 1])
    qc.cz(0, 1)
    qc.x([0, 1])
    qc.h([0, 1])
    return qc


# Input: list of built-in example circuits
def get_examples():
    return {
        "Toffoli circuit": toffoli_circuit(),
        "Repeated CNOTs": repeated_cnots(),
        "Messy demo circuit": messy_demo(),
        "GHZ state": ghz_state(),
        "Grover search, 2 qubits": grover_2q(),
    }
