import type { WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import { parseMeetingTime } from '../domain/meeting.js'
import { applyReply, meetingCard, missingFields, questionFor, type Draft } from '../domain/meetingDraft.js'
import { scheduleMeeting } from '../services/meeting.service.js'
import type { CommandContext } from './context.js'
import { react, sendReply } from './reply.js'

const timezone = env.businessHours.timezone
/** How long the bot waits for the rest of the details from the person who started the meeting. */
const TTL_MS = 10 * 60_000
const MAX_PENDING = 200

type Pending = { draft: Draft; chat: string; expiresAt: number }
const pendings = new Map<string, Pending>()

export function hasPendingMeeting(key: string): boolean {
  return pendings.has(key)
}

export function clearPendingMeetings(): void {
  pendings.clear()
}

/** Starts (or continues) a meeting: asks for whatever is missing, or schedules it when everything is known. */
export async function startMeetingFlow(sock: WASocket, chat: string, draft: Draft, ctx: CommandContext, now = Date.now()): Promise<void> {
  await advance(sock, chat, draft, ctx, now)
}

/**
 * Called for ordinary (non-command) messages. When this person is in the middle of describing a meeting,
 * their next message fills the gaps, with no command or bot name needed. Returns true when it was used.
 */
export async function continueMeetingFlow(sock: WASocket, chat: string, text: string, ctx: CommandContext, now = Date.now()): Promise<boolean> {
  const pending = pendings.get(ctx.key)
  if (!pending || pending.chat !== chat) return false
  if (now > pending.expiresAt) {
    pendings.delete(ctx.key)
    return false
  }
  if (/^\s*cancel\s*$/i.test(text)) {
    pendings.delete(ctx.key)
    await sendReply(sock, chat, 'Meeting setup cancelled.', { quoted: ctx.message })
    return true
  }
  const next = applyReply(pending.draft, text, now, timezone, missingFields(pending.draft))
  // Nothing useful in it: it was ordinary chat, so leave it for the other handlers and keep waiting.
  if (JSON.stringify(next) === JSON.stringify(pending.draft)) return false
  await advance(sock, chat, next, ctx, now)
  return true
}

async function advance(sock: WASocket, chat: string, draft: Draft, ctx: CommandContext, now: number): Promise<void> {
  const wait = async (next: Draft, text: string) => {
    if (pendings.size >= MAX_PENDING) pendings.delete(pendings.keys().next().value as string)
    pendings.set(ctx.key, { draft: next, chat, expiresAt: now + TTL_MS })
    await sendReply(sock, chat, text, { quoted: ctx.message })
  }

  const missing = missingFields(draft)
  if (missing.length) return wait(draft, questionFor(missing))

  const startsAt = parseMeetingTime(draft.date!, draft.time!, timezone)
  const withoutWhen = { title: draft.title }
  if (startsAt === null) {
    return wait(withoutWhen, "I couldn't use that date and time (it may not exist because of a clock change). 🗓️ What *date* and *time* should it be?")
  }
  if (startsAt <= Date.now()) {
    return wait(withoutWhen, '⏰ That time has already passed. What *date* and *time* should the meeting be?')
  }

  pendings.delete(ctx.key)
  await scheduleMeeting(chat, draft.title!, startsAt)
  await sendReply(sock, chat, meetingCard(draft.title!, startsAt, ctx.name, timezone), { quoted: ctx.message })
  await react(sock, ctx.message, '✅')
}
