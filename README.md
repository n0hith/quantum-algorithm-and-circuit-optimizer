# Quantum Algorithm and Circuit Optimizer
*Team The Small Council*

Takes a quantum circuit (built-in example, drag-and-drop builder, or pasted OpenQASM 2.0) and optimizes it in two steps:

1. **Remove noisy gates** - our own rules cancel gates that undo each other and merge neighbouring rotations; Toffoli is broken into simple gates; Qiskit does a final clean-up.
2. **Replace with rotation gates** - our CNOT-Rz-CNOT -> RZZ rule runs first, then everything is rewritten using only `rx`, `ry`, `rz` and `rzz`.

It then verifies the result with three checks (**Reliability**: same results, **Feasibility**: only allowed gates, **Viability**: better results on a simulated noisy quantum computer) and shows before/after numbers, an optimization report and a "Qiskit alone vs our optimizer" table.

Supported size: up to **10 qubits** in the web platform, **5** in the Streamlit backup app.

## 1. Set up (Windows; Mac/Linux commands in brackets)
```
python -m venv venv
venv\Scripts\activate          (Mac/Linux: source venv/bin/activate)
pip install -r requirements.txt
```
Python 3.10 or newer. Everything runs offline after installing.

## 2. Run the web platform (main demo)
```
venv\Scripts\uvicorn server:app --port 8000      (Mac/Linux: uvicorn server:app --port 8000)
```
Open http://localhost:8000. Build a circuit by dragging gates (or type OpenQASM, or pick an example), press **Optimize** (or Ctrl+Enter), open **Results**. You can edit the optimized code and press **Re-check** to verify your own changes.

## 3. Run the Streamlit backup app
```
streamlit run app.py
```

## 4. Run the command-line check of all examples
```
python run_checks.py
```
For every example it prints gate counts, depth, which of our rules fired, the three checks, and "Qiskit alone vs our optimizer". All examples must show `reliability : True`. Its output is saved in `docs/TEST_EVIDENCE.md`.

## Dependencies
`requirements.txt` lists the packages; these are the versions we tested with (Windows 11, Python venv):

| Package | Version tested | Used for |
|---|---|---|
| qiskit | 2.6.3 | circuits, transpiler, exact equivalence check |
| qiskit-aer | 0.18.4 | noisy simulator |
| numpy | 2.4.6 | random-input check, statevector maths |
| scipy | 1.17.1 | installed with qiskit |
| fastapi | 0.168.3 | web API (`server.py`) |
| starlette | 1.11.1 | installed with fastapi |
| pydantic | 2.14.4 | request validation |
| uvicorn | 0.58.0 | runs the web server |
| streamlit | 1.68.0 | backup app (`app.py`) |
| matplotlib | 3.11.2 | circuit drawings |
| pylatexenc | 2.11 | needed by qiskit's drawer |

(`playwright 1.66.1` was used only for screenshots and browser tests; it is not needed to run the project.)

## Files
- `optimizer.py` - the two optimization steps and the best-of-4 choice
- `passes.py` - **our own optimization rules** (a-g)
- `verify.py` - equivalence check, gate stats, noise simulation
- `examples.py` - built-in example circuits (also saved as `.qasm` files in `samples/`)
- `server.py` - FastAPI backend (`/api/parse`, `/api/optimize`, `/api/verify`, `/api/simulate`, `/api/examples`, `/api/config`)
- `static/` - the web page (`index.html`, `style.css`, `app.js`); no internet, npm or build step
- `app.py` - Streamlit backup app
- `run_checks.py` - command-line check of every example
- `samples/` - every example as OpenQASM 2.0
- `docs/` - `CHANGES_FROM_CONCEPT.md`, `TEST_EVIDENCE.md`, `LIMITATIONS.md`, `CONTRIBUTIONS.md`, `JUDGE_QA.md`, `DEMO_SCRIPT.md`, `PAPER_CHECKLIST.md`
- `static_old/`, `static_v2/` - earlier versions of the page kept as backups

## Assumption and limitation
Up to 10 qubits. Reliability is checked exactly up to 7 qubits; for 8-10 qubits we compare the circuits on 3 random input states, which is much faster and catches errors with near certainty. Results are shown on a **simulated** noisy quantum computer, not on real qubits. More in `docs/LIMITATIONS.md`.
