import { useEffect, useRef, useState } from 'react'
import { runBB84, runRSA } from '../api.js'
import { DEFAULT_COMPARISON, SCENARIOS, quantumMessage, runComparison } from '../comparison.js'
import { Icon } from './Icons.jsx'
import { Stage } from './Chrome.jsx'
import './Comparison.css'

const percent = (value) => value == null ? 'Not available' : `${(value * 100).toFixed(1)}%`

function Facts({ rows }) {
  return <dl className="compare-facts">{rows.map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  ))}</dl>
}

function ResultSide({ title, icon, tone, result, children }) {
  return (
    <section className={`panel compare-side ${tone}`} aria-label={title}>
      <h3><Icon name={icon} size={24} />{title}</h3>
      {result.error ? <div className="note bad" role="alert">{result.error} Use Run comparison to retry.</div> : children}
    </section>
  )
}

function RsaResult({ run }) {
  if (!run) return null
  const eve = run.eve
  const factoring = eve?.factoring
  const recovered = factoring?.recovered_message
  return (
    <>
      <p className="compare-outcome">{run.round_trip_ok ? 'Bob recovered the message' : 'Bob’s message differs'}</p>
      <div className="compare-message bits">{run.decrypted_message}</div>
      <Facts rows={[
        ['Eve copied ciphertext?', eve?.intercepted_ciphertext ? 'Yes. Copying did not change it.' : 'No'],
        ['Factoring attempt', factoring?.attempted
          ? factoring.factored ? `Succeeded in ${factoring.steps_used.toLocaleString()} tries`
            : `Not factored within ${factoring.max_steps.toLocaleString()} tries`
          : 'Not attempted'],
        ['Did Eve recover the message?', recovered != null ? `Yes: “${recovered}”` : 'No recovery demonstrated in this experiment'],
      ]} />
      <div className={`note ${recovered != null ? 'bad' : 'info'}`}>
        {recovered != null
          ? 'Eve broke this tiny teaching key by factoring n. Bob still received the original message.'
          : factoring?.attempted
            ? 'The attempt limit was reached. This is not proof that the key is secure; even the larger example is only a teaching key.'
            : 'Copying an encrypted message is different from decrypting it. Eve needs an additional way to recover the secret.'}
      </div>
      <details className="compare-details">
        <summary>Key details and encrypted numbers</summary>
        <Facts rows={[
          ['Public key (n, e)', Number.isSafeInteger(run.n) ? `${run.n}, ${run.e}` : `${run.n_bits}-bit modulus; e = ${run.e}`],
          ['Key size in this example', `${run.n_bits} bits`],
          ['Interception alarm', 'RSA alone has no alarm for copying ciphertext'],
        ]} />
        {Number.isSafeInteger(run.n)
          ? <p className="bits compare-wrap">{run.ciphertext.join(', ')}</p>
          : <p>These numbers exceed the browser’s exact integer range. Choose the tiny key to inspect exact encrypted numbers. Encryption and decryption run on the Python server.</p>}
        <p>Alice encrypted each character using Bob’s public key. Bob used his private key to decrypt it.</p>
      </details>
    </>
  )
}

function QuantumResult({ run, message }) {
  if (!run) return null
  const delivery = quantumMessage(run, message)
  const rejected = run.status === 'rejected'
  const assessed = run.estimated_qber != null
  return (
    <>
      <p className="compare-outcome">{rejected ? 'Key rejected by the sample check' : assessed ? 'Sample check passed' : 'Too few bits to assess'}</p>
      <div className={`note ${rejected ? 'bad' : 'info'}`}>
        {rejected ? 'Too many checked bits disagree. Discard this key.'
          : assessed ? 'No error rate above the demo threshold was detected in this sample. This does not prove that Eve is absent.'
            : 'Send more photons before deciding whether to keep this key.'}
      </div>
      <Facts rows={[
        ['Photons intercepted by Eve', `${run.eve_count} of ${run.n_photons}`],
        ['Sample errors (QBER)', `${run.check_errors} / ${run.check_count} checked bits${assessed ? ` (${percent(run.estimated_qber)})` : ''}`],
        ['Demo rejection threshold', `Above ${percent(run.qber_limit)}`],
        ['Do remaining keys match?', run.keys_match ? 'Yes (visible to the simulator)' : 'No (visible to the simulator)'],
      ]} />
      <div className={`note ${delivery.state === 'sent' ? 'info' : 'warn'}`}>
        <b>Message demo: </b>{delivery.state === 'sent'
          ? <>Bob unlocked <span className="bits">“{delivery.bobText}”</span> using the matching key. This is a teaching demonstration, not a security guarantee.</>
          : delivery.reason}
      </div>
      <details className="compare-details">
        <summary>Key details{delivery.state === 'sent' ? ' and XOR message' : ''}</summary>
        <Facts rows={[
          ['Bits kept after matching bases', `${run.kept_count} (${percent(run.keep_rate)})`],
          ['Remaining bits per key', run.alice_key.length],
          ['Remaining key bits Eve knows for sure', `${run.eve_sure_key_bits} of ${run.alice_key.length} (simulator view)`],
        ]} />
        <p>Revealed sample bits have been removed. These remaining bits have not undergone privacy amplification.</p>
        <p>Alice: <span className="bits compare-wrap">{run.alice_key.join('')}</span></p>
        <p>Bob: <span className="bits compare-wrap">{run.bob_key.join('')}</span></p>
        {delivery.state === 'sent' && <p>Encrypted message bits: <span className="bits compare-wrap">{delivery.locked.join('')}</span></p>}
      </details>
    </>
  )
}

export default function Comparison() {
  const [settings, setSettings] = useState(DEFAULT_COMPARISON)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const inFlight = useRef(false)
  const resultsRef = useRef(null)
  const controlsRef = useRef(null)

  useEffect(() => {
    const panel = resultsRef.current
    // The comparison remains mounted when other labs are open. Do not move their page.
    if (!result || !panel?.getClientRects().length) return
    const stacked = window.matchMedia('(max-width: 959px)').matches
    const top = panel.getBoundingClientRect().top
    if (stacked || top < 72 || top > window.innerHeight - 180) {
      panel.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
      if (stacked) panel.focus({ preventScroll: true })
    }
  }, [result])

  function update(key, value) {
    setSettings((previous) => ({ ...previous, [key]: value }))
    setResult(null)
    setError(null)
  }

  async function submit(event) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setResult(null)
    setError(null)
    try { setResult(await runComparison(settings, { runRSA, runBB84 })) }
    catch (err) { setError(err.message) }
    finally { inFlight.current = false; setBusy(false) }
  }

  const experiment = SCENARIOS.find(({ id }) => id === settings.scenario)
  const controls = (
    <>
      <header className="compare-intro">
        <div className="compare-kicker"><Icon name="swap" /> Two ways to protect a secret</div>
        <h1 id="comparison-title">Classical vs Quantum</h1>
        <p className="muted">RSA encrypts the message here. BB84 first creates a shared key; our XOR demo then uses that key to encrypt the message.</p>
      </header>

      <form className="compare-controls" ref={controlsRef} tabIndex={-1} onSubmit={submit} aria-label="Comparison experiment">
        <fieldset disabled={busy}>
          <legend>Choose an experiment</legend>
          <div className="compare-scenarios">
            {SCENARIOS.map((scenario) => (
              <label key={scenario.id} className={`compare-scenario ${settings.scenario === scenario.id ? 'selected' : ''}`}>
                <input type="radio" name="comparison-scenario" value={scenario.id} checked={settings.scenario === scenario.id}
                  onChange={() => update('scenario', scenario.id)} />
                <span><b>{scenario.title}</b></span>
              </label>
            ))}
          </div>
          <p className="compare-scenario-description">{experiment.description}</p>
          <div className="compare-inputs compare-message-input">
            <label>Message for both demos
              <input className="field" value={settings.message} maxLength={8} required aria-describedby="compare-message-help"
                onChange={(e) => update('message', e.target.value)} />
              <span id="compare-message-help">1–8 English letters, numbers or punctuation.</span>
            </label>
          </div>
          <div className="compare-run">
            <button className="pill" type="submit">{busy ? 'Running both simulations…' : 'Run comparison'}</button>
            <span>{settings.photons} photons · {settings.noise}% noise · {settings.rsaSize === 'tiny' ? 'Tiny RSA key' : 'Larger RSA key'}</span>
          </div>
          <details className="compare-details compare-settings">
            <summary>Simulation settings</summary>
            <div className="compare-inputs">
            <label>RSA teaching key
              <select className="field" value={settings.rsaSize} onChange={(e) => update('rsaSize', e.target.value)}>
                <option value="tiny">Tiny: 11 × 13</option><option value="larger">Larger: two 32-bit primes</option>
              </select>
            </label>
            <label>BB84 photons
              <select className="field" value={settings.photons} onChange={(e) => update('photons', Number(e.target.value))}>
                {[64, 128, 256].map((n) => <option key={n} value={n}>{n} photons</option>)}
              </select>
            </label>
            <label>BB84 channel noise
              <select className="field" value={settings.noise} onChange={(e) => update('noise', Number(e.target.value))}>
                <option value={0}>Off (0%)</option><option value={5}>5% bit-flip chance</option><option value={15}>15% bit-flip chance</option>
              </select>
            </label>
          </div>
          </details>
          <p className="compare-settings-hint">BB84 checks 25% of matched bits. RSA factoring has a 10,000-try limit.</p>
        </fieldset>
        {error && <p className="note bad" role="alert">{error}</p>}
      </form>
    </>
  )
  const screen = (
    <div className="screen-pad compare-board">
      <section className="compare-results" ref={resultsRef} tabIndex={-1} aria-labelledby="compare-results-title" aria-busy={busy}>
        <div className="compare-results-heading">
          <h2 id="compare-results-title">Experiment results</h2>
          <button type="button" className="btn-ghost-dark compare-edit" onClick={() => {
            controlsRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
            controlsRef.current?.focus({ preventScroll: true })
          }}>Edit experiment</button>
        </div>
        <p role="status">{busy ? 'Running RSA and BB84. Results will appear here.'
          : result ? `${experiment.title} complete${result.rsa.error || result.quantum.error ? ' with an API error. Retry using Run comparison.' : '. Results below come from this run.'}`
            : 'Choose an experiment and press Run comparison to see what Bob and Eve learn.'}</p>
        {!result && !busy && <div className="compare-columns compare-empty">
          <section className="panel compare-side classical">
            <h3><Icon name="lock" size={24} /> RSA results</h3>
            <p>See Bob's message, whether Eve copied it, and whether she recovered the secret.</p>
          </section>
          <section className="panel compare-side quantum">
            <h3><Icon name="photon" size={24} /> BB84 results</h3>
            <p>See the sampled errors, the key decision, and whether Bob can unlock the message.</p>
          </section>
        </div>}
        {result && <>
          <p className="muted">Message: <b className="bits">“{result.settings.message}”</b> · {result.settings.photons} photons · {result.settings.noise}% noise</p>
          <div className="compare-columns">
            <ResultSide title="RSA results" icon="lock" tone="classical" result={result.rsa}><RsaResult run={result.rsa.data} /></ResultSide>
            <ResultSide title="BB84 results" icon="photon" tone="quantum" result={result.quantum}>
              <QuantumResult run={result.quantum.data} message={result.settings.message} />
            </ResultSide>
          </div>
        </>}
      </section>
      <details className="compare-details compare-explainer">
        <summary>How each demo works</summary>
        <div className="compare-columns" aria-label="How each demo works">
        <section className="panel compare-side classical">
          <h2><Icon name="lock" size={24} /> Classical · RSA</h2>
          <ol className="compare-flow">
            <li><b>Bob makes a key pair.</b> He shares the public key and keeps the private key.</li>
            <li><b>Alice locks the message.</b> She encrypts it with Bob’s public key.</li>
            <li><b>The encrypted numbers travel.</b> Eve can copy them without changing them.</li>
            <li><b>Bob unlocks the message.</b> His private key lets him decrypt it.</li>
          </ol>
        </section>
        <section className="panel compare-side quantum">
          <h2><Icon name="photon" size={24} /> Quantum · BB84 + XOR</h2>
          <ol className="compare-flow">
            <li><b>Alice prepares photons.</b> Bob measures them using randomly chosen bases.</li>
            <li><b>They compare bases publicly.</b> Only bits with matching bases are kept.</li>
            <li><b>They check some bits.</b> Too many errors mean the key is rejected.</li>
            <li><b>The demo locks a message.</b> Matching remaining key bits are used with XOR.</li>
          </ol>
        </section>
      </div>
      </details>
      <details className="compare-details compare-explainer">
        <summary>What should you notice?</summary>
        <section className="compare-notes" aria-labelledby="compare-takeaway">
        <h2 id="compare-takeaway">What should you notice?</h2>
        <p><b>Copying is not decrypting.</b> RSA ciphertext can be copied silently. In our BB84 attack, Eve measures and resends photons, which can introduce errors. These are different actions on different kinds of data.</p>
        <p><b>An error is evidence, not a verdict about Eve.</b> Noise also creates errors. Small samples can miss an attack. The 11% line is this demo’s decision rule, not a complete security proof.</p>
        <details className="compare-details">
          <summary>Teaching limits and presentation notes</summary>
          <ul>
            <li>RSA here uses tiny keys and no padding. Real RSA encryption uses secure encoding such as OAEP. A bounded trial-division failure does not establish security.</li>
            <li>BB84 distributes a key; it does not directly encrypt the message. Real QKD also needs authenticated classical communication, error correction, key verification and privacy amplification. This app does not implement those security steps.</li>
            <li>The simulator can inspect both keys and Eve’s knowledge. Alice and Bob would not have this complete view during a real exchange.</li>
            <li>A sufficiently capable quantum computer running Shor’s algorithm threatens RSA. You can watch a simulated Shor run break a small lock in the RSA Lab. RSA does not represent every classical or post-quantum method.</li>
          </ul>
          <p>Read more: <a href="https://quantum.cloud.ibm.com/learning/en/modules/computer-science/quantum-key-distribution" target="_blank" rel="noreferrer">IBM: quantum key distribution</a> · <a href="https://www.rfc-editor.org/rfc/rfc8017.html" target="_blank" rel="noreferrer">RSA encryption specification</a></p>
        </details>
      </section>
      </details>
    </div>
  )
  return (
    <section className="comparison" aria-labelledby="comparison-title">
      <Stage left={controls} screen={screen} />
    </section>
  )
}
