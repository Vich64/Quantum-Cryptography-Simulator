import { useState } from 'react'
import { Avatar, Bubble } from './Characters.jsx'
import { Icon } from './Icons.jsx'

export const DEFAULT_RSA_SETTINGS = {
  message: 'HELLO',
  mode: 'small', // 'small' (p=11,q=13) | 'random' | 'custom'
  p: '11',
  q: '13',
  e: '',
  primeBits: 8,
  seed: '',
  eveIntercept: true,
  eveFactor: true,
  eveShor: false, // quantum Eve: Shor's algorithm, simulated for locks up to SHOR_MAX_BITS
  maxSteps: 100000,
  tamperBlock: '', // '' = none, or string index '0', '1', ...
}

// Same limit as MAX_BITS in backend/shor.py: bigger locks need too many qubits to simulate.
const SHOR_MAX_BITS = 8

export function buildRsaBody(s) {
  const body = { message: s.message }
  if (s.mode === 'small') {
    body.p = 11
    body.q = 13
    body.e = 7
  } else if (s.mode === 'custom') {
    if (s.p !== '') body.p = Number(s.p)
    if (s.q !== '') body.q = Number(s.q)
    if (s.e !== '') body.e = Number(s.e)
  } else {
    body.prime_bits = Number(s.primeBits)
    if (s.e !== '') body.e = Number(s.e)
  }
  if (s.seed !== '') body.seed = Number(s.seed)

  const tamper = s.tamperBlock === '' ? null : Number(s.tamperBlock)
  if (s.eveIntercept || s.eveFactor || s.eveShor || tamper !== null) {
    body.eve = {
      intercept: Boolean(s.eveIntercept),
      factor: Boolean(s.eveFactor),
      shor: Boolean(s.eveShor),
      max_steps: Number(s.maxSteps),
      tamper_block: tamper,
    }
  }
  return body
}

const fmtInt = (n) => (n == null ? '–' : Number(n).toLocaleString())

export function RsaStatusTablet({ run, health }) {
  if (!run) {
    return (
      <div className="text-[13px] muted">
        No message locked yet. {health ? '' : <span className="text-[var(--bad)]">The simulator backend is offline.</span>}
      </div>
    )
  }
  const cell = (k, v) => (
    <div className="bg-[var(--tint)] rounded-lg px-2 py-1.5 text-center">
      <div className="text-[11px] muted">{k}</div>
      <div className="font-extrabold text-[var(--ink-strong)] tabular-nums">{v}</div>
    </div>
  )
  const eve = run.eve
  const quantumCracked = Boolean(eve?.quantum?.factored)
  const cracked = Boolean(eve?.factoring?.factored) || quantumCracked
  const badge = !eve
    ? { cls: 'idle', label: 'Eve was off' }
    : cracked
      ? { cls: 'bad', label: quantumCracked ? 'Quantum Eve cracked the lock! No alarm' : 'Eve cracked the lock! No alarm' }
      : { cls: 'good', label: 'Lock held · 0% protocol alarm' }

  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5">
        {cell('Lock size', `${run.n_bits}b`)}
        {cell('Blocks', run.blocks.length)}
        {cell('Mistakes', '0%')}
        {cell('Spy alarm', 'None')}
      </div>
      <div className="mt-2 text-center">
        <span className={`badge ${badge.cls}`}>{badge.label}</span>
      </div>
    </div>
  )
}

export function RsaLeft({ settings, setSettings, run, busy, error, onRun }) {
  const set = (k) => (e) =>
    setSettings({ ...settings, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  function applyPreset(kind) {
    const base = { ...settings, e: '', eveIntercept: true, maxSteps: 100000, tamperBlock: '' }
    const next =
      kind === 'small'
        ? { ...base, mode: 'small', p: '11', q: '13', eveFactor: true, eveShor: false }
        : kind === 'shor'
          ? { ...base, mode: 'small', p: '11', q: '13', eveFactor: false, eveShor: true }
          : { ...base, mode: 'random', primeBits: 32, eveFactor: true, eveShor: false }
    setSettings(next)
    onRun(next)
  }

  const blockCount = new TextEncoder().encode(settings.message || '').length

  return (
    <>
      <div>
        <div className="text-[13px] text-[var(--ink-soft)]">Classical RSA Lab · Open padlock &amp; secret key</div>
        <h2>Lock a <span className="hl">classical</span> message</h2>
      </div>

      <div className="pop">
        <Bubble who="bob">
          In RSA, I give everyone an <b>open padlock</b> so they can lock messages for me, and I keep the <b>secret key</b> at home.
          There is no quantum alarm if Eve copies the locked message!
        </Bubble>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="pill" disabled={busy || !settings.message} onClick={() => onRun(settings)}>
          {busy ? 'Locking…' : <>Lock &amp; <span className="hl">send</span></>}
        </button>
        <button type="button" className="btn-ghost-dark" disabled={busy} onClick={() => applyPreset('small')}
          title="Tiny lock (p=11, q=13) that Eve cracks in 6 tries">
          <Icon name="star" size={16} /> Tiny lock (11 × 13)
        </button>
        <button type="button" className="btn-ghost-dark" disabled={busy} onClick={() => applyPreset('big')}
          title="Big 64-bit lock that stops Eve's trial division">
          <Icon name="lock" size={16} /> Big lock (32-bit primes)
        </button>
        <button type="button" className="btn-ghost-dark" disabled={busy} onClick={() => applyPreset('shor')}
          title="Tiny lock (11 × 13) attacked by a quantum Eve running Shor's algorithm">
          <Icon name="spy" size={16} /> Quantum Eve (Shor)
        </button>
      </div>

      <div className="rule" />

      <label className="block">
        Message Alice sends (1–64 chars)
        <input className="field w-full mt-1" maxLength={64} value={settings.message} onChange={set('message')} placeholder="Type a short word, e.g. HELLO" />
      </label>

      <div className="space-y-2">
        <div className="text-[13px] font-semibold text-[var(--ink-strong)]">Padlock size</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'small', label: 'Easy (11, 13)' },
            { id: 'random', label: 'Random primes' },
            { id: 'custom', label: 'Pick p & q' },
          ].map((m) => (
            <button key={m.id} type="button"
              className={settings.mode === m.id ? 'chip bg-[var(--ink-strong)] text-white cursor-pointer' : 'chip bg-[var(--tint)] text-[var(--ink-strong)] cursor-pointer'}
              onClick={() => setSettings({ ...settings, mode: m.id })}>
              {m.label}
            </button>
          ))}
        </div>

        {settings.mode === 'random' && (
          <label className="block text-[14px]">
            Prime size: <b className="text-[var(--ink-strong)]">{settings.primeBits} bits</b>{' '}
            <span className="muted">(lock ≈ {settings.primeBits * 2} bits)</span>
            <input type="range" min={4} max={32} step={2} value={settings.primeBits} onChange={set('primeBits')}
              className="w-full accent-[var(--ink-strong)]" />
          </label>
        )}

        {settings.mode === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[13px]">
              Prime p
              <input className="field w-full" inputMode="numeric" value={settings.p}
                onChange={(e) => setSettings({ ...settings, p: e.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="text-[13px]">
              Prime q
              <input className="field w-full" inputMode="numeric" value={settings.q}
                onChange={(e) => setSettings({ ...settings, q: e.target.value.replace(/\D/g, '') })} />
            </label>
          </div>
        )}
      </div>

      <div className="rule" />

      <div className="space-y-2">
        <div className="text-[13px] font-semibold text-[var(--ink-strong)] flex items-center gap-1.5">
          <Icon name="spy" size={16} /> Eve the spy
        </div>
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={settings.eveIntercept} onChange={set('eveIntercept')} className="accent-[var(--eve)] w-4 h-4" />
          Copy the locked numbers on the wire
        </label>
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={settings.eveFactor} onChange={set('eveFactor')} className="accent-[var(--eve)] w-4 h-4" />
          Try to crack the padlock (split n into p and q)
        </label>
        {settings.eveFactor && (
          <label className="block text-[13px]">
            Eve's try limit (max steps)
            <select className="field w-full mt-0.5" value={settings.maxSteps} onChange={set('maxSteps')}>
              <option value={1000}>1,000 tries (quick)</option>
              <option value={100000}>100,000 tries (default)</option>
              <option value={500000}>500,000 tries (patient)</option>
            </select>
          </label>
        )}
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" checked={settings.eveShor} onChange={set('eveShor')} className="accent-[var(--eve)] w-4 h-4 mt-1" />
          <span>
            Quantum Eve: crack it with <b>Shor's algorithm</b>
            <span className="block text-[12px] muted">A real Qiskit simulation. Only locks up to {SHOR_MAX_BITS} bits (like 11 × 13) fit in a simulator.</span>
          </span>
        </label>
        <label className="block text-[13px]">
          Secretly change one locked block (tamper)
          <select className="field w-full mt-0.5" value={settings.tamperBlock} onChange={set('tamperBlock')}>
            <option value="">No tampering</option>
            {Array.from({ length: Math.min(blockCount, 16) }, (_, i) => (
              <option key={i} value={String(i)}>Block #{i + 1} ({settings.message[i] ?? 'byte'})</option>
            ))}
          </select>
        </label>
      </div>

      <details className="text-[14px]">
        <summary className="cursor-pointer muted font-semibold">Grown-up settings</summary>
        <div className="grid grid-cols-2 gap-3 mt-2">
          <label>
            Public e (optional)
            <input className="field w-full" inputMode="numeric" placeholder="auto" value={settings.e}
              onChange={(e) => setSettings({ ...settings, e: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label>
            Seed (repeatable)
            <input className="field w-full" inputMode="numeric" placeholder="random" value={settings.seed}
              onChange={(e) => setSettings({ ...settings, seed: e.target.value.replace(/\D/g, '').slice(0, 9) })} />
          </label>
        </div>
      </details>

      {run && <div className="text-[12px] muted">Last run seed: <span className="bits">{run.seed}</span></div>}
      {error && <div className="note bad" role="alert">{error}</div>}
    </>
  )
}

const SHOR_OUTCOME = {
  factored: 'found the factors',
  no_period: 'measured phase 0: no clue, try again',
  odd_period: 'odd period: try another a',
  trivial_root: 'unlucky period: try another a',
  even: 'n is even: 2 is a factor',
}

/** Quantum Eve: what Shor's algorithm did, try by try. */
function ShorResult({ run, q, num }) {
  if (q.too_big) {
    return (
      <div className="note warn text-[13px] break-words">
        <b>{num}. Quantum Eve (Shor's algorithm):</b> this {q.n_bits}-bit lock needs {q.qubits} qubits in her circuit, more than this
        simulator handles (up to {q.max_bits}-bit locks). A big enough quantum computer would not have that limit:
        Shor's algorithm only needs time that grows <b>polynomially</b> with the key size, so even 2048-bit RSA would fall.
      </div>
    )
  }
  const last = q.attempts[q.attempts.length - 1]
  const ms = q.elapsed_ms != null ? ` (${(q.elapsed_ms / 1000).toFixed(1)} s on a simulator)` : ''
  return (
    <div className={`note ${q.factored ? 'bad' : 'warn'} text-[13px] break-words space-y-2`}>
      {q.factored ? (
        <div>
          <b>{num}. Quantum Eve cracked it with Shor's algorithm!</b> {last.outcome === 'factored'
            ? <>Her {q.qubits}-qubit circuit found that the powers of <span className="bits">a = {last.a}</span> repeat every{' '}
              <span className="bits">r = {last.period}</span> steps, and <span className="bits">gcd(a^(r/2) ± 1, n)</span> gave</>
            : <>{SHOR_OUTCOME[last.outcome]}, giving</>}{' '}
          <b className="whitespace-nowrap">{fmtInt(run.n)} = {q.recovered_factors[0]} × {q.recovered_factors[1]}</b> in {q.attempts.length}{' '}
          {q.attempts.length === 1 ? 'try' : 'tries'}{ms}. She rebuilt <span className="bits">d = {fmtInt(q.recovered_d)}</span>
          {q.recovered_message != null
            ? <> and read <b className="bits break-all">"{q.recovered_message}"</b>.</>
            : '. (Turn on "Copy locked numbers" so she also has the message.)'}
        </div>
      ) : (
        <div>
          <b>{num}. Quantum Eve didn't find the period this time</b> ({q.attempts.length} tries{ms}). Shor's algorithm is probabilistic: send again and she will usually get it.
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="text-left muted"><th className="py-0.5 pr-2">Try</th><th className="pr-2">a</th><th className="pr-2">Measured phase</th><th className="pr-2">Period r</th><th>Result</th></tr>
          </thead>
          <tbody>
            {q.attempts.map((t, i) => (
              <tr key={i} className="border-t border-[var(--line)]">
                <td className="py-0.5 pr-2">{i + 1}</td>
                <td className="bits pr-2">{t.a ?? '–'}</td>
                <td className="bits pr-2">{t.measured != null ? `${t.measured}/2^${t.phase_bits} ≈ ${t.phase.toFixed(4)}` : '–'}</td>
                <td className="bits pr-2">{t.period ?? '–'}</td>
                <td>{SHOR_OUTCOME[t.outcome]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        Still <b>no alarm</b>: RSA can't tell a quantum spy from no spy. In BB84 the photons themselves give Eve away.
      </div>
    </div>
  )
}

function EveCorner({ run }) {
  const eve = run.eve
  if (!eve) {
    return (
      <div className="panel p-4 flex items-center gap-3">
        <Avatar who="eve" size={44} />
        <div className="text-[14px] muted">
          <b>Eve's Corner:</b> Eve stayed home this round. Turn on her checkboxes on the left to watch her copy, crack, or tamper with the locked numbers.
        </div>
      </div>
    )
  }

  const f = eve.factoring
  // Number only the attacks that are shown, in order.
  const shown = [eve.intercepted_ciphertext, f?.attempted, eve.quantum?.attempted, eve.tamper].map(Boolean)
  const num = (i) => shown.slice(0, i + 1).filter(Boolean).length
  const t = eve.tamper

  return (
    <section className="panel p-4 space-y-3" aria-label="Eve's Corner" style={{ borderColor: 'color-mix(in srgb, var(--eve) 35%, transparent)' }}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <Avatar who="eve" size={44} />
          <div>
            <h4 className="m-0 text-[16px] font-extrabold text-[var(--ink-strong)]">Eve's Corner</h4>
            <div className="text-[12px] muted">What the spy saw and tried to do</div>
          </div>
        </div>
        <span className="badge idle">Protocol alarm: None (0% mistakes)</span>
      </div>

      {/* 1. Passive interception */}
      {eve.intercepted_ciphertext && (
        <div className="note warn text-[13px] break-words">
          <b>{num(0)}. Silent copy:</b> Eve copied all <b>{eve.intercepted_ciphertext.length}</b> locked numbers:{' '}
          <span className="bits break-all">{eve.intercepted_ciphertext.slice(0, 10).join(', ')}{eve.intercepted_ciphertext.length > 10 ? ', …' : ''}</span>.
          Because classical numbers can be copied without touching them, <b>Alice and Bob have no idea she listened</b>.
        </div>
      )}

      {/* 2. Bounded factoring */}
      {f?.attempted && (
        <div className={`note ${f.factored ? 'bad' : 'good'} text-[13px] break-words`}
          style={!f.factored ? { background: 'var(--tint)', borderColor: 'var(--good)' } : undefined}>
          {f.factored ? (
            <>
              <b>{num(1)}. Padlock cracked!</b> Eve split <b className="break-all">n = {fmtInt(run.n)}</b> into{' '}
              <b className="break-all">{fmtInt(f.recovered_factors[0])} × {fmtInt(f.recovered_factors[1])}</b> in just{' '}
              <b>{fmtInt(f.steps_used)}</b> {f.steps_used === 1 ? 'try' : 'tries'} ({f.elapsed_ms.toFixed(2)} ms).
              She rebuilt Bob's secret key <span className="bits break-all">d = {fmtInt(f.recovered_d)}</span>
              {f.recovered_message != null
                ? <> and read Alice's message: <b className="bits break-all">"{f.recovered_message}"</b>!</>
                : '. (Turn on "Copy locked numbers" so she also has the message to unlock.)'}
            </>
          ) : (
            <>
              <b>{num(1)}. Padlock held!</b> Eve tried <b>{fmtInt(f.steps_used)}</b> divisors in {f.elapsed_ms.toFixed(1)} ms and gave up.
              Splitting <b className="break-all">n = {fmtInt(run.n)}</b> ({run.n_bits} bits) could take up to <b>{fmtInt(f.worst_case_steps)}</b> tries by trial division.
            </>
          )}
        </div>
      )}

      {/* 3. Quantum Eve: Shor's algorithm */}
      {eve.quantum?.attempted && <ShorResult run={run} q={eve.quantum} num={num(2)} />}

      {/* 4. Tampering */}
      {t && (
        <div className="note bad text-[13px] break-words">
          <b>{num(3)}. Sneaky change (tampering):</b> Eve changed block #{t.block_index + 1} from{' '}
          <span className="bits break-all">{fmtInt(t.original_c)}</span> to <span className="bits break-all">{fmtInt(t.tampered_c)}</span>.
          Bob unlocked <span className="bits">{t.bob_got_m}</span> ({t.bob_got_char ? `"${t.bob_got_char}"` : 'junk'}) instead of{' '}
          <span className="bits">{t.expected_m}</span> — and <b>no spy alarm went off</b>!
        </div>
      )}
    </section>
  )
}

export function RsaScreen({ run }) {
  const [grownUp, setGrownUp] = useState(false)

  if (!run) {
    return (
      <div className="screen-pad space-y-4">
        <h3>How classical RSA works</h3>
        <p className="muted">
          Press <b>Lock &amp; send</b> (or try <b>Tiny lock</b> vs <b>Big lock</b>) to watch Alice lock a message with Bob's open padlock and see what Eve can do.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="panel p-3.5 space-y-1">
            <div className="font-extrabold text-[var(--ink-strong)] flex items-center gap-1.5"><Icon name="lock" size={18} /> 1. Open padlock</div>
            <p className="m-0 text-[13px] muted">Bob multiplies two secret primes into a lock number <b>n</b> and shares the open padlock <b>(n, e)</b> with everyone.</p>
          </div>
          <div className="panel p-3.5 space-y-1">
            <div className="font-extrabold text-[var(--ink-strong)] flex items-center gap-1.5"><Icon name="key" size={18} /> 2. Secret key</div>
            <p className="m-0 text-[13px] muted">Only Bob knows the secret key <b>d</b> that unlocks the padlock. Eve can copy messages silently, so safety depends on making <b>n</b> hard to split.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="screen-pad space-y-4">
      {/* Header + grown-up words toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="m-0">Key Setup → Encrypt → Transmit → Decrypt</h3>
        <button type="button" className="btn-ghost-dark text-[13px]" onClick={() => setGrownUp((g) => !g)} aria-expanded={grownUp}>
          <Icon name="book" size={15} /> {grownUp ? 'Hide grown-up words' : 'Grown-up words'}
        </button>
      </div>

      {/* 4-stage pipeline cards (2x2 so large numbers never collide across columns) */}
      <div className="grid sm:grid-cols-2 gap-2.5 text-[13px]">
        <div className="panel p-3 space-y-1 min-w-0">
          <div className="font-extrabold text-[var(--ink-strong)]">1 · Key Setup (Bob)</div>
          <div className="break-words">Open padlock: <span className="bits break-all">({fmtInt(run.n)}, {fmtInt(run.e)})</span></div>
          <div className="break-words">Secret key: <span className="bits break-all">d = {fmtInt(run.d)}</span></div>
          <div className="muted text-[12px] break-words">From primes {fmtInt(run.p)} &amp; {fmtInt(run.q)} ({run.n_bits}-bit lock)</div>
        </div>

        <div className="panel p-3 space-y-1 min-w-0">
          <div className="font-extrabold text-[var(--ink-strong)]">2 · Encrypt (Alice)</div>
          <div className="break-words">Message: <b className="bits break-all">"{run.message}"</b></div>
          <div className="muted text-[12px]">{run.blocks.length} number blocks locked with Bob's open padlock.</div>
        </div>

        <div className="panel p-3 space-y-1 min-w-0">
          <div className="font-extrabold text-[var(--ink-strong)]">3 · Transmit (Wire)</div>
          <div>
            {run.eve?.tamper
              ? <span className="text-[var(--bad)] font-bold">1 block altered by Eve!</span>
              : run.eve?.intercepted_ciphertext
                ? <span className="text-[var(--eve)] font-bold">Copied silently by Eve</span>
                : <span className="text-[var(--good)] font-bold">Arrived untouched</span>}
          </div>
          <div className="muted text-[12px]">Protocol mistakes: <b>0%</b> (no alarm)</div>
        </div>

        <div className="panel p-3 space-y-1 min-w-0">
          <div className="font-extrabold text-[var(--ink-strong)]">4 · Decrypt (Bob)</div>
          <div className="break-words">Unlocked: <b className={`bits break-all ${run.round_trip_ok ? 'text-[var(--good)]' : 'text-[var(--bad)]'}`}>"{run.decrypted_message}"</b></div>
          <div className="muted text-[12px]">{run.round_trip_ok ? 'Exact match!' : 'A block came out scrambled.'}</div>
        </div>
      </div>

      {/* Block-by-block table */}
      <div>
        <div className="text-[13px] muted mb-1.5">Each letter becomes a number <b>m</b>, gets locked into <b>c</b>, travels over the wire, and is unlocked by Bob:</div>
        <div className="overflow-x-auto">
          <table className="ptable big">
            <tbody>
              <tr>
                <th scope="row">Block</th>
                {run.blocks.map((b) => <td key={b.index}>{b.index + 1}</td>)}
              </tr>
              <tr>
                <th scope="row">Alice's letter</th>
                {run.blocks.map((b) => <td key={b.index} className="font-bold">{b.char ?? '·'}</td>)}
              </tr>
              <tr>
                <th scope="row">Number (m)</th>
                {run.blocks.map((b) => <td key={b.index} className="bits">{b.m}</td>)}
              </tr>
              <tr>
                <th scope="row">Locked (c)</th>
                {run.blocks.map((b) => <td key={b.index} className="bits kept">{b.c}</td>)}
              </tr>
              {run.eve?.tamper && (
                <tr>
                  <th scope="row">After Eve</th>
                  {run.blocks.map((b) => (
                    <td key={b.index} className={`bits ${b.tampered ? 'err' : ''}`}>{b.received_c}</td>
                  ))}
                </tr>
              )}
              <tr>
                <th scope="row">Bob unlocked</th>
                {run.blocks.map((b) => (
                  <td key={b.index} className={`bits ${!b.ok ? 'err' : ''}`}>{b.decrypted_m}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Bob's letter</th>
                {run.blocks.map((b) => (
                  <td key={b.index} className={`font-bold ${!b.ok ? 'err' : ''}`}>{b.decrypted_char ?? '?'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Eve's Corner */}
      <EveCorner run={run} />

      {/* Grown-up words */}
      {grownUp && (
        <section className="panel p-4 text-[13px] space-y-2 bg-[var(--tint)] break-words" aria-label="Grown-up words">
          <div className="font-extrabold text-[var(--ink-strong)]">For grown-ups: the RSA math &amp; how it compares to BB84</div>
          <ul className="m-0 pl-5 space-y-1">
            <li>
              <b>Key generation:</b> modulus <span className="bits break-all">n = p × q = {fmtInt(run.p)} × {fmtInt(run.q)} = {fmtInt(run.n)}</span>,
              Euler's totient <span className="bits break-all">φ(n) = (p−1)(q−1) = {fmtInt(run.phi)}</span>,
              public exponent <span className="bits break-all">e = {fmtInt(run.e)}</span> with <span className="bits">gcd(e, φ(n)) = 1</span>,
              and private exponent <span className="bits break-all">d = e⁻¹ mod φ(n) = {fmtInt(run.d)}</span>.
            </li>
            <li>
              <b>Modular exponentiation:</b> Alice computes <span className="bits">c = mᵉ mod n</span> (requiring <span className="bits">m &lt; n</span>);
              Bob computes <span className="bits">m = cᵈ mod n</span>.
            </li>
            <li>
              <b>Textbook RSA vs real RSA:</b> this lab encodes one UTF-8 byte per block with no padding so the numbers stay readable.
              Real systems use 2048+ bit keys, randomized padding (OAEP), and authentication tags (MAC / digital signatures) to detect tampering.
            </li>
            <li>
              <b>RSA vs BB84:</b> RSA relies on factoring being slow on classical computers (which a large quantum computer running Shor's algorithm could break),
              and copying ciphertext leaves <b>0% disturbance</b>. BB84 relies on quantum mechanics so eavesdropping disturbs photons and raises the error rate (QBER).
            </li>
            <li>
              <b>Shor's algorithm (quantum Eve):</b> pick a random <span className="bits">a</span> coprime to n (an a that shares a factor with n would already give the answer classically, so the lab skips those to show the quantum step). The period r of
              <span className="bits"> aˣ mod n</span> is found by quantum phase estimation of <span className="bits">U|x⟩ = |a·x mod n⟩</span>:
              the measured phase is ≈ <span className="bits">s/r</span>, and continued fractions recover r. If r is even and
              <span className="bits"> a^(r/2) ≢ −1</span>, then <span className="bits">gcd(a^(r/2) ± 1, n)</span> are the factors.
              This lab runs the semiclassical version (one control qubit, measured and reset for each of 2·log₂n phase bits,
              plus log₂n work qubits), so n = 143 needs only 9 qubits.
            </li>
          </ul>
        </section>
      )}
    </div>
  )
}
