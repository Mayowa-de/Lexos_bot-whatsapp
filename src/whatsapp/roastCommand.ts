import type { WASocket } from '@whiskeysockets/baileys'
import { buildRoast, parseRoast } from '../domain/roast.js'
import { jidUser } from '../lib/phone.js'
import { isCoolingDown, markReplied } from '../store/replyCooldown.store.js'
import type { CommandContext } from './context.js'
import { sendReply } from './reply.js'

const COOLDOWN_MS = 10_000
const usage = 'Who should I roast? Use !roast @name birthday, !roast @name christmas or !roast @name win.'

/** Builds and sends a playful message for a birthday, Christmas or a win. Shared by !roast and "Lexos roast ...". */
export async function sendRoast(sock: WASocket, chat: string, args: string, ctx: CommandContext): Promise<void> {
  const { occasion, target } = parseRoast(args, ctx.mentioned)
  if (!target) {
    await sendReply(sock, chat, usage, { quoted: ctx.message })
    return
  }
  if (isCoolingDown(`roast:${chat}`, COOLDOWN_MS)) return
  markReplied(`roast:${chat}`)
  const mention = ctx.mentioned.includes(target)
  const name = mention ? '@' + jidUser(target) : target
  await sendReply(sock, chat, buildRoast(name, occasion), { quoted: ctx.message, mentions: mention ? [target] : undefined })
}

export async function handleRoastCommand(sock: WASocket, chat: string, text: string, ctx: CommandContext): Promise<boolean> {
  if (!/^\s*!roast\b/i.test(text)) return false
  await sendRoast(sock, chat, text, ctx)
  return true
}
