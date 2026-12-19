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


# Input: built-in algorithm example
def qaoa_maxcut(n, layers=((0.4, 0.7), (0.9, 0.3))):
    """QAOA for MaxCut on an n-qubit ring. Each edge is cx - rz - cx."""
    qc = QuantumCircuit(n)
    qc.h(range(n))
    for gamma, beta in layers:
        for i in range(n):
            j = (i + 1) % n
            qc.cx(i, j)
            qc.rz(2 * gamma, j)
            qc.cx(i, j)
        for q in range(n):
            qc.rx(2 * beta, q)
    return qc


# Input: built-in algorithm example
def trotter_ising():
    """Time evolution of a 4-qubit Ising chain, 4 Trotter steps."""
    qc = QuantumCircuit(4)
    for _ in range(4):
        for i in range(3):
            qc.cx(i, i + 1)
            qc.rz(0.2, i + 1)
            qc.cx(i, i + 1)
        for q in range(4):
            qc.rx(0.3, q)
    return qc


# Input: built-in algorithm example
def vqe_ladder():
    """VQE-style ansatz with a CNOT ladder (chemistry)."""
    qc = QuantumCircuit(4)
    qc.x([0, 1])
    for q in range(4):
        qc.ry(0.3, q)
    qc.cx(0, 1)
    qc.cx(1, 2)
    qc.cx(2, 3)
    qc.rz(0.5, 3)
    qc.cx(2, 3)
    qc.cx(1, 2)
    qc.cx(0, 1)
    return qc


# Input: built-in circuit example
def full_adder():
    qc = QuantumCircuit(4)
    qc.x([0, 1])
    qc.ccx(0, 1, 3)
    qc.cx(0, 1)
    qc.ccx(1, 2, 3)
    qc.cx(1, 2)
    qc.cx(0, 1)
    return qc


# name -> (group, circuit). Groups are shown in the web page dropdown.
def _all_examples():
    return {
        "QAOA MaxCut (4 qubits, 2 layers)": ("Algorithms", qaoa_maxcut(4)),
        "QAOA MaxCut (8 qubits, 2 layers)": ("Algorithms", qaoa_maxcut(8)),
        "Trotter Ising simulation (4 qubits, 4 steps)": ("Algorithms", trotter_ising()),
        "VQE chemistry ladder (4 qubits)": ("Algorithms", vqe_ladder()),
        "Grover search, 2 qubits": ("Algorithms", grover_2q()),
        "GHZ state": ("Algorithms", ghz_state()),
        "Toffoli circuit": ("Circuits", toffoli_circuit()),
        "Repeated CNOTs": ("Circuits", repeated_cnots()),
        "Messy demo circuit": ("Circuits", messy_demo()),
        "Full adder (4 qubits)": ("Circuits", full_adder()),
    }


# Input: list of built-in example circuits
def get_examples():
    return {name: qc for name, (group, qc) in _all_examples().items()}


# Input: which dropdown group each example belongs to
def get_example_groups():
    return {name: group for name, (group, qc) in _all_examples().items()}
