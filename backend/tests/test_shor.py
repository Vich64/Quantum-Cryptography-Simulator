"""Tests for quantum Eve: Shor's algorithm (backend/shor.py) and its use in the RSA lab."""

import math
import sys
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
import rsa  # noqa: E402
import shor  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


def true_order(a, n):
    return next(r for r in range(1, n) if pow(a, r, n) == 1)


@pytest.mark.parametrize("a,n", [(7, 15), (2, 15), (2, 21), (2, 143)])
def test_quantum_period_finding_finds_the_true_period(a, n):
    found = [shor.find_order(a, n, seed=s)["period"] for s in range(6)]
    # A run may measure phase 0 (s = 0) and learn nothing, but any period it reports must be the true one.
    assert all(r in (None, true_order(a, n)) for r in found)
    assert found.count(true_order(a, n)) >= 4


def test_measured_phase_is_close_to_a_multiple_of_one_over_r():
    r = true_order(7, 15)  # 4: the phase is exactly 0, 1/4, 1/2 or 3/4
    phases = {shor.find_order(7, 15, seed=s)["phase"] for s in range(12)}
    assert phases <= {0.0, 0.25, 0.5, 0.75}
    assert len(phases) >= 3  # the circuit really samples different s
    for p in phases:
        assert Fraction(p).limit_denominator(15).denominator in (1, 2, r)


def test_circuit_uses_one_control_qubit_plus_the_work_register():
    qc, t = shor.order_finding_circuit(2, 143)
    assert qc.num_qubits == 143 .bit_length() + 1 == 9
    assert t == 16
    assert qc.count_ops()["measure"] == t


@pytest.mark.parametrize("n,factors", [(15, [3, 5]), (21, [3, 7]), (35, [5, 7]), (143, [11, 13]), (221, [13, 17])])
def test_shor_factors_small_semiprimes(n, factors):
    r = shor.shor_factor(n, seed=3)
    assert r["factored"] and r["recovered_factors"] == factors
    assert r["attempts"][-1]["outcome"] == "factored"
    assert all(math.gcd(t["a"], n) == 1 for t in r["attempts"])  # every try runs the quantum step


def test_lock_too_big_to_simulate_is_reported_not_run():
    r = shor.shor_factor(17 * 19)  # 323 needs 9 bits
    assert r["too_big"] and not r["factored"] and r["attempts"] == []
    assert r["qubits"] == 10


def test_quantum_eve_reads_the_message_without_any_alarm():
    r = rsa.run_rsa("HELLO", **rsa.SMALL_EXAMPLE, seed=4, eve_intercept=True, eve_shor=True)
    q = r["eve"]["quantum"]
    assert q["factored"] and q["recovered_factors"] == [11, 13]
    assert q["recovered_d"] == r["d"] == 103
    assert q["recovered_message"] == "HELLO"
    assert r["eve"]["detected_by_protocol"] is False and r["eve"]["protocol_error_rate"] == 0.0
    assert r["eve"]["factoring"] == {"attempted": False}  # the classical attack stays off unless asked


def test_api_quantum_eve():
    body = {"message": "HI", "p": 11, "q": 13, "e": 7, "seed": 2, "eve": {"intercept": True, "factor": False, "shor": True}}
    q = client.post("/api/rsa/run", json=body).json()["eve"]["quantum"]
    assert q["factored"] and q["recovered_message"] == "HI" and q["qubits"] == 9
    big = {k: v for k, v in body.items() if k != "e"} | {"p": 65521, "q": 65519}
    res = client.post("/api/rsa/run", json=big)
    assert res.status_code == 200, res.text
    q = res.json()["eve"]["quantum"]
    assert q["too_big"] and not q["factored"]
    off = client.post("/api/rsa/run", json=dict(body, eve={"intercept": True})).json()["eve"]["quantum"]
    assert off == {k: None for k in off} | {"attempted": False}
