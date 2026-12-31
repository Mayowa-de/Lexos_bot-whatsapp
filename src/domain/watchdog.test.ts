import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldRestartProcess } from './watchdog.js'

const base = { linked: true, connected: false, disconnectedForMs: 20 * 60_000, gaveUp: false }
const LIMIT = 15 * 60_000

test('restarts a linked bot that stayed disconnected too long', () => {
  assert.equal(shouldRestartProcess(base, LIMIT), true)
})

test('does not restart while connected, briefly disconnected, unlinked or after giving up on purpose', () => {
  assert.equal(shouldRestartProcess({ ...base, connected: true }, LIMIT), false)
  assert.equal(shouldRestartProcess({ ...base, disconnectedForMs: 60_000 }, LIMIT), false)
  assert.equal(shouldRestartProcess({ ...base, linked: false }, LIMIT), false)
  assert.equal(shouldRestartProcess({ ...base, gaveUp: true }, LIMIT), false)
})
