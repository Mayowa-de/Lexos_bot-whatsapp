import assert from 'node:assert/strict'
import test from 'node:test'
import { parseBibleCommand } from './bibleCommand.js'
import { detectIntent, extractReference, isAddressed, suggestCommand } from './intents.js'
import { parseRoast, buildRoast, roastTemplates } from './roast.js'
import { christmasVerses, pickVerse, verseTopics } from './verses.js'
import { parseWordCommand } from './word.js'

test('every curated verse reference is a real KJV reference the bot can look up', () => {
  const refs = [...Object.values(verseTopics).flat(), ...christmasVerses]
  for (const ref of refs) assert.equal(parseBibleCommand('!bible ' + ref)?.kind, 'verse', ref)
})

test('picks a verse by topic, with synonyms and a random fallback', () => {
  assert.ok(verseTopics.hope!.includes(pickVerse('a verse about hope please')))
  assert.ok(verseTopics.peace!.includes(pickVerse('I am anxious', () => 0)))
  assert.equal(typeof pickVerse('give me something'), 'string')
})

test('finds a reference anywhere in a sentence', () => {
  assert.equal(extractReference('give me John 3:16 please'), 'John 3:16')
  assert.equal(extractReference('read 1 corinthians 13:4-7 for us'), '1 corinthians 13:4-7')
  assert.equal(extractReference('a verse about hope'), undefined)
  assert.equal(extractReference('see you at 3:16'), undefined)
})

test('detects what the person wants, after the bot name', () => {
  const name = 'Lexos'
  assert.deepEqual(detectIntent('Lexos give me a bible verse', name), { kind: 'verse', topicText: 'give me a bible verse' })
  assert.equal(detectIntent('lexos what is the word of the day', name)?.kind, 'word')
  assert.equal(detectIntent("Lexos today's word", name)?.kind, 'word')
  assert.equal(detectIntent('Lexos Christmas wish for the group', name)?.kind, 'christmas')
  assert.equal(detectIntent('Lexos christmas bible verse', name)?.kind, 'christmas')
  assert.equal(detectIntent('Lexos read John 3:16', name)?.kind, 'verse')
  assert.equal(detectIntent('Lexos roast Tunde birthday', name)?.kind, 'roast')
  assert.equal(detectIntent('hey Lexos', name)?.kind, 'greeting')
  assert.equal(detectIntent('Lexos what time is it', name), null)
})

test('only counts it as talking to the bot when the message starts with its name', () => {
  assert.equal(isAddressed('Lexos, help me', 'Lexos'), true)
  assert.equal(isAddressed('hey Lexos what is up', 'Lexos'), true)
  assert.equal(isAddressed('@Lexos hello', 'Lexos'), true)
  assert.equal(isAddressed('I told Lexos about it', 'Lexos'), false)
})

test('suggests the closest command for a typo and leaves other bots alone', () => {
  assert.equal(suggestCommand('!biblle John 3:16'), '!bible')
  assert.equal(suggestCommand('!meting list'), '!meeting')
  assert.equal(suggestCommand('!quizz now'), '!quiz')
  assert.equal(suggestCommand('!bible John 3:16'), undefined)
  assert.equal(suggestCommand('!menu'), undefined)
  assert.equal(suggestCommand('!ping'), undefined)
  assert.equal(suggestCommand('hello'), undefined)
})

test('reads the roast target and occasion', () => {
  assert.deepEqual(parseRoast('!roast @Tunde birthday', []), { occasion: 'birthday', target: 'Tunde' })
  assert.deepEqual(parseRoast('roast Ada for her win', []), { occasion: 'win', target: 'Ada' })
  assert.deepEqual(parseRoast('!roast @234801 xmas', ['234801@s.whatsapp.net']), { occasion: 'christmas', target: '234801@s.whatsapp.net' })
  assert.deepEqual(parseRoast('!roast', []), { occasion: undefined, target: undefined })
})

test('builds a roast for the occasion, filling in the name', () => {
  for (const occasion of Object.keys(roastTemplates) as (keyof typeof roastTemplates)[]) {
    assert.match(buildRoast('Tunde', occasion, () => 0), /Tunde/)
  }
  assert.match(buildRoast('Ada', 'christmas', () => 0), /Christmas/)
  assert.equal(typeof buildRoast('Ada'), 'string')
})

test('parses word commands', () => {
  assert.deepEqual(parseWordCommand('!word add Resilience | Recovering quickly'), {
    kind: 'add', entry: { word: 'Resilience', meaning: 'Recovering quickly' },
  })
  assert.equal(parseWordCommand('!word add Resilience')?.kind, 'help')
  assert.equal(parseWordCommand('!word list')?.kind, 'list')
  assert.equal(parseWordCommand('!word now')?.kind, 'now')
  assert.equal(parseWordCommand('!word here')?.kind, 'here')
  assert.equal(parseWordCommand('!word stop')?.kind, 'stop')
  assert.equal(parseWordCommand('!words'), null)
})
