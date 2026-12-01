Build the Classical RSA Encrypt & Decrypt simulation (with Eve as an attacker) for our Quantum Cryptography Simulator (BB84) project.

Project Context & Rules:
- Backend: FastAPI + Pydantic in `backend/main.py`, pure simulation modules in `backend/` (like `backend/bb84.py`, with no web framework code), tests in `backend/tests/` run with `pytest`. Map `ValueError` from simulation logic to HTTP 422.
- Frontend: React 19 + Vite 8 + Tailwind CSS 4 (plain JS/JSX, no TypeScript). Shared state lives in `frontend/src/App.jsx`, and screens follow a two-panel layout (`Left` controls + `Screen` visual) rendered through `Chrome.jsx`.
- Style & Tone: Use kid-friendly wording up front (e.g., "open padlock" for public key `(n, e)`, "secret key" for `d`, "mistakes" for errors) and keep technical crypto/math terms in "grown-up words" sections/toggles.
- Do NOT change `backend/bb84.py` or its RNG draw order so existing BB84 tests and seeds stay deterministic. Another teammate will build the side-by-side RSA vs. BB84 comparison view using the data produced here.

Requirements:
1. `backend/rsa.py`:
   - Pure Python RSA key generation, encryption, and decryption with optional `seed` for reproducible runs.
   - Support small educational primes (e.g., `p=11, q=13`) and larger prime sizes, validating that `p` and `q` are distinct primes and `n = p * q` is large enough for each message block (`m < n`).
   - Encrypt message blocks with `c = m^e mod n` and decrypt with `m = c^d mod n`.
   - Include an Eve attacker simulation supporting:
     - Passive ciphertext interception (`intercepted_ciphertext`) with `detected_by_protocol: false` (0% protocol disturbance/errors).
     - Bounded factoring attempt (`max_steps` / `elapsed_ms`) to try recovering `p` and `q` from `n`, returning `factored`, `recovered_factors`, `steps_used`, and `elapsed_ms`.
     - Optional single-block tampering (`tamper_block`) to show what happens if Eve alters a ciphertext block without a quantum spy alarm.
2. `backend/main.py` & `backend/tests/test_rsa.py`:
   - Expose `POST /api/rsa/run` with Pydantic request/response validation.
   - Add pytest tests for round-trip encrypt/decrypt, 422 validation errors, deterministic seeds, and Eve's interception/factoring/tamper behaviors.
3. Frontend (`frontend/src/components/RsaLab.jsx` + `App.jsx` / `Chrome.jsx` wiring):
   - Build a two-panel `RsaLeft` + `RsaScreen` view showing Key Setup -> Encrypt -> Transmit -> Decrypt, an "Eve's Corner" panel showing Eve's interception/factoring/tamper outcome, and a "grown-up words" toggle.
   - Save the latest `rsaRun` output in `App.jsx` so the teammate's comparison screen can read it directly.

Start by defining the request/response schemas and implementing `backend/rsa.py` and `backend/tests/test_rsa.py`.