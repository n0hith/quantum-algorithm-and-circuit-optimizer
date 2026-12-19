# Quantum Algorithm and Circuit Optimizer
*Team The Small Council*

Takes a quantum circuit (built-in example or pasted OpenQASM 2.0, max 5 qubits in the Streamlit app, max 10 in the web platform) and optimizes it in two steps:

1. **Remove noisy gates** – Toffoli is broken into simpler gates, gates that undo each other (CNOT-CNOT, H-H) are cancelled, neighbouring rotations are merged.
2. **Replace with rotation gates** – everything is rewritten using only `rx`, `ry`, `rz` and `rzz`.

It then checks the result is mathematically the same circuit, shows before/after gate counts, and compares both circuits on a simulated noisy quantum computer.

## Run it
```
python -m venv venv
venv\Scripts\activate          # Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
streamlit run app.py           # the web page
python run_checks.py           # command-line check of all examples
```

## Files
- `app.py` – Streamlit page
- `optimizer.py` – the two optimization steps
- `verify.py` – equivalence check, gate stats, noise simulation
- `examples.py` – built-in example circuits
- `run_checks.py` – prints results for every example

## Web platform (drag-and-drop builder + code editor)
A FastAPI backend (`server.py`) serves a plain HTML/CSS/JavaScript page from `static/`. No internet, npm or build step is needed at runtime.
```
venv\Scripts\uvicorn server:app --port 8000
```
Then open http://localhost:8000. Build a circuit by dragging gates (or paste/edit OpenQASM, the two stay in sync, or load an example), click **Optimize**, and edit the optimized code and click **Re-check** to verify your own changes. `app.py` (Streamlit) is kept as a backup demo.

Extra files: `server.py`, `static/index.html`, `static/style.css`, `static/app.js`, and `docs/` (paper checklist, demo script, judge Q&A).
