"""Our own optimization rules (not Qiskit's).

Every rule works on the circuit's instruction list and returns (new_circuit, number_of_changes).
Each original gate carries a small tag in its label ("g12" = gate number 12 of the input circuit),
so a rule can also report which of the user's gates it removed (the optional `removed` list).

How the rules decide whether two gates are "next to each other":
  - strict mode: no other gate touches those qubits in between.
  - commuting mode (rule e): other gates in between are allowed if they commute with the gate we
    are moving. Gate types per qubit:  Z = "diagonal" (rz, z, cx control, cz, rzz, ccx controls),
    X = "flips in the X direction" (rx, x, cx target, ccx target).  Two gates commute when, on every
    qubit they share, both are Z-type or both are X-type.
"""
import math
from qiskit import QuantumCircuit

TOL = 1e-9
SELF_INVERSE = {"cx", "cz", "h", "x", "z", "ccx", "y", "swap"}
ROTATIONS = {"rx", "ry", "rz"}
SYMMETRIC = {"cz", "swap", "rzz"}        # gate does the same if you swap its two qubits


# ---------------------------------------------------------------- helpers
def _kind(name, pos):
    """'Z', 'X' or 'O' (other) for the gate `name` on its pos-th qubit."""
    if name in ("rz", "z", "s", "sdg", "t", "tdg", "cz", "rzz", "p"):
        return "Z"
    if name in ("rx", "x"):
        return "X"
    if name == "cx":
        return "Z" if pos == 0 else "X"
    if name == "ccx":
        return "Z" if pos < 2 else "X"
    return "O"


def _commute(a, b):
    """True if gates a and b can swap places (checked on the qubits they share)."""
    for i, q in enumerate(a["q"]):
        if q in b["q"]:
            ka, kb = _kind(a["name"], i), _kind(b["name"], b["q"].index(q))
            if ka == "O" or ka != kb:
                return False
    return True


def _key(op):
    return (op["name"], tuple(sorted(op["q"])) if op["name"] in SYMMETRIC else tuple(op["q"]))


def _to_ops(qc):
    """Circuit -> list of plain dicts. Untagged gates get a tag of None."""
    ops = []
    for n, inst in enumerate(qc.data):
        label = getattr(inst.operation, "label", None)
        gid = int(label[1:]) if label and label[0] == "g" and label[1:].isdigit() else None
        ops.append({"name": inst.operation.name, "q": [qc.find_bit(q).index for q in inst.qubits],
                    "p": [float(x) for x in inst.operation.params], "id": gid, "op": inst.operation})
    return ops


def tag(qc):
    """Give every gate of the input circuit its number (so we can report removed gates later)."""
    out = QuantumCircuit(*qc.qregs, *qc.cregs, name=qc.name, global_phase=qc.global_phase)
    for n, inst in enumerate(qc.data):
        gate = inst.operation.to_mutable()
        gate.label = f"g{n}"
        out.append(gate, inst.qubits, inst.clbits)
    return out


def _to_circuit(template, ops):
    out = QuantumCircuit(*template.qregs, *template.cregs, name=template.name, global_phase=template.global_phase)
    for o in ops:
        gate = o["op"]
        if o["name"] in ROTATIONS or o["name"] == "rzz":
            gate = gate.to_mutable(); gate.params = [o["p"][0]]
            gate.label = f"g{o['id']}" if o["id"] is not None else None
        out.append(gate, [out.qubits[i] for i in o["q"]])
    return out


def _scan(ops, stacks, op, q, want, commuting):
    """Walk down qubit q's gates (newest first) to find a gate that `want` accepts.
    Gates in between must commute with `op` (only when `commuting` is on). Returns index or None."""
    for idx in reversed(stacks[q]):
        other = ops[idx]
        if want(other):
            return idx
        if not (commuting and _commute(op, other)):
            return None
    return None


def _sweep(qc, handler, commuting):
    """Feed the gates one by one to `handler`, which may delete older gates. Returns (circuit, changes)."""
    ops = _to_ops(qc)
    live = []                                   # kept gates (None = deleted)
    stacks = {q: [] for q in range(qc.num_qubits)}
    changes = 0

    def delete(idx):
        for q in live[idx]["q"]:
            stacks[q].remove(idx)
        live[idx] = None

    for op in ops:
        if op["name"] in ("barrier", "measure"):
            live.append(op)
            for q in op["q"]:
                stacks[q].append(len(live) - 1)
            continue
        done, add = handler(op, live, stacks, delete, commuting)
        changes += done
        if add is not None:
            live.append(add)
            for q in add["q"]:
                stacks[q].append(len(live) - 1)
    return _to_circuit(qc, [o for o in live if o is not None]), changes


# ---------------------------------------------------------------- rule a
def cancel_pairs(qc, removed=None, commuting=False):
    """Remove two identical self-inverse gates (cx cx, h h, x x, z z, cz cz, ccx ccx) on the same qubits."""
    def handler(op, live, stacks, delete, commuting):
        if op["name"] in SELF_INVERSE:
            cands = {_scan(live, stacks, op, q, lambda o: _key(o) == _key(op), commuting) for q in op["q"]}
            if len(cands) == 1 and None not in cands:
                idx = cands.pop()
                if removed is not None:
                    removed.extend(i for i in (live[idx]["id"], op["id"]) if i is not None)
                delete(idx)
                return 1, None
        return 0, op
    count = 0
    while True:                                 # repeat until nothing changes
        qc, n = _sweep(qc, handler, commuting)
        count += n
        if n == 0:
            return qc, count


# ---------------------------------------------------------------- rule b
def _angle_is_zero(a):
    return abs(math.remainder(a, 2 * math.pi)) < TOL


def merge_rotations(qc, removed=None, commuting=False):
    """rz(a) rz(b) -> rz(a+b) (same for rx, ry) on the same qubit; drop rotations that turn by ~0 mod 2*pi."""
    def handler(op, live, stacks, delete, commuting):
        if op["name"] not in ROTATIONS:
            return 0, op
        if _angle_is_zero(op["p"][0]):
            if removed is not None and op["id"] is not None:
                removed.append(op["id"])
            return 1, None
        idx = _scan(live, stacks, op, op["q"][0], lambda o: o["name"] == op["name"] and o["q"] == op["q"], commuting)
        if idx is None:
            return 0, op
        first = live[idx]
        if removed is not None and op["id"] is not None:
            removed.append(op["id"])            # the later gate is absorbed into the earlier one
        first["p"] = [first["p"][0] + op["p"][0]]
        if _angle_is_zero(first["p"][0]):
            if removed is not None and first["id"] is not None:
                removed.append(first["id"])
            delete(idx)
        return 1, None
    count = 0
    while True:
        qc, n = _sweep(qc, handler, commuting)
        count += n
        if n == 0:
            return qc, count


# ---------------------------------------------------------------- rule c (our signature rule)
def fuse_zz(qc, removed=None):
    """cx(i,j) rz(theta, j) cx(i,j)  ->  rzz(theta, i, j)  (nothing else touching i or j in between)."""
    from qiskit.circuit.library import RZZGate

    def handler(op, live, stacks, delete, commuting):
        if op["name"] == "cx":
            i, j = op["q"]
            if len(stacks[j]) >= 2 and stacks[i] and stacks[j][-1] != stacks[j][-2]:
                mid, first = live[stacks[j][-1]], stacks[j][-2]
                if (mid["name"] == "rz" and mid["q"] == [j] and live[first]["name"] == "cx"
                        and live[first]["q"] == [i, j] and stacks[i][-1] == first):
                    theta = mid["p"][0]
                    for k in (stacks[j][-1], first):
                        delete(k)
                    return 1, {"name": "rzz", "q": [i, j], "p": [theta], "id": None, "op": RZZGate(theta)}
        return 0, op
    count = 0
    while True:
        qc, n = _sweep(qc, handler, False)
        count += n
        if n == 0:
            return qc, count


# ---------------------------------------------------------------- rule d
def merge_rzz(qc, removed=None, commuting=False):
    """Two rzz gates on the same pair of qubits -> one rzz with the summed angle (dropped if ~0 mod 2*pi)."""
    def handler(op, live, stacks, delete, commuting):
        if op["name"] != "rzz":
            return 0, op
        cands = {_scan(live, stacks, op, q, lambda o: o["name"] == "rzz" and sorted(o["q"]) == sorted(op["q"]), commuting) for q in op["q"]}
        if len(cands) != 1 or None in cands:
            return 0, op
        idx = cands.pop()
        live[idx]["p"] = [live[idx]["p"][0] + op["p"][0]]
        if _angle_is_zero(live[idx]["p"][0]):
            delete(idx)
        return 1, None
    count = 0
    while True:
        qc, n = _sweep(qc, handler, commuting)
        count += n
        if n == 0:
            return qc, count


# ---------------------------------------------------------------- rule e
def commute_and_cancel(qc, removed=None):
    """Let gates slide past gates they commute with (rz/z past a CNOT's control, x/rx past its target,
    rz and rzz past each other), so cancelling pairs and mergeable rotations meet. Repeats the cancel / merge
    rules in that mode until nothing changes. Returns (circuit, number_of_changes)."""
    total = 0
    while True:
        qc, a = cancel_pairs(qc, removed, commuting=True)
        qc, b = merge_rotations(qc, removed, commuting=True)
        qc, c = merge_rzz(qc, removed, commuting=True)
        total += a + b + c
        if a + b + c == 0:
            return qc, total


# ---------------------------------------------------------------- rule f
def parallelize_rzz(qc, removed=None):
    """Inside a run of consecutive rzz / rz gates (they all commute), put gates on different qubits side by
    side: each gate goes into the earliest layer where its qubits are free. Lowers the circuit depth."""
    ops = _to_ops(qc)
    out, block = [], []

    def flush():
        layer_of = {}                                        # qubit -> next free layer
        layers = []
        for o in block:
            k = max(layer_of.get(q, 0) for q in o["q"])
            for q in o["q"]:
                layer_of[q] = k + 1
            while len(layers) <= k:
                layers.append([])
            layers[k].append(o)
        out.extend(o for layer in layers for o in layer)
        block.clear()

    for o in ops:
        if o["name"] in ("rzz", "rz"):
            block.append(o)
        else:
            flush()
            out.append(o)
    flush()
    changed = sum(1 for a, b in zip(ops, out) if a is not b)
    return _to_circuit(qc, out), (1 if changed else 0)
