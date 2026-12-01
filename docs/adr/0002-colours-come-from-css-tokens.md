# 0002. Colours come from the CSS tokens

Status: accepted
Date: 2026-12-01

## Context
Components repeated the `:root` tokens as hex literals: ink 10 times, the error red 7 times, plus others. A palette change would have missed most of them.

## Decision
- HTML styles use `var(--token)`.
- Places that need a raw value (SVG attributes, Recharts props, character art tied to the glasses colours) import it from `frontend/src/colors.js`, which mirrors the tokens.
- One-off art shades (skin, hair, chart purples) stay as literals where they are used.

## Consequences
A token change is made in `index.css`, and in `colors.js` if the token is mirrored there.

## Enforced by
`frontend/tests/colors.test.js` fails if a value in `colors.js` differs from its token in `index.css`.
