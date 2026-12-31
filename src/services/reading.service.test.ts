import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { WASocket } from '@whiskeysockets/baileys'

test('reading group flow: schedule, list, select, add questions, post the quiz once, share answers', { timeout: 8000 }, async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lexos-reading-test-'))
  process.env.DATA_DIR = directory
  process.env.MONGODB_URI = '' // never use the real database in a test
  process.env.API_KEY ??= 'test-api-key'
  process.env.OWNER_PHONE ??= '2348000000000'
  process.env.TIMEZONE = 'Africa/Lagos'
  process.env.QUIZ_TIME = '20:00'
  const { handleMeetingCommands } = await import('../whatsapp/meetingCommands.js')
  const { scheduleMeeting } = await import('./meeting.service.js')
  const reading = await import('./reading.service.js')

  const group = '123@g.us'
  const sent: string[] = []
  const sock = {
    async sendMessage(_jid: string, message: { text: string }) { sent.push(message.text) },
  } as unknown as WASocket
  const owner = (text: string) => handleMeetingCommands(sock, group, text, true)
  const last = () => sent.at(-1) ?? ''

  try {
    // two readings exist as ordinary meetings
    const day1 = await scheduleMeeting(group, 'Genesis 1-3', Date.now() + 3_600_000)
    await scheduleMeeting(group, 'Genesis 4-6', Date.now() + 90_000_000)

    await owner('!quiz add Q? | A | B | C | A')
    assert.match(last(), /No reading is selected/)

    await owner('!meeting select 1')
    assert.match(last(), /Send !meeting list first/)

    await owner('!meeting list')
    assert.match(last(), /1\. Genesis 1-3/)
    assert.match(last(), /2\. Genesis 4-6/)

    await owner('!meeting select 1')
    assert.match(last(), /Today's reading\*?\nGenesis 1-3/)

    await owner('!quiz add Who built the ark? | Noah | Moses | David | A')
    assert.match(last(), /Question 1 added for "Genesis 1-3"/)
    await owner('!quiz add Which book is this? | Genesis | Exodus | B')
    await owner('!quiz list')
    assert.match(last(), /1\. Who built the ark\?\n2\. Which book is this\?/)
    assert.doesNotMatch(last(), /Noah/) // answers and options stay out of the list

    await owner('!quiz remove 2')
    assert.match(last(), /Question 2 removed/)
    await owner('!quiz answers')
    assert.match(last(), /No quiz has been posted/)

    // the scheduler stays quiet before the quiz time and posts once at it
    reading.startQuizScheduler(sock)
    await new Promise((resolve) => setTimeout(resolve, 300)) // let the scheduler's own first check finish
    const before = sent.length
    await reading.tick(sock, Date.parse(new Date(day1.startsAt).toISOString().slice(0, 10) + 'T10:00:00+01:00'))
    assert.equal(sent.length, before)
    const at8pm = Date.parse(new Date(Date.now()).toISOString().slice(0, 10) + 'T20:05:00+01:00')
    await reading.tick(sock, at8pm)
    assert.match(last(), /Quiz — Genesis 1-3/)
    assert.match(last(), /1\. Who built the ark\?\nA\. Noah\nB\. Moses\nC\. David/)
    const afterPost = sent.length
    await reading.tick(sock, at8pm + 60_000)
    assert.equal(sent.length, afterPost) // not posted twice the same day

    await owner('!quiz answers')
    assert.match(last(), /1\. A — Noah/)

    // a question added after posting waits for !quiz now
    await owner('!quiz add Next? | X | Y | B')
    await owner('!quiz now')
    assert.match(last(), /Quiz — Genesis 1-3\*\n\n1\. Next\?/)
    await owner('!quiz now')
    assert.match(last(), /no new questions/)

    // other members cannot run them
    const refused = await handleMeetingCommands(sock, group, '!quiz now', false)
    assert.equal(refused, true)
    assert.match(last(), /Only the group admin/)
  } finally {
    reading.stopQuizScheduler()
    await fs.rm(directory, { recursive: true, force: true })
  }
})
