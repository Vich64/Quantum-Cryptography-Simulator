import { INK } from '../colors.js'

export const sym = (f) => (f === 'x' ? '×' : '+')

/** A photon drawn as a short line: + filter → | (0) or — (1); × filter → / (0) or \ (1). */
export function Photon({ filter, bit, size = 20, color = INK, width = 2.4, title }) {
  if (filter == null || bit == null) return null
  const angle = filter === '+' ? (bit ? 0 : 90) : bit ? 135 : 45
  const rad = (angle * Math.PI) / 180
  const c = size / 2
  const r = size * 0.38
  const dx = r * Math.cos(rad)
  const dy = r * Math.sin(rad)
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" className="inline-block align-middle"
      aria-label={title || `bit ${bit} on the ${sym(filter)} filter`}>
      <line x1={c - dx} y1={c + dy} x2={c + dx} y2={c - dy} stroke={color} strokeWidth={width} strokeLinecap="round" />
    </svg>
  )
}
