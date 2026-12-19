"""Streamlit page for the Quantum Algorithm and Circuit Optimizer."""
import matplotlib.pyplot as plt
import streamlit as st
from qiskit import QuantumCircuit, qasm2

from examples import get_examples
from optimizer import MAX_QUBITS, optimize
from verify import get_stats, is_feasible, is_same, make_fair_original, noise_test

st.set_page_config(page_title="Quantum Circuit Optimizer", layout="wide")
st.title("Quantum Algorithm and Circuit Optimizer")
st.caption("Team The Small Council")


@st.cache_data(show_spinner="Optimizing and simulating noise...")
# Design flow + verification: runs everything once per circuit
def run_pipeline(qasm_text):
    """Does all the heavy work once per circuit (cached by its OpenQASM text)."""
    qc = qasm2.loads(qasm_text, custom_instructions=qasm2.LEGACY_CUSTOM_INSTRUCTIONS)
    final, steps = optimize(qc)
    original = steps[0][1]
    return {
        "steps": steps,
        "final": final,
        "same": is_same(original, final),
        "feasible": is_feasible(final),
        "before": get_stats(make_fair_original(original)),
        "after": get_stats(final),
        "noise": noise_test(original, final),
    }


# Output: show a circuit drawing
def draw(qc, title):
    st.markdown(f"**{title}**")
    fig = qc.draw("mpl", fold=40)
    st.pyplot(fig)
    plt.close(fig)


# ---------- Input ----------
choice = st.radio("Input circuit", ["Pick an example", "Paste OpenQASM 2.0"], horizontal=True)
circuit = None
if choice == "Pick an example":
    examples = get_examples()
    circuit = examples[st.selectbox("Example", list(examples))]
else:
    text = st.text_area("OpenQASM 2.0", height=200, value=(
        'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\nh q[0];\ncx q[0],q[1];\ncx q[0],q[1];\n'))
    try:
        circuit = QuantumCircuit.from_qasm_str(text)
    except Exception as err:
        st.error(f"Could not read that circuit. Please check the OpenQASM text.\n\nDetails: {err}")

if circuit is not None and circuit.num_qubits > MAX_QUBITS:
    st.error(f"This circuit has {circuit.num_qubits} qubits. "
             f"Please use a circuit with at most {MAX_QUBITS} qubits.")
    circuit = None

if "run" not in st.session_state:
    st.session_state.run = False
if st.button("Optimize", type="primary", disabled=circuit is None):
    st.session_state.run = True
if circuit is None or not st.session_state.run:
    st.stop()

# ---------- Run ----------
try:
    result = run_pipeline(qasm2.dumps(circuit.remove_final_measurements(inplace=False)))
except Exception as err:
    st.error(f"Something went wrong while optimizing this circuit: {err}")
    st.stop()

st.markdown("### Input circuit → Remove noisy gates → Replace with rotation gates → Optimized circuit")

# ---------- Circuits ----------
steps = result["steps"]
left, right = st.columns(2)
with left:
    draw(steps[0][1], "Original circuit")
with right:
    draw(result["final"], "Optimized circuit")
with st.expander("See each step"):
    for name, qc in steps:
        draw(qc, name)

# ---------- Before vs after ----------
st.subheader("Before vs after")
b, a = result["before"], result["after"]
st.table({
    "": ["Total gates", "Two-qubit gates", "Depth"],
    "Original (broken into basic gates)": [b["total gates"], b["two-qubit gates"], b["depth"]],
    "Optimized": [a["total gates"], a["two-qubit gates"], a["depth"]],
})

# ---------- Verification ----------
st.subheader("Verification: viability, reliability, feasibility")
noise = result["noise"]

# Reliability: same results
if result["same"]:
    st.success("## ✓ Reliability: same results — verified mathematically")
else:
    st.error("## ✗ Reliability: the circuits give different results")

# Feasibility: only rx, ry, rz, rzz
if result["feasible"]:
    st.success("✓ Feasibility: the optimized circuit uses only rx, ry, rz and rzz gates")
else:
    st.error("✗ Feasibility: the optimized circuit still contains other gates")

# Viability: noise score
msg = f"Viability: {noise['optimized']:.1f}% correct results vs {noise['original']:.1f}% for the original"
if noise["optimized"] >= noise["original"]:
    st.success("✓ " + msg)
else:
    st.error("✗ " + msg)

st.markdown("**Correct results on a simulated noisy quantum computer**")
fig, ax = plt.subplots(figsize=(5, 3))
bars = ax.bar(["Original", "Optimized"], [noise["original"], noise["optimized"]],
              color=["#999999", "#2a9d8f"])
ax.bar_label(bars, fmt="%.1f%%")
ax.set_ylim(0, 105)
ax.set_ylabel("Correct results (%)")
st.pyplot(fig)
plt.close(fig)
st.write("Real quantum computers make small errors on every gate, so a circuit with "
         "fewer two-qubit gates gives the right answer more often.")

# ---------- Download ----------
st.download_button("Download optimized circuit (OpenQASM 2.0)", qasm2.dumps(result["final"]),
                   file_name="optimized_circuit.qasm")
st.caption("Standard format — works with any quantum hardware/toolkit")

st.divider()
st.caption("Assumption: supports circuits up to 5 qubits (time-constrained build). "
           "Limitation: results are shown on a simulated noisy quantum computer.")
