import * as chrono from 'chrono-node'
import { formatMeetingTime, localParts } from './meeting.js'

/** A meeting being put together from a chat. `date` is YYYY-MM-DD and `time` is HH:mm, both in the bot's timezone. */
export type Draft = { title?: string | undefined; date?: string | undefined; time?: string | undefined }
export type Missing = 'title' | 'date' | 'time'

const FIELD = /\b(?:title|date|time)\s*:/i
const MEETING_REQUEST = /\b(?:create|schedule|set\s*up|book|arrange|plan|start)\b[\s\S]*\bmeeting\b/i

type LabeledFields = { head: string; title?: string | undefined; date?: string | undefined; time?: string | undefined }

/** Splits "head title: X date: Y time: Z". Only `head` (the part before the first label) may decide the intent. */
export function labeledFields(text: string): LabeledFields {
  const first = text.search(FIELD)
  const head = first === -1 ? text : text.slice(0, first)
  const get = (key: string): string | undefined =>
    new RegExp(`\\b${key}\\s*:\\s*([\\s\\S]*?)(?=\\s+\\b(?:title|date|time)\\s*:|$)`, 'i').exec(text)?.[1]?.trim() || undefined
  return { head, title: get('title'), date: get('date'), time: get('time') }
}

const pad = (value: number) => String(value).padStart(2, '0')

export type When = { date?: string | undefined; time?: string | undefined; matched: string[] }

/**
 * Reads a date and/or a time out of free text such as "Friday 3pm", "tomorrow" or "28 Dec".
 * chrono only supplies the local year/month/day/hour; turning that into a real instant is left to
 * parseMeetingTime, which already handles the timezone and daylight-saving edge cases.
 */
export function readWhen(text: string, now: number, timeZone: string): When {
  const [day = '', clock = ''] = localParts(now, timeZone).split(' ')
  const [y = 0, mo = 1, d = 1] = day.split('-').map(Number)
  const [h = 0, mi = 0] = clock.split(':').map(Number)
  const reference = new Date(y, mo - 1, d, h, mi)
  const found: When = { matched: [] }
  for (const result of chrono.parse(text, reference, { forwardDate: true })) {
    const start = result.start
    // A bare month word ("May planning") sets neither flag, so ordinary words in a title don't become dates.
    if (!found.date && (start.isCertain('day') || start.isCertain('weekday'))) {
      found.date = `${start.get('year')}-${pad(start.get('month')!)}-${pad(start.get('day')!)}`
      found.matched.push(result.text)
    }
    if (!found.time && start.isCertain('hour')) {
      found.time = `${pad(start.get('hour')!)}:${pad(start.get('minute') ?? 0)}`
      if (!found.matched.includes(result.text)) found.matched.push(result.text)
    }
  }
  return found
}

function cleanTitle(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.\-–:|]+|[\s,.\-–:|]+$/g, '')
    .replace(/^(?:the\s+)?(?:title\s+is|titled|called|for|about)\s+/i, '')
    .replace(/\s+(?:on|at|by|for|in)$/i, '')
    .trim()
}

function stripMatches(text: string, matched: string[]): string {
  return matched.reduce((rest, piece) => rest.replace(piece, ' '), text)
}

/** Merges what a person just wrote into the draft. Only fields in `expecting` are filled from plain text. */
export function applyReply(draft: Draft, text: string, now: number, timeZone: string, expecting: Missing[]): Draft {
  const next: Draft = { ...draft }
  if (FIELD.test(text)) {
    const fields = labeledFields(text)
    if (fields.title) next.title = cleanTitle(fields.title)
    if (fields.date) {
      const when = readWhen(fields.date, now, timeZone)
      if (when.date) next.date = when.date
      if (when.time && !fields.time) next.time = when.time
    }
    if (fields.time) {
      const when = readWhen(fields.time, now, timeZone)
      if (when.time) next.time = when.time
    }
    return next
  }
  const when = readWhen(text, now, timeZone)
  if (expecting.includes('date') && when.date) next.date = when.date
  if (expecting.includes('time') && when.time) next.time = when.time
  if (expecting.includes('title')) {
    // When the title is the only thing missing, the whole reply is the title, even if it contains date-like words.
    const title = cleanTitle(expecting.length === 1 ? text : stripMatches(text, when.matched))
    if (title.length >= 2) next.title = title
  }
  return next
}

/** "!meet ..." arguments that are not in the strict `YYYY-MM-DD HH:mm title` form. */
export function draftFromArgs(args: string, now: number, timeZone: string): Draft {
  if (!args.trim()) return {}
  return applyReply({}, args, now, timeZone, ['title', 'date', 'time'])
}

/** "Lexos, create a meeting title: Backend Team". Only the words before the first label decide it is a meeting request. */
export function draftFromRequest(text: string, now: number, timeZone: string): Draft | null {
  const { head } = labeledFields(text)
  if (!MEETING_REQUEST.test(head)) return null
  const draft = applyReply({}, text, now, timeZone, [])
  const when = readWhen(head, now, timeZone)
  if (!draft.date && when.date) draft.date = when.date
  if (!draft.time && when.time) draft.time = when.time
  return draft
}

export function missingFields(draft: Draft): Missing[] {
  const missing: Missing[] = []
  if (!draft.title) missing.push('title')
  if (!draft.date) missing.push('date')
  if (!draft.time) missing.push('time')
  return missing
}

export function questionFor(missing: Missing[]): string {
  const has = (field: Missing) => missing.includes(field)
  if (has('title') && (has('date') || has('time'))) {
    return has('date') && has('time')
      ? '📝 What is the *title*, *date* and *time* for the meeting?'
      : `📝 What is the *title* and the ${has('date') ? '*date*' : '*time*'} for the meeting?`
  }
  if (has('title')) return '📝 What is the *title* of the meeting?'
  if (has('date') && has('time')) return '🗓️ What is the *date* and *time* for the meeting?'
  return has('date') ? '🗓️ What *date* is the meeting?' : '⏰ What *time* is the meeting?'
}

export function meetingCard(title: string, startsAt: number, by: string, timeZone: string): string {
  const line = '━━━━━━━━━━━━━━━━━━'
  return [
    '📅 *MEETING SCHEDULED*',
    line,
    `📌 *Title:* ${title}`,
    `🗓️ *When:* ${formatMeetingTime(startsAt, timeZone)}`,
    `👤 *Scheduled by:* ${by}`,
    '✅ *Status:* Confirmed',
    line,
    '_A reminder will be posted 30 minutes before the meeting._',
  ].join('\n')
}
