import { formatMeetingTime, type Meeting } from './meeting.js'

/** One quiz question. `answer` is the index of the correct option. */
export type Quiz = {
  id: string
  meetingId: string
  question: string
  options: string[]
  answer: number
  posted: boolean
}

/** Per-group reading state. A meeting's title is what the group reads that day. */
export type GroupReading = {
  /** The meeting the group is reading now. Quiz questions belong to it. */
  activeMeetingId?: string
  /** Meeting ids in the order of the last `!meeting list`, so `!meeting select 2` means what the list showed. */
  lastListIds: string[]
  quizzes: Quiz[]
  /** YYYY-MM-DD (in TIMEZONE) of the last scheduled quiz post, so it is posted once a day. */
  lastQuizDate?: string
}

export type ReadingCommand =
  | { kind: 'meeting-help' }
  | { kind: 'list' }
  | { kind: 'select'; number: number }
  | { kind: 'quiz-help'; reason?: string }
  | { kind: 'quiz-add'; question: string; options: string[]; answer: number }
  | { kind: 'quiz-list' }
  | { kind: 'quiz-remove'; number: number }
  | { kind: 'quiz-now' }
  | { kind: 'quiz-answers' }

export const MAX_QUIZ_OPTIONS = 4
const MAX_QUESTION_LENGTH = 300
const MAX_OPTION_LENGTH = 120

/** How long after the quiz time a late bot (restart, wake-up) may still post it. Later than this, use !quiz now. */
export const QUIZ_CATCHUP_MINUTES = 30

export const readingUsage = [
  '!meeting list — post the upcoming readings, numbered',
  '!meeting select 2 — make reading number 2 the current reading',
  '!quiz add Question | A text | B text | C text | B — add a question (last part is the correct letter)',
  '!quiz list — show the questions for the current reading',
  '!quiz remove 2 — delete question number 2',
  '!quiz now — post the quiz now',
  '!quiz answers — post the answers to the quiz already posted',
].join('\n')

export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}

export function parseReadingCommand(text: string): ReadingCommand | null {
  const meeting = /^\s*!meeting(?:\s+([\s\S]*))?\s*$/i.exec(text)
  if (meeting) {
    const args = (meeting[1] ?? '').trim()
    if (/^list$/i.test(args)) return { kind: 'list' }
    const select = /^select\s+(\d{1,3})$/i.exec(args)
    if (select) return { kind: 'select', number: Number(select[1]) }
    return { kind: 'meeting-help' }
  }

  const quiz = /^\s*!quiz(?:\s+([\s\S]*))?\s*$/i.exec(text)
  if (!quiz) return null
  const args = (quiz[1] ?? '').trim()
  if (/^list$/i.test(args)) return { kind: 'quiz-list' }
  if (/^now$/i.test(args)) return { kind: 'quiz-now' }
  if (/^answers$/i.test(args)) return { kind: 'quiz-answers' }
  const remove = /^remove\s+(\d{1,3})$/i.exec(args)
  if (remove) return { kind: 'quiz-remove', number: Number(remove[1]) }
  const add = /^add\s+([\s\S]+)$/i.exec(args)
  if (add) return parseQuestion(add[1]!)
  return { kind: 'quiz-help' }
}

function parseQuestion(body: string): ReadingCommand {
  const parts = body.split('|').map((part) => part.trim().replace(/\s+/g, ' '))
  const format = 'Use: !quiz add Question | Option A | Option B | Option C | B'
  if (parts.length < 4 || parts.length > MAX_QUIZ_OPTIONS + 2) {
    return { kind: 'quiz-help', reason: `A question needs 2 to ${MAX_QUIZ_OPTIONS} options and the correct letter. ${format}` }
  }
  const question = parts[0]!
  const options = parts.slice(1, -1)
  const letter = /^([a-d])$/i.exec(parts.at(-1)!)
  if (!question || options.some((option) => !option)) {
    return { kind: 'quiz-help', reason: `The question and every option need some text. ${format}` }
  }
  if (question.length > MAX_QUESTION_LENGTH || options.some((option) => option.length > MAX_OPTION_LENGTH)) {
    return { kind: 'quiz-help', reason: 'That question or one of its options is too long.' }
  }
  const answer = letter ? letter[1]!.toUpperCase().charCodeAt(0) - 65 : -1
  if (answer < 0 || answer >= options.length) {
    return { kind: 'quiz-help', reason: `The last part must be the correct letter, A to ${optionLetter(options.length - 1)}. ${format}` }
  }
  return { kind: 'quiz-add', question, options, answer }
}

export function formatReadingList(meetings: Meeting[], active: Meeting | undefined, timeZone: string): string {
  const lines = ['*Reading schedule*']
  if (active) lines.push('Current reading: ' + active.title)
  lines.push('')
  if (!meetings.length) {
    lines.push('No upcoming readings. Add one with !meet YYYY-MM-DD HH:mm What to read')
  } else {
    meetings.forEach((meeting, index) => {
      const mark = meeting.id === active?.id ? '  ✅ current' : ''
      lines.push(`${index + 1}. ${meeting.title} — ${formatMeetingTime(meeting.startsAt, timeZone)}${mark}`)
    })
    lines.push('', 'Pick today\'s reading with !meeting select <number>')
  }
  return lines.join('\n')
}

export function formatSelected(meeting: Meeting, timeZone: string, quizLabel: string): string {
  return [
    '*Today\'s reading*',
    meeting.title,
    formatMeetingTime(meeting.startsAt, timeZone),
    '',
    `The quiz for this reading is posted at ${quizLabel}.`,
  ].join('\n')
}

export function formatQuiz(title: string, questions: Quiz[]): string {
  const body = questions.map((quiz, index) => [
    `${index + 1}. ${quiz.question}`,
    ...quiz.options.map((option, i) => `${optionLetter(i)}. ${option}`),
  ].join('\n'))
  return [
    `*Quiz — ${title}*`,
    '',
    body.join('\n\n'),
    '',
    'Reply with your answers, for example 1A 2C. The answers will be shared later.',
  ].join('\n')
}

export function formatAnswers(title: string, questions: Quiz[]): string {
  const lines = questions.map(
    (quiz, index) => `${index + 1}. ${optionLetter(quiz.answer)} — ${quiz.options[quiz.answer]}`,
  )
  return [`*Quiz answers — ${title}*`, '', ...lines].join('\n')
}

export function formatQuestionList(title: string, questions: Quiz[]): string {
  if (!questions.length) return `No questions yet for "${title}". Add one with !quiz add Question | A | B | C | B`
  const lines = questions.map((quiz, index) => `${index + 1}. ${quiz.question}${quiz.posted ? ' (posted)' : ''}`)
  return [`*Questions — ${title}*`, ...lines].join('\n')
}

function localDateAndMinutes(timestamp: number, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(timestamp)
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === name)?.value ?? ''
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  }
}

export function localDateKey(timestamp: number, timeZone: string): string {
  return localDateAndMinutes(timestamp, timeZone).date
}

/** True from the quiz time until QUIZ_CATCHUP_MINUTES later, once per local day. */
export function quizDue(now: number, timeZone: string, quizMinutes: number, lastQuizDate: string | undefined): boolean {
  const local = localDateAndMinutes(now, timeZone)
  if (local.date === lastQuizDate) return false
  return local.minutes >= quizMinutes && local.minutes < quizMinutes + QUIZ_CATCHUP_MINUTES
}
