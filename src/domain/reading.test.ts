import assert from 'node:assert/strict'
import test from 'node:test'
import type { Meeting } from './meeting.js'
import {
  formatAnswers, formatQuiz, formatReadingList, localDateKey, parseReadingCommand, quizDue, type Quiz,
} from './reading.js'

test('parses meeting list and select', () => {
  assert.deepEqual(parseReadingCommand('!meeting list'), { kind: 'list' })
  assert.deepEqual(parseReadingCommand('  !Meeting   select 2 '), { kind: 'select', number: 2 })
  assert.deepEqual(parseReadingCommand('!meeting'), { kind: 'meeting-help' })
  assert.deepEqual(parseReadingCommand('!meeting select two'), { kind: 'meeting-help' })
})

test('leaves !meet and ordinary text to the other handlers', () => {
  assert.equal(parseReadingCommand('!meet list'), null)
  assert.equal(parseReadingCommand('!meetings'), null)
  assert.equal(parseReadingCommand('hello !quiz now'), null)
})

test('parses quiz commands', () => {
  assert.deepEqual(parseReadingCommand('!quiz now'), { kind: 'quiz-now' })
  assert.deepEqual(parseReadingCommand('!quiz answers'), { kind: 'quiz-answers' })
  assert.deepEqual(parseReadingCommand('!quiz list'), { kind: 'quiz-list' })
  assert.deepEqual(parseReadingCommand('!quiz remove 3'), { kind: 'quiz-remove', number: 3 })
  assert.deepEqual(parseReadingCommand('!quiz'), { kind: 'quiz-help' })
})

test('parses a quiz question with its correct letter', () => {
  assert.deepEqual(parseReadingCommand('!quiz add Who built the ark? | Noah | Moses | David | a'), {
    kind: 'quiz-add', question: 'Who built the ark?', options: ['Noah', 'Moses', 'David'], answer: 0,
  })
  assert.deepEqual(parseReadingCommand('!quiz add True or false? | True | False | B'), {
    kind: 'quiz-add', question: 'True or false?', options: ['True', 'False'], answer: 1,
  })
})

test('rejects questions with a missing or out-of-range answer', () => {
  for (const text of [
    '!quiz add Only a question',
    '!quiz add Q? | One | Two | C',
    '!quiz add Q? | One | Two | Two',
    '!quiz add Q? | | Two | A',
    '!quiz add Q? | 1 | 2 | 3 | 4 | 5 | A',
  ]) {
    const parsed = parseReadingCommand(text)
    assert.equal(parsed?.kind, 'quiz-help', text)
  }
})

const meeting = (id: string, title: string, startsAt: number): Meeting => ({ id, groupJid: 'g', title, startsAt, reminderSent: false })

test('numbers the reading list and marks the current reading', () => {
  const a = meeting('a', 'Genesis 1-3', Date.parse('2027-01-15T19:00:00Z'))
  const b = meeting('b', 'Genesis 4-6', Date.parse('2027-01-16T19:00:00Z'))
  const text = formatReadingList([a, b], b, 'Africa/Lagos')
  assert.match(text, /Current reading: Genesis 4-6/)
  assert.match(text, /1\. Genesis 1-3 — /)
  assert.match(text, /2\. Genesis 4-6 — .*current/)
  assert.match(formatReadingList([], undefined, 'UTC'), /No upcoming readings/)
})

const quiz = (question: string, answer: number, posted = false): Quiz => ({
  id: question, meetingId: 'a', question, options: ['Noah', 'Moses', 'David'], answer, posted,
})

test('formats the quiz without answers and the answers separately', () => {
  const questions = [quiz('Who built the ark?', 0), quiz('Who led Israel out of Egypt?', 1)]
  const posted = formatQuiz('Genesis 6-9', questions)
  assert.match(posted, /Quiz — Genesis 6-9/)
  assert.match(posted, /1\. Who built the ark\?\nA\. Noah\nB\. Moses\nC\. David/)
  assert.doesNotMatch(posted, /answer is/i)
  assert.match(formatAnswers('Genesis 6-9', questions), /1\. A — Noah\n2\. B — Moses/)
})

test('the quiz is due from the quiz time for 30 minutes, once per local day', () => {
  const lagos = (time: string) => Date.parse(`2027-01-15T${time}:00+01:00`)
  const due = (now: number, last?: string) => quizDue(now, 'Africa/Lagos', 20 * 60, last)
  assert.equal(due(lagos('19:59')), false)
  assert.equal(due(lagos('20:00')), true)
  assert.equal(due(lagos('20:29')), true)
  assert.equal(due(lagos('20:30')), false)
  assert.equal(due(lagos('20:05'), '2027-01-15'), false)
  assert.equal(due(lagos('20:05'), '2027-01-14'), true)
  assert.equal(localDateKey(lagos('23:30'), 'Africa/Lagos'), '2027-01-15')
})
