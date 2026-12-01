import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_COMPARISON, comparisonRequests, quantumMessage, runComparison } from '../src/comparison.js'

test('no-Eve baseline uses the same message and explicitly disables quantum noise and Eve', () => {
  const requests = comparisonRequests({ ...DEFAULT_COMPARISON, message: 'HI' })
  assert.equal(requests.rsa.message, 'HI')
  assert.equal(requests.rsa.eve, undefined)
  assert.equal(requests.quantum.eve_on, false)
  assert.equal(requests.quantum.noise_percent, 0)
})

test('listening copies ciphertext without factoring; recovery scenario adds factoring', () => {
  const listening = comparisonRequests({ ...DEFAULT_COMPARISON, scenario: 'listen' })
  const attack = comparisonRequests({ ...DEFAULT_COMPARISON, scenario: 'attack', rsaSize: 'larger' })
  assert.deepEqual(listening.rsa.eve, { intercept: true, factor: false, max_steps: 10000 })
  assert.deepEqual(attack.rsa.eve, { intercept: true, factor: true, max_steps: 10000 })
  assert.equal(attack.rsa.prime_bits, 32)
  assert.equal(attack.rsa.p, undefined)
  assert.equal(listening.quantum.eve_on, true)
  assert.equal(listening.quantum.eve_percent, 100)
  assert.deepEqual(listening.quantum, attack.quantum)
})

test('unsupported text is rejected before either simulator is called', async () => {
  let calls = 0
  const api = { runRSA() { calls++ }, runBB84() { calls++ } }
  for (const message of ['', '123456789', '你好', '\n']) {
    await assert.rejects(runComparison({ ...DEFAULT_COMPARISON, message }, api), /1–8/)
  }
  assert.equal(calls, 0)
})

test('a failed side preserves the other result, and settings are captured independently', async () => {
  const settings = { ...DEFAULT_COMPARISON }
  const quantum = { status: 'accepted' }
  const result = await runComparison(settings, {
    runRSA: async () => { throw new Error('RSA endpoint unavailable') },
    runBB84: async () => quantum,
  })
  settings.message = 'CHANGED'
  assert.equal(result.rsa.error, 'RSA endpoint unavailable')
  assert.equal(result.quantum.data, quantum)
  assert.equal(result.settings.message, 'HELLO')
})

test('a failed quantum request does not discard RSA decryption', async () => {
  const result = await runComparison(DEFAULT_COMPARISON, {
    runRSA: async () => ({ decrypted_message: 'HELLO' }),
    runBB84: async () => { throw new Error('Quantum backend failed') },
  })
  assert.equal(result.rsa.data.decrypted_message, 'HELLO')
  assert.equal(result.quantum.error, 'Quantum backend failed')
})

test('rejected, unchecked and mismatching keys never encrypt the demo message', () => {
  for (const run of [
    { status: 'rejected', keys_match: true },
    { status: 'too_short', keys_match: true },
    { status: 'accepted', keys_match: false },
  ]) {
    const delivery = quantumMessage(run, 'HELLO')
    assert.equal(delivery.state, 'blocked')
    assert.equal(delivery.locked, undefined)
  }
})

test('XOR delivery requires enough key bits and recovers the same message', () => {
  const key = Array.from({ length: 40 }, (_, i) => i % 2)
  const run = { status: 'accepted', keys_match: true, alice_key: key, bob_key: key }
  const sent = quantumMessage(run, 'HELLO')
  assert.equal(sent.state, 'sent')
  assert.equal(sent.bobText, 'HELLO')
  assert.equal(sent.locked.length, 40)
  const blocked = quantumMessage({ ...run, alice_key: key.slice(0, 39) }, 'HELLO')
  assert.equal(blocked.state, 'blocked')
  assert.match(blocked.reason, /40 key bits; only 39/)
})
