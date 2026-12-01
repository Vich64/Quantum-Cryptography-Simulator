# Project Context: Quantum Cryptography Simulator (BB84)

> Short reference for developers and AI assistants working on this repo.
> For user-facing docs, see `README.md`.

## 1. What it is
A game-style educational web app that teaches the **BB84 quantum key distribution protocol** to complete beginners. It was built as a Team 6 project for the Quantum Computing course at CADT.
- Kid-friendly metaphors: a photon is a **"light stick"**, a basis/filter is **"magic glasses"** (`+` or `×`), a bit is a **"number"**, and the error rate (QBER) counts **"mistakes"**.
- Real quantum simulation: every photon is a real 1-qubit **Qiskit** circuit run on **Qiskit Aer**.

## 2. Tech stack
| Layer | Location | Tech |
|---|---|---|
| Quantum logic | `backend/bb84.py` | Python 3.10+, Qiskit ≥1.2, Qiskit Aer (stabilizer method), NumPy |
| API | `backend/main.py` | FastAPI + Pydantic, Uvicorn |
| Tests | `backend/tests/test_bb84.py` | pytest + FastAPI TestClient (httpx) |
| Frontend | `frontend/` | React 19, Vite 8, Tailwind CSS 4, Recharts 3 (plain JS/JSX, no TypeScript) |
| Persistence | browser | `localStorage` only (`qcs-stars-v1`, `qcs-story-done-v1`); no database, no accounts |

## 3. Directory map
```
backend/
  bb84.py            core simulation (no web code)
  main.py            FastAPI app; also serves frontend/dist at "/" if built
  requirements.txtN
  tests/test_bb84.py 17 tests (protocol correctness + API)
frontend/
  vite.config.js     dev server :5173, proxies /api -> http://localhost:8000
  src/
    main.jsx         React entry
    App.jsx          root: ALL shared state, tab routing, API calls (doRun, doSweep)
    api.js           fetch wrappers; base URL = VITE_API_URL or same origin
    otp.js           one-time pad: textToBits, bitsToText, xorBits, lockMessage
    index.css        all styles (Tailwind + custom)
    components/
      Chrome.jsx     layout shell: AREA map, TopBar, Stage, StatusTablet, Inspector, Footer
      Home.jsx       Home page, LearnPath (story → missions → quiz), LabTabs
      Story.jsx      7-page comic (StoryLeft / StoryScreen)
      Missions.jsx   4 missions m1–m4 with stars + unlocking (largest file)
      Simulator.jsx  "Photon Lab": step-by-step BB84 (SimLeft / SimScreen), STEPS, STATUS, pct()
      Eve.jsx        "Spy Lab": eavesdropper, noise, spy map, sweep chart, cleverEvePercent()
      Quiz.jsx       5-question boss quiz, quizStars()
      Characters.jsx Avatar, Bubble, Glasses, GlassTag, Stars, Celebrate, Mystery
      Photon.jsx     Photon / GlowPhoton SVGs, sym() ('x' → '×')
      Icons.jsx      SVG icon set
```

## 4. Simulation model (`bb84.py`)
Bases are encoded as `0 = "+"` and `1 = "x"`. The API and frontend use the strings `"+"` / `"x"` (`TO_BASIS` in `main.py` converts between them).

Per-photon circuit (`photon_circuit`), with 1 qubit and 2 classical bits (clbit 0 = Bob, clbit 1 = Eve):
1. **Alice:** `X` if bit = 1, then `H` if basis = ×.
2. **Eve** (intercept-resend, optional): `H?` → measure into clbit 1 → `H?` (re-sends in her own basis).
3. **Bob:** `H` if basis = ×, then **noise** `X` with probability p, then measure into clbit 0.

`run_bb84(n, eve_fraction, check_fraction, noise_fraction, seed, alice_bits?, alice_bases?, bob_bases?)`:
- Uses a seeded NumPy RNG. The seed is random if not given, and it is always returned in the result, so runs are reproducible.
- Eve reads exactly `round(eve_fraction * n)` randomly chosen photons, each with a random basis.
- All circuits run in **one batch** with `shots=1` and `memory=True`.
- **Sifting:** keep photons where Alice's and Bob's bases match (≈50%).
- **Check sample:** `check_fraction` of the kept bits (at least 1, at most kept − 1) is revealed and used to estimate QBER. The rest become the key.
- **Status:** `too_short` (no check bits) | `accepted` (QBER ≤ `QBER_LIMIT` = 0.11) | `rejected`.
- **Eve estimate:** `estimated_eve_fraction = min(1, 4·QBER)`, with a range from the Wilson interval × 4.
- Also returns `eve_key_bits_read`, `eve_known_key_bits` and `eve_sure_key_bits`, plus a per-photon list (`alice_bit`, `alice_filter`, `eve_read`, `eve_filter`, `eve_bit`, `eve_changed`, `bob_filter`, `bob_bit`, `same_filter`, `is_check`, `in_key`, `noise_flip`, `error`, `eve_caught`).

Other functions in `bb84.py`:
- `expected_qber(f, p) = e(1−p) + (1−e)p` with `e = f/4` (theory curve).
- `run_sweep()`: 11 runs with Eve at 0…100%, `check_fraction=0`, seeds `seed+k`.
- `measure_once()`: one photon, one unseeded shot (shows the coin flip from wrong glasses).
- `circuit_text()`: ASCII drawing of a circuit.
- `SLIDE12_EXAMPLE`: fixed 8-photon example whose kept key is `0 0 1 0 1`.

## 5. API (`main.py`)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/run` | body: `n_photons` (8–256), `eve_on`, `eve_percent` (0–100), `check_percent` (10–50), `noise_percent` (0–25), `seed?`, `preset?` (`"slide12"`), optional `alice_bits` / `alice_filters` / `bob_filters` (all lists must have the same length, which overrides `n_photons`) |
| GET | `/api/sweep` | `n_photons` (50–1000), `seed?`, `noise_percent` |
| GET | `/api/measure` | `bit`, `alice_filter`, `bob_filter` → `{bob_bit}` |
| GET | `/api/circuit` | `alice_bit`, `alice_filter`, `bob_filter`, `eve_filter?` → `{circuit}` |
| GET | `/api/health` | status + Qiskit / Aer versions |

- CORS origins come from the `ALLOWED_ORIGINS` env var (comma-separated; default `http://localhost:5173`).
- Validation errors return HTTP 422. `ValueError` from `bb84` is mapped to 422.

## 6. Frontend architecture
- **State lives in `App.jsx`** and is passed down as props. There is no router and no global store. `tab` is one of `home | story | missions | quiz | simulator | eve`.
- `AREA` (in `Chrome.jsx`) groups tabs into the top-bar areas `home`, `learn` (story / missions / quiz) and `lab` (simulator / eve).
- Screens follow a **two-panel pattern**: an `XLeft` control panel plus an `XScreen` visual, both passed to `Stage`. The Lab tabs also show a `StatusTablet`.
- `Missions` stays **mounted but hidden** so switching tabs doesn't lose game progress.
- The Photon Lab and Spy Lab share the same `settings` and `run` state. `step` controls how far the Photon Lab has revealed the protocol: kept bits show at step ≥ 3 and errors at step ≥ 4.
- `Inspector` follows one photon. It opens when the user taps a photon-table column or a cell in the spy map (Spy Lab step 3).
- Stars are stored as `{ m1..m4, quiz: 0–3 }`, and only the best score is kept. Mission i unlocks when mission i−1 has at least 1 star.

### Features ↔ proposal
1. **Learn:** Story.
2. **Simulate:** Photon Lab, 8–256 photons, including the slide 12 example.
3. **Eavesdropping detection:** Spy Lab and Mission 3.
4. **Encrypt a message:** Mission 4, one-time pad via `otp.js`.

Extra: the Boss Quiz.

## 7. Commands (Windows / PowerShell)
```powershell
# backend setup + run
cd backend; python -m venv .venv; .venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn main:app --port 8000        # serves API (+ built site)
.venv\Scripts\python -m pytest -q                          # 17 tests should pass

# frontend
cd frontend; npm install
npm run dev     # http://localhost:5173 (needs backend on :8000)
npm run build   # outputs frontend/dist, which FastAPI then serves at http://localhost:8000
```
**Deploy:**
- Backend on Render: root `backend`, start command `uvicorn main:app --host 0.0.0.0 --port $PORT`, set `ALLOWED_ORIGINS`.
- Frontend on Vercel: root `frontend`, set `VITE_API_URL`.

## 8. Conventions & gotchas
- Keep `bb84.py` free of web code; `main.py` should only validate input and translate it into `bb84` calls.
- Filter strings are `"+"` / `"x"` (lowercase x) in data. `×` is used only for display (`sym()`).
- Noise is drawn from the RNG **only when `noise_fraction > 0`**, so noise-free runs with the same seed stay identical. Preserve this when changing the RNG order, because tests rely on determinism.
- Only Clifford gates (X, H, measure) are used, so the stabilizer simulator is exact. Adding non-Clifford gates would require changing `_SIM`'s method.
- Eve's estimate assumes every error comes from Eve, so it is too high when there is noise. The UI explains this.
- Kid-friendly wording is a product requirement. Show technical terms ("basis", "QBER", "sifting") only in the "grown-up words" sections.
- `.gitignore` excludes `node_modules/`, `frontend/dist/`, `backend/.venv/`, `__pycache__/`, `.pytest_cache/` and `.claude/`.

## 9. Known limits
- Eve has only one attack (intercept-resend).
- Noise is a simple bit flip, and there is no photon loss.
- Error correction and privacy amplification are explained but not implemented.
- The one-time pad uses 1 key bit per message bit: about 96 key bits from 256 photons, or roughly 12 characters.
- Small runs check only a few bits, so Eve can slip through by luck.
- Progress is saved per browser only; there is no leaderboard.
