import { parseBibleCommand } from './bibleCommand.js'

export type Intent =
  | { kind: 'verse'; reference?: string; topicText: string }
  | { kind: 'christmas' }
  | { kind: 'word' }
  | { kind: 'roast'; args: string }
  | { kind: 'greeting' }

export function wakeWordPattern(name: string): RegExp {
  return new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
}

/** True when the message starts by calling the bot ("Lexos, ..." or "Hey Lexos ..."), not just mentions it in passing. */
export function isAddressed(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^\\s*(?:(?:hi|hello|hey|yo|good\\s+(?:morning|afternoon|evening))[\\s,!.]+)?@?${escaped}\\b`, 'i').test(text)
}

/** Finds "John 3:16" or "1 corinthians 13:4-7" anywhere in the text and checks it against the KJV book list. */
export function extractReference(text: string): string | undefined {
  const match = /(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/.exec(text)
  if (!match) return undefined
  const words = text.slice(0, match.index).trim().split(/\s+/).slice(-3)
  const tail = `${match[1]}:${match[2]}${match[3] ? '-' + match[3] : ''}`
  for (let size = Math.min(3, words.length); size >= 1; size--) {
    const reference = `${words.slice(-size).join(' ')} ${tail}`
    if (parseBibleCommand('!bible ' + reference)?.kind === 'verse') return reference
  }
  return undefined
}

/** Works out what the person wants from the words after the bot's name was removed. First match wins. */
export function detectIntent(text: string, name: string): Intent | null {
  const body = text.replace(wakeWordPattern(name), ' ').replace(/\s+/g, ' ').trim()
  if (/\b(?:word\s+(?:of|for)\s+(?:the\s+)?(?:day|today)|today'?s\s+word)\b/i.test(body)) return { kind: 'word' }
  const roast = /\b(?:roast|hype)\b([\s\S]*)$/i.exec(body)
  if (roast) return { kind: 'roast', args: body }
  const reference = extractReference(body)
  if (reference) return { kind: 'verse', reference, topicText: body }
  if (/\b(?:christmas|xmas)\b/i.test(body)) return { kind: 'christmas' }
  if (/\b(?:bible|verse|verses|scripture)\b/i.test(body)) return { kind: 'verse', topicText: body }
  if (/\b(?:hi|hello|hey|good\s+(?:morning|afternoon|evening))\b/i.test(body)) return { kind: 'greeting' }
  return null
}

export const KNOWN_COMMANDS = ['help', 'bible', 'meet', 'meeting', 'quiz', 'word', 'roast']

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const current = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = current
    }
  }
  return row[b.length]!
}

/** "!biblle" -> "!bible". Returns undefined for known commands and for text that is not close to any command. */
export function suggestCommand(text: string): string | undefined {
  const match = /^\s*!([a-z]{3,12})(?:\s|$)/i.exec(text)
  if (!match) return undefined
  const typed = match[1]!.toLowerCase()
  if (KNOWN_COMMANDS.includes(typed)) return undefined
  // Strict on short words, so other bots' commands ("!menu", "!ping") in a group are not mistaken for typos.
  const allowed = typed.length >= 6 ? 2 : 1
  let best: { command: string; score: number } | undefined
  for (const command of KNOWN_COMMANDS) {
    const score = distance(typed, command)
    if (score <= allowed && (!best || score < best.score)) best = { command, score }
  }
  return best ? '!' + best.command : undefined
}
