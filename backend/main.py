"""FastAPI backend for the Quantum Cryptography Simulator.

Run locally:  uvicorn main:app --reload --port 8000   (from the backend folder)
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import bb84
import rsa

MIN_PHOTONS, MAX_PHOTONS = 8, 256

app = FastAPI(title="Quantum Cryptography Simulator API", version="1.0.0")

# Comma-separated list, e.g. "https://my-app.vercel.app". Local dev uses the Vite proxy, so no CORS is needed.
_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST"], allow_headers=["*"])


class RunRequest(BaseModel):
    n_photons: int = Field(32, ge=MIN_PHOTONS, le=MAX_PHOTONS)
    eve_on: bool = False
    eve_percent: int = Field(100, ge=0, le=100, description="Share of photons Eve reads, when eve_on")
    check_percent: int = Field(25, ge=10, le=50, description="Share of kept bits revealed for the error check")
    noise_percent: float = Field(0, ge=0, le=25, description="Chance (%) that channel noise flips Bob's result")
    seed: int | None = Field(None, ge=0, lt=2**31 - 1)
    preset: Literal["slide12"] | None = None
    # Optional fixed choices (used by the game, where the player picks Bob's glasses).
    # When given, all lists must have the same length (8-256) and n_photons is ignored.
    alice_bits: list[Literal[0, 1]] | None = Field(None, min_length=MIN_PHOTONS, max_length=MAX_PHOTONS)
    alice_filters: list[Literal["+", "x"]] | None = Field(None, min_length=MIN_PHOTONS, max_length=MAX_PHOTONS)
    bob_filters: list[Literal["+", "x"]] | None = Field(None, min_length=MIN_PHOTONS, max_length=MAX_PHOTONS)


TO_BASIS = {"+": 0, "x": 1}


@app.get("/api/health")
def health():
    import qiskit
    import qiskit_aer

    return {"status": "ok", "qiskit": qiskit.__version__, "qiskit_aer": qiskit_aer.__version__}


@app.post("/api/run")
def run(req: RunRequest):
    eve_fraction = req.eve_percent / 100 if req.eve_on else 0.0
    kwargs = {}
    n = req.n_photons
    if req.preset == "slide12":
        kwargs = dict(bb84.SLIDE12_EXAMPLE)
        n = len(kwargs["alice_bits"])
    else:
        fixed = {
            "alice_bits": req.alice_bits,
            "alice_bases": [TO_BASIS[f] for f in req.alice_filters] if req.alice_filters else None,
            "bob_bases": [TO_BASIS[f] for f in req.bob_filters] if req.bob_filters else None,
        }
        fixed = {k: v for k, v in fixed.items() if v is not None}
        if fixed:
            lengths = {len(v) for v in fixed.values()}
            if len(lengths) != 1:
                raise HTTPException(status_code=422, detail="alice_bits, alice_filters and bob_filters must have the same length")
            n = lengths.pop()
            kwargs = fixed
    try:
        return bb84.run_bb84(
            n,
            eve_fraction=eve_fraction,
            check_fraction=req.check_percent / 100,
            noise_fraction=req.noise_percent / 100,
            seed=req.seed,
            **kwargs,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/api/sweep")
def sweep(
    n_photons: int = Query(400, ge=50, le=1000),
    seed: int | None = Query(None, ge=0, lt=2**31 - 100),
    noise_percent: float = Query(0, ge=0, le=25),
):
    return bb84.run_sweep(n_photons=n_photons, seed=seed, noise_fraction=noise_percent / 100)


@app.get("/api/measure")
def measure(
    bit: int = Query(..., ge=0, le=1),
    alice_filter: Literal["+", "x"] = Query(...),
    bob_filter: Literal["+", "x"] = Query(...),
):
    """One photon, one look: used by the game to show that wrong glasses give a coin flip."""
    return {"bob_bit": bb84.measure_once(bit, TO_BASIS[alice_filter], TO_BASIS[bob_filter])}


@app.get("/api/circuit")
def circuit(
    alice_bit: int = Query(..., ge=0, le=1),
    alice_filter: Literal["+", "x"] = Query(...),
    bob_filter: Literal["+", "x"] = Query(...),
    eve_filter: Literal["+", "x"] | None = Query(None),
):
    to_basis = {"+": 0, "x": 1}
    text = bb84.circuit_text(
        alice_bit, to_basis[alice_filter], to_basis[bob_filter], to_basis[eve_filter] if eve_filter else None
    )
    return {"circuit": text}


# ---------------------------------------------------------------------------
# Classical RSA (with Eve)
# ---------------------------------------------------------------------------

class RsaEveRequest(BaseModel):
    intercept: bool = Field(True, description="Eve copies the ciphertext on the way")
    factor: bool = Field(True, description="Eve tries to factor n into p and q")
    max_steps: int = Field(rsa.DEFAULT_MAX_STEPS, ge=1, le=rsa.MAX_FACTOR_STEPS, description="Factoring tries before Eve gives up")
    tamper_block: int | None = Field(None, ge=0, description="Index of one ciphertext block Eve changes")
    shor: bool = Field(False, description="Quantum Eve factors n with Shor's algorithm (simulated for n < 256)")


class RsaRunRequest(BaseModel):
    message: str = Field("HI", min_length=1, max_length=64)
    p: int | None = Field(None, ge=2, lt=rsa.MAX_PRIME_VALUE, description="Give both p and q, or neither")
    q: int | None = Field(None, ge=2, lt=rsa.MAX_PRIME_VALUE)
    prime_bits: int = Field(8, ge=rsa.MIN_PRIME_BITS, le=rsa.MAX_PRIME_BITS, description="Size of random primes when p, q are not given")
    e: int | None = Field(None, ge=3)
    seed: int | None = Field(None, ge=0, lt=2**31 - 1)
    eve: RsaEveRequest | None = None


class RsaKey(BaseModel):
    n: int
    e: int | None = None
    d: int | None = None


class RsaBlock(BaseModel):
    index: int
    m: int
    char: str | None
    c: int
    received_c: int
    tampered: bool
    decrypted_m: int
    decrypted_char: str | None
    ok: bool


class RsaFactoring(BaseModel):
    attempted: bool
    factored: bool | None = None
    recovered_factors: list[int] | None = None
    steps_used: int | None = None
    max_steps: int | None = None
    worst_case_steps: int | None = None
    elapsed_ms: float | None = None
    recovered_d: int | None = None
    recovered_message: str | None = None


class RsaShorAttempt(BaseModel):
    a: int | None
    outcome: str  # factored | no_period | odd_period | trivial_root | lucky_gcd | even
    measured: int | None = None
    phase_bits: int | None = None
    phase: float | None = None
    period: int | None = None


class RsaShor(BaseModel):
    attempted: bool
    too_big: bool | None = None
    factored: bool | None = None
    n_bits: int | None = None
    max_bits: int | None = None
    qubits: int | None = None
    recovered_factors: list[int] | None = None
    attempts: list[RsaShorAttempt] | None = None
    elapsed_ms: float | None = None
    recovered_d: int | None = None
    recovered_message: str | None = None


class RsaTamper(BaseModel):
    block_index: int
    original_c: int
    tampered_c: int
    bob_got_m: int
    bob_got_char: str | None
    expected_m: int
    detected_by_protocol: bool


class RsaEveResult(BaseModel):
    intercepted_ciphertext: list[int] | None
    detected_by_protocol: bool
    protocol_error_rate: float
    factoring: RsaFactoring
    quantum: RsaShor
    tamper: RsaTamper | None


class RsaRunResponse(BaseModel):
    seed: int
    p: int
    q: int
    n: int
    n_bits: int
    phi: int
    e: int
    d: int
    public_key: RsaKey
    private_key: RsaKey
    message: str
    blocks: list[RsaBlock]
    plaintext_blocks: list[int]
    ciphertext: list[int]
    received_ciphertext: list[int]
    decrypted_blocks: list[int]
    decrypted_message: str
    round_trip_ok: bool
    eve: RsaEveResult | None


@app.post("/api/rsa/run", response_model=RsaRunResponse)
def rsa_run(req: RsaRunRequest):
    eve = req.eve
    try:
        return rsa.run_rsa(
            req.message,
            p=req.p,
            q=req.q,
            prime_bits=req.prime_bits,
            e=req.e,
            seed=req.seed,
            eve_intercept=bool(eve and eve.intercept),
            eve_factor=bool(eve and eve.factor),
            max_steps=eve.max_steps if eve else rsa.DEFAULT_MAX_STEPS,
            tamper_block=eve.tamper_block if eve else None,
            eve_shor=bool(eve and eve.shor),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# Serve the built React site (frontend/dist) from the same server, if it has been built.
_dist = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="site")
