"""Classical (textbook) RSA, simulated in pure Python, with Eve as an attacker.

Used as the classical counterpart of bb84.py. No web framework code lives here.

Kid words  ->  grown-up words
  open padlock (anyone can snap it shut)  ->  public key (n, e)
  secret key (only Bob can open it)       ->  private exponent d
  locking a number                        ->  encryption  c = m^e mod n
  unlocking a number                      ->  decryption  m = c^d mod n

Message encoding: the message is turned into UTF-8 bytes and every byte (0-255) is one block m.
Each block must satisfy m < n, so tiny keys such as p=11, q=13 (n=143) only fit bytes below 143
(plain ASCII is fine). This is textbook RSA with no padding, on purpose, for teaching.

Eve:
  - intercept: she copies the ciphertext. Nothing in RSA notices: 0 % disturbance, no alarm.
  - factor:    she tries to split n back into p and q (trial division, bounded by max_steps).
               If she succeeds she rebuilds d and reads the message.
  - tamper:    she changes one ciphertext block (c -> (c + 1) mod n). Bob unlocks junk for that
               block, and again nothing raises an alarm.
  - shor:      quantum Eve runs Shor's algorithm (shor.py, a real Qiskit simulation) to factor n.
               Only small locks (n < 256) can be simulated; a large quantum computer would not have
               that limit. Still no alarm: RSA cannot notice a quantum attacker either.
"""

from __future__ import annotations

import math
import random
import secrets
import time

import shor

MIN_PRIME_BITS, MAX_PRIME_BITS = 4, 32
MAX_PRIME_VALUE = 2**32  # largest p or q accepted from the user
DEFAULT_MAX_STEPS = 100_000
MAX_FACTOR_STEPS = 2_000_000
E_CANDIDATES = (65537, 17, 7, 5, 3)

# The small worked example (p=11, q=13 -> n=143, phi=120, e=7, d=103).
SMALL_EXAMPLE = {"p": 11, "q": 13, "e": 7}

# Deterministic Miller-Rabin bases: correct for every n < 3.3 * 10^24, far beyond what we use.
_MR_BASES = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)


# ---------------------------------------------------------------------------
# Number theory helpers
# ---------------------------------------------------------------------------

def is_prime(n: int) -> bool:
    """Deterministic Miller-Rabin primality test (exact for all n we accept)."""
    if n < 2:
        return False
    for p in _MR_BASES:
        if n % p == 0:
            return n == p
    d, s = n - 1, 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for a in _MR_BASES:
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def generate_prime(bits: int, rng: random.Random, avoid: int | None = None) -> int:
    """Random prime with exactly `bits` bits (top bit set), different from `avoid`."""
    if not MIN_PRIME_BITS <= bits <= MAX_PRIME_BITS:
        raise ValueError(f"prime_bits must be between {MIN_PRIME_BITS} and {MAX_PRIME_BITS}")
    while True:
        candidate = rng.getrandbits(bits) | (1 << (bits - 1)) | 1
        if candidate != avoid and is_prime(candidate):
            return candidate


def choose_e(phi: int) -> int:
    """Pick the public exponent: the usual 65537 if it fits, else the next small valid choice."""
    for e in E_CANDIDATES:
        if 1 < e < phi and math.gcd(e, phi) == 1:
            return e
    for e in range(3, phi, 2):
        if math.gcd(e, phi) == 1:
            return e
    raise ValueError(f"no valid public exponent e exists for phi={phi}; pick bigger primes")


def make_keys(p: int, q: int, e: int | None = None) -> dict:
    """Build an RSA key pair from two distinct primes, validating everything."""
    for name, v in (("p", p), ("q", q)):
        if not is_prime(v):
            raise ValueError(f"{name}={v} is not a prime number")
        if v >= MAX_PRIME_VALUE:
            raise ValueError(f"{name} must be smaller than {MAX_PRIME_VALUE}")
    if p == q:
        raise ValueError("p and q must be two different primes")
    n = p * q
    phi = (p - 1) * (q - 1)
    if e is None:
        e = choose_e(phi)
    elif not 1 < e < phi:
        raise ValueError(f"e must be between 2 and phi-1 = {phi - 1}")
    elif math.gcd(e, phi) != 1:
        raise ValueError(f"e={e} shares a factor with phi={phi}; choose another e")
    d = pow(e, -1, phi)
    return {"p": p, "q": q, "n": n, "phi": phi, "e": e, "d": d}


def encrypt_block(m: int, e: int, n: int) -> int:
    if not 0 <= m < n:
        raise ValueError(f"block {m} does not fit: every block must be smaller than n={n}")
    return pow(m, e, n)


def decrypt_block(c: int, d: int, n: int) -> int:
    return pow(c, d, n)


def message_to_blocks(message: str) -> list[int]:
    return list(message.encode("utf-8"))


def blocks_to_message(blocks: list[int]) -> str:
    """Turn decrypted blocks back into text. Blocks that are not bytes (>= 256) become '?'."""
    return bytes(b if 0 <= b < 256 else 0x3F for b in blocks).decode("utf-8", errors="replace")


def printable(b: int) -> str | None:
    return chr(b) if 32 <= b < 127 else None


# ---------------------------------------------------------------------------
# Eve
# ---------------------------------------------------------------------------

def factor_attempt(n: int, max_steps: int = DEFAULT_MAX_STEPS) -> dict:
    """Eve tries trial division (2, 3, 5, 7, 9, ...) up to sqrt(n), giving up after max_steps tries."""
    if max_steps < 1:
        raise ValueError("max_steps must be at least 1")
    start = time.perf_counter()
    limit = math.isqrt(n)
    steps = 0
    found = None
    divisor = 2
    while divisor <= limit and steps < max_steps:
        steps += 1
        if n % divisor == 0:
            found = divisor
            break
        divisor = 3 if divisor == 2 else divisor + 2
    elapsed_ms = (time.perf_counter() - start) * 1000
    # Roughly how many tries a full search could need (odd numbers up to sqrt(n)).
    worst_case_steps = max(1, limit // 2 + 1)
    return {
        "attempted": True,
        "factored": found is not None,
        "recovered_factors": sorted([found, n // found]) if found else None,
        "steps_used": steps,
        "max_steps": max_steps,
        "worst_case_steps": worst_case_steps,
        "elapsed_ms": elapsed_ms,
    }


# ---------------------------------------------------------------------------
# Full run
# ---------------------------------------------------------------------------

def run_rsa(
    message: str,
    p: int | None = None,
    q: int | None = None,
    prime_bits: int = 8,
    e: int | None = None,
    seed: int | None = None,
    eve_intercept: bool = False,
    eve_factor: bool = False,
    max_steps: int = DEFAULT_MAX_STEPS,
    tamper_block: int | None = None,
    eve_shor: bool = False,
) -> dict:
    """Run one RSA exchange: Bob makes keys, Alice locks the message, Eve may attack, Bob unlocks.

    p and q: give both (fixed primes) or neither (random primes of `prime_bits` bits from `seed`).
    Eve is active when any of eve_intercept, eve_factor or tamper_block is set.
    """
    if not message:
        raise ValueError("message must not be empty")
    if (p is None) != (q is None):
        raise ValueError("give both p and q, or neither")

    seed = secrets.randbelow(2**31 - 1) if seed is None else int(seed)
    rng = random.Random(seed)

    # 1. Key setup (Bob)
    if p is None:
        p = generate_prime(prime_bits, rng)
        q = generate_prime(prime_bits, rng, avoid=p)
    keys = make_keys(int(p), int(q), e)
    n, e, d = keys["n"], keys["e"], keys["d"]

    # 2. Encrypt (Alice locks every block with the open padlock)
    blocks = message_to_blocks(message)
    too_big = [m for m in blocks if m >= n]
    if too_big:
        raise ValueError(
            f"n={n} is too small for this message: block {max(too_big)} needs n > {max(too_big)}. "
            "Use bigger primes or plain letters."
        )
    ciphertext = [encrypt_block(m, e, n) for m in blocks]

    # 3. Transmit (Eve may copy or change blocks on the way)
    received = list(ciphertext)
    if tamper_block is not None:
        if not 0 <= tamper_block < len(blocks):
            raise ValueError(f"tamper_block must be between 0 and {len(blocks) - 1}")
        received[tamper_block] = (ciphertext[tamper_block] + 1) % n

    # 4. Decrypt (Bob unlocks with his secret key)
    decrypted = [decrypt_block(c, d, n) for c in received]
    decrypted_message = blocks_to_message(decrypted)

    block_rows = [
        {
            "index": i,
            "m": m,
            "char": printable(m),
            "c": ciphertext[i],
            "received_c": received[i],
            "tampered": received[i] != ciphertext[i],
            "decrypted_m": decrypted[i],
            "decrypted_char": printable(decrypted[i]),
            "ok": decrypted[i] == m,
        }
        for i, m in enumerate(blocks)
    ]

    def crack(attack: dict) -> dict:
        """With p and q in hand, Eve rebuilds d; she can read the message only if she also copied it."""
        if attack["factored"]:
            fp, fq = attack["recovered_factors"]
            eve_d = pow(e, -1, (fp - 1) * (fq - 1))
            attack["recovered_d"] = eve_d
            if eve_intercept:
                attack["recovered_message"] = blocks_to_message([decrypt_block(c, eve_d, n) for c in ciphertext])
        return attack

    eve_active = eve_intercept or eve_factor or eve_shor or tamper_block is not None
    eve = None
    if eve_active:
        eve = {
            "intercepted_ciphertext": list(ciphertext) if eve_intercept else None,
            # RSA itself has no way to notice a copy: nothing is disturbed.
            "detected_by_protocol": False,
            "protocol_error_rate": 0.0,
            "factoring": crack(factor_attempt(n, max_steps)) if eve_factor else {"attempted": False},
            "quantum": crack(shor.shor_factor(n, seed=seed)) if eve_shor else {"attempted": False},
            "tamper": (
                {
                    "block_index": tamper_block,
                    "original_c": ciphertext[tamper_block],
                    "tampered_c": received[tamper_block],
                    "bob_got_m": decrypted[tamper_block],
                    "bob_got_char": printable(decrypted[tamper_block]),
                    "expected_m": blocks[tamper_block],
                    "detected_by_protocol": False,
                }
                if tamper_block is not None
                else None
            ),
        }

    return {
        "seed": seed,
        "p": keys["p"],
        "q": keys["q"],
        "n": n,
        "n_bits": n.bit_length(),
        "phi": keys["phi"],
        "e": e,
        "d": d,
        "public_key": {"n": n, "e": e},
        "private_key": {"n": n, "d": d},
        "message": message,
        "blocks": block_rows,
        "plaintext_blocks": blocks,
        "ciphertext": ciphertext,
        "received_ciphertext": received,
        "decrypted_blocks": decrypted,
        "decrypted_message": decrypted_message,
        "round_trip_ok": decrypted_message == message,
        "eve": eve,
    }
