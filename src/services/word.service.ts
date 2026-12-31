import type { WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import { localDateKey, quizDue } from '../domain/reading.js'
import { formatWord, formatWordList, type WordEntry } from '../domain/word.js'
import { createLogger } from '../lib/logger.js'
import { updateWords } from '../store/word.store.js'

const log = createLogger('word')
const timezone = env.businessHours.timezone
const MAX_QUEUE = 100
let timer: NodeJS.Timeout | null = null
let activeSocket: WASocket | null = null
let ticking = false

export async function addWord(entry: WordEntry): Promise<string> {
  return updateWords((doc) => {
    if (doc.queue.length >= MAX_QUEUE) return { result: `The queue is full (${MAX_QUEUE} words).`, changed: false }
    doc.queue.push(entry)
    return { result: `Queued "${entry.word}". ${doc.queue.length} word${doc.queue.length === 1 ? '' : 's'} waiting.`, changed: true }
  })
}

export async function listWords(): Promise<string> {
  return updateWords((doc) => ({ result: formatWordList(doc.queue), changed: false }))
}

/** The word people get when they ask. Words are only taken off the queue when one is posted. */
export async function currentWordText(): Promise<string> {
  return updateWords((doc) => ({
    result: doc.current ? formatWord(doc.current) : 'No word of the day has been posted yet.',
    changed: false,
  }))
}

export async function setMorningPost(groupJid: string, on: boolean): Promise<string> {
  return updateWords((doc) => {
    const has = doc.groups.includes(groupJid)
    if (on && !has) doc.groups.push(groupJid)
    if (!on) doc.groups = doc.groups.filter((jid) => jid !== groupJid)
    return {
      result: on ? `✅ This group will get the word of the day every morning at ${env.word.label}.` : 'This group will no longer get the morning word.',
      changed: on !== has,
    }
  })
}

/** Takes the next queued word, makes it the current one and posts it to this chat. Returns a message only when there was nothing to post. */
export async function postWordNow(sock: WASocket, chat: string): Promise<string | null> {
  return updateWords(async (doc) => {
    const next = doc.queue[0]
    if (!next) return { result: 'The word queue is empty. Add one with !word add Word | Meaning', changed: false }
    await sock.sendMessage(chat, { text: formatWord(next) })
    doc.queue.shift()
    doc.current = next
    return { result: null, changed: true }
  })
}

export function startWordScheduler(sock: WASocket): void {
  stopWordScheduler()
  activeSocket = sock
  timer = setInterval(() => { void tick(sock) }, 30_000)
  timer.unref()
  void tick(sock)
}

export function stopWordScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
  activeSocket = null
}

/** Posts the next queued word to every subscribed group once a day at WORD_TIME (up to 30 minutes late). */
export async function tick(sock: WASocket, now = Date.now()): Promise<void> {
  if (ticking || activeSocket !== sock) return
  ticking = true
  try {
    await updateWords(async (doc) => {
      if (!doc.groups.length || !quizDue(now, timezone, env.word.minutes, doc.lastPostDate)) return { result: undefined, changed: false }
      const next = doc.queue[0]
      if (!next) {
        log.warn('The word queue is empty, so no word of the day was posted. Add words with !word add.')
        doc.lastPostDate = localDateKey(now, timezone)
        return { result: undefined, changed: true }
      }
      let delivered = 0
      for (const groupJid of doc.groups) {
        try {
          await sock.sendMessage(groupJid, { text: formatWord(next) })
          delivered++
        } catch {
          log.warn('Word of the day delivery failed', { groupJid })
        }
      }
      if (delivered === 0) return { result: undefined, changed: false } // retry within the catch-up window
      doc.queue.shift()
      doc.current = next
      doc.lastPostDate = localDateKey(now, timezone)
      return { result: undefined, changed: true }
    })
  } catch (error) {
    log.error('Word of the day check failed', error)
  } finally {
    ticking = false
  }
}
