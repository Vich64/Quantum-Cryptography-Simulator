"""Tests for the classical RSA simulation (backend/rsa.py) and the /api/rsa/run endpoint."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
import rsa  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


def _strip_timing(r):
    """elapsed_ms is wall-clock time, so it is the one field that may differ between equal runs."""
    if r.get("eve") and r["eve"]["factoring"].get("attempted"):
        r["eve"]["factoring"].pop("elapsed_ms", None)
    return r


# --- number theory -----------------------------------------------------------

def test_is_prime_small_and_large():
    primes = [2, 3, 5, 7, 11, 13, 97, 65537, 2_147_483_647, 4_294_967_291]
    composites = [0, 1, 4, 9, 15, 143, 561, 1105, 65535, 4_294_967_297]  # 561 and 1105 are Carmichael numbers
    assert all(rsa.is_prime(p) for p in primes)
    assert not any(rsa.is_prime(c) for c in composites)


def test_small_example_keys():
    k = rsa.make_keys(11, 13, 7)
    assert (k["n"], k["phi"], k["e"], k["d"]) == (143, 120, 7, 103)
    assert rsa.encrypt_block(9, 7, 143) == 48
    assert rsa.decrypt_block(48, 103, 143) == 9


def test_choose_e_prefers_65537_and_falls_back():
    assert rsa.make_keys(61, 53)["e"] == 17  # phi = 3120 < 65537, so 17
    big = rsa.make_keys(65521, 65519)
    assert big["e"] == 65537
    assert (big["e"] * big["d"]) % big["phi"] == 1


@pytest.mark.parametrize(
    "p,q,e",
    [(11, 11, None), (12, 13, None), (11, 15, None), (11, 13, 6), (11, 13, 1), (11, 13, 120)],
)
def test_make_keys_rejects_bad_input(p, q, e):
    with pytest.raises(ValueError):
        rsa.make_keys(p, q, e)


# --- full runs -----------------------------------------------------------------

def test_round_trip_small_primes():
    r = rsa.run_rsa("HELLO", p=11, q=13)
    assert r["n"] == 143
    assert r["decrypted_message"] == "HELLO"
    assert r["round_trip_ok"]
    assert all(b["ok"] and not b["tampered"] for b in r["blocks"])
    assert r["eve"] is None


@pytest.mark.parametrize("bits", [4, 8, 16, 32])
def test_round_trip_random_primes(bits):
    for seed in range(5):
        msg = "Hi" if bits == 4 else "Quantum vs RSA ✓"  # 4-bit primes give n < 256, so plain ASCII only
        r = rsa.run_rsa(msg, prime_bits=bits, seed=seed)
        assert r["p"] != r["q"]
        assert r["p"].bit_length() == bits and r["q"].bit_length() == bits
        assert r["round_trip_ok"]


def test_message_block_must_fit_n():
    with pytest.raises(ValueError, match="too small"):
        rsa.run_rsa("é", p=11, q=13)  # UTF-8 bytes 195, 169 are not < 143


def test_needs_both_or_neither_prime():
    with pytest.raises(ValueError):
        rsa.run_rsa("HI", p=11)


def test_same_seed_same_result():
    kw = dict(prime_bits=16, seed=42, eve_intercept=True, eve_factor=True, tamper_block=1)
    a = _strip_timing(rsa.run_rsa("SECRET", **kw))
    b = _strip_timing(rsa.run_rsa("SECRET", **kw))
    assert a == b
    c = rsa.run_rsa("SECRET", prime_bits=16, seed=43)
    assert (c["p"], c["q"]) != (a["p"], a["q"])


# --- Eve -----------------------------------------------------------------------

def test_eve_passive_interception_is_not_detected():
    r = rsa.run_rsa("HELLO", p=11, q=13, eve_intercept=True)
    eve = r["eve"]
    assert eve["intercepted_ciphertext"] == r["ciphertext"]
    assert eve["detected_by_protocol"] is False
    assert eve["protocol_error_rate"] == 0.0
    assert eve["factoring"] == {"attempted": False}
    assert eve["tamper"] is None
    assert r["round_trip_ok"]  # Bob notices nothing


def test_eve_factors_small_n_and_reads_message():
    r = rsa.run_rsa("HELLO", p=11, q=13, eve_intercept=True, eve_factor=True)
    f = r["eve"]["factoring"]
    assert f["factored"] is True
    assert f["recovered_factors"] == [11, 13]
    assert f["recovered_d"] == r["d"]
    assert f["recovered_message"] == "HELLO"
    assert 1 <= f["steps_used"] <= f["max_steps"]
    assert f["elapsed_ms"] >= 0


def test_eve_factoring_without_interception_cannot_read():
    r = rsa.run_rsa("HELLO", p=11, q=13, e=7, eve_factor=True)
    f = r["eve"]["factoring"]
    assert f["factored"] and f["recovered_d"] == 103 == r["d"]
    assert "recovered_message" not in f


def test_eve_runs_out_of_steps_on_big_n():
    r = rsa.run_rsa("HELLO", prime_bits=32, seed=7, eve_intercept=True, eve_factor=True, max_steps=10_000)
    f = r["eve"]["factoring"]
    assert f["factored"] is False
    assert f["recovered_factors"] is None
    assert f["steps_used"] == 10_000
    assert f["worst_case_steps"] > 10_000
    assert "recovered_message" not in f


def test_factor_attempt_counts_steps():
    f = rsa.factor_attempt(143)  # tries 2, 3, 5, 7, 9, 11
    assert f["factored"] and f["recovered_factors"] == [11, 13] and f["steps_used"] == 6
    with pytest.raises(ValueError):
        rsa.factor_attempt(143, max_steps=0)


def test_eve_tampering_breaks_one_block_without_alarm():
    r = rsa.run_rsa("HELLO", p=11, q=13, tamper_block=2)
    t = r["eve"]["tamper"]
    assert t["tampered_c"] == (t["original_c"] + 1) % 143
    assert t["bob_got_m"] != t["expected_m"]
    assert t["detected_by_protocol"] is False and r["eve"]["detected_by_protocol"] is False
    assert [b["ok"] for b in r["blocks"]] == [True, True, False, True, True]
    assert r["blocks"][2]["tampered"]
    assert not r["round_trip_ok"]


def test_tamper_block_out_of_range():
    with pytest.raises(ValueError):
        rsa.run_rsa("HI", p=11, q=13, tamper_block=2)


# --- API -----------------------------------------------------------------------

def test_api_rsa_run_round_trip():
    r = client.post("/api/rsa/run", json={"message": "HELLO", "p": 11, "q": 13, "e": 7})
    assert r.status_code == 200
    j = r.json()
    assert j["public_key"]["n"] == 143 and j["public_key"]["e"] == 7
    assert j["private_key"]["d"] == 103
    assert j["decrypted_message"] == "HELLO"
    assert j["eve"] is None


def test_api_rsa_eve_all_behaviours():
    body = {"message": "HELLO", "p": 11, "q": 13, "eve": {"intercept": True, "factor": True, "tamper_block": 0}}
    j = client.post("/api/rsa/run", json=body).json()
    eve = j["eve"]
    assert eve["intercepted_ciphertext"] == j["ciphertext"]
    assert eve["detected_by_protocol"] is False
    assert eve["factoring"]["recovered_message"] == "HELLO"
    assert eve["tamper"]["block_index"] == 0
    assert j["round_trip_ok"] is False


def test_api_rsa_seed_is_deterministic():
    body = {"message": "SEED", "prime_bits": 16, "seed": 99}
    a = client.post("/api/rsa/run", json=body).json()
    b = client.post("/api/rsa/run", json=body).json()
    assert a == b and a["seed"] == 99


@pytest.mark.parametrize(
    "body",
    [
        {"message": ""},                                   # empty message
        {"message": "HI", "p": 11},                        # only one prime
        {"message": "HI", "p": 11, "q": 11},               # same prime twice
        {"message": "HI", "p": 12, "q": 13},               # not prime
        {"message": "HI", "p": 11, "q": 13, "e": 6},       # e shares a factor with phi
        {"message": "é", "p": 11, "q": 13},                # block too big for n
        {"message": "HI", "prime_bits": 3},                # primes too small
        {"message": "HI", "prime_bits": 64},               # primes too big
        {"message": "HI", "p": 11, "q": 13, "eve": {"tamper_block": 5}},  # block does not exist
        {"message": "HI", "eve": {"max_steps": 0}},        # bad factoring budget
    ],
)
def test_api_rsa_validation_errors(body):
    assert client.post("/api/rsa/run", json=body).status_code == 422
