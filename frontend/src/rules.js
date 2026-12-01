// Protocol and scoring rules the screens share. Plain JS (no JSX) so `node --test` can import it.

/** The spy line: above this error rate Alice and Bob throw the key away. Same value as QBER_LIMIT in backend/bb84.py. */
export const QBER_LIMIT = 0.11

/** Expected error rate in the kept bits when Eve reads a share f of photons and noise flips a share p of results. */
export function expectedQber(f, p = 0) {
  const e = f / 4 // Eve guesses the wrong glasses half the time, and Bob then reads wrong half of those times
  return e * (1 - p) + (1 - e) * p
}

// Most Eve can read and still stay under the spy line, given the channel noise p.
// expectedQber(f, p) = QBER_LIMIT  =>  f = 4(QBER_LIMIT - p) / (1 - 2p)
export function cleverEvePercent(noisePercent = 0) {
  const p = noisePercent / 100
  const f = Math.max(0, Math.min(1, (4 * (QBER_LIMIT - p)) / (1 - 2 * p)))
  return Math.floor((f * 100) / 5) * 5 // the slider moves in steps of 5
}

/** Mission 1: 6 sticks to read. */
export const mission1Stars = (right) => (right === 6 ? 3 : right >= 4 ? 2 : 1)
/** Mission 2: mistakes when tapping the matching glasses. */
export const mission2Stars = (mistakes) => (mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1)
/** Boss Quiz: 5 questions. */
export const quizStars = (score) => (score === 5 ? 3 : score >= 3 ? 2 : 1)
