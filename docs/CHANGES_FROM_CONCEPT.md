# Changes from our paper concept note

**Concept note:** *Quantum Algorithm and Circuit Optimizer.* Design: remove noisy gates -> replace them with rotation gates Rx/Ry/Rz. A platform where the user inputs a circuit. Verification of viability, reliability and feasibility. Assumption: limited number of qubits. Limitation: results come from simulated rather than real qubits.

Each change below says what changed, why, and the evidence.

## (a) RZZ added to the rotation-gate set
- **What changed:** the second step rewrites circuits with `rx, ry, rz` **and `rzz`** (a two-qubit rotation), not Rx/Ry/Rz alone.
- **Why:** single-qubit rotations act on one qubit at a time, so they can never create entanglement. A CNOT (or any gate linking two qubits) cannot be built from them. Something two-qubit must stay. RZZ is a rotation, so it fits the "rotation gates" idea, and CNOT-Rz-CNOT is exactly one RZZ (the identity is shown in `docs/STUDY_GUIDE.pdf`).
- **Evidence:** we asked Qiskit to convert one CNOT into Rx/Ry/Rz only; it refuses (`TranspilerError: Unable to translate the operations in the circuit: {("cx", 2)} ...`, see `docs/TEST_EVIDENCE.md` section 4). With `rzz` allowed, all 15 examples convert and pass Reliability and Feasibility.

## (b) Limitation line corrected
- **What changed:** the concept said results were limited by simulated qubits; our footer and docs now say precisely: *"Results are shown on a simulated noisy quantum computer"* (not real qubits), and `docs/LIMITATIONS.md` lists what the simulation leaves out (readout error, idle decoherence, crosstalk, connectivity).
- **Why:** to avoid implying we tested on real hardware.
- **Evidence:** footer text in the web page (info tooltip), `docs/LIMITATIONS.md`, `docs/JUDGE_QA.md`.

## (c) Qubit limit raised from 5 to 10, with measured timings
- **What changed:** the web platform accepts up to 10 qubits (one shared constant `MAX_QUBITS = 10` in `verify.py`). The Streamlit backup stays at 5.
- **Why:** real algorithms (QAOA, Trotter) need more than 5 qubits to be convincing.
- **Evidence (measured on the team laptop):** full Optimize request with the first version of the check: 6 qubits 1.2 s, 8 qubits 1.3 s, 10 qubits about 3.4 s. The exact equivalence check alone then took about 19 s on the 10-qubit "Big messy QAOA" circuit (28 s for the whole request), which is why we changed the check (see g). After that change the same request takes about 3.8 s. The exact check gets about 4 times slower per extra qubit because the matrices are 2^n by 2^n.

## (d) Noise simulation added as the viability evidence
- **What changed:** "viability" is now measured, not just claimed: both circuits run on a Qiskit Aer noisy simulator (depolarizing error 0.1% one-qubit gates, 2% two-qubit gates, 20,000 shots) and the **correct-results rate** (Hellinger fidelity to the ideal answer) is compared.
- **Why:** the claim "fewer noisy gates is better" needs numbers. We also compare against a *fair original* (the original circuit broken into the same basic gates) so the comparison is not unfair to the original.
- **Evidence:** `docs/TEST_EVIDENCE.md` section 1: for example the Big messy 10-qubit circuit goes from 69.2% to 94.2%.

## (e) Our own optimization rules added on top of Qiskit
- **What changed:** `passes.py` holds our own rules: (a) cancel pairs, (b) merge rotations, (c) CNOT-Rz-CNOT -> RZZ, (d) merge RZZ, (e) commute-and-cancel, (f) parallelize RZZ, (g) best of 4 seeds. They run before Qiskit's transpiler.
- **Why:** Qiskit alone cannot see that two Toffoli gates cancel once they have been decomposed into many CNOTs and T gates; our rules cancel them first. A judge reading "we only wrapped Qiskit" should find real work in the code.
- **Evidence:** Big messy QAOA (10 qubits): two-qubit gates 116 -> 50 (Qiskit alone) -> **20** (ours), depth 154 -> 81 -> **24**, noise score 69.2% -> 84.0% -> **94.2%**. On clean circuits we only match Qiskit (honest failure cases in `docs/TEST_EVIDENCE.md` section 5).

## (f) Drag-and-drop and code platform as the "user inputs circuit" platform
- **What changed:** the concept said "a platform where the user inputs a circuit". We built a web page: drag gates onto wires, or type/paste OpenQASM 2.0; the two stay in sync (about 0.6 s after you stop typing); live probabilities, Q-sphere and statevector; Optimize, Results, Re-check, Download QASM.
- **Why:** a builder makes it usable by non-programmers; OpenQASM makes it usable with other tools.
- **Evidence:** `server.py`, `static/`, the browser tests described in `docs/DEMO_SCRIPT.md`.

## (g) Reliability check: exact up to 7 qubits, random-input check for 8-10
- **What changed:** Reliability is an exact comparison of the two circuits' matrices (global phase ignored) for up to 7 qubits. For 8-10 qubits we send 3 random input states through both circuits and compare the outputs. The Reliability card says which method was used.
- **Why:** the exact check at 10 qubits took about 19 s; the random-input check takes about 0.02 s.
- **Evidence:** the check catches deliberately broken circuits at both sizes (`docs/TEST_EVIDENCE.md` section 3). It is probabilistic, so it is listed in `docs/LIMITATIONS.md`.
