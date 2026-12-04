import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bitsToText, byteHex, lockMessage, textToBits } from '../src/otp.js'

const key = (n, seed = 1) => Array.from({ length: n }, (_, i) => ((i * 7 + seed) * 13) % 5 < 2 ? 1 : 0)

test('text <-> bits, 8 bits per letter', () => {
  assert.deepEqual(textToBits('A'), [0, 1, 0, 0, 0, 0, 0, 1])
  assert.equal(bitsToText(textToBits('HI!')), 'HI!')
  assert.equal(byteHex([0, 1, 0, 0, 0, 0, 0, 1]), '41')
})

test('Bob unlocks with a matching key, and the locked bits differ from the message', () => {
  const k = key(48)
  const m = lockMessage({ alice_key: k, bob_key: [...k] }, 'HI')
  assert.equal(m.fits, true)
  assert.equal(m.need, 16)
  assert.equal(m.capacity, 6)
  assert.equal(m.bobText, 'HI')
  assert.equal(m.ok, true)
  assert.notDeepEqual(m.locked, m.bits)
  assert.deepEqual(m.locked, m.bits.map((b, i) => b ^ k[i]))
})

test('one wrong bit in Bob\'s key garbles the message', () => {
  const k = key(48)
  const bob = [...k]
  bob[3] ^= 1
  const m = lockMessage({ alice_key: k, bob_key: bob }, 'HI')
  assert.equal(m.ok, false)
  assert.notEqual(m.bobText, 'HI')
})

test('a key shorter than the message does not lock anything', () => {
  const m = lockMessage({ alice_key: key(12), bob_key: key(12) }, 'HI')
  assert.equal(m.fits, false)
  assert.equal(m.locked, undefined)
  assert.equal(lockMessage({ alice_key: key(48), bob_key: key(48) }, '').fits, false)
})
