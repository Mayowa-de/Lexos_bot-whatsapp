import type { WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import { createLogger } from '../lib/logger.js'
import { updatePending } from '../store/pendingReplies.store.js'
import { isCoolingDown, markReplied } from '../store/replyCooldown.store.js'

const log = createLogger('delayed-reply')
const delayMs = env.replyDelayHours * 3_600_000
/** A reply that became due while the bot was off for a long time would be confusing, so it is dropped. */
const DROP_AFTER_MS = 12 * 3_600_000
let timer: NodeJS.Timeout | null = null
let activeSocket: WASocket | null = null
let ticking = false

export function delayedRepliesEnabled(): boolean {
  return delayMs > 0
}

/** Someone wrote to the owner and the owner counts as available: start the clock (the first unanswered message sets it). */
export async function trackIncoming(jid: string, name: string, now = Date.now()): Promise<void> {
  if (!delayedRepliesEnabled()) return
  await updatePending((doc) => {
    if (doc[jid]) return { result: undefined, changed: false }
    doc[jid] = { name, dueAt: now + delayMs }
    return { result: undefined, changed: true }
  })
}

/** The owner answered this chat: cancel the clock. */
export async function clearPending(jid: string): Promise<void> {
  if (!delayedRepliesEnabled()) return
  await updatePending((doc) => {
    if (!doc[jid]) return { result: undefined, changed: false }
    delete doc[jid]
    return { result: undefined, changed: true }
  })
}

export function delayedMessage(name: string): string {
  return env.delayedReplyMessage.replaceAll('{name}', name)
}

export function startDelayedReplies(sock: WASocket): void {
  stopDelayedReplies()
  if (!delayedRepliesEnabled()) return
  activeSocket = sock
  timer = setInterval(() => { void tick(sock) }, 60_000)
  timer.unref()
  void tick(sock)
}

export function stopDelayedReplies(): void {
  if (timer) clearInterval(timer)
  timer = null
  activeSocket = null
}

export async function tick(sock: WASocket, now = Date.now()): Promise<void> {
  if (ticking || activeSocket !== sock) return
  ticking = true
  try {
    await updatePending(async (doc) => {
      let changed = false
      for (const [jid, entry] of Object.entries(doc)) {
        if (activeSocket !== sock) break
        if (now < entry.dueAt) continue
        if (now - entry.dueAt > DROP_AFTER_MS || isCoolingDown(jid, env.cooldownMinutes * 60_000, now)) {
          delete doc[jid]
          changed = true
          continue
        }
        try {
          await sock.sendMessage(jid, { text: delayedMessage(entry.name) })
          markReplied(jid, now)
          delete doc[jid]
          changed = true
          log.info('sent a delayed away reply', { jid })
        } catch {
          log.warn('Delayed reply delivery failed; will retry', { jid })
        }
      }
      return { result: undefined, changed }
    })
  } catch (error) {
    log.error('Delayed reply check failed', error)
  } finally {
    ticking = false
  }
}
