import { readDoc, writeDoc } from './docStore.js'

export type PendingReply = { name: string; dueAt: number }
export type PendingDoc = Record<string, PendingReply>

const NAME = 'pending-replies'
let queue: Promise<unknown> = Promise.resolve()

async function readPending(): Promise<PendingDoc> {
  const value = await readDoc(NAME)
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved pending replies must be an object.')
  }
  return value as PendingDoc
}

export function updatePending<T>(
  action: (doc: PendingDoc) => Promise<{ result: T; changed: boolean }> | { result: T; changed: boolean },
): Promise<T> {
  const operation = queue.then(async () => {
    const doc = await readPending()
    const { result, changed } = await action(doc)
    if (changed) await writeDoc(NAME, doc)
    return result
  })
  queue = operation.catch(() => undefined)
  return operation
}
