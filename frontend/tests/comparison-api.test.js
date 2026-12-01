// Optional integration tests against a running backend:
// PowerShell: $env:COMPARISON_API_URL='http://127.0.0.1:8000'; npm.cmd test
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_COMPARISON, runComparison, quantumMessage } from '../src/comparison.js'

const base = process.env.COMPARISON_API_URL?.replace(/\/$/, '')
const api = {
  runRSA: (body) => post('/api/rsa/run', body),
  runBB84: (body) => post('/api/run', body),
}
async function post(path, body) {
  const response = await fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, seed: 7 }), signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`)
  return response.json()
}
const live = { skip: !base, timeout: 60000 }

function requireBoth(result) {
  assert.equal(result.rsa.error, null)
  assert.equal(result.quantum.error, null)
}

test('API: no Eve delivers the same message via RSA and BB84 + XOR', live, async () => {
  const result = await runComparison(DEFAULT_COMPARISON, api)
  requireBoth(result)
  assert.equal(result.rsa.data.decrypted_message, 'HELLO')
  assert.equal(result.quantum.data.estimated_qber, 0)
  assert.equal(result.quantum.data.keys_match, true)
  assert.equal(quantumMessage(result.quantum.data, 'HELLO').bobText, 'HELLO')
})

test('API: listening alone does not recover RSA plaintext; full BB84 interception raises errors', live, async () => {
  const result = await runComparison({ ...DEFAULT_COMPARISON, scenario: 'listen' }, api)
  requireBoth(result)
  assert.deepEqual(result.rsa.data.eve.intercepted_ciphertext, result.rsa.data.ciphertext)
  assert.equal(result.rsa.data.eve.factoring.attempted, false)
  assert.ok(result.rsa.data.eve.factoring.recovered_message == null)
  assert.equal(result.quantum.data.eve_count, 256)
  assert.ok(result.quantum.data.estimated_qber > result.quantum.data.qber_limit)
  assert.equal(quantumMessage(result.quantum.data, 'HELLO').state, 'blocked')
})

test('API: the tiny RSA key is factored and Eve recovers the message', live, async () => {
  const result = await runComparison({ ...DEFAULT_COMPARISON, scenario: 'attack' }, api)
  requireBoth(result)
  assert.equal(result.rsa.data.eve.factoring.factored, true)
  assert.equal(result.rsa.data.eve.factoring.recovered_message, 'HELLO')
  assert.equal(result.rsa.data.round_trip_ok, true)
})

test('API: the larger RSA example exhausts the bounded trial-division attempt', live, async () => {
  const result = await runComparison({ ...DEFAULT_COMPARISON, scenario: 'attack', rsaSize: 'larger' }, api)
  requireBoth(result)
  assert.equal(result.rsa.data.eve.factoring.factored, false)
  assert.equal(result.rsa.data.eve.factoring.steps_used, 10000)
  assert.ok(result.rsa.data.eve.factoring.recovered_message == null)
  assert.equal(result.rsa.data.decrypted_message, 'HELLO')
})

test('API: noise creates quantum errors even with Eve off', live, async () => {
  const result = await runComparison({ ...DEFAULT_COMPARISON, noise: 15 }, api)
  requireBoth(result)
  assert.equal(result.quantum.data.eve_count, 0)
  assert.ok(result.quantum.data.kept_errors > 0)
  assert.equal(result.rsa.data.decrypted_message, 'HELLO')
})

test('API: short quantum keys block the XOR demo without blocking RSA', live, async () => {
  const result = await runComparison({ ...DEFAULT_COMPARISON, photons: 64, message: 'LONGTEXT' }, api)
  requireBoth(result)
  assert.equal(result.rsa.data.decrypted_message, 'LONGTEXT')
  const delivery = quantumMessage(result.quantum.data, 'LONGTEXT')
  assert.equal(delivery.state, 'blocked')
  assert.match(delivery.reason, /needs 64 key bits/)
})
