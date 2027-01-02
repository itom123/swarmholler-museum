import type { LibraryBook } from '@/library/user-library'
import type { Catalogue, Draft as Body, Entry, Field, Kind, RoomRow } from './catalogue'

export type Part = 'details' | 'about' | 'pictures' | 'works' | 'artists' | 'rooms' | 'references'
export type LinkDraft = { to: string; number: string }
export type FileDraft = { archive: string; id: string; original?: string }
export type CiteDraft = { key: string; id?: string; itemId?: string; book: LibraryBook | null; file?: FileDraft; hidden?: boolean; title: string; authors: string; year: string; code: string; passage: string; note: string }
export type PictureDraft = { key: string; id?: string; file?: File; address: string; caption: string }
export type SoundDraft = { name: string; file?: File }
export type Draft = {
  title: string
  details: Record<string, string>
  links: Partial<Record<Kind, LinkDraft[]>>
  rooms: RoomRow[]
  cites: CiteDraft[]
  pictures: PictureDraft[]
  sound: SoundDraft | null
}
export type WorkGroup = { room: RoomRow | null; items: LinkDraft[] }
type Row = readonly string[]

export const PARTS: Record<Kind, readonly Part[]> = {
  work: ['details', 'about', 'pictures', 'references'],
  exhibition: ['details', 'about', 'pictures', 'works', 'artists', 'rooms', 'references'],
  artist: ['details', 'about', 'pictures', 'references'],
  space: ['details', 'about', 'pictures', 'rooms', 'references'],
  archive: ['details', 'about', 'pictures', 'works', 'references'],
}

const LINKED: Record<Kind, readonly Kind[]> = { work: ['artist'], exhibition: ['space', 'artist', 'work'], artist: [], space: [], archive: ['space', 'exhibition', 'work'] }

const ROWS: Record<Kind, readonly (readonly Row[])[]> = {
  work: [
    [['@title'], ['@artist'], ['other'], ['series'], ['year', 'type']],
    [['medium'], ['height', 'width', 'depth'], ['duration', 'edition']],
    [['number'], ['credit'], ['web'], ['source'], ['@sound']],
  ],
  exhibition: [[['@title'], ['other'], ['form'], ['@space']], [['from', 'to', 'opening']], [['curator'], ['organiser'], ['web'], ['source']]],
  artist: [[['@title'], ['other'], ['born', 'died'], ['place']], [['web'], ['source']]],
  space: [[['@title'], ['other'], ['form']], [['address'], ['city', 'country']], [['web'], ['source']]],
  archive: [[['@title'], ['other'], ['form'], ['@space'], ['@exhibition']], [['keeper'], ['from', 'to'], ['extent'], ['languages'], ['rights']], [['atlas', 'scans']], [['web'], ['source']]],
}

const ELSEWHERE = new Set<Field['form']>(['long', 'room', 'rooms'])

export function rowsOf(kind: Kind, fields: readonly Field[]): Row[][] {
  const present = new Set(fields.filter(({ form }) => !ELSEWHERE.has(form)).map(({ name }) => name))
  const known = new Set(ROWS[kind].flat(2))
  const groups = ROWS[kind].map((rows) => rows.map((row) => row.filter((name) => name.startsWith('@') || present.has(name))).filter((row) => row.length))
  return [...groups, [...present].filter((name) => !known.has(name)).map((name) => [name])].filter((rows) => rows.length)
}

export function partOf(field: string, fields: readonly Field[]): Part {
  if (field === 'citations') return 'references'
  const form = fields.find(({ name }) => name === field)?.form
  return form === 'rooms' || form === 'room' ? 'rooms' : form === 'long' ? 'about' : 'details'
}

export const moved = <T,>(list: readonly T[], from: number, to: number): T[] => list.toSpliced(from, 1).toSpliced(to, 0, list[from]!)
export const putBack = <T,>(list: readonly T[], item: T, at: number): T[] => list.toSpliced(Math.min(at, list.length), 0, item)
export const numberAfter = (links: readonly LinkDraft[]): string =>
  links.length && !links.some(({ number }) => number) ? '' : String(Math.max(0, ...links.map(({ number }) => parseInt(number, 10) || 0)) + 1)

export function draftOf(kind: Kind, entry: Entry | undefined, catalogue: Pick<Catalogue, 'get' | 'linked' | 'cites'>, addressOf: (picture: Entry['pictures'][number]) => string): Draft {
  if (!entry) return { title: '', details: {}, links: Object.fromEntries(LINKED[kind].map((other) => [other, []])), rooms: [], cites: [], pictures: [], sound: null }
  const links = Object.fromEntries(LINKED[kind].map((other) => [other, catalogue.linked(entry.id, other).map((one) => ({ to: one.entry.id, number: one.number }))])) as Draft['links']
  const shown = new Set(links.work?.map(({ to }) => to))
  const stays = kind === 'exhibition' ? (id: string) => shown.has(id) : (id: string) => catalogue.get(id)?.kind === 'work'
  const folder = entry.details.room
  return {
    title: entry.title,
    details: entry.details,
    links,
    rooms: entry.roomList.length ? entry.roomList.map((room) => (room.works ? { ...room, works: room.works.filter(stays) } : room)) : folder ? [{ id: folder, label: folder, folder }] : [],
    cites: catalogue.cites(entry.id).map((one) => ({ key: one.id, id: one.id, itemId: one.item?.id, book: one.item, file: one.file ?? undefined, hidden: one.hidden, title: one.title, authors: one.authors.join(', '), year: one.year, code: one.code, passage: one.passage, note: one.note })),
    pictures: entry.pictures.map((picture) => ({ key: picture.id, id: picture.id, address: addressOf(picture), caption: picture.caption })),
    sound: entry.sound ? { name: entry.sound.name } : null,
  }
}

export function bodyOf(kind: Kind, draft: Draft, updatedAt: number | undefined): Body {
  const details = { ...draft.details }
  if (details.room) details.room = draft.rooms[0]?.folder ?? ''
  const rooms = draft.rooms.map(({ works, ...room }) => (works?.length ? { ...room, works } : room))
  return {
    kind, title: draft.title, updatedAt,
    details: rooms.length ? { ...details, rooms } : details,
    links: LINKED[kind].flatMap((other) => draft.links[other] ?? []),
    citations: draft.cites.map(({ id, itemId, file, title, authors, year, code, passage, note }) => ({ id, itemId, title, authors: authors.split(',').map((name) => name.trim()).filter(Boolean), year, code, passage, note, ...(file && !id && { archive: file.archive, file: file.id }) })),
    pictures: draft.pictures.filter(({ id }) => id).map(({ id, caption }) => ({ id: id!, caption })),
    ...(!draft.sound && { sound: null }),
  }
}

export const printOf = (draft: Draft): string => JSON.stringify([
  draft.title,
  Object.entries(draft.details).filter(([, value]) => value).sort(([a], [b]) => (a < b ? -1 : 1)),
  draft.links,
  draft.rooms,
  draft.cites.map(({ key, title, authors, year, code, passage, note }) => [key, title, authors, year, code, passage, note]),
  draft.pictures.map(({ key, caption }) => [key, caption]),
  draft.sound && [draft.sound.name, !!draft.sound.file],
])

export const isInOrder = (draft: Draft, stored: readonly { id: string }[]) => draft.pictures.every(({ id }, at) => stored[at]?.id === id)

export function groupsOf({ rooms, links }: Draft): WorkGroup[] {
  const works = links.work ?? []
  if (!rooms.some((room) => room.works)) return [{ room: null, items: works }]
  const byId = new Map(works.map((link) => [link.to, link]))
  const placed = new Set(rooms.flatMap((room) => room.works ?? []))
  return [
    ...rooms.map((room) => ({ room, items: [...new Set(room.works)].flatMap((id) => byId.get(id) ?? []) })),
    { room: null, items: works.filter(({ to }) => !placed.has(to)) },
  ]
}

export function placeWork(draft: Draft, id: string, from: string | null, to: string | null, at: number): Draft {
  const rooms = draft.rooms.map((room) => {
    if (room.id !== from && room.id !== to) return room
    const others = (room.works ?? []).filter((one) => one !== id)
    return { ...room, works: room.id === to ? putBack(others, id, at) : others }
  })
  if (to !== null) return { ...draft, rooms }
  const works = draft.links.work ?? []
  const others = works.filter((link) => link.to !== id)
  const placed = new Set(rooms.flatMap((room) => room.works ?? []))
  const next = others.filter((link) => !placed.has(link.to))[at]
  return { ...draft, rooms, links: { ...draft.links, work: putBack(others, works.find((link) => link.to === id)!, next ? others.indexOf(next) : others.length) } }
}

export function withoutWork(draft: Draft, id: string): [Draft, (now: Draft) => Draft] {
  const works = draft.links.work ?? []
  const at = works.findIndex((link) => link.to === id)
  const places = new Map(draft.rooms.map((room) => [room.id, room.works?.indexOf(id) ?? -1]))
  const without = {
    ...draft,
    links: { ...draft.links, work: works.toSpliced(at, 1) },
    rooms: draft.rooms.map((room) => (room.works?.includes(id) ? { ...room, works: room.works.filter((one) => one !== id) } : room)),
  }
  const undo = (now: Draft): Draft => ({
    ...now,
    links: { ...now.links, work: putBack(now.links.work ?? [], works[at]!, at) },
    rooms: now.rooms.map((room) => ((places.get(room.id) ?? -1) < 0 ? room : { ...room, works: putBack(room.works ?? [], id, places.get(room.id)!) })),
  })
  return [without, undo]
}
