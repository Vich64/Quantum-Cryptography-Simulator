import { lockMessage } from './otp.js'

export const SCENARIOS = [
  { id: 'quiet', title: 'No Eve', description: 'Start with normal delivery and no interception.' },
  { id: 'listen', title: 'Eve listens', description: 'Copy RSA ciphertext; intercept and resend BB84 photons.' },
  { id: 'attack', title: 'Eve tries to recover the secret', description: 'Also try factoring RSA. BB84 uses the same intercept-resend attack.' },
]

export const DEFAULT_COMPARISON = {
  scenario: 'quiet', message: 'HELLO', rsaSize: 'tiny', photons: 256, noise: 0,
}

// Keep these requests separate from the settings and results of the existing labs.
export function comparisonRequests(settings) {
  if (!SCENARIOS.some(({ id }) => id === settings.scenario)) throw new Error('Choose an experiment.')
  if (!/^[\x20-\x7e]{1,8}$/.test(settings.message)) {
    throw new Error('Use 1–8 English letters, numbers, spaces or punctuation for this demo.')
  }
  if (!['tiny', 'larger'].includes(settings.rsaSize)) throw new Error('Choose an RSA example.')
  if (![64, 128, 256].includes(Number(settings.photons))) throw new Error('Choose 64, 128 or 256 photons.')
  if (![0, 5, 15].includes(Number(settings.noise))) throw new Error('Choose a noise setting.')
  const eveOn = settings.scenario !== 'quiet'
  return {
    rsa: {
      message: settings.message,
      ...(settings.rsaSize === 'tiny' ? { p: 11, q: 13, e: 7 } : { prime_bits: 32 }),
      ...(eveOn ? { eve: { intercept: true, factor: settings.scenario === 'attack', max_steps: 10000 } } : {}),
    },
    quantum: {
      n_photons: Number(settings.photons), eve_on: eveOn, eve_percent: 100,
      check_percent: 25, noise_percent: Number(settings.noise),
    },
  }
}

// Keep a successful side visible if the other API is unavailable.
export async function runComparison(settings, api) {
  const bodies = comparisonRequests(settings)
  const settled = await Promise.allSettled([
    Promise.resolve().then(() => api.runRSA(bodies.rsa)),
    Promise.resolve().then(() => api.runBB84(bodies.quantum)),
  ])
  const unpack = (entry) => entry.status === 'fulfilled'
    ? { data: entry.value, error: null }
    : { data: null, error: entry.reason?.message || 'The simulation failed. Try again.' }
  return { settings: { ...settings }, rsa: unpack(settled[0]), quantum: unpack(settled[1]) }
}

export function quantumMessage(run, message) {
  if (run.status === 'rejected') return { state: 'blocked', reason: 'Key rejected: this demo will not encrypt with it.' }
  if (run.status !== 'accepted') return { state: 'blocked', reason: 'Not enough checked bits to assess this key. Send more photons.' }
  if (!run.keys_match) return {
    state: 'blocked',
    reason: 'The sample passed, but the simulator can see that the remaining keys differ. Message demo paused; real QKD needs error correction and key verification.',
  }
  const locked = lockMessage(run, message)
  if (!locked.fits) return {
    state: 'blocked',
    reason: `This message needs ${locked.need} key bits; only ${locked.keyBits} remain. Shorten the message or send more photons.`,
  }
  return { state: 'sent', ...locked }
}
