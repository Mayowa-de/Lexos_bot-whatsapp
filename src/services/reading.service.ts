import { randomUUID } from 'node:crypto'
import type { WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import {
  formatAnswers,
  formatQuestionList,
  formatQuiz,
  formatReadingList,
  formatSelected,
  localDateKey,
  quizDue,
  type Quiz,
} from '../domain/reading.js'
import { createLogger } from '../lib/logger.js'
import { groupOf, updateReading } from '../store/reading.store.js'
import { getMeeting, listMeetings } from './meeting.service.js'

const log = createLogger('reading')
const timezone = env.businessHours.timezone
const TICK_MS = 30_000
const MAX_QUESTIONS_PER_READING = 20
const MAX_LISTED = 15

let timer: NodeJS.Timeout | null = null
let activeSocket: WASocket | null = null
let ticking = false

const NO_ACTIVE = 'No reading is selected. Send !meeting list, then !meeting select <number>.'

export async function readingList(groupJid: string): Promise<string> {
  const shown = (await listMeetings(groupJid)).slice(0, MAX_LISTED)
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    group.lastListIds = shown.map((meeting) => meeting.id)
    const active = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    return { result: formatReadingList(shown, active, timezone), changed: true }
  })
}

export async function selectReading(groupJid: string, number: number): Promise<string> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const id = group.lastListIds[number - 1]
    if (!id) return { result: 'Send !meeting list first, then pick a number from that list.', changed: false }
    const meeting = await getMeeting(id)
    if (!meeting) return { result: 'That reading no longer exists. Send !meeting list again.', changed: false }
    group.activeMeetingId = id
    return { result: formatSelected(meeting, timezone, env.quiz.label), changed: true }
  })
}

function questionsFor(quizzes: Quiz[], meetingId: string): Quiz[] {
  return quizzes.filter((quiz) => quiz.meetingId === meetingId)
}

export async function addQuestion(
  groupJid: string,
  input: { question: string; options: string[]; answer: number },
): Promise<string> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const meeting = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    if (!meeting) return { result: NO_ACTIVE, changed: false }
    const existing = questionsFor(group.quizzes, meeting.id)
    if (existing.length >= MAX_QUESTIONS_PER_READING) {
      return { result: `A reading can have at most ${MAX_QUESTIONS_PER_READING} questions.`, changed: false }
    }
    group.quizzes.push({ id: randomUUID(), meetingId: meeting.id, ...input, posted: false })
    return { result: `Question ${existing.length + 1} added for "${meeting.title}".`, changed: true }
  })
}

export async function listQuestions(groupJid: string): Promise<string> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const meeting = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    if (!meeting) return { result: NO_ACTIVE, changed: false }
    // Answers are left out on purpose: the owner may send this command in the group.
    return { result: formatQuestionList(meeting.title, questionsFor(group.quizzes, meeting.id)), changed: false }
  })
}

export async function removeQuestion(groupJid: string, number: number): Promise<string> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const meeting = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    if (!meeting) return { result: NO_ACTIVE, changed: false }
    const target = questionsFor(group.quizzes, meeting.id)[number - 1]
    if (!target) return { result: `There is no question ${number}. Send !quiz list to see them.`, changed: false }
    group.quizzes = group.quizzes.filter((quiz) => quiz.id !== target.id)
    return { result: `Question ${number} removed.`, changed: true }
  })
}

/** The answers of questions that were already posted. Unposted answers are never shown. */
export async function quizAnswers(groupJid: string): Promise<string> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const meeting = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    if (!meeting) return { result: NO_ACTIVE, changed: false }
    const posted = questionsFor(group.quizzes, meeting.id).filter((quiz) => quiz.posted)
    if (!posted.length) return { result: 'No quiz has been posted for this reading yet.', changed: false }
    return { result: formatAnswers(meeting.title, posted), changed: false }
  })
}

/** Posts the unposted questions of the current reading. A question is only marked posted after WhatsApp accepted the message. */
export async function postQuizNow(sock: WASocket, groupJid: string): Promise<string | null> {
  return updateReading(async (doc) => {
    const group = groupOf(doc, groupJid)
    const meeting = group.activeMeetingId ? await getMeeting(group.activeMeetingId) : undefined
    if (!meeting) return { result: NO_ACTIVE, changed: false }
    const pending = questionsFor(group.quizzes, meeting.id).filter((quiz) => !quiz.posted)
    if (!pending.length) return { result: 'There are no new questions to post. Add some with !quiz add.', changed: false }
    await sock.sendMessage(groupJid, { text: formatQuiz(meeting.title, pending) })
    for (const quiz of pending) quiz.posted = true
    return { result: null, changed: true }
  })
}

export function startQuizScheduler(sock: WASocket): void {
  stopQuizScheduler()
  activeSocket = sock
  timer = setInterval(() => { void tick(sock) }, TICK_MS)
  timer.unref()
  void tick(sock)
}

export function stopQuizScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
  activeSocket = null
}

/** Posts each group's quiz once a day at QUIZ_TIME (or up to 30 minutes late after a restart). */
export async function tick(sock: WASocket, now = Date.now()): Promise<void> {
  if (ticking || activeSocket !== sock) return
  ticking = true
  try {
    await updateReading(async (doc) => {
      let changed = false
      for (const [groupJid, group] of Object.entries(doc)) {
        if (activeSocket !== sock) break
        if (!group.activeMeetingId) continue
        if (!quizDue(now, timezone, env.quiz.minutes, group.lastQuizDate)) continue
        const meeting = await getMeeting(group.activeMeetingId)
        const pending = meeting ? questionsFor(group.quizzes, meeting.id).filter((quiz) => !quiz.posted) : []
        if (!meeting || !pending.length) continue
        try {
          await sock.sendMessage(groupJid, { text: formatQuiz(meeting.title, pending) })
          for (const quiz of pending) quiz.posted = true
          group.lastQuizDate = localDateKey(now, timezone)
          changed = true
        } catch {
          log.warn('Quiz delivery failed; will retry within the catch-up window', { groupJid })
        }
      }
      return { result: undefined, changed }
    })
  } catch (error) {
    log.error('Nightly quiz check failed', error)
  } finally {
    ticking = false
  }
}
