"""Equivalence check, statistics and noise simulation."""
import numpy as np
from qiskit import transpile
from qiskit.quantum_info import Operator, Statevector, hellinger_fidelity
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel, depolarizing_error

# Largest circuit the web platform accepts (see docs/JUDGE_QA.md for why)
MAX_QUBITS = 10
EXACT_CHECK_QUBITS = 7   # up to here we compare the full circuit matrices

TWO_QUBIT_GATES = ["cx", "rzz", "ccx"]


# Verification: reliability (same results)
def is_same(original, optimized):
    """True if both circuits do the same thing (global phase is ignored)."""
    if original.num_qubits <= EXACT_CHECK_QUBITS:
        return Operator(original).equiv(Operator(optimized))
    # Big circuits: building the full matrix takes ~20 s at 10 qubits, so push a few
    # random states through both circuits instead. Two different circuits give
    # different outputs on a random state (with probability 1), so this is a safe check.
    rng = np.random.default_rng(7)
    for _ in range(3):
        v = rng.normal(size=2 ** original.num_qubits) + 1j * rng.normal(size=2 ** original.num_qubits)
        start = Statevector(v / np.linalg.norm(v))
        if not start.evolve(original).equiv(start.evolve(optimized)):
            return False
    return True


# Verification: which method is_same uses for this circuit size
def check_method(qc):
    return "exact" if qc.num_qubits <= EXACT_CHECK_QUBITS else "random"


# Verification: feasibility (only rx, ry, rz, rzz gates)
def is_feasible(qc):
    """True if the circuit uses only rx, ry, rz and rzz gates."""
    return set(qc.count_ops()) <= {"rx", "ry", "rz", "rzz"}


# Verification: before/after gate statistics
def get_stats(qc):
    ops = dict(qc.count_ops())
    return {
        "total gates": sum(ops.values()),
        "two-qubit gates": sum(ops.get(g, 0) for g in TWO_QUBIT_GATES),
        "depth": qc.depth(),
        "ops": ops,
    }


# Verification: viability (fair baseline for the original circuit)
def make_fair_original(qc):
    """Break Toffoli into basic gates WITHOUT cleaning up, so the noise
    comparison is gate-for-gate fair (the simulator would otherwise treat a
    Toffoli as one perfect gate)."""
    return transpile(qc, basis_gates=["cx", "rx", "ry", "rz"], optimization_level=0)


# Verification: viability (noise model of a real-like chip)
def build_noise_model():
    noise = NoiseModel()
    noise.add_all_qubit_quantum_error(
        depolarizing_error(0.001, 1), ["rx", "ry", "rz", "h", "x", "sx", "u"])
    noise.add_all_qubit_quantum_error(
        depolarizing_error(0.02, 2), ["cx", "rzz"])
    return noise


# Verification: viability (run a circuit on the simulator)
def _run(qc, simulator, shots, seed=None):
    measured = qc.measure_all(inplace=False)
    # keep the gates exactly as given; just make them runnable on the simulator
    measured = transpile(measured, simulator, optimization_level=0)
    kwargs = {"shots": shots}
    if seed is not None:
        kwargs["seed_simulator"] = seed
    return simulator.run(measured, **kwargs).result().get_counts()


# Verification: viability (noise score comparison)
def noise_test(original, optimized, shots=20000):
    """Returns {"original": %, "optimized": %} - how close each noisy run
    gets to the perfect answer."""
    fair = make_fair_original(original)
    ideal = _run(fair, AerSimulator(), shots, seed=1)

    noisy_sim = AerSimulator(noise_model=build_noise_model())
    noisy_orig = _run(fair, noisy_sim, shots, seed=2)
    noisy_opt = _run(optimized, noisy_sim, shots, seed=2)
    as_probs = lambda counts: {k.replace(" ", ""): n / shots for k, n in counts.items()}
    return {
        "original": 100 * hellinger_fidelity(ideal, noisy_orig),
        "optimized": 100 * hellinger_fidelity(ideal, noisy_opt),
        # the counts behind the scores, as probabilities (used by the charts)
        "counts": {"ideal": as_probs(ideal), "original": as_probs(noisy_orig), "optimized": as_probs(noisy_opt)},
    }
