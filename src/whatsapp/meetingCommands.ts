import { isJidGroup, type WASocket } from '@whiskeysockets/baileys'
import { env } from '../config/env.js'
import { formatMeetingTime, parseMeetingCommand, parseMeetingTime, resolveDateWord } from '../domain/meeting.js'
import { draftFromArgs, meetingCard } from '../domain/meetingDraft.js'
import { readingUsage } from '../domain/reading.js'
import { wordUsage } from '../domain/word.js'
import { listMeetings, scheduleMeeting } from '../services/meeting.service.js'
import { defaultContext, type CommandContext } from './context.js'
import { startMeetingFlow } from './meetingFlow.js'
import { handleReadingCommands } from './readingCommands.js'
import { react, sendReply } from './reply.js'

const timezone = env.businessHours.timezone
const help = [
  'Lexos Bot',
  'I help with business availability, group mentions, KJV Bible verses, group meetings and readings.',
  '',
  '!help — show this guide',
  '!bible John 3:16 — get a KJV verse (John 3:16-19 for a range)',
  '!roast @name birthday — a playful message for a birthday, christmas or win',
  '',
  'Meetings',
  '!meet — I ask for the title, date and time',
  '!meet title: Backend Team date: tomorrow time: 3pm — all in one message',
  '!meet 2027-01-15 14:30 Meeting title — the short form (today / tomorrow also work)',
  '!meet list — list upcoming meetings in this group',
  'Meeting times use ' + timezone + '. I post a reminder 30 minutes before the meeting.',
  '',
  'Just talk to me',
  'Say my name: "Lexos, give me a verse about hope", "Lexos, a Christmas wish", "Lexos, word of the day", "Lexos, create a meeting title: Backend Team".',
  '',
  'Reading group (group admin only)',
  readingUsage,
  '',
  'Word of the day (group admin only)',
  wordUsage,
].join('\n')
const usage = 'Use !meet YYYY-MM-DD HH:mm Meeting title (or today / tomorrow instead of the date) or !meet list. Times use ' + timezone + '.'

export async function handleMeetingCommands(
  sock: WASocket,
  chat: string,
  text: string,
  fromOwner = false,
  ctx: CommandContext = defaultContext(chat, fromOwner),
): Promise<boolean> {
  if (/^\s*!help\s*$/i.test(text)) {
    await sendReply(sock, chat, help, { quoted: ctx.message })
    return true
  }
  if (await handleReadingCommands(sock, chat, text, fromOwner)) return true
  const command = parseMeetingCommand(text)
  if (!command) return false
  if (!isJidGroup(chat)) {
    await sock.sendMessage(chat, { text: 'Please use !meet in the group where the meeting should be announced.' })
    return true
  }
  if (command.kind === 'help') {
    // Not the strict "date time title" form: work out what was given and ask for the rest.
    const args = /^\s*!meet(?:ing)?(?:\s+([\s\S]*))?\s*$/i.exec(text)?.[1] ?? ''
    await startMeetingFlow(sock, chat, draftFromArgs(args, Date.now(), timezone), ctx)
    return true
  }
  if (command.kind === 'list') {
    const meetings = await listMeetings(chat)
    const lines = meetings.slice(0, 20).map((m) => m.title + ' — ' + formatMeetingTime(m.startsAt, timezone))
    await sock.sendMessage(chat, { text: lines.length ? 'Upcoming meetings\n' + lines.join('\n') : 'No upcoming meetings in this group.' })
    return true
  }
  const startsAt = parseMeetingTime(resolveDateWord(command.date, Date.now(), timezone), command.time, timezone)
  if (!command.title || startsAt === null || startsAt <= Date.now()) {
    await sock.sendMessage(chat, { text: 'Please choose a valid future date and time. ' + usage })
    return true
  }
  const meeting = await scheduleMeeting(chat, command.title, startsAt)
  await sendReply(sock, chat, meetingCard(meeting.title, meeting.startsAt, ctx.name, timezone), { quoted: ctx.message })
  await react(sock, ctx.message, '✅')
  return true
}
