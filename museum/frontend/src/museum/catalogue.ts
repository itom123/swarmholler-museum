import { useSyncExternalStore } from 'react'
import type { LibraryBook } from '@/library/user-library'

export type Kind = 'work' | 'exhibition' | 'artist' | 'space'
export type Field = { name: string; label: string; form: 'text' | 'long' | 'number' | 'date' | 'web' | 'choice' | 'room'; choices: string[] }
export type Picture = { id: string; name: string; width: number; height: number; tint: string; caption: string; version: string }
export type Model = { label: string; name: string; size: number }
export type RoomEntry = { id: string; label: string; folder: string; models: Model[] }
export type Entry = {
  id: string
  kind: Kind
  title: string
  details: Record<string, string>
  createdAt: number
  updatedAt: number
  pictures: Picture[]
  models: Model[]
  rooms: RoomEntry[]
}
export type Link = { from: string; to: string; number: string }
export type Citation = { id: string; record: string; title: string; authors: string[]; year: string; code: string; passage: string; note: string; hidden: boolean; item: LibraryBook | null }
type State = { fields: Record<Kind, Field[]>; records: Entry[]; links: Link[]; citations: Citation[]; library: string; rooms: string[] }
export type Linked = { entry: Entry; number: string }

export type Catalogue = State & {
  get: (id: string) => Entry | undefined
  of: (kind: Kind) => Entry[]
  linked: (id: string, kind: Kind) => Linked[]
  cites: (id: string) => Citation[]
  citedBy: (bookId: string) => Entry[]
}

export class Refusal extends Error {
  field: string
  constructor(message: string, field = '') {
    super(message)
    this.field = field
  }
}

const API = '/api/v1'
let catalogue: Catalogue | null = null
let failure = ''
let seen = ''
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const grouped = <T,>(list: readonly T[], key: (value: T) => string) => {
  const groups = new Map<string, T[]>()
  for (const value of list) groups.set(key(value), [...(groups.get(key(value)) ?? []), value])
  return groups
}

function indexed(state: State): Catalogue {
  const byId = new Map(state.records.map((entry) => [entry.id, entry]))
  const byKind = grouped(state.records, (entry) => entry.kind)
  const near = new Map<string, Linked[]>()
  const join = (at: string, to: string, number: string) => near.set(at, [...(near.get(at) ?? []), { entry: byId.get(to)!, number }])
  for (const { from, to, number } of state.links) {
    join(from, to, number)
    join(to, from, number)
  }
  const cited = grouped(state.citations, (one) => one.record)
  const books = grouped(state.citations.filter((one) => one.item), (one) => one.item!.id)
  return {
    ...state,
    get: (id) => byId.get(id),
    of: (kind) => byKind.get(kind) ?? [],
    linked: (id, kind) => (near.get(id) ?? []).filter(({ entry }) => entry.kind === kind),
    cites: (id) => cited.get(id) ?? [],
    citedBy: (bookId) => [...new Set((books.get(bookId) ?? []).map((one) => byId.get(one.record)!))],
  }
}

function take(state: State) {
  const now = JSON.stringify(state)
  failure = ''
  if (now !== seen) {
    seen = now
    catalogue = indexed(state)
  }
  tell()
}

async function ask<T>(path: string, options: RequestInit = {}): Promise<T> {
  let answer: Response
  try {
    answer = await fetch(API + path, { ...options, headers: { 'X-Museum': '1' } })
  } catch {
    throw new Refusal('The museum service is offline.')
  }
  const said = await answer.json().catch(() => ({}))
  if (!answer.ok) throw new Refusal(said.error || 'Something went wrong. Try again.', said.field)
  return said
}

export async function load() {
  try { take(await ask<State>('/state')) } catch (error) {
    failure = (error as Refusal).message
    tell()
  }
}

async function change(path: string, options: RequestInit): Promise<string> {
  const { id, state } = await ask<{ id: string; state: State }>(path, options)
  take(state)
  return id
}

export type Draft = {
  kind: Kind
  title: string
  details: Record<string, string>
  updatedAt?: number
  links?: { to: string; number: string }[]
  citations?: Partial<Citation & { itemId: string }>[]
  pictures?: { id: string; caption: string }[]
}

export const save = (id: string | null, draft: Draft) => change(id ? `/records/${id}` : '/records', { method: id ? 'PUT' : 'POST', body: JSON.stringify(draft) })
export const remove = (id: string) => change(`/records/${id}`, { method: 'DELETE' })
export const restore = (id: string) => change(`/records/${id}/restore`, { method: 'POST' })
export const addPicture = (id: string, file: File, caption: string) => change(`/records/${id}/pictures?${new URLSearchParams({ name: file.name, caption })}`, { method: 'POST', body: file })
export const askLibrary = (q: string) => ask<{ items: LibraryBook[] }>(`/library?${new URLSearchParams({ q })}`).then(({ items }) => items)

export const pictureAt = (picture: Picture, width?: number) => `${API}/pictures/${picture.id}${width ? `/${width}` : ''}?v=${picture.version}`
export const modelAt = (entry: Entry, model: Model, folder = entry.details.room) => `${API}/rooms/${folder}/${model.name}`

export const entryNow = (id: string) => catalogue?.get(id)
export const useCatalogue = () => useSyncExternalStore(subscribe, () => catalogue)
export const useFailure = () => useSyncExternalStore(subscribe, () => failure)
