"""Shor's algorithm, simulated with Qiskit: how a quantum Eve factors the RSA lock number n.

Shor turns factoring into finding a period. Pick a random a < n. The powers a, a^2, a^3, ... mod n
repeat with some period r (the smallest r with a^r = 1 mod n). If r is even and a^(r/2) != -1 mod n,
then gcd(a^(r/2) - 1, n) and gcd(a^(r/2) + 1, n) are factors of n.

Only the period finding is quantum. It is quantum phase estimation of the unitary U|x> = |a*x mod n>:
starting from |1>, the measured phase is close to s/r for a random s, and continued fractions turn it
back into r.

The circuit here uses the semiclassical (one-control-qubit) form of phase estimation: a single control
qubit is reused for every phase bit, with mid-circuit measurement, reset and classically controlled
phase corrections. That needs n.bit_length() + 1 qubits instead of 3 * n.bit_length(), which keeps the
simulation fast. Each controlled U^(2^k) is applied as an exact permutation matrix.
"""

from __future__ import annotations

import math
import secrets
import time
from fractions import Fraction

import numpy as np
from qiskit import ClassicalRegister, QuantumCircuit, QuantumRegister
from qiskit.circuit.library import UnitaryGate
from qiskit_aer import AerSimulator

# Largest lock Eve can attack in this simulator: n must fit in this many bits (n < 256, 9 qubits).
MAX_BITS = 8
DEFAULT_MAX_ATTEMPTS = 8

_SIM = AerSimulator()


def controlled_mult_gate(a_power: int, n: int, n_bits: int) -> UnitaryGate:
    """Controlled U: |c>|x> -> |c>|a_power * x mod n> when c = 1 and x < n, else unchanged.

    Qubit 0 of the gate is the control and qubits 1..n_bits hold x (Qiskit little-endian order).
    """
    dim = 2 ** (n_bits + 1)
    i = np.arange(dim)
    c, x = i & 1, i >> 1
    y = np.where((c == 1) & (x < n), (a_power * x) % n, x)
    perm = np.zeros((dim, dim))
    perm[(y << 1) | c, i] = 1
    # A permutation matrix is unitary by construction, so skip Qiskit's (slow) check.
    return UnitaryGate(perm, label=f"×{a_power} mod {n}", check_input=False)


def order_finding_circuit(a: int, n: int) -> tuple[QuantumCircuit, int]:
    """Semiclassical phase estimation of U|x> = |a x mod n>. Returns the circuit and the number of phase bits."""
    n_bits = n.bit_length()
    t = 2 * n_bits  # phase bits: enough to recover any period r < n with continued fractions
    ctrl = QuantumRegister(1, "c")
    work = QuantumRegister(n_bits, "x")
    bits = ClassicalRegister(t, "phase")
    qc = QuantumCircuit(ctrl, work, bits, name=f"order of {a} mod {n}")
    qc.x(work[0])  # start the work register in |1>
    for k in range(t):  # round k measures phase bit k (least significant first)
        if k:
            qc.reset(ctrl[0])
        qc.h(ctrl[0])
        qc.append(controlled_mult_gate(pow(a, 2 ** (t - 1 - k), n), n, n_bits), [ctrl[0], *work])
        # Undo the phase of the bits already measured (semiclassical inverse QFT).
        for j in range(k):
            with qc.if_test((bits[j], 1)):
                qc.p(-math.pi / 2 ** (k - j), ctrl[0])
        qc.h(ctrl[0])
        qc.measure(ctrl[0], bits[k])
    return qc, t


def period_from_phase(y: int, t: int, a: int, n: int) -> int | None:
    """Continued fractions: y / 2^t ~ s / r. Return the period r (checked: a^r = 1 mod n), or None."""
    if y == 0:
        return None
    r0 = Fraction(y, 2**t).limit_denominator(n).denominator
    r = r0
    while r < n:  # s and r may share a factor, so try multiples of the denominator
        if pow(a, r, n) == 1:
            return r
        r += r0
    return None


def find_order(a: int, n: int, seed: int | None = None) -> dict:
    """Run the quantum period finding once (1 shot) and post-process the measured phase."""
    qc, t = order_finding_circuit(a, n)
    kwargs = {} if seed is None else {"seed_simulator": seed}
    result = _SIM.run(qc, shots=1, memory=True, **kwargs).result()
    y = int(result.get_memory(0)[0], 2)
    return {
        "a": a,
        "measured": y,
        "phase_bits": t,
        "phase": y / 2**t,
        "period": period_from_phase(y, t, a, n),
        "qubits": qc.num_qubits,
    }


def shor_factor(n: int, seed: int | None = None, max_attempts: int = DEFAULT_MAX_ATTEMPTS) -> dict:
    """Quantum Eve: try random a's until the period gives a factor of n, or max_attempts run out."""
    n_bits = n.bit_length()
    base = {"attempted": True, "n_bits": n_bits, "max_bits": MAX_BITS, "qubits": n_bits + 1}
    if n_bits > MAX_BITS:
        return {**base, "too_big": True, "factored": False, "attempts": []}
    if n % 2 == 0:
        return {**base, "too_big": False, "factored": True, "recovered_factors": sorted([2, n // 2]),
                "attempts": [{"a": None, "outcome": "even"}], "elapsed_ms": 0.0}

    seed = secrets.randbelow(2**31 - 1) if seed is None else int(seed)
    rng = np.random.default_rng(seed)
    start = time.perf_counter()
    attempts = []
    factors = None
    # Textbook Shor stops early if a random a happens to share a factor with n (gcd(a, n) > 1). That
    # classical shortcut skips the quantum step, so for teaching Eve only picks a's coprime to n.
    coprime = [a for a in range(2, n - 1) if math.gcd(a, n) == 1]
    for i in range(max_attempts):
        a = int(rng.choice(coprime))
        step = find_order(a, n, seed=seed + i)
        r = step["period"]
        if r is None:
            step["outcome"] = "no_period"
        elif r % 2:
            step["outcome"] = "odd_period"
        elif pow(a, r // 2, n) == n - 1:
            step["outcome"] = "trivial_root"
        else:
            g = math.gcd(pow(a, r // 2, n) - 1, n)
            if 1 < g < n:
                step["outcome"] = "factored"
                factors = sorted([g, n // g])
            else:
                step["outcome"] = "trivial_root"
        attempts.append(step)
        if factors:
            break
    return {
        **base,
        "too_big": False,
        "factored": factors is not None,
        "recovered_factors": factors,
        "attempts": attempts,
        "seed": seed,
        "elapsed_ms": (time.perf_counter() - start) * 1000,
    }
