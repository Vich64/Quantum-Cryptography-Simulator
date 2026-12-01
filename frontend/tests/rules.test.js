import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleverEvePercent, expectedQber, mission1Stars, mission2Stars, QBER_LIMIT, quizStars } from '../src/rules.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

test('spy line matches the backend (bb84.QBER_LIMIT)', () => {
  assert.equal(QBER_LIMIT, 0.11)
})

test('expected error rate matches backend expected_qber', () => {
  close(expectedQber(0), 0)
  close(expectedQber(1), 0.25) // Eve on every photon: 1 in 4
  close(expectedQber(0.4), 0.1)
  close(expectedQber(0, 0.05), 0.05) // noise only (same point as test_api_noise_and_sweep)
  close(expectedQber(1, 0.1), 0.25 * 0.9 + 0.75 * 0.1)
})

test('Clever Eve stays under the spy line, in slider steps of 5', () => {
  assert.equal(cleverEvePercent(0), 40)
  assert.equal(cleverEvePercent(5), 25)
  assert.equal(cleverEvePercent(11), 0)
  assert.equal(cleverEvePercent(20), 0) // too much noise: no room left for Eve
  for (let noise = 0; noise <= 20; noise++) {
    const f = cleverEvePercent(noise)
    assert.equal(f % 5, 0)
    assert.ok(f === 0 || expectedQber(f / 100, noise / 100) <= QBER_LIMIT, `noise ${noise}% gives ${f}%`)
  }
})

test('star rules', () => {
  assert.deepEqual([6, 5, 4, 3, 0].map(mission1Stars), [3, 2, 2, 1, 1])
  assert.deepEqual([0, 1, 2, 8].map(mission2Stars), [3, 2, 1, 1])
  assert.deepEqual([5, 4, 3, 2, 0].map(quizStars), [3, 2, 2, 1, 1])
})
