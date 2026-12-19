"""Command-line check: runs every example and prints the results."""
from examples import get_examples
from optimizer import optimize, qiskit_alone
from verify import get_stats, is_feasible, is_same, make_fair_original, noise_test

for name, qc in get_examples().items():
    final, steps, report = optimize(qc, with_report=True)
    original = steps[0][1]
    before = get_stats(make_fair_original(original))  # original broken into basic gates
    after = get_stats(final)
    noise = noise_test(original, final)
    alone = qiskit_alone(original)
    alone_stats, alone_noise = get_stats(alone), noise_test(original, alone)["optimized"]
    print(f"== {name} ==")
    for key in ("total gates", "two-qubit gates", "depth"):
        print(f"  {key:16s}: {before[key]:3d} -> {after[key]:3d}")
    print(f"  gates after     : {after['ops']}")
    print(f"  reliability     : {is_same(original, final)}")
    print(f"  feasibility     : {is_feasible(final)}")
    print(f"  viability (noise): {noise['original']:.1f}% -> {noise['optimized']:.1f}%")
    print(f"  our rules       : {report['counts']}  (removed original gates: {len(report['removed_gate_ids'])})")
    print(f"  Qiskit alone    : two-qubit {alone_stats['two-qubit gates']}, depth {alone_stats['depth']}, noise {alone_noise:.1f}%")
    print(f"  Our optimizer   : two-qubit {after['two-qubit gates']}, depth {after['depth']}, noise {noise['optimized']:.1f}%")
