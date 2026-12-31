import assert from 'node:assert/strict'
import test from 'node:test'
import type { WAMessage } from '@whiskeysockets/baileys'
import { createRetryCache, getSentMessage, rememberSent } from './sentStore.js'

const own = (id: string, text: string): WAMessage => ({ key: { id, fromMe: true, remoteJid: 'g@g.us' }, message: { conversation: text } })

test('remembers the bot\'s own messages so WhatsApp can ask for them again', async () => {
  rememberSent(own('A1', 'hello'))
  assert.deepEqual(await getSentMessage({ id: 'A1' }), { conversation: 'hello' })
  assert.equal(await getSentMessage({ id: 'missing' }), undefined)
})

test('ignores other people\'s messages and keeps only the latest 1000', async () => {
  rememberSent({ key: { id: 'B1', fromMe: false, remoteJid: 'g@g.us' }, message: { conversation: 'x' } })
  assert.equal(await getSentMessage({ id: 'B1' }), undefined)
  for (let i = 0; i < 1005; i++) rememberSent(own('C' + i, 'm'))
  assert.equal(await getSentMessage({ id: 'C0' }), undefined)
  assert.ok(await getSentMessage({ id: 'C1004' }))
})

test('the retry cache stores, reads and deletes counters', () => {
  const cache = createRetryCache()
  cache.set('k', 2)
  assert.equal(cache.get<number>('k'), 2)
  cache.del('k')
  assert.equal(cache.get('k'), undefined)
})
