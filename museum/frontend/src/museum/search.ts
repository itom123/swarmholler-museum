import { normalizeUploadText } from '@/library/user-library'
import type { Catalogue, Entry, Kind } from './catalogue'

const NEAR: Record<Kind, readonly Kind[]> = { work: ['artist'], exhibition: ['artist', 'space', 'work'], artist: [], space: [], archive: ['space'] }

const known = new WeakMap<Catalogue, Map<string, { title: string; all: string }>>()

function textsOf(catalogue: Catalogue) {
  const ready = known.get(catalogue)
  if (ready) return ready
  const texts = new Map(catalogue.records.map((entry) => {
    const near = NEAR[entry.kind].flatMap((kind) => catalogue.linked(entry.id, kind).map((one) => one.entry.title))
    const title = normalizeUploadText(`${entry.title} ${entry.details.other ?? ''}`)
    return [entry.id, { title, all: normalizeUploadText([title, ...Object.values(entry.details), ...near].join(' ')) }]
  }))
  known.set(catalogue, texts)
  return texts
}

export const wordsIn = (query: string) => [...new Set(normalizeUploadText(query).split(' ').filter(Boolean))]

export function search(catalogue: Catalogue, entries: readonly Entry[], query: string): Entry[] {
  const words = wordsIn(query)
  if (!words.length) return [...entries]
  const texts = textsOf(catalogue)
  const inTitle = (entry: Entry) => words.every((word) => texts.get(entry.id)!.title.includes(word))
  return entries.filter((entry) => words.every((word) => texts.get(entry.id)!.all.includes(word))).toSorted((a, b) => Number(inTitle(b)) - Number(inTitle(a)))
}
