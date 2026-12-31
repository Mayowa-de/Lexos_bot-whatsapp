import type { CacheStore, proto, WAMessage, WAMessageKey } from '@whiskeysockets/baileys'

/**
 * "Waiting for this message" on a phone means that phone could not decrypt what the bot sent and asked
 * for it again. Baileys can only send it again if it can look the original message up (getMessage),
 * so the bot keeps its recent outgoing messages here. Memory only: retries happen within minutes.
 */
const MAX_SENT = 1000
const sent = new Map<string, NonNullable<WAMessage['message']>>()

export function rememberSent(message: WAMessage): void {
  const id = message.key.id
  if (!message.key.fromMe || !id || !message.message) return
  sent.delete(id)
  sent.set(id, message.message)
  if (sent.size > MAX_SENT) {
    const oldest = sent.keys().next().value
    if (oldest) sent.delete(oldest)
  }
}

export async function getSentMessage(key: WAMessageKey): Promise<proto.IMessage | undefined> {
  return key.id ? sent.get(key.id) : undefined
}

/** Tracks how many times each message was retried, so a broken session cannot cause an endless retry loop. */
export function createRetryCache(): CacheStore {
  const values = new Map<string, { value: unknown; expires: number }>()
  const TTL_MS = 10 * 60_000
  return {
    get<T>(key: string): T | undefined {
      const entry = values.get(key)
      if (!entry) return undefined
      if (entry.expires < Date.now()) {
        values.delete(key)
        return undefined
      }
      return entry.value as T
    },
    set<T>(key: string, value: T): void {
      values.set(key, { value, expires: Date.now() + TTL_MS })
      if (values.size > 2000) values.delete(values.keys().next().value as string)
    },
    del(key: string): void {
      values.delete(key)
    },
    flushAll(): void {
      values.clear()
    },
  }
}
