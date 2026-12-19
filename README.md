# Quantum Algorithm and Circuit Optimizer
*Team The Small Council*

Takes a quantum circuit (built-in example or pasted OpenQASM 2.0, max 5 qubits) and optimizes it in two steps:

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
