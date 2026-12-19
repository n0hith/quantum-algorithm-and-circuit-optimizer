# 2-minute demo script

Setup before you start: run `venv\Scripts\uvicorn server:app --port 8000`, open http://localhost:8000, empty builder on screen.

**0:00 - Headline (say this first)**
"Quantum computers make errors on every gate, and two-qubit gates are the worst. Our tool cleans up a circuit and rewrites it with only rotation gates. Here is a **10-qubit QAOA** circuit that is full of wasted gates. We cut its noisy two-qubit gates from **116 to 50**, and on a simulated noisy quantum computer the correct-answer rate goes from **69.2% to 84.0%**."
(Click the **Big messy 10-qubit** card on the empty screen, press **Optimize**. It takes about 4 seconds.)

**0:20 - Drag a gate live**
"You can build a circuit by dragging gates." Drag **H** onto q0. Drag **CNOT** onto q1, pick q0 as control.
"Every move writes standard OpenQASM on the right, instantly."

**0:40 - Code sync**
Click in the code box and add a line `h q[1];`. Wait a moment.
"It also works the other way. Type code and the drawing updates."

**0:55 - Optimize**
Pick **Messy demo circuit** from the **Load example…** dropdown, click **Optimize**.
"Step one removes noisy gates: Toffoli is broken down, gates that cancel are removed. Step two rewrites everything in Rx, Ry, Rz and one two-qubit rotation, Rzz."
Point at the flow line, then the table: "Two-qubit gates 30 to 5. Total gates 55 to 22. Depth 38 to 14."

**1:15 - The three checks**
"Reliability: same results, proven mathematically. Feasibility: only Rx, Ry, Rz, Rzz gates. Viability: 94.0% correct results versus 76.8% on a noisy simulator." Point at the bar chart.

**1:30 - Edit and Re-check**
In the optimized code box, add `x q[0];` at the end, click **Re-check**.
"If someone edits the result and breaks it, Reliability turns red immediately." Remove the line, click **Re-check**, it turns green again.

**1:45 - Download**
Click **Download QASM** (in the Results view).
"The output is standard OpenQASM 2.0, so it works with any hardware or toolkit."

**1:55 - Close**
"Assumption: up to 10 qubits. Limitation: results are on a simulated noisy quantum computer. Thank you."

**Bonus if there is time - a real algorithm**
Pick **Messy QAOA MaxCut (6 qubits)**, click **Optimize**.
"This is QAOA, a real quantum algorithm, on 6 qubits. Its noisy two-qubit gates drop from **48 to 12** (-75%), and the correct-answer rate under noise goes from **92.6% to 98.8%**. Each CNOT-Rz-CNOT pattern became one Rzz rotation."

Numbers come from `run_checks.py` (Big messy QAOA 10 qubits: two-qubit gates 116 -> 50, noise 69.2% -> 84.0%; Messy QAOA 6 qubits: 48 -> 12, 92.6% -> 98.8%; Messy demo: two-qubit gates 30 -> 5, total gates 55 -> 22, depth 38 -> 14, noise 76.8% -> 94.0%).
