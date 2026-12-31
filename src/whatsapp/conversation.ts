import { isJidGroup, type WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import { parseBibleCommand } from '../domain/bibleCommand.js'
import { detectIntent, isAddressed, wakeWordPattern, type Intent } from '../domain/intents.js'
import { draftFromRequest } from '../domain/meetingDraft.js'
import { christmasGreeting } from '../domain/roast.js'
import { christmasVerses, pickVerse } from '../domain/verses.js'
import { createLogger } from '../lib/logger.js'
import { fetchKjvVerse } from '../services/bible.service.js'
import { currentWordText } from '../services/word.service.js'
import type { CommandContext } from './context.js'
import { startMeetingFlow } from './meetingFlow.js'
import { sendReply } from './reply.js'
import { sendRoast } from './roastCommand.js'

const log = createLogger('conversation')
const timezone = env.businessHours.timezone

const hint = `I'm here 👋 Ask me for a Bible verse, a Christmas wish, the word of the day, or to schedule a meeting. Send !help to see every command.`

function timeOfDay(now: number): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(now))
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
}

async function verseText(reference: string): Promise<string | null> {
  const command = parseBibleCommand('!bible ' + reference)
  if (command?.kind !== 'verse') return null
  try {
    return await fetchKjvVerse(command.id, command.endVerse)
  } catch {
    log.warn('Bible verse lookup failed')
    return null
  }
}

/**
 * Chat in plain words. The bot only wakes up when its name is in the message ("Lexos, give me a verse");
 * then it reads the rest and answers the matching request. Returns true when it replied.
 */
export async function handleConversation(sock: WASocket, chat: string, text: string, ctx: CommandContext): Promise<boolean> {
  if (!wakeWordPattern(env.botName).test(text)) return false
  const reply = (message: string, mentions?: string[]) => sendReply(sock, chat, message, { quoted: ctx.message, mentions })

  // A meeting request is decided only by the words before "title:", so a title like "Backend meeting" cannot trigger it.
  const draft = draftFromRequest(text, Date.now(), timezone)
  if (draft) {
    if (!isJidGroup(chat)) await reply('Please ask me in the group where the meeting should be announced.')
    else await startMeetingFlow(sock, chat, draft, ctx)
    return true
  }

  const intent = detectIntent(text, env.botName)
  if (!intent) {
    if (!isAddressed(text, env.botName)) return false
    await reply(hint)
    return true
  }
  await answer(sock, chat, intent, ctx, reply)
  return true
}

async function answer(
  sock: WASocket,
  chat: string,
  intent: Intent,
  ctx: CommandContext,
  reply: (message: string, mentions?: string[]) => Promise<void>,
): Promise<void> {
  switch (intent.kind) {
    case 'greeting':
      await reply(`Good ${timeOfDay(Date.now())}, ${ctx.name}! 👋\n\n${hint}`)
      return
    case 'word':
      await reply(await currentWordText())
      return
    case 'roast':
      await sendRoast(sock, chat, intent.args, ctx)
      return
    case 'christmas': {
      const reference = christmasVerses[Math.floor(Math.random() * christmasVerses.length)]!
      const verse = await verseText(reference)
      await reply(christmasGreeting(ctx.name) + (verse ? '\n\n' + verse : ''))
      return
    }
    case 'verse': {
      const reference = intent.reference ?? pickVerse(intent.topicText)
      const verse = await verseText(reference)
      await reply(verse ?? 'Sorry, I could not retrieve that verse right now. Please check the reference or try again later.')
      return
    }
  }
}
