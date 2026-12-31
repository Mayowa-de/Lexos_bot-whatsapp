import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyReply, draftFromArgs, draftFromRequest, labeledFields, meetingCard, missingFields, questionFor, readWhen,
} from './meetingDraft.js'

const TZ = 'Africa/Lagos'
// Sunday 27 Dec 2026, 16:00 in Lagos
const NOW = Date.parse('2026-12-27T16:00:00+01:00')

test('splits labeled fields and keeps the words before them as the head', () => {
  const f = labeledFields('Lexos create a meeting for title: Backend Team meeting date: tomorrow time: 3pm')
  assert.equal(f.head, 'Lexos create a meeting for ')
  assert.equal(f.title, 'Backend Team meeting')
  assert.equal(f.date, 'tomorrow')
  assert.equal(f.time, '3pm')
})

test('reads dates and times from plain words', () => {
  assert.deepEqual(readWhen('tomorrow', NOW, TZ), { date: '2026-12-28', matched: ['tomorrow'] })
  assert.equal(readWhen('3pm', NOW, TZ).time, '15:00')
  assert.equal(readWhen('15:30', NOW, TZ).time, '15:30')
  const both = readWhen('Backend Team, Friday 3pm', NOW, TZ)
  assert.equal(both.date, '2027-01-01')
  assert.equal(both.time, '15:00')
})

test('ordinary words are not mistaken for dates', () => {
  assert.equal(readWhen('May planning', NOW, TZ).date, undefined)
  assert.equal(readWhen('Backend Team', NOW, TZ).date, undefined)
})

test('a reply with title, date and time fills all three, without tags', () => {
  const draft = applyReply({}, 'Backend Team, Friday 3pm', NOW, TZ, ['title', 'date', 'time'])
  assert.deepEqual(draft, { title: 'Backend Team', date: '2027-01-01', time: '15:00' })
})

test('a reply only fills what was asked for', () => {
  const asked = applyReply({ title: 'Sync' }, 'tomorrow', NOW, TZ, ['date', 'time'])
  assert.deepEqual(asked, { title: 'Sync', date: '2026-12-28' })
  assert.deepEqual(missingFields(asked), ['time'])
  const done = applyReply(asked, '3pm', NOW, TZ, ['time'])
  assert.deepEqual(missingFields(done), [])
  // chatter is ignored while date and time are expected
  assert.deepEqual(applyReply({ title: 'Sync' }, 'ok thanks everyone', NOW, TZ, ['date', 'time']), { title: 'Sync' })
})

test('when only the title is missing the whole reply is the title', () => {
  assert.equal(applyReply({ date: '2026-12-28', time: '15:00' }, 'May planning', NOW, TZ, ['title']).title, 'May planning')
})

test('labeled fields work in any order', () => {
  assert.deepEqual(draftFromArgs('date: tomorrow time: 3pm title: Backend Team', NOW, TZ), {
    title: 'Backend Team', date: '2026-12-28', time: '15:00',
  })
  assert.deepEqual(draftFromArgs('', NOW, TZ), {})
  assert.deepEqual(draftFromArgs('Backend Team', NOW, TZ), { title: 'Backend Team' })
})

test('only the words before "title:" decide that it is a meeting request', () => {
  assert.deepEqual(draftFromRequest('Lexos create a meeting for title: Backend Team meeting', NOW, TZ), { title: 'Backend Team meeting' })
  assert.deepEqual(draftFromRequest('Lexos schedule a meeting tomorrow at 3pm title: Sync', NOW, TZ), {
    title: 'Sync', date: '2026-12-28', time: '15:00',
  })
  // "meeting" appears only inside the title, so this is not a request
  assert.equal(draftFromRequest('Lexos give me a verse title: team meeting', NOW, TZ), null)
  assert.equal(draftFromRequest('the meeting went well', NOW, TZ), null)
})

test('asks for exactly what is missing', () => {
  assert.match(questionFor(['title', 'date', 'time']), /title\*, \*date\* and \*time\*/)
  assert.match(questionFor(['title']), /What is the \*title\*/)
  assert.match(questionFor(['date', 'time']), /\*date\* and \*time\*/)
  assert.match(questionFor(['date']), /What \*date\*/)
  assert.match(questionFor(['time']), /What \*time\*/)
  assert.match(questionFor(['title', 'time']), /\*title\* and the \*time\*/)
})

test('the confirmation card lists title, time and who scheduled it', () => {
  const card = meetingCard('Backend Team', NOW, 'Nice', TZ)
  assert.match(card, /MEETING SCHEDULED/)
  assert.match(card, /Title:\* Backend Team/)
  assert.match(card, /Scheduled by:\* Nice/)
  assert.match(card, /reminder/i)
})
