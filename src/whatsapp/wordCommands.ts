import { isJidGroup, type WASocket } from '@whiskeysockets/baileys'
import { parseWordCommand, wordUsage } from '../domain/word.js'
import { addWord, listWords, postWordNow, setMorningPost } from '../services/word.service.js'
import type { CommandContext } from './context.js'
import { react, sendReply } from './reply.js'

/** !word ... — the owner writes the words, the bot posts them. Owner-only, like the other group-changing commands. */
export async function handleWordCommand(sock: WASocket, chat: string, text: string, ctx: CommandContext): Promise<boolean> {
  const command = parseWordCommand(text)
  if (!command) return false
  const say = (message: string) => sendReply(sock, chat, message, { quoted: ctx.message })

  if (!ctx.fromOwner) {
    await say('Only the group admin can use this command.')
    return true
  }
  switch (command.kind) {
    case 'help':
      await say((command.reason ? command.reason + '\n\n' : '') + wordUsage)
      break
    case 'add':
      await say(await addWord(command.entry))
      await react(sock, ctx.message, '✅')
      break
    case 'list':
      await say(await listWords())
      break
    case 'now': {
      const problem = await postWordNow(sock, chat)
      if (problem) await say(problem)
      break
    }
    case 'here':
    case 'stop':
      if (!isJidGroup(chat)) await say('Please use this command in the group.')
      else await say(await setMorningPost(chat, command.kind === 'here'))
      break
  }
  return true
}
