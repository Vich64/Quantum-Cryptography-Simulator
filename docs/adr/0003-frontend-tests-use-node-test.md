# 0003. Frontend tests use Node's built-in runner on plain-JS modules

Status: accepted
Date: 2026-12-01

## Context
The frontend had no tests. The one-time pad, Clever Eve % and star rules could break without any check failing. Vitest or Jest would add a dependency and configuration.

## Decision
Logic that needs testing lives in plain `.js` modules (`otp.js`, `rules.js`, `colors.js`) and is tested with `node --test` (`npm test`). Components stay untested by unit tests; the build and a manual or browser check cover them.

## Consequences
No new dependency. New pure logic goes into a `.js` module, not inside a component, so it can be tested.

## Enforced by
CI runs `npm test` (`.github/workflows/ci.yml`).
