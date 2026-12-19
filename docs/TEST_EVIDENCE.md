# Test evidence

Generated 2026-12-19 on the team laptop (Windows 11, Python venv, qiskit 2.6.3, qiskit-aer 0.18.4). Everything below is real output from `run_checks.py` and from the scripts described in each section. Nothing here was edited by hand except the layout.

## 1. Summary table (all examples)

Columns show **original (fair: broken into basic gates) -> Qiskit alone -> our optimizer**. "Qiskit alone" is the old two-line pipeline (`transpile` to cx/rx/ry/rz, then to rx/ry/rz/rzz, level 3). "Noise score" = % of correct results on the simulated noisy computer (20,000 shots, depolarizing 0.1% one-qubit / 2% two-qubit). Run time = our optimizer only, on this laptop.

| Example | Qubits | Two-qubit gates | Depth | Total gates | Noise score | Reliability (method) | Feasibility | Optimize time |
|---|---|---|---|---|---|---|---|---|
| Big messy QAOA (10 qubits) | 10 | 116 -> 50 -> **20** | 154 -> 81 -> **24** | 362 -> 219 -> **60** | 69.2% -> 84.0% -> **94.2%** | PASS (random-input check, 3 states) | PASS | 0.19 s |
| Messy QAOA MaxCut (6 qubits) | 6 | 48 -> 12 -> **12** | 86 -> 33 -> **16** | 156 -> 66 -> **36** | 92.6% -> 98.8% -> **99.0%** | PASS (exact check) | PASS | 0.13 s |
| Messy Grover search (3 qubits) | 3 | 28 -> 20 -> **20** | 78 -> 58 -> **49** | 138 -> 92 -> **70** | 79.6% -> 86.1% -> **86.8%** | PASS (exact check) | PASS | 0.19 s |
| Messy Trotter simulation (5 qubits) | 5 | 48 -> 12 -> **12** | 54 -> 24 -> **11** | 102 -> 52 -> **27** | 92.6% -> 99.0% -> **99.1%** | PASS (exact check) | PASS | 0.13 s |
| Messy VQE chemistry (6 qubits) | 6 | 40 -> 18 -> **18** | 44 -> 54 -> **44** | 69 -> 88 -> **72** | 87.8% -> 95.5% -> **97.3%** | PASS (exact check) | PASS | 0.12 s |
| QAOA MaxCut (4 qubits, 2 layers) | 4 | 16 -> 8 -> **8** | 28 -> 23 -> **12** | 40 -> 44 -> **24** | 99.3% -> 99.7% -> **99.8%** | PASS (exact check) | PASS | 0.09 s |
| QAOA MaxCut (8 qubits, 2 layers) | 8 | 32 -> 16 -> **16** | 52 -> 43 -> **20** | 80 -> 88 -> **48** | 94.9% -> 97.6% -> **98.0%** | PASS (random-input check, 3 states) | PASS | 0.12 s |
| Trotter Ising simulation (4 qubits, 4 steps) | 4 | 24 -> 12 -> **12** | 31 -> 27 -> **13** | 52 -> 53 -> **28** | 99.0% -> 99.7% -> **99.7%** | PASS (exact check) | PASS | 0.11 s |
| VQE chemistry ladder (4 qubits) | 4 | 6 -> 5 -> **5** | 9 -> 16 -> **15** | 13 -> 27 -> **23** | 97.2% -> 97.4% -> **98.0%** | PASS (exact check) | PASS | 0.08 s |
| Grover search, 2 qubits | 2 | 2 -> 2 -> **2** | 18 -> 8 -> **8** | 26 -> 14 -> **14** | 95.7% -> 96.4% -> **96.4%** | PASS (exact check) | PASS | 0.08 s |
| GHZ state | 3 | 2 -> 2 -> **2** | 4 -> 8 -> **8** | 4 -> 14 -> **14** | 97.7% -> 97.2% -> **99.8%** | PASS (exact check) | PASS | 0.06 s |
| Toffoli circuit | 3 | 6 -> 5 -> **5** | 12 -> 17 -> **16** | 21 -> 27 -> **22** | 94.5% -> 95.1% -> **95.2%** | PASS (exact check) | PASS | 0.08 s |
| Repeated CNOTs | 2 | 7 -> 1 -> **1** | 9 -> 5 -> **5** | 9 -> 8 -> **8** | 93.5% -> 98.8% -> **99.9%** | PASS (exact check) | PASS | 0.06 s |
| Messy demo circuit | 4 | 30 -> 5 -> **5** | 38 -> 14 -> **15** | 55 -> 22 -> **21** | 76.8% -> 94.0% -> **94.0%** | PASS (exact check) | PASS | 0.1 s |
| Full adder (4 qubits) | 4 | 15 -> 11 -> **11** | 26 -> 29 -> **28** | 39 -> 49 -> **42** | 79.3% -> 83.5% -> **85.0%** | PASS (exact check) | PASS | 0.12 s |

Reliability passes on every row. Reliability check time: under 0.05 s for every example (the 10-qubit one takes 0.02 s with the random-input check; the exact check on the same circuit took about 19 s when we measured it, which is why we switched for 8-10 qubits). A full Optimize request through the web server (optimize + check + noise simulation for the circuit and for the Qiskit-alone comparison + drawing) takes about 3.8 s for the 10-qubit example.

## 2. How often each of our rules fired

| Example | a. cancel pairs | b. merge rotations | e. commute & cancel | c. CNOT-Rz-CNOT -> RZZ | d. merge RZZ | f. parallelize RZZ | original gates removed/absorbed |
|---|---|---|---|---|---|---|---|
| Big messy QAOA (10 qubits) | 43 | 40 | 0 | 20 | 0 | 0 | 126 |
| Messy QAOA MaxCut (6 qubits) | 24 | 24 | 0 | 12 | 0 | 0 | 72 |
| Messy Grover search (3 qubits) | 8 | 22 | 1 | 0 | 0 | 0 | 18 |
| Messy Trotter simulation (5 qubits) | 12 | 27 | 0 | 12 | 0 | 0 | 51 |
| Messy VQE chemistry (6 qubits) | 10 | 21 | 0 | 2 | 0 | 0 | 32 |
| QAOA MaxCut (4 qubits, 2 layers) | 0 | 0 | 0 | 8 | 0 | 0 | 0 |
| QAOA MaxCut (8 qubits, 2 layers) | 0 | 0 | 0 | 16 | 0 | 0 | 0 |
| Trotter Ising simulation (4 qubits, 4 steps) | 0 | 0 | 0 | 12 | 0 | 0 | 0 |
| VQE chemistry ladder (4 qubits) | 0 | 2 | 0 | 1 | 0 | 0 | 0 |
| Grover search, 2 qubits | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| GHZ state | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Toffoli circuit | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| Repeated CNOTs | 3 | 0 | 0 | 0 | 0 | 0 | 6 |
| Messy demo circuit | 14 | 6 | 1 | 0 | 0 | 0 | 30 |
| Full adder (4 qubits) | 2 | 6 | 1 | 0 | 0 | 0 | 0 |

Rule g (best of 4 Qiskit seeds) has no counter: it always runs.

## 3. Deliberately broken circuit is caught

Test script: take the optimized circuit and add one tiny extra gate, then ask `is_same(original, edited)` (the Reliability check).

| Circuit | Edit | Method | Result |
|---|---|---|---|
| Messy QAOA (6 qubits) | added `rz(0.05) q[2]` to the optimized circuit | exact check | **False (caught)** |
| Big messy QAOA (10 qubits) | added `rx(0.3) q[0]` to the optimized circuit | random-input check | **False (caught)** |

The same test through the web page: edit the optimized code, press **Re-check**: Reliability turned red (2 of 3 cards passing); removing the edit turned it green again (3 of 3).

## 4. Rotation-only basis is impossible (evidence for the RZZ change)

Test: ask Qiskit to turn a single CNOT into only Rx, Ry, Rz gates:

```python
c = QuantumCircuit(2); c.cx(0, 1)
transpile(c, basis_gates=["rx", "ry", "rz"], optimization_level=3)
```

Result (real output):

```text
TranspilerError: Unable to translate the operations in the circuit: {("cx", 2)} to the backend's (or manually specified) target basis: {"ry", "measure", "switch_case", "while_loop", "delay", "if_else", "rz", "rx", ...}
```

So Rx/Ry/Rz alone cannot express a CNOT. With `rzz` added to the basis the same circuit converts. This is why our second step uses `rx, ry, rz, rzz`.

## 5. Failure cases and honest weaknesses

We list these on purpose. Numbers come from the table in section 1.

1. **GHZ state gets worse on gate count and depth.** There is nothing to remove (it is only H, CNOT, CNOT). Writing H with rotation gates makes the circuit longer: total gates 4 -> 14, depth 4 -> 8. Two-qubit gates stay at 2. The noise score shows 97.7% -> 99.8%, but that is **not** a real gain: Qiskit alone gives 97.2% on a circuit with the same two two-qubit gates, so the spread is simulation luck.
2. **Total gate count can go up.** Rewriting H and Toffoli parts into rx/ry/rz needs several one-qubit gates each. Examples: VQE ladder (4 qubits) 13 -> 23, Toffoli circuit 21 -> 22, Full adder 39 -> 42, GHZ 4 -> 14. We optimize the noisy two-qubit gates first, because they have about 20 times the error of one-qubit gates in our model (2% vs 0.1%).
3. **Depth can go up too.** VQE ladder 9 -> 15, Toffoli 12 -> 16, Full adder 26 -> 28, GHZ 4 -> 8. Same reason.
4. **Messy demo circuit: our depth is 15, Qiskit alone gets 14.** Same two-qubit count (5) and same noise score (94.0%). This is the one example where we are worse than Qiskit alone on any row, and the web page prints a sentence saying so.
5. **Rule e (commute and cancel) rarely fires.** It fired once each on Messy Grover, Messy demo and Full adder, and never elsewhere.
6. **Rules d (merge RZZ) and f (parallelize RZZ) never fired** on any example in this set. They are correct and tested not to break Reliability, but our examples do not trigger them. We did not invent an example just to make them fire.
7. **Noise-score differences under about 1% are simulation luck.** Each noisy run is a random sample of 20,000 shots; a different circuit with the same gates can score a few tenths of a percent differently.
8. **For circuits that are already clean** (QAOA 4/8 qubits, Trotter Ising, Grover 2 qubits) we match Qiskit alone on two-qubit gates, and the only gain is in depth (for example QAOA 8 qubits: depth 43 -> 20) and a small noise gain.
9. **Reliability for 8-10 qubits is a random-input check**, not a proof (see `docs/LIMITATIONS.md`).

## 6. Sample file: samples/heisenberg_10q_trotter.qasm

**Not yet added.** The file was not in `samples/` when this document was generated. Once it is there, run the same gathering script again and paste its row here.

## 7. Raw output of `python run_checks.py`

```text
== Big messy QAOA (10 qubits) ==
  total gates     : 362 ->  60
  two-qubit gates : 116 ->  20
  depth           : 154 ->  24
  gates after     : {'rx': 30, 'rzz': 20, 'ry': 10}
  reliability     : True
  feasibility     : True
  viability (noise): 69.2% -> 94.2%
  our rules       : {'cancel': 43, 'merge': 40, 'commute': 0, 'fuse': 20, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 126)
  Qiskit alone    : two-qubit 50, depth 81, noise 84.0%
  Our optimizer   : two-qubit 20, depth 24, noise 94.2%
== Messy QAOA MaxCut (6 qubits) ==
  total gates     : 156 ->  36
  two-qubit gates :  48 ->  12
  depth           :  86 ->  16
  gates after     : {'rx': 18, 'rzz': 12, 'ry': 6}
  reliability     : True
  feasibility     : True
  viability (noise): 92.6% -> 99.0%
  our rules       : {'cancel': 24, 'merge': 24, 'commute': 0, 'fuse': 12, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 72)
  Qiskit alone    : two-qubit 12, depth 33, noise 98.8%
  Our optimizer   : two-qubit 12, depth 16, noise 99.0%
== Messy Grover search (3 qubits) ==
  total gates     : 138 ->  70
  two-qubit gates :  28 ->  20
  depth           :  78 ->  49
  gates after     : {'ry': 23, 'rz': 23, 'rzz': 20, 'rx': 4}
  reliability     : True
  feasibility     : True
  viability (noise): 79.6% -> 86.8%
  our rules       : {'cancel': 8, 'merge': 22, 'commute': 1, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 18)
  Qiskit alone    : two-qubit 20, depth 58, noise 86.1%
  Our optimizer   : two-qubit 20, depth 49, noise 86.8%
== Messy Trotter simulation (5 qubits) ==
  total gates     : 102 ->  27
  two-qubit gates :  48 ->  12
  depth           :  54 ->  11
  gates after     : {'rx': 15, 'rzz': 12}
  reliability     : True
  feasibility     : True
  viability (noise): 92.6% -> 99.1%
  our rules       : {'cancel': 12, 'merge': 27, 'commute': 0, 'fuse': 12, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 51)
  Qiskit alone    : two-qubit 12, depth 24, noise 99.0%
  Our optimizer   : two-qubit 12, depth 11, noise 99.1%
== Messy VQE chemistry (6 qubits) ==
  total gates     :  69 ->  72
  two-qubit gates :  40 ->  18
  depth           :  44 ->  44
  gates after     : {'ry': 24, 'rz': 20, 'rzz': 18, 'rx': 10}
  reliability     : True
  feasibility     : True
  viability (noise): 87.8% -> 97.3%
  our rules       : {'cancel': 10, 'merge': 21, 'commute': 0, 'fuse': 2, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 32)
  Qiskit alone    : two-qubit 18, depth 54, noise 95.5%
  Our optimizer   : two-qubit 18, depth 44, noise 97.3%
== QAOA MaxCut (4 qubits, 2 layers) ==
  total gates     :  40 ->  24
  two-qubit gates :  16 ->   8
  depth           :  28 ->  12
  gates after     : {'rx': 12, 'rzz': 8, 'ry': 4}
  reliability     : True
  feasibility     : True
  viability (noise): 99.3% -> 99.8%
  our rules       : {'cancel': 0, 'merge': 0, 'commute': 0, 'fuse': 8, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 8, depth 23, noise 99.7%
  Our optimizer   : two-qubit 8, depth 12, noise 99.8%
== QAOA MaxCut (8 qubits, 2 layers) ==
  total gates     :  80 ->  48
  two-qubit gates :  32 ->  16
  depth           :  52 ->  20
  gates after     : {'rx': 24, 'rzz': 16, 'ry': 8}
  reliability     : True
  feasibility     : True
  viability (noise): 94.9% -> 98.0%
  our rules       : {'cancel': 0, 'merge': 0, 'commute': 0, 'fuse': 16, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 16, depth 43, noise 97.6%
  Our optimizer   : two-qubit 16, depth 20, noise 98.0%
== Trotter Ising simulation (4 qubits, 4 steps) ==
  total gates     :  52 ->  28
  two-qubit gates :  24 ->  12
  depth           :  31 ->  13
  gates after     : {'rx': 16, 'rzz': 12}
  reliability     : True
  feasibility     : True
  viability (noise): 99.0% -> 99.7%
  our rules       : {'cancel': 0, 'merge': 0, 'commute': 0, 'fuse': 12, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 12, depth 27, noise 99.7%
  Our optimizer   : two-qubit 12, depth 13, noise 99.7%
== VQE chemistry ladder (4 qubits) ==
  total gates     :  13 ->  23
  two-qubit gates :   6 ->   5
  depth           :   9 ->  15
  gates after     : {'rz': 8, 'ry': 8, 'rzz': 5, 'rx': 2}
  reliability     : True
  feasibility     : True
  viability (noise): 97.2% -> 98.0%
  our rules       : {'cancel': 0, 'merge': 2, 'commute': 0, 'fuse': 1, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 5, depth 16, noise 97.4%
  Our optimizer   : two-qubit 5, depth 15, noise 98.0%
== Grover search, 2 qubits ==
  total gates     :  26 ->  14
  two-qubit gates :   2 ->   2
  depth           :  18 ->   8
  gates after     : {'ry': 6, 'rx': 6, 'rzz': 2}
  reliability     : True
  feasibility     : True
  viability (noise): 95.7% -> 96.4%
  our rules       : {'cancel': 0, 'merge': 5, 'commute': 0, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 2, depth 8, noise 96.4%
  Our optimizer   : two-qubit 2, depth 8, noise 96.4%
== GHZ state ==
  total gates     :   4 ->  14
  two-qubit gates :   2 ->   2
  depth           :   4 ->   8
  gates after     : {'ry': 5, 'rz': 4, 'rx': 3, 'rzz': 2}
  reliability     : True
  feasibility     : True
  viability (noise): 97.7% -> 99.8%
  our rules       : {'cancel': 0, 'merge': 0, 'commute': 0, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 2, depth 8, noise 97.2%
  Our optimizer   : two-qubit 2, depth 8, noise 99.8%
== Toffoli circuit ==
  total gates     :  21 ->  22
  two-qubit gates :   6 ->   5
  depth           :  12 ->  16
  gates after     : {'ry': 9, 'rz': 6, 'rzz': 5, 'rx': 2}
  reliability     : True
  feasibility     : True
  viability (noise): 94.5% -> 95.2%
  our rules       : {'cancel': 0, 'merge': 5, 'commute': 0, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 5, depth 17, noise 95.1%
  Our optimizer   : two-qubit 5, depth 16, noise 95.2%
== Repeated CNOTs ==
  total gates     :   9 ->   8
  two-qubit gates :   7 ->   1
  depth           :   9 ->   5
  gates after     : {'ry': 3, 'rx': 2, 'rz': 2, 'rzz': 1}
  reliability     : True
  feasibility     : True
  viability (noise): 93.5% -> 99.9%
  our rules       : {'cancel': 3, 'merge': 0, 'commute': 0, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 6)
  Qiskit alone    : two-qubit 1, depth 5, noise 98.8%
  Our optimizer   : two-qubit 1, depth 5, noise 99.9%
== Messy demo circuit ==
  total gates     :  55 ->  21
  two-qubit gates :  30 ->   5
  depth           :  38 ->  15
  gates after     : {'rx': 6, 'ry': 5, 'rzz': 5, 'rz': 5}
  reliability     : True
  feasibility     : True
  viability (noise): 76.8% -> 94.0%
  our rules       : {'cancel': 14, 'merge': 6, 'commute': 1, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 30)
  Qiskit alone    : two-qubit 5, depth 14, noise 94.0%
  Our optimizer   : two-qubit 5, depth 15, noise 94.0%
== Full adder (4 qubits) ==
  total gates     :  39 ->  42
  two-qubit gates :  15 ->  11
  depth           :  26 ->  28
  gates after     : {'rz': 15, 'ry': 12, 'rzz': 11, 'rx': 4}
  reliability     : True
  feasibility     : True
  viability (noise): 79.3% -> 85.0%
  our rules       : {'cancel': 2, 'merge': 6, 'commute': 1, 'fuse': 0, 'merge_rzz': 0, 'parallel': 0}  (removed original gates: 0)
  Qiskit alone    : two-qubit 11, depth 29, noise 83.5%
  Our optimizer   : two-qubit 11, depth 28, noise 85.0%
```
