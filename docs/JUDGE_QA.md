# Likely judge questions

Real numbers below come from `run_checks.py`.

| Example | Two-qubit gates (before -> after) | Noise score (before -> after) |
|---|---|---|
| Toffoli circuit | 6 -> 5 | 94.5% -> 95.1% |
| Repeated CNOTs | 7 -> 1 | 93.5% -> 98.8% |
| Messy demo circuit | 30 -> 5 | 76.8% -> 94.0% |
| GHZ state | 2 -> 2 | 97.7% -> 97.2% |
| Grover search, 2 qubits | 2 -> 2 | 95.7% -> 96.4% |
| QAOA MaxCut (4 qubits, 2 layers) | 16 -> 8 | 99.3% -> 99.7% |
| QAOA MaxCut (8 qubits, 2 layers) | 32 -> 16 | 94.9% -> 97.6% |
| Trotter Ising simulation (4 qubits, 4 steps) | 24 -> 12 | 99.0% -> 99.7% |
| VQE chemistry ladder (4 qubits) | 6 -> 5 | 97.2% -> 97.4% |
| Full adder (4 qubits) | 15 -> 11 | 79.3% -> 83.5% |

**Can rotation gates really replace CNOT?**
Single-qubit rotations alone cannot, because they never link two qubits. That is why we also use Rzz, a two-qubit rotation gate that some hardware runs directly. A CNOT equals an Rzz plus a few single-qubit rotations.

**Why do total gates and depth go up for some circuits?**
Rewriting a CNOT as Rzz needs extra single-qubit rotations around it. Those are cheap and low-error. Two-qubit gates are the noisy ones, and those go down (Messy demo: 30 -> 5). On the Messy demo total gates and depth also go down (55 -> 22, 38 -> 14), but on clean circuits like GHZ they go up (4 -> 14).

**Why is GHZ slightly worse (97.7% -> 97.2%)?**
GHZ is already a clean circuit. There is nothing to remove, so the optimizer cannot help. The small difference is the extra single-qubit rotations adding a little noise. We show it honestly instead of hiding it.

**Is the comparison fair?**
Yes. Before the noise test, the original is broken into basic gates (CNOT plus rotations) without any cleanup. Otherwise the simulator would treat a Toffoli as one perfect gate and unfairly favour the original. The "before" numbers in the table use the same fair version. Both circuits run with the same noise model and the same random seed.

**Why does QAOA halve the noisy gates?**
Each CNOT-Rz-CNOT pattern becomes a single Rzz rotation gate. That is 2 two-qubit gates replaced by 1 (QAOA 8 qubits: 32 -> 16).

**Why only 10 qubits?**
To prove two circuits do the same thing we compare their full matrices (up to 7 qubits), which gets about 4x slower with every extra qubit. From 8 to 10 qubits we send 3 random quantum states through both circuits and compare the outputs: two different circuits always give different outputs on a random state, so this is a safe check, and it takes 0.2 s instead of about 19 s at 10 qubits. We measured the full Optimize request (optimize + exact check + noise simulation) on this laptop: 6 qubits 1.2 s, 8 qubits 1.3 s, 10 qubits about 3.8 s (the Big messy 10-qubit example). Beyond 10 qubits the noise simulation also grows quickly, and the exact check (about 4x slower per qubit) would be too slow and memory-hungry for a laptop demo. Wording we use: "Up to 10 qubits. Reliability is checked exactly up to 7 qubits; for 8–10 qubits we compare the circuits on 3 random input states, which is much faster and catches errors with near certainty."

**Why simulated, not real hardware?**
Real hardware needs accounts, queues and calibration, which is out of scope for a hackathon. Our noise model (0.1% error on one-qubit gates, 2% on two-qubit gates) is roughly like real chips. This is our stated limitation. The output is standard OpenQASM, so it can be sent to real hardware later.

**How is this different from IBM Composer?**
Composer is a circuit builder and runner. Our tool is an optimizer: it takes a circuit (built by drag-and-drop or pasted code), cleans it, converts it to rotation gates, then proves it still does the same thing and measures the gain under noise. It also lets you edit the result and re-verify.

**What is your own work vs Qiskit's?**
Ours: the two-step pipeline design, the fair-comparison method, the three-check verification (reliability, feasibility, viability), the examples, the web platform (builder, two-way code sync, edit and re-check). Qiskit provides the low-level transpiler, the mathematical equivalence check and the noisy simulator.
