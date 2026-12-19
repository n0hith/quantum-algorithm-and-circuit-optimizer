# Paper checklist: where each line of our proposal appears in the app

Open the platform at http://localhost:8000.

| Line in our proposal | Where it is in the app | What to click to show it |
|---|---|---|
| **Problem:** noisy gates (CNOT, Toffoli) must be processed before hardware | The "Before vs after" table, left column ("Original, broken into basic gates"), counts a Toffoli as its real 6 CNOTs | Load example **Messy demo circuit**, click **Optimize**, scroll to the table: 30 two-qubit gates before |
| **Solution:** circuit and algorithm optimizer (the "Algorithms" group: QAOA, Trotter, VQE, Grover, GHZ) | Example dropdown in "1. Build your circuit" | Open **Load example...** and pick **QAOA MaxCut (8 qubits, 2 layers)** or **Grover search, 2 qubits**, then **Optimize** |
| **Differentiation:** output is standard OpenQASM, works on any hardware | "Download optimized QASM" button and the caption under it | In Results, click **Download optimized QASM**. Point at the caption "Standard format - works with any quantum hardware/toolkit" |
| **Technical design:** Input -> Remove noisy gates -> Replace with rotation gates (Rx, Ry, Rz) -> Optimized output | The flow line at the top of Results, and the circuit drawings | Point at the flow line. Open "Show the middle step" to see the circuit after step 1. The Optimized drawing is the final result |
| **Implementation:** user inputs a circuit (drag-and-drop or code), backend optimizes, returns optimized circuit | Section 1 (drag-and-drop builder + code box, kept in sync) and Section 2 | Drag **H** onto q0, watch the code box update. Type in the code box, watch the drawing update. Click **Optimize** |
| **Verification:** viability, reliability, feasibility | The three green/red cards under "Verification: viability, reliability, feasibility" | After Optimize, read the three cards. Then edit the optimized code and click **Re-check** to watch Reliability go red |
| **Assumption:** up to 10 qubits | Qubit selector (1-10) and the footer | Show the selector. Paste an 11-qubit circuit and click Optimize to see the friendly error |
| **Limitation:** results shown on a simulated noisy quantum computer | Footer, and the noise chart title | Point at the footer and at "Correct results on a simulated noisy quantum computer" |

Backup demo: the older Streamlit page (`streamlit run app.py`) shows the same results.

Footer text: "Assumption: supports up to 10 qubits - checking that two circuits give exactly the same results gets about 4x slower with every extra qubit, so larger circuits are too slow to verify on a laptop. Limitation: results are shown on a simulated noisy quantum computer."
