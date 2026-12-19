"""Command-line check: runs every example and prints the results."""
from examples import get_examples
from optimizer import optimize
from verify import get_stats, is_same, noise_test

for name, qc in get_examples().items():
    final, steps = optimize(qc)
    before, after = get_stats(steps[0][1]), get_stats(final)
    noise = noise_test(steps[0][1], final)
    print(f"== {name} ==")
    for key in ("total gates", "two-qubit gates", "depth"):
        print(f"  {key:16s}: {before[key]:3d} -> {after[key]:3d}")
    print(f"  gates after     : {after['ops']}")
    print(f"  same results    : {is_same(steps[0][1], final)}")
    print(f"  noise score     : {noise['original']:.1f}% -> {noise['optimized']:.1f}%")
