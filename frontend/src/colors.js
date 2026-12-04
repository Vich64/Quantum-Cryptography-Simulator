// The :root colour tokens from index.css, for JS-only places that need a raw value
// (SVG attributes, Recharts props). In HTML styles use var(--token) instead.
// tests/colors.test.js fails if these drift from index.css.
export const INK = '#111111' // --ink-strong
export const INK_SOFT = '#5E5E5A' // --ink-soft
export const PLUS = '#2F6BFF' // --plus
export const CROSS = '#FF6A3D' // --cross
export const GOOD = '#0E9F6E' // --good
export const BAD = '#E0344B' // --bad
