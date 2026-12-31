import type { WAMessage, WASocket } from '@whiskeysockets/baileys'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type ReplyOptions = {
  /** The message being answered. WhatsApp shows it above the reply, so the answer is clearly tied to the question. */
  quoted?: WAMessage | undefined
  mentions?: string[] | undefined
  /** Show "typing..." first. On by default; it is skipped when the socket cannot do it. */
  typing?: boolean | undefined
}

/** Sends a reply the way a person would: a short "typing...", the message quoted, optional @mentions. */
export async function sendReply(sock: WASocket, chat: string, text: string, options: ReplyOptions = {}): Promise<void> {
  const canType = options.typing !== false && typeof sock.sendPresenceUpdate === 'function'
  if (canType) {
    try {
      await sock.sendPresenceUpdate('composing', chat)
      await sleep(Math.min(1_200, 300 + text.length * 6))
    } catch {
      // typing indicators are cosmetic
    }
  }
  const content = options.mentions?.length ? { text, mentions: options.mentions } : { text }
  await sock.sendMessage(chat, content, options.quoted ? { quoted: options.quoted } : undefined)
  if (canType) await sock.sendPresenceUpdate('paused', chat).catch(() => undefined)
}

/** Puts a reaction (for example ✅) on a message. Never throws, because a missing reaction should not break a command. */
export async function react(sock: WASocket, message: WAMessage | undefined, emoji: string): Promise<void> {
  const chat = message?.key.remoteJid
  if (!message || !chat) return
  try {
    await sock.sendMessage(chat, { react: { text: emoji, key: message.key } })
  } catch {
    // cosmetic
  }
}
