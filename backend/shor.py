"""Shor's algorithm, simulated with Qiskit: how a quantum Eve factors the RSA lock number n.

Shor turns factoring into finding a period. Pick a random a < n. The powers a, a^2, a^3, ... mod n
repeat with some period r (the smallest r with a^r = 1 mod n). If r is even and a^(r/2) != -1 mod n,
then gcd(a^(r/2) - 1, n) and gcd(a^(r/2) + 1, n) are factors of n.

Only the period finding is quantum. It is quantum phase estimation of the unitary U|x> = |a*x mod n>:
starting from |1>, the measured phase is close to s/r for a random s, and continued fractions turn it
back into r.

The circuit here uses the semiclassical (one-control-qubit) form of phase estimation: a single control
qubit is reused for every phase bit, with mid-circuit measurement, reset and classically controlled
phase corrections. That needs n.bit_length() + 1 qubits instead of 3 * n.bit_length().

The circuit is built with Qiskit and run by a small statevector simulator below. Each controlled
U^(2^k) is an opaque gate that only stores a^(2^k) and n; it is applied as an index permutation of the
state vector instead of a dense 2^q x 2^q unitary matrix. For the largest lock (9 qubits) the whole run
needs a few kilobytes, where the dense matrices sent to Qiskit Aer needed tens of megabytes per run.
"""

from __future__ import annotations

import math
import secrets
import time
from fractions import Fraction

import numpy as np
from qiskit import ClassicalRegister, QuantumCircuit, QuantumRegister
from qiskit.circuit import Gate

# Largest lock Eve can attack in this simulator: n must fit in this many bits (n < 256, 9 qubits).
MAX_BITS = 8
DEFAULT_MAX_ATTEMPTS = 8


class ModMulGate(Gate):
    """Controlled U: |c>|x> -> |c>|a_power * x mod n> when c = 1 and x < n, else unchanged.

    Qubit 0 of the gate is the control and qubits 1..n_bits hold x (Qiskit little-endian order).
    The gate is opaque: it keeps a_power and n, and the simulator applies it as a permutation.
    """

    def __init__(self, a_power: int, n: int, n_bits: int):
        super().__init__("modmul", n_bits + 1, [], label=f"×{a_power} mod {n}")
        self.a_power, self.n = a_power, n

    def permutation(self) -> np.ndarray:
        """dst[i] is the basis state that basis state i (gate-local index) is sent to."""
        i = np.arange(2**self.num_qubits)
        c, x = i & 1, i >> 1
        y = np.where((c == 1) & (x < self.n), (self.a_power * x) % self.n, x)
        return (y << 1) | c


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
        qc.append(ModMulGate(pow(a, 2 ** (t - 1 - k), n), n, n_bits), [ctrl[0], *work])
        # Undo the phase of the bits already measured (semiclassical inverse QFT).
        for j in range(k):
            with qc.if_test((bits[j], 1)):
                qc.p(-math.pi / 2 ** (k - j), ctrl[0])
        qc.h(ctrl[0])
        qc.measure(ctrl[0], bits[k])
    return qc, t


class _Shot:
    """One shot of a circuit on a dense state vector (fine for the ~9 qubits used here)."""

    def __init__(self, qc: QuantumCircuit, rng: np.random.Generator):
        self.qc, self.rng = qc, rng
        self.n = qc.num_qubits
        self.psi = np.zeros(2**self.n, dtype=complex)
        self.psi[0] = 1
        self.idx = np.arange(2**self.n)
        self.clbits = [0] * qc.num_clbits

    def apply_1q(self, m: np.ndarray, q: int) -> None:
        s = self.psi.reshape(-1, 2, 2**q)  # middle axis is qubit q
        self.psi = np.einsum("ab,ibj->iaj", m, s).reshape(-1)

    def apply_perm(self, gate: ModMulGate, qubits: list[int]) -> None:
        dst_local = gate.permutation()
        local = np.zeros_like(self.idx)  # gate-local index of every basis state
        for pos, q in enumerate(qubits):
            local |= ((self.idx >> q) & 1) << pos
        new_local = dst_local[local]
        dst = self.idx.copy()
        for pos, q in enumerate(qubits):
            dst = (dst & ~(1 << q)) | (((new_local >> pos) & 1) << q)
        out = np.empty_like(self.psi)
        out[dst] = self.psi
        self.psi = out

    def measure(self, q: int) -> int:
        one = ((self.idx >> q) & 1) == 1
        p1 = float(np.sum(np.abs(self.psi[one]) ** 2))
        bit = int(self.rng.random() < p1)
        self.psi[one if bit == 0 else ~one] = 0
        self.psi /= np.linalg.norm(self.psi)
        return bit

    def run(self, data=None, qmap=None) -> None:
        for ci in self.qc.data if data is None else data:
            op = ci.operation
            qs = [qmap[b] if qmap else self.qc.find_bit(b).index for b in ci.qubits]
            if op.name == "measure":
                self.clbits[self.qc.find_bit(ci.clbits[0]).index] = self.measure(qs[0])
            elif op.name == "reset":
                if self.measure(qs[0]):  # sample the qubit, then flip it back to |0>
                    self.apply_1q(np.array([[0, 1], [1, 0]]), qs[0])
            elif op.name == "if_else":
                clbit, value = op.condition
                body = op.blocks[0] if self.clbits[self.qc.find_bit(clbit).index] == value else (
                    op.blocks[1] if len(op.blocks) > 1 else None)
                if body is not None:
                    self.run(body.data, dict(zip(body.qubits, qs)))
            elif isinstance(op, ModMulGate):
                self.apply_perm(op, qs)
            elif op.num_qubits == 1:
                self.apply_1q(op.to_matrix(), qs[0])
            else:
                raise NotImplementedError(f"gate {op.name} is not supported by this simulator")


def run_once(qc: QuantumCircuit, seed: int | None = None) -> str:
    """Run the circuit for one shot and return the classical bits as a Qiskit-style bitstring."""
    shot = _Shot(qc, np.random.default_rng(seed))
    shot.run()
    return "".join(str(b) for b in reversed(shot.clbits))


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
    y = int(run_once(qc, seed), 2)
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
