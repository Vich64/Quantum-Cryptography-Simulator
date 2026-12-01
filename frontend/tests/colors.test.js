import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as colors from '../src/colors.js'

test('colors.js matches the :root tokens in index.css', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const src = readFileSync(new URL('../src/colors.js', import.meta.url), 'utf8')
  for (const [, name, token] of src.matchAll(/export const (\w+) = '#[0-9A-F]{6}' \/\/ (--[\w-]+)/g)) {
    const m = css.match(new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6});`))
    assert.ok(m, `${token} not found in index.css`)
    assert.equal(colors[name].toUpperCase(), m[1].toUpperCase(), `${name} != ${token}`)
  }
  assert.equal(Object.keys(colors).length, [...src.matchAll(/\/\/ --/g)].length, 'every colour names its token')
})
