import type { GroupReading } from '../domain/reading.js'
import { readDoc, writeDoc } from './docStore.js'

const NAME = 'reading-groups'

export type ReadingDoc = Record<string, GroupReading>

let queue: Promise<unknown> = Promise.resolve()

async function readReading(): Promise<ReadingDoc> {
  const value = await readDoc(NAME)
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved reading groups must be an object.')
  }
  return value as ReadingDoc
}

/** The state of one group, created empty the first time it is used. */
export function groupOf(doc: ReadingDoc, groupJid: string): GroupReading {
  const group = (doc[groupJid] ??= { lastListIds: [], quizzes: [] })
  group.lastListIds ??= []
  group.quizzes ??= []
  return group
}

/** Runs one read-change-write at a time, like the meetings store, so two commands cannot overwrite each other. */
export function updateReading<T>(
  action: (doc: ReadingDoc) => Promise<{ result: T; changed: boolean }> | { result: T; changed: boolean },
): Promise<T> {
  const operation = queue.then(async () => {
    const doc = await readReading()
    const { result, changed } = await action(doc)
    if (changed) await writeDoc(NAME, doc)
    return result
  })
  queue = operation.catch(() => undefined)
  return operation
}
