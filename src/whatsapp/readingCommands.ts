import { isJidGroup, type WASocket } from '@whiskeysockets/baileys'
import { parseReadingCommand, readingUsage } from '../domain/reading.js'
import {
  addQuestion,
  listQuestions,
  postQuizNow,
  quizAnswers,
  readingList,
  removeQuestion,
  selectReading,
} from '../services/reading.service.js'

/**
 * Group reading commands: !meeting list / select and !quiz ... They are owner-only, because they
 * change what the whole group sees. "Owner" means the message came from the linked phone.
 */
export async function handleReadingCommands(
  sock: WASocket,
  chat: string,
  text: string,
  fromOwner: boolean,
): Promise<boolean> {
  const command = parseReadingCommand(text)
  if (!command) return false
  const say = (message: string) => sock.sendMessage(chat, { text: message })

  if (!isJidGroup(chat)) {
    await say('Please use this command in the group.')
    return true
  }
  if (!fromOwner) {
    await say('Only the group admin can use this command.')
    return true
  }

  switch (command.kind) {
    case 'meeting-help':
      await say('Reading group commands\n' + readingUsage)
      break
    case 'quiz-help':
      await say((command.reason ? command.reason + '\n\n' : '') + readingUsage)
      break
    case 'list':
      await say(await readingList(chat))
      break
    case 'select':
      await say(await selectReading(chat, command.number))
      break
    case 'quiz-add':
      await say(await addQuestion(chat, command))
      break
    case 'quiz-list':
      await say(await listQuestions(chat))
      break
    case 'quiz-remove':
      await say(await removeQuestion(chat, command.number))
      break
    case 'quiz-answers':
      await say(await quizAnswers(chat))
      break
    case 'quiz-now': {
      const problem = await postQuizNow(sock, chat)
      if (problem) await say(problem)
      break
    }
  }
  return true
}
