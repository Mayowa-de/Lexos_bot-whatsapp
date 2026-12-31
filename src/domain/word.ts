export type WordEntry = { word: string; meaning: string }

export type WordDoc = {
  queue: WordEntry[]
  /** The word posted most recently. "Lexos, what's the word of the day?" answers with this. */
  current?: WordEntry
  /** Groups that get the word every morning (added with !word here). */
  groups: string[]
  /** YYYY-MM-DD (in TIMEZONE) of the last scheduled post. */
  lastPostDate?: string
}

export type WordCommand =
  | { kind: 'add'; entry: WordEntry }
  | { kind: 'list' }
  | { kind: 'now' }
  | { kind: 'here' }
  | { kind: 'stop' }
  | { kind: 'help'; reason?: string }

export const wordUsage = [
  '!word add Resilience | Recovering quickly from setbacks — queue a word',
  '!word list — show the queued words',
  '!word now — post the next word here',
  '!word here — post a word here every morning',
  '!word stop — stop the morning post in this group',
].join('\n')

const MAX_WORD = 60
const MAX_MEANING = 400

export function parseWordCommand(text: string): WordCommand | null {
  const command = /^\s*!word(?:\s+([\s\S]*))?\s*$/i.exec(text)
  if (!command) return null
  const args = (command[1] ?? '').trim()
  if (/^list$/i.test(args)) return { kind: 'list' }
  if (/^now$/i.test(args)) return { kind: 'now' }
  if (/^here$/i.test(args)) return { kind: 'here' }
  if (/^stop$/i.test(args)) return { kind: 'stop' }
  const add = /^add\s+([\s\S]+)$/i.exec(args)
  if (!add) return { kind: 'help' }
  const [word = '', ...rest] = add[1]!.split('|')
  const entry = { word: word.trim(), meaning: rest.join('|').trim() }
  if (!entry.word || !entry.meaning) return { kind: 'help', reason: 'Use: !word add Word | Meaning' }
  if (entry.word.length > MAX_WORD || entry.meaning.length > MAX_MEANING) {
    return { kind: 'help', reason: 'That word or meaning is too long.' }
  }
  return { kind: 'add', entry }
}

export function formatWord(entry: WordEntry): string {
  return ['📖 *Word of the Day*', '━━━━━━━━━━━━━━━━━━', `*${entry.word}*`, entry.meaning].join('\n')
}

export function formatWordList(queue: WordEntry[]): string {
  if (!queue.length) return 'The word queue is empty. Add one with !word add Word | Meaning'
  return ['*Queued words*', ...queue.slice(0, 20).map((entry, index) => `${index + 1}. ${entry.word}`)].join('\n')
}
