import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { WAMessage, WASocket } from '@whiskeysockets/baileys'

const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lexos-features-test-'))
process.env.DATA_DIR = directory
process.env.MONGODB_URI = ''
process.env.API_KEY = 'test-api-key'
process.env.OWNER_PHONE = '2348000000001'
process.env.TIMEZONE = 'Africa/Lagos'
process.env.WORD_TIME = '08:00'
process.env.REPLY_DELAY_HOURS = '5'

const { handleIncomingMessages } = await import('./inbound.js')
const { clearPendingMeetings } = await import('./meetingFlow.js')
const { listMeetings } = await import('../services/meeting.service.js')
const word = await import('../services/word.service.js')
const delayed = await import('../services/delayedReply.service.js')

type Sent = { chat: string; content: { text?: string; mentions?: string[]; react?: unknown }; options?: { quoted?: unknown } }
const sent: Sent[] = []
const sock = {
  async sendMessage(chat: string, content: Sent['content'], options?: Sent['options']) {
    sent.push({ chat, content, ...(options ? { options } : {}) })
  },
} as unknown as WASocket
const texts = () => sent.filter((s) => s.content.text).map((s) => s.content.text!)
const last = () => texts().at(-1) ?? ''

const GROUP = '120363000000000000@g.us'
let counter = 0
function message(chat: string, text: string, o: { from?: string; fromMe?: boolean; name?: string; mentions?: string[] } = {}): WAMessage {
  return {
    key: { remoteJid: chat, id: `T${++counter}`, fromMe: o.fromMe ?? false, participant: chat.endsWith('@g.us') ? (o.from ?? '2348000000010@s.whatsapp.net') : undefined },
    pushName: o.name ?? 'Tunde',
    messageTimestamp: Math.floor(Date.now() / 1000),
    message: o.mentions
      ? { extendedTextMessage: { text, contextInfo: { mentionedJid: o.mentions } } }
      : { conversation: text },
  } as WAMessage
}
const say = (chat: string, text: string, o?: Parameters<typeof message>[2]) =>
  handleIncomingMessages(sock, { type: 'notify', messages: [message(chat, text, o)] })
const owner = (text: string, chat = GROUP) => say(chat, text, { fromMe: true, name: 'Nice' })

test.after(async () => { await fs.rm(directory, { recursive: true, force: true }) })

test('!meet asks for the details, and the same person can answer without the command or bot name', async () => {
  clearPendingMeetings()
  const before = sent.length
  await say(GROUP, '!meet', { name: 'Ada', from: '2348000000011@s.whatsapp.net' })
  assert.match(last(), /\*title\*, \*date\* and \*time\*/)

  // someone else answering does nothing
  await say(GROUP, 'Backend Team, tomorrow 3pm', { from: '2348000000012@s.whatsapp.net' })
  assert.equal(texts().length, before + 1)

  await say(GROUP, 'Backend Team, tomorrow 3pm', { name: 'Ada', from: '2348000000011@s.whatsapp.net' })
  assert.match(last(), /MEETING SCHEDULED/)
  assert.match(last(), /Title:\* Backend Team/)
  assert.match(last(), /Scheduled by:\* Ada/)
  assert.ok(sent.some((s) => JSON.stringify(s.content.react ?? '').includes('✅')))
  assert.equal((await listMeetings(GROUP)).some((m) => m.title === 'Backend Team'), true)
})

test('missing pieces are asked for one step at a time', async () => {
  clearPendingMeetings()
  await owner('!meet title: Sync')
  assert.match(last(), /\*date\* and \*time\*/)
  await owner('Friday')
  assert.match(last(), /What \*time\*/)
  await owner('9am')
  assert.match(last(), /Title:\* Sync/)

  await owner('!meet date: tomorrow time: 3pm')
  assert.match(last(), /What is the \*title\* of the meeting/)
  await owner('Design review')
  assert.match(last(), /Title:\* Design review/)

  await owner('!meet title: Retro')
  await owner('cancel')
  assert.match(last(), /cancelled/)
})

test('"Lexos, create a meeting ... title:" reads only the words before the title', async () => {
  clearPendingMeetings()
  await say(GROUP, 'Hey Lexos, create a meeting for title: Backend Team meeting', { name: 'Ada' })
  assert.match(last(), /\*date\* and \*time\*/)
  await say(GROUP, 'next Monday 10am', { name: 'Ada' })
  assert.match(last(), /Title:\* Backend Team meeting/)

  // "meeting" only inside the title is not a request
  const before = texts().length
  await say(GROUP, 'We told Lexos title: team meeting notes')
  assert.equal(texts().length, before)
})

test('a time in the past is refused and asked again', async () => {
  clearPendingMeetings()
  await owner('!meet title: Old news date: yesterday time: 3pm')
  assert.match(last(), /already passed/)
})

test('word of the day: owner queues and posts, anyone can ask for the current word', async () => {
  await say(GROUP, 'Lexos, what is the word of the day')
  assert.match(last(), /No word of the day has been posted yet/)

  await say(GROUP, '!word add Spite | Malice', { name: 'Tunde' })
  assert.match(last(), /Only the group admin/)

  await owner('!word add Resilience | The ability to recover quickly from setbacks.')
  assert.match(last(), /Queued "Resilience"/)
  await owner('!word list')
  assert.match(last(), /1\. Resilience/)
  await owner('!word now')
  assert.match(last(), /Word of the Day[\s\S]*\*Resilience\*[\s\S]*recover quickly/)
  await say(GROUP, "hey Lexos what's the word of the day")
  assert.match(last(), /\*Resilience\*/)
  await owner('!word now')
  assert.match(last(), /queue is empty/)
})

test('the word of the day is posted to subscribed groups once a day at WORD_TIME', async () => {
  await owner('!word here')
  assert.match(last(), /every morning at 08:00/)
  await owner('!word add Tenacity | Not giving up easily.')
  await owner('!word add Candor | Being honest and open.')

  word.startWordScheduler(sock)
  await new Promise((resolve) => setTimeout(resolve, 300))
  try {
    const day = (time: string, date = '2031-01-15') => Date.parse(`${date}T${time}:00+01:00`)
    const before = texts().length
    await word.tick(sock, day('07:50'))
    assert.equal(texts().length, before)
    await word.tick(sock, day('08:05'))
    assert.match(last(), /\*Tenacity\*/)
    await word.tick(sock, day('08:10'))
    assert.equal(texts().length, before + 1)
    await word.tick(sock, day('08:05', '2031-01-16'))
    assert.match(last(), /\*Candor\*/)
  } finally {
    word.stopWordScheduler()
  }
})

test('verses, by reference and by topic', async () => {
  const urls: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input)
    urls.push(url)
    const ref = decodeURIComponent(new URL(url).pathname.slice(1))
    const m = /^(.+?) (\d+):(\d+)(?:-(\d+))?$/.exec(ref)!
    const start = Number(m[3]); const end = Number(m[4] ?? m[3])
    const verses = Array.from({ length: end - start + 1 }, (_, i) => ({ chapter: Number(m[2]), verse: start + i, text: `verse ${start + i} text` }))
    return { ok: true, json: async () => ({ reference: ref, text: verses.map((v) => v.text).join(' '), translation_id: 'kjv', verses }) }
  }) as typeof fetch
  try {
    await say(GROUP, 'Lexos give me John 3:16')
    assert.match(last(), /John 3:16 \(KJV\)/)
    assert.match(decodeURIComponent(urls.at(-1)!), /John 3:16/)

    await say(GROUP, 'Lexos a verse about hope')
    assert.match(last(), /\(KJV\)/)
    assert.match(decodeURIComponent(urls.at(-1)!), /Jeremiah 29:11|Romans 15:13/)

    await say(GROUP, 'Lexos a Christmas wish', { name: 'Ada' })
    assert.match(last(), /Merry Christmas, Ada/)
    assert.match(last(), /\(KJV\)/)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('a failed verse lookup is explained, not silent', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = (async () => { throw new Error('offline') }) as typeof fetch
  try {
    await say(GROUP, 'Lexos give me Psalm 100:1') // not cached by an earlier test
    assert.match(last(), /could not retrieve/)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('roast works with a mention and in plain words', async () => {
  const jid = '2348012345678@s.whatsapp.net'
  await say(GROUP, '!roast @2348012345678 birthday', { mentions: [jid] })
  assert.match(last(), /@2348012345678/)
  assert.deepEqual(sent.at(-1)!.content.mentions, [jid])

  await say(GROUP + '', '!roast', {})
  assert.match(last(), /Who should I roast/)
})

test('greeting, hints and typo suggestions, without answering casual mentions', async () => {
  await say(GROUP, 'hello Lexos', { name: 'Ada' })
  assert.match(last(), /^Good (morning|afternoon|evening), Ada/)

  await say(GROUP, 'Lexos')
  assert.match(last(), /I'm here/)

  const before = texts().length
  await say(GROUP, 'I was telling Lexos about it yesterday')
  assert.equal(texts().length, before)

  await say(GROUP, '!biblle John 3:16')
  assert.match(last(), /Did you mean !bible\?/)
  const hints = texts().length
  await say(GROUP, '!menu')
  assert.equal(texts().length, hints) // not close to any command, so other bots' commands are left alone
})

test('delayed away reply: sent after the delay, cancelled when the owner answers', async () => {
  const chat = '2347000000000@s.whatsapp.net'
  const t0 = Date.now()
  delayed.startDelayedReplies(sock)
  await new Promise((resolve) => setTimeout(resolve, 300))
  try {
    await delayed.trackIncoming(chat, 'Ada', t0)
    await delayed.trackIncoming(chat, 'Ada', t0 + 3_600_000) // the first unanswered message keeps the clock
    const before = texts().length
    await delayed.tick(sock, t0 + 4 * 3_600_000)
    assert.equal(texts().length, before) // not yet

    await delayed.tick(sock, t0 + 5 * 3_600_000 + 1000)
    assert.match(last(), /Hi Ada/)
    assert.match(last(), /Automated reply/)
    assert.equal(sent.at(-1)!.chat, chat)
    await delayed.tick(sock, t0 + 6 * 3_600_000)
    assert.equal(texts().length, before + 1) // only once

    // the owner answering from their phone cancels it
    const other = '2347000000099@s.whatsapp.net'
    await delayed.trackIncoming(other, 'Bola', t0)
    await handleIncomingMessages(sock, { type: 'notify', messages: [message(other, 'On my way', { fromMe: true })] })
    const count = texts().length
    await delayed.tick(sock, t0 + 6 * 3_600_000)
    assert.equal(texts().length, count)

    // a reply that became due while the bot was off for a long time is dropped
    const stale = '2347000000055@s.whatsapp.net'
    await delayed.trackIncoming(stale, 'Chi', t0)
    await delayed.tick(sock, t0 + 30 * 3_600_000)
    assert.equal(texts().length, count)
  } finally {
    delayed.stopDelayedReplies()
  }
})
