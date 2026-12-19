"""Command-line check: runs every example and prints the results."""
from examples import get_examples
from optimizer import optimize
from verify import get_stats, is_feasible, is_same, make_fair_original, noise_test

for name, qc in get_examples().items():
    final, steps = optimize(qc)
    before = get_stats(make_fair_original(steps[0][1]))  # original broken into basic gates
    after = get_stats(final)
    noise = noise_test(steps[0][1], final)
    print(f"== {name} ==")
    for key in ("total gates", "two-qubit gates", "depth"):
        print(f"  {key:16s}: {before[key]:3d} -> {after[key]:3d}")
    print(f"  gates after     : {after['ops']}")
    print(f"  reliability     : {is_same(steps[0][1], final)}")
    print(f"  feasibility     : {is_feasible(final)}")
    print(f"  viability (noise): {noise['original']:.1f}% -> {noise['optimized']:.1f}%")
