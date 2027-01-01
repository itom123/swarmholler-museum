import type { Entry, Linked, Model, RoomEntry, RoomRow } from './catalogue'

export type Visit = { room: string; work?: string; scroll?: boolean }

export const roomName = (room: RoomRow) => room.label.replace(/\s*·\s*estimated$/i, '') || room.label

export function roomOptions(rooms: RoomEntry[]) {
  const names = rooms.map(roomName)
  const short = names.map((name) => name.replace(/^.+\s+(Gallery\s+\d+)$/i, '$1'))
  return rooms.map((room, at) => ({
    value: room.id, label: names[at], full: room.label,
    compact: short.indexOf(short[at]) === short.lastIndexOf(short[at]) ? short[at] : names[at],
  }))
}

export function versions(models: Model[]) {
  const installed = models.find(({ name }) => name === 'installed.glb')
  const photo = models.find(({ name }) => name === 'photoreal.ply')
  return installed && photo ? [installed, photo] : [installed ?? photo ?? models[0]]
}

export function workGroups(rooms: RoomRow[], works: Linked[]) {
  if (!rooms.some((room) => Array.isArray(room.works))) return { groups: [], rest: works }
  const byId = new Map(works.map((item) => [item.entry.id, item]))
  const placed = new Set<string>()
  const groups = rooms.map((room) => {
    const items: Linked[] = []
    for (const id of new Set(room.works)) {
      const item = byId.get(id)
      if (!item) continue
      placed.add(id)
      items.push(item)
    }
    return { room, items }
  })
  return { groups, rest: works.filter(({ entry }) => !placed.has(entry.id)) }
}

export function visitOf(rooms: RoomEntry[], query: URLSearchParams): Visit | undefined {
  const place = rooms.find(({ id }) => id === query.get('room'))
  if (!place) return
  const work = query.get('work')
  return { room: place.id, work: work && place.works?.includes(work) ? work : undefined, scroll: true }
}

export function roomOf(work: string, exhibitions: Linked[]) {
  for (const { entry } of exhibitions) {
    const room = entry.rooms.find((place) => place.works?.includes(work))
    if (room) return { entry, query: new URLSearchParams({ room: room.id, work }) }
  }
}

export const titlesOf = (entry: Entry) => [entry.title, ...(entry.details.other ?? '').split(';')].map((name) => name.trim()).filter(Boolean)

export function pickedWork(works: Linked[], room: RoomRow, title: string, requested?: string) {
  const matches = works.filter(({ entry }) => titlesOf(entry).includes(title))
  return matches.find(({ entry }) => entry.id === requested && room.works?.includes(entry.id))
    ?? matches.find(({ entry }) => room.works?.includes(entry.id))
    ?? matches[0]
}
