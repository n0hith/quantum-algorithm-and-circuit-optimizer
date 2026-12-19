# Limitations

These are the things our results do **not** claim. We state them so nobody has to find them by accident.

1. **Simulated noise only.** Every "noise score" comes from the Qiskit Aer simulator with a noise model we chose. No real quantum computer was used. The model has only **gate errors** (depolarizing: 0.1% on one-qubit gates, 2% on two-qubit gates). It does **not** include readout (measurement) errors, idle decoherence (qubits losing their state while waiting), or crosstalk between neighbouring qubits.
2. **Uniform error rates.** Every one-qubit gate gets the same error and every two-qubit gate gets the same error. Real chips differ gate by gate and change from day to day.
3. **At most 10 qubits (web platform), 5 (Streamlit backup).** Checking that two circuits are identical by building their full matrices gets about 4 times slower with every extra qubit (the matrix is 2^n by 2^n). At 10 qubits that exact check took about 19 s on our laptop; the noise simulation also grows with qubit count. Beyond 10 qubits a laptop demo would be too slow.
4. **The Reliability check is exact only up to 7 qubits.** For 8-10 qubits we send 3 random input states through both circuits and compare the outputs. Two different circuits give different outputs on a random state with probability 1 in theory, so a wrong circuit slipping through is extremely unlikely, but it is a probabilistic check, not a mathematical proof. The web page names the method used on the Reliability card.
5. **No qubit connectivity or routing.** We assume any two qubits can interact directly. Real chips connect only neighbours, so a real run would need extra SWAP gates, which add more errors. We do not model this.
6. **We assume the hardware can run `rzz` directly.** Not all hardware does (some chips only have CZ or ECR as their two-qubit gate). The output is still standard OpenQASM, but it would need one more translation step on such hardware.
7. **Ideal bars differ slightly from the exact answer.** The "Ideal" bars in the noisy-results chart are sampled from 20,000 shots, so they differ a little from the exact statevector probabilities shown in the live Probabilities chart.
8. **Noise scores are close to a coin flip below about 1%.** Differences smaller than that between two circuits are simulation luck (see `docs/TEST_EVIDENCE.md`).
9. **Only end-of-circuit measurements.** A measurement in the middle of a circuit is rejected with a plain-English error.
10. **Our optimizer is not guaranteed to find the minimum.** The rules are local pattern rules plus Qiskit's transpiler. On clean circuits it often only matches Qiskit alone (see failure cases in `docs/TEST_EVIDENCE.md`).
