# 0001. The 11% spy line is decided by the server and mirrored once in the browser

Status: accepted
Date: 2026-12-01

## Context
The 11% limit appeared as a literal in six places: `bb84.py`, `Eve.jsx`, two in `Simulator.jsx`, and two in `Missions.jsx` (one as `'22%'`). Mission 3 also re-applied the threshold in the browser instead of using the verdict the server already returns.

## Decision
- The server is the only judge: screens read `run.status` (`accepted` / `rejected` / `too_short`).
- The browser needs the value before any run (Spy Lab preview, meters, charts), so it keeps one copy: `QBER_LIMIT` in `frontend/src/rules.js`.

## Consequences
Mission 3 and the meters cannot disagree with the server. Changing the limit means editing `bb84.py` and `rules.js`, and the test below says so.

## Enforced by
`test_frontend_spy_line_matches_backend` in `backend/tests/test_bb84.py` fails if the two values differ.
