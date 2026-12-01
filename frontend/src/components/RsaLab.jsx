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
  maxSteps: 100000,
  tamperBlock: '', // '' = none, or string index '0', '1', ...
}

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
  if (s.eveIntercept || s.eveFactor || tamper !== null) {
    body.eve = {
      intercept: Boolean(s.eveIntercept),
      factor: Boolean(s.eveFactor),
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
  const cracked = Boolean(eve?.factoring?.factored)
  const badge = !eve
    ? { cls: 'idle', label: 'Eve was off' }
    : cracked
      ? { cls: 'bad', label: 'Eve cracked the lock! No alarm' }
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
    const next =
      kind === 'small'
        ? { ...settings, mode: 'small', p: '11', q: '13', e: '', eveIntercept: true, eveFactor: true, maxSteps: 100000, tamperBlock: '' }
        : { ...settings, mode: 'random', primeBits: 32, e: '', eveIntercept: true, eveFactor: true, maxSteps: 100000, tamperBlock: '' }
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
          <b>1. Silent copy:</b> Eve copied all <b>{eve.intercepted_ciphertext.length}</b> locked numbers:{' '}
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
              <b>2. Padlock cracked!</b> Eve split <b className="break-all">n = {fmtInt(run.n)}</b> into{' '}
              <b className="break-all">{fmtInt(f.recovered_factors[0])} × {fmtInt(f.recovered_factors[1])}</b> in just{' '}
              <b>{fmtInt(f.steps_used)}</b> {f.steps_used === 1 ? 'try' : 'tries'} ({f.elapsed_ms.toFixed(2)} ms).
              She rebuilt Bob's secret key <span className="bits break-all">d = {fmtInt(f.recovered_d)}</span>
              {f.recovered_message != null
                ? <> and read Alice's message: <b className="bits break-all">"{f.recovered_message}"</b>!</>
                : '. (Turn on "Copy locked numbers" so she also has the message to unlock.)'}
            </>
          ) : (
            <>
              <b>2. Padlock held!</b> Eve tried <b>{fmtInt(f.steps_used)}</b> divisors in {f.elapsed_ms.toFixed(1)} ms and gave up.
              Splitting <b className="break-all">n = {fmtInt(run.n)}</b> ({run.n_bits} bits) could take up to <b>{fmtInt(f.worst_case_steps)}</b> tries by trial division.
            </>
          )}
        </div>
      )}

      {/* 3. Tampering */}
      {t && (
        <div className="note bad text-[13px] break-words">
          <b>3. Sneaky change (tampering):</b> Eve changed block #{t.block_index + 1} from{' '}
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
          </ul>
        </section>
      )}
    </div>
  )
}
