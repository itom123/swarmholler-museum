import { useDeferredValue, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { toast } from '@/app/toast'
import type { LibraryBook } from '@/library/user-library'
import { askFiles, askLibrary, save, useCatalogue, type Entry, type Kind } from '@/museum/catalogue'
import { groupsOf, moved, numberAfter, placeWork, type CiteDraft, type Draft, type FileDraft, type LinkDraft } from '@/museum/draft'
import { roomName } from '@/museum/rooms'
import { search } from '@/museum/search'
import { KIND, underline } from '@/museum/words'
import { Thumb } from './Cover'
import { landing, useDrag } from './drag'
import { GrowText, ItemMenu } from './EditRow'
import { EntryFace } from './EntryRows'
import { GlassField } from './GlassField'
import { PlusIcon, SearchIcon } from './icons'
import { ArchiveIcon } from './museum-icons'

const MOST = 6
const WAIT_MS = 250

type Found = { key: string; face: ReactNode; pick: () => void }

function FindField({ label, name, value, onChange, placeholder, found }: { label: string; name: string; value: string; onChange: (value: string) => void; placeholder: string; found: readonly Found[] }) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && value) onChange('')
    else if (event.key === 'Enter' && value.trim() && !event.nativeEvent.isComposing) found[0]?.pick()
    else return
    event.preventDefault()
  }
  return (
    <div className="find">
      <GlassField
        size="md" type="search" name={name} aria-label={label} value={value} onValueChange={onChange} onKeyDown={onKeyDown} placeholder={placeholder}
        start={<SearchIcon />} clearable clearLabel="Clear" autoComplete="off" spellCheck={false} enterKeyHint="search" className="w-full"
      />
      {value.trim() && found.length > 0 && <ul className="find__list">{found.map(({ key, face, pick }) => <li key={key}><button type="button" data-row="" onClick={pick}>{face}</button></li>)}</ul>}
    </div>
  )
}

function Face({ entry }: { entry: Entry }) {
  const under = underline(entry, useCatalogue()!)
  return (
    <span className="entry-row__main">
      <EntryFace entry={entry} />
      <span className="entry-row__text"><span className="row__label">{entry.title}</span>{under && <span className="entry-row__under">{under}</span>}</span>
    </span>
  )
}

const Fresh = ({ children }: { children: ReactNode }) => <><span className="find__plus"><PlusIcon /></span><span className="row__label">{children}</span></>

export function FindEntry({ kind, chosen, onPick }: { kind: Kind; chosen: readonly LinkDraft[]; onPick: (id: string) => void }) {
  const catalogue = useCatalogue()!
  const [q, setQ] = useState('')
  const typed = useDeferredValue(q).trim()
  const taken = new Set(chosen.map(({ to }) => to))
  const pick = (id: string) => {
    onPick(id)
    setQ('')
  }
  const make = () => void save(null, { kind, title: typed, details: {} }).then(pick, (error: Error) => { toast.error(error.message) })
  const matches = typed ? search(catalogue, catalogue.of(kind), typed).filter(({ id }) => !taken.has(id)).slice(0, MOST) : []
  const isKnown = catalogue.of(kind).some((entry) => entry.title.toLowerCase() === typed.toLowerCase())
  const found: Found[] = matches.map((entry) => ({ key: entry.id, face: <Face entry={entry} />, pick: () => pick(entry.id) }))
  if (typed && !isKnown) found.push({ key: 'new', face: <Fresh>{`Add “${typed}”`}</Fresh>, pick: make })
  const one = KIND[kind].one
  return <FindField label={one} name={`pick-${kind}`} value={q} onChange={setQ} placeholder={`Find or add: ${one.toLowerCase()}`} found={found} />
}

type LinkProps = { kind: Kind; links: LinkDraft[]; onChange: (links: LinkDraft[]) => void; onRemove: (at: number, name: string) => void; single?: boolean; className?: string }

export function LinkPicker({ kind, links, onChange, onRemove, single = false, className = '' }: LinkProps) {
  const catalogue = useCatalogue()!
  const at = (key: string) => links.findIndex(({ to }) => to === key)
  const drag = useDrag((from, to, isAfter) => onChange(moved(links, at(from), landing(at(from), at(to), isAfter))))
  const find = (!single || !links.length) && <FindEntry kind={kind} chosen={links} onPick={(to) => onChange([...links, { to, number: '' }])} />
  return (
    <div className={`picker ${className}`}>
      {find}
      {links.length > 0 && (
        <ul className="items">
          {links.map((link, n) => {
            const entry = catalogue.get(link.to)
            if (!entry) return null
            return (
              <li key={link.to} className="item" {...drag.target(link.to)}>
                <div className="item__face" {...(links.length > 1 && drag.handle(link.to))}><Face entry={entry} /></div>
                <ItemMenu
                  name={entry.title} onRemove={() => onRemove(n, entry.title)}
                  moves={[n > 0 && { label: 'Move up', onSelect: () => onChange(moved(links, n, n - 1)) }, n < links.length - 1 && { label: 'Move down', onSelect: () => onChange(moved(links, n, n + 1)) }]}
                />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function WorksPicker({ draft, onChange, onRemove }: { draft: Draft; onChange: (act: (now: Draft) => Draft) => void; onRemove: (id: string, name: string) => void }) {
  const catalogue = useCatalogue()!
  const links = draft.links.work ?? []
  const groups = groupsOf(draft)
  const hasGroups = groups.length > 1
  const keyOf = (room: string | null, work = '') => `${room ?? ''}/${work}`
  const placeOf = (key: string): [string | null, string] => {
    const cut = key.indexOf('/')
    return [key.slice(0, cut) || null, key.slice(cut + 1)]
  }
  const itemsOf = (room: string | null) => groups.find((group) => (group.room?.id ?? null) === room)!.items
  const drag = useDrag((from, to, isAfter) => {
    const [fromRoom, work] = placeOf(from)
    const [toRoom, beside] = placeOf(to)
    const items = itemsOf(toRoom)
    const at = beside ? landing(fromRoom === toRoom ? items.findIndex((one) => one.to === work) : -1, items.findIndex((one) => one.to === beside), isAfter) : items.length
    onChange((now) => placeWork(now, work, fromRoom, toRoom, at))
  })
  const renumber = (to: string, number: string) => onChange((now) => ({ ...now, links: { ...now.links, work: now.links.work!.map((one) => (one.to === to ? { ...one, number } : one)) } }))
  return (
    <div className="picker">
      <FindEntry kind="work" chosen={links} onPick={(to) => onChange((now) => ({ ...now, links: { ...now.links, work: [...(now.links.work ?? []), { to, number: numberAfter(now.links.work ?? []) }] } }))} />
      {groups.map(({ room, items }) => {
        const here = room?.id ?? null
        if (!items.length && (!room || !hasGroups)) return null
        return (
          <section key={here ?? 'rest'} className="item-group">
            {hasGroups && <h2 className="item-group__head" {...drag.target(keyOf(here))}>{room ? roomName(room) : 'No room'}<span className="count">{items.length}</span></h2>}
            <ul className="items">
              {items.map((link, n) => {
                const entry = catalogue.get(link.to)
                if (!entry) return null
                const key = keyOf(here, link.to)
                const to = (place: string | null, at: number) => () => onChange((now) => placeWork(now, link.to, here, place, at))
                const elsewhere = draft.rooms.filter(({ id }) => id !== here)
                return (
                  <li key={key} className="item item--work" {...drag.target(key)}>
                    <div className="item__face" {...drag.handle(key)}><Face entry={entry} /></div>
                    <GlassField size="md" className="item__number" aria-label={`Number of ${entry.title}`} name={`number-${link.to}`} value={link.number} placeholder="No." autoComplete="off" clearable={false} onValueChange={(number: string) => renumber(link.to, number)} />
                    <ItemMenu
                      name={entry.title} onRemove={() => onRemove(link.to, entry.title)}
                      moves={[
                        n > 0 && { label: 'Move up', onSelect: to(here, n - 1) },
                        n < items.length - 1 && { label: 'Move down', onSelect: to(here, n + 1) },
                        elsewhere.length > 0 && '-',
                        ...elsewhere.map((other) => ({ label: `Move to ${roomName(other) || 'the new room'}`, onSelect: to(other.id, other.works?.length ?? 0) })),
                        here !== null && { label: 'Take out of the room', onSelect: to(null, itemsOf(null).length) },
                      ]}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function useSearch<T>(q: string, search: (q: string) => Promise<T[]>): T[] {
  const [found, setFound] = useState<T[]>([])
  useEffect(() => {
    if (!q.trim()) return setFound([])
    let isLatest = true
    const timer = setTimeout(() => search(q.trim()).then((items) => { if (isLatest) setFound(items) }, () => { if (isLatest) setFound([]) }), WAIT_MS)
    return () => {
      isLatest = false
      clearTimeout(timer)
    }
  }, [q, search])
  return found
}

function BookFace({ book, title, under }: { book?: LibraryBook | null; title: string; under?: string }) {
  return (
    <span className="entry-row__main">
      {book && <Thumb book={book} size={32} />}
      <span className="entry-row__text"><span className="row__label">{title}</span>{under && <span className="entry-row__under">{under}</span>}</span>
    </span>
  )
}

function FileFace({ title, under }: { title: string; under?: string }) {
  return (
    <span className="entry-row__main">
      <span className="face face--icon" aria-hidden><ArchiveIcon /></span>
      <span className="entry-row__text"><span className="row__label">{title}</span>{under && <span className="entry-row__under">{under}</span>}</span>
    </span>
  )
}

export function ReferencePicker({ cites, onChange, onRemove, error }: { cites: CiteDraft[]; onChange: (cites: CiteDraft[]) => void; onRemove: (at: number, name: string) => void; error: string | null }) {
  const [q, setQ] = useState('')
  const books = useSearch(q, askLibrary)
  const archives = useSearch(q, askFiles)
  const chosen = new Set(cites.map((one) => one.itemId ?? (one.file && `${one.file.archive}/${one.file.id}`)))
  const at = (key: string) => cites.findIndex((one) => one.key === key)
  const drag = useDrag((from, to, isAfter) => onChange(moved(cites, at(from), landing(at(from), at(to), isAfter))))
  const add = (book: LibraryBook | null, file?: FileDraft & { title: string }) => () => {
    onChange([...cites, { key: crypto.randomUUID(), itemId: book?.id, book, file, title: file?.title ?? book?.title ?? q.trim(), authors: '', year: '', code: '', passage: '', note: '' }])
    setQ('')
  }
  const found: Found[] = books.filter(({ id }) => !chosen.has(id)).slice(0, MOST).map((book) => ({ key: book.id, pick: add(book), face: <BookFace book={book} title={book.title} under={[book.authors.join(', '), book.year].filter(Boolean).join(' · ')} /> }))
  found.push(...archives.flatMap(({ archive, title: name, files }) => files.filter(({ id }) => !chosen.has(`${archive}/${id}`)).map(({ id, title, original }) => (
    { key: `${archive}/${id}`, pick: add(null, { archive, id, title, original }), face: <FileFace title={title} under={original || name} /> }
  ))))
  if (q.trim()) found.push({ key: 'new', pick: add(null), face: <Fresh>{`Add “${q.trim()}” without the library`}</Fresh> })
  return (
    <div className="picker">
      <FindField label="Reference" name="pick-reference" value={q} onChange={setQ} placeholder="Find a book or an archive file" found={found} />
      {error && <p className="fld__error" role="alert">{error}</p>}
      <ul className="items">
        {cites.map((one, n) => {
          const isTyped = !one.itemId && !one.book && !one.hidden && !one.file
          const name = (one.hidden ? 'Private in the library' : one.book?.title ?? one.title) || 'Reference'
          const set = (change: Partial<CiteDraft>) => onChange(cites.map((other) => (other === one ? { ...other, ...change } : other)))
          const typed = (key: 'title' | 'authors' | 'year' | 'code', label: string, placeholder = label) => (
            <GlassField size="md" name={`${key}-${one.key}`} aria-label={label} placeholder={placeholder} value={one[key]} autoComplete="off" clearable={false} className="w-full" onValueChange={(value: string) => set({ [key]: value })} />
          )
          return (
            <li key={one.key} className="item item--book" {...drag.target(one.key)}>
              {isTyped ? <div className="item__typed">{typed('title', 'Title')}{typed('authors', 'Authors', 'Authors: name, name')}{typed('year', 'Year')}{typed('code', 'ISBN or DOI')}</div>
                : <div className="item__face" {...(cites.length > 1 && drag.handle(one.key))}>{one.file ? <FileFace title={name} under={one.file.original} /> : <BookFace book={one.book} title={name} under={one.book?.authors.join(', ')} />}</div>}
              <GrowText label={`Pages of ${name}`} name={`passage-${one.key}`} value={one.passage} placeholder="Pages" onChange={(passage) => set({ passage })} />
              <GrowText label={`Note on ${name}`} name={`note-${one.key}`} value={one.note} placeholder="Note" onChange={(note) => set({ note })} />
              <ItemMenu
                name={name} onRemove={() => onRemove(n, name)}
                moves={[n > 0 && { label: 'Move up', onSelect: () => onChange(moved(cites, n, n - 1)) }, n < cites.length - 1 && { label: 'Move down', onSelect: () => onChange(moved(cites, n, n + 1)) }]}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
