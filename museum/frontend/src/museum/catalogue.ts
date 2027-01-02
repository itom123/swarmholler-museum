import { useSyncExternalStore } from 'react'
import type { LibraryBook } from '@/library/user-library'

export type Kind = 'work' | 'exhibition' | 'artist' | 'space' | 'archive'
export type Field = { name: string; label: string; form: 'text' | 'long' | 'number' | 'date' | 'web' | 'choice' | 'room' | 'rooms' | 'atlas'; choices: string[] }
export type Picture = { id: string; name: string; width: number; height: number; tint: string; caption: string; version: string }
export type Sound = { name: string; version: string }
export type Model = { label: string; name: string; size: number }
export type RoomRow = { id: string; label: string; folder: string; works?: string[] }
export type RoomEntry = RoomRow & { models: Model[] }
export type Entry = {
  id: string
  kind: Kind
  title: string
  details: Record<string, string>
  createdAt: number
  updatedAt: number
  pictures: Picture[]
  sound?: Sound | null
  models: Model[]
  rooms: RoomEntry[]
  roomList: RoomRow[]
  atlas: string
}
export type Link = { from: string; to: string; number: string }
export type Citation = { id: string; record: string; title: string; authors: string[]; year: string; code: string; passage: string; note: string; hidden: boolean; item: LibraryBook | null; file: CitedFile | null }
export type CitedFile = { archive: string; id: string; atlas: string; title?: string; original?: string; pages?: number }
export type ArchiveFile = { id: string; title: string; original: string; released: string; access: string; pages: number }
export type FoundFiles = { archive: string; title: string; atlas: string; total: number; files: ArchiveFile[] }
export type AtlasFacts = { counts: [string, number][]; access: [string, number][]; languages: string[]; findings: string[] }
type RecordData = Omit<Entry, 'details' | 'roomList'> & { details: Record<string, string | RoomRow[]> }
type State = { fields: Record<Kind, Field[]>; records: RecordData[]; links: Link[]; citations: Citation[]; library: string; rooms: string[]; atlases: string[]; edits: boolean; signedIn: boolean }
export type Linked = { entry: Entry; number: string }

export type Catalogue = Omit<State, 'records'> & {
  records: Entry[]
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
let isClosed = false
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
  const records = state.records.map((entry): Entry => {
    const { rooms, ...details } = entry.details
    return { ...entry, details: details as Record<string, string>, roomList: Array.isArray(rooms) ? rooms : [] }
  })
  const byId = new Map(records.map((entry) => [entry.id, entry]))
  const byKind = grouped(records, (entry) => entry.kind)
  const near = new Map<string, Linked[]>()
  const join = (at: string, to: string, number: string) => near.set(at, [...(near.get(at) ?? []), { entry: byId.get(to)!, number }])
  for (const { from, to, number } of state.links) {
    join(from, to, number)
    join(to, from, number)
  }
  for (const show of byKind.get('exhibition') ?? []) {
    const linked = new Set(near.get(show.id)?.map(({ entry }) => entry.id))
    for (const room of show.roomList) {
      for (const id of room.works ?? []) {
        if (linked.has(id) || byId.get(id)?.kind !== 'work') continue
        join(show.id, id, '')
        join(id, show.id, '')
        linked.add(id)
      }
    }
  }
  const cited = grouped(state.citations, (one) => one.record)
  const books = grouped(state.citations.filter((one) => one.item), (one) => one.item!.id)
  return {
    ...state,
    records,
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
  isClosed = false
  if (now !== seen) {
    seen = now
    catalogue = indexed(state)
  }
  tell()
}

function close() {
  isClosed = true
  catalogue = null
  seen = ''
  failure = ''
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
  if (answer.status === 401) close()
  if (!answer.ok) throw new Refusal(said.error || 'Something went wrong. Try again.', said.field)
  return said
}

export async function load() {
  try { take(await ask<State>('/state')) } catch (error) {
    if (!isClosed) failure = (error as Refusal).message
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
  details: Record<string, string | RoomRow[]>
  updatedAt?: number
  links?: { to: string; number: string }[]
  citations?: Partial<Omit<Citation, 'file'> & { itemId: string; archive: string; file: string }>[]
  pictures?: { id: string; caption: string }[]
  sound?: null
}

export const save = (id: string | null, draft: Draft) => change(id ? `/records/${id}` : '/records', { method: id ? 'PUT' : 'POST', body: JSON.stringify(draft) })
export const remove = (id: string) => change(`/records/${id}`, { method: 'DELETE' })
export const restore = (id: string) => change(`/records/${id}/restore`, { method: 'POST' })
export const addPicture = (id: string, file: File, caption: string) => change(`/records/${id}/pictures?${new URLSearchParams({ name: file.name, caption })}`, { method: 'POST', body: file })
export const addSound = (id: string, file: File) => change(`/records/${id}/sound?${new URLSearchParams({ name: file.name })}`, { method: 'POST', body: file })
export const askLibrary = (q: string) => ask<{ items: LibraryBook[] }>(`/library?${new URLSearchParams({ q })}`).then(({ items }) => items)
export const askFiles = (q: string) => ask<{ archives: FoundFiles[] }>(`/files?${new URLSearchParams({ q })}`).then(({ archives }) => archives)
export const askAtlas = (atlas: string) => ask<AtlasFacts>(`/archives/${atlas}/about.json`)

export const askDoor = () => ask<{ check: string; library: string }>('/sign-in')
export async function signIn(name: string, password: string, check: string) {
  await ask('/sign-in', { method: 'POST', body: JSON.stringify({ name, password, check }) })
  await load()
}
export async function signOut() {
  await ask('/sign-out', { method: 'POST' })
  close()
}

export const pictureAt = (picture: Picture, width?: number) => `${API}/pictures/${picture.id}${width ? `/${width}` : ''}?v=${picture.version}`
export const soundAt = (entry: Entry) => `${API}/sounds/${entry.id}?v=${entry.sound!.version}`
export const modelAt = (entry: Entry, model: Model, folder = entry.details.room) => `${API}/rooms/${folder}/${model.name}`

export const entryNow = (id: string) => catalogue?.get(id)
export const useCatalogue = () => useSyncExternalStore(subscribe, () => catalogue)
export const useIsClosed = () => useSyncExternalStore(subscribe, () => isClosed)
export const useFailure = () => useSyncExternalStore(subscribe, () => failure)
