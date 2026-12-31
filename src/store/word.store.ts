import type { WordDoc } from '../domain/word.js'
import { readDoc, writeDoc } from './docStore.js'

const NAME = 'word-of-day'
let queue: Promise<unknown> = Promise.resolve()

async function readWords(): Promise<WordDoc> {
  const value = await readDoc(NAME)
  if (value === undefined) return { queue: [], groups: [] }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Saved word of the day must be an object.')
  }
  const doc = value as WordDoc
  doc.queue ??= []
  doc.groups ??= []
  return doc
}

export function updateWords<T>(
  action: (doc: WordDoc) => Promise<{ result: T; changed: boolean }> | { result: T; changed: boolean },
): Promise<T> {
  const operation = queue.then(async () => {
    const doc = await readWords()
    const { result, changed } = await action(doc)
    if (changed) await writeDoc(NAME, doc)
    return result
  })
  queue = operation.catch(() => undefined)
  return operation
}
