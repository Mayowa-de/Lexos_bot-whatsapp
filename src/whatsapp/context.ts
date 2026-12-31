import type { WAMessage } from '@whiskeysockets/baileys'
import { getMentionedJids } from '../domain/messageText.js'

/** Who sent a command and what the message carried. Optional everywhere, so plain calls (and tests) still work. */
export type CommandContext = {
  message?: WAMessage | undefined
  fromOwner: boolean
  /** Identifies the person in a chat, e.g. to remember a meeting they are still describing. */
  key: string
  name: string
  mentioned: string[]
}

export function defaultContext(chat: string, fromOwner: boolean): CommandContext {
  return {
    fromOwner,
    key: `${chat}:${fromOwner ? 'owner' : 'anyone'}`,
    name: fromOwner ? 'Group admin' : 'A member',
    mentioned: [],
  }
}

export function contextFor(message: WAMessage, chat: string, fromOwner: boolean): CommandContext {
  const key = message.key as WAMessage['key'] & { participantAlt?: string | null }
  const sender = fromOwner ? 'owner' : key.participantAlt || key.participant || chat
  return {
    message,
    fromOwner,
    key: `${chat}:${sender}`,
    name: message.pushName?.trim() || (fromOwner ? 'Group admin' : 'A member'),
    mentioned: getMentionedJids(message.message),
  }
}
