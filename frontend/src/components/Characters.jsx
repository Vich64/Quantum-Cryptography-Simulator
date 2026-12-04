import { Icon } from './Icons.jsx'
import { sym } from './Photon.jsx'

const NAMES = { alice: 'Alice', bob: 'Bob', eve: 'Eve the spy' }

import { CROSS, PLUS } from '../colors.js'

const PHOTO = { alice: 'alice.jpg', bob: 'bob.jpg', eve: 'eve.jpg' }

/** The three characters, as round photos. */
export function Avatar({ who, size = 56 }) {
  return (
    <img src={`${import.meta.env.BASE_URL}characters/${PHOTO[who]}`} alt={NAMES[who]} width={size} height={size}
      className={`avatar ${who}`} style={{ width: size, height: size }} draggable={false} />
  )
}

/** A character saying something in a speech bubble. */
export function Bubble({ who, children, size = 48 }) {
  return (
    <div className="flex gap-3 items-start">
      <Avatar who={who} size={size} />
      <div className={`bubble ${who}`}>
        <div className="bubble-name">{NAMES[who]}</div>
        {children}
      </div>
    </div>
  )
}

const GLASS_COLOR = { '+': PLUS, x: CROSS }

/** Magic glasses: "+" glasses (blue) and "×" glasses (orange). Scientists call them filters or bases. */
export function Glasses({ filter, size = 44, label = true }) {
  const col = GLASS_COLOR[filter]
  return (
    <span className="inline-flex flex-col items-center leading-none align-middle">
      <svg width={size} height={size * 0.5} viewBox="0 0 48 24" role="img" aria-label={`${sym(filter)} glasses`}>
        <path d="M21 11 Q24 7 27 11" stroke={col} strokeWidth="2.5" fill="none" />
        <path d="M3 10 L0 7 M45 10 L48 7" stroke={col} strokeWidth="2.5" />
        {[12, 36].map((x) => (
          <g key={x}>
            <circle cx={x} cy="12" r="9.5" fill="#fff" stroke={col} strokeWidth="2.5" />
            <text x={x} y="16.5" textAnchor="middle" fontSize="13" fontWeight="700" fill={col}>{sym(filter)}</text>
          </g>
        ))}
      </svg>
      {label && size >= 40 && <span className="text-[10px] font-bold mt-0.5" style={{ color: col }}>{sym(filter)} glasses</span>}
    </span>
  )
}

/** Compact glasses marker for tables: a big coloured + or ×. */
export function GlassTag({ filter }) {
  if (!filter) return null
  return <span className={`gtag ${filter === 'x' ? 'x' : 'p'}`} aria-label={`${sym(filter)} glasses`}>{sym(filter)}</span>
}

/** A photon nobody has looked at yet: a glowing ball with a question mark. */
export function Mystery({ size = 34, label = '?' }) {
  return <span className="mystery" style={{ width: size, height: size, fontSize: size * 0.45 }} aria-label="photon not read yet">{label}</span>
}

export function Stars({ n = 0, max = 3, size = 16 }) {
  return (
    <span className="stars" role="img" aria-label={`${n} of ${max} stars`}>
      {Array.from({ length: max }, (_, i) => <Icon key={i} name="star" fill size={size} className={i < n ? 'on' : ''} />)}
    </span>
  )
}

export function Celebrate({ stars, title, children }) {
  return (
    <div className="text-center py-4 pop">
      <div className="text-[15px] muted font-semibold">Mission complete</div>
      <div className="text-[30px] font-extrabold tracking-tight leading-none text-[var(--ink-strong)] mt-1 mb-3">{title}</div>
      <Stars n={stars} size={38} />
      <div className="text-[16px] mt-3 max-w-md mx-auto">{children}</div>
    </div>
  )
}
