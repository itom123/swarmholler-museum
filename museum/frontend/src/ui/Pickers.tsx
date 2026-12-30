import { useDeferredValue, useEffect, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { toast } from '@/app/toast'
import type { LibraryBook } from '@/library/user-library'
import { askLibrary, save, useCatalogue, type Entry, type Kind } from '@/museum/catalogue'
import { search } from '@/museum/search'
import { KIND, underline } from '@/museum/words'
import { Thumb } from './Cover'
import { EntryFace } from './EntryRows'
import { GlassField, SearchField } from './GlassField'
import { CloseIcon, PlusIcon } from './icons'
import { TextField } from './kit'

const MOST = 6
const WAIT_MS = 250

export type LinkDraft = { to: string; number: string }
export type CiteDraft = { key: string; id?: string; itemId?: string; book: LibraryBook | null; hidden?: boolean; title: string; authors: string; year: string; code: string; passage: string; note: string }

function Remove({ name, onClick }: { name: string; onClick: () => void }) {
  return <GlassButton size="md" className="w-10 !px-0" aria-label={`Remove ${name}`} title="Remove" onClick={onClick}><CloseIcon /></GlassButton>
}

export function LinkPicker({ kind, links, numbered = false, onChange }: { kind: Kind; links: readonly LinkDraft[]; numbered?: boolean; onChange: (links: LinkDraft[]) => void }) {
  const catalogue = useCatalogue()!
  const [q, setQ] = useState('')
  const typed = useDeferredValue(q)
  const chosen = new Set(links.map(({ to }) => to))
  const found = typed.trim() ? search(catalogue, catalogue.of(kind), typed).filter(({ id }) => !chosen.has(id)).slice(0, MOST) : []
  const isKnown = catalogue.of(kind).some((entry) => entry.title.toLowerCase() === typed.trim().toLowerCase())
  const pick = (id: string) => {
    onChange([...links, { to: id, number: numbered ? String(links.length + 1) : '' }])
    setQ('')
  }
  const make = () => save(null, { kind, title: typed.trim(), details: {} }).then(pick, (error: Error) => { toast.error(error.message) })
  const words = KIND[kind]
  return (
    <div className="picker" role="group" aria-label={words.many}>
      <span className="fld__label">{kind === 'space' ? words.one : words.many}</span>
      {links.length > 0 && (
        <ul className="picker__chosen">
          {links.map((link, at) => {
            const entry = catalogue.get(link.to)
            if (!entry) return null
            return (
              <li key={link.to}>
                <Face entry={entry} />
                {numbered ? <GlassField size="md" className="picker__number" aria-label={`Number of ${entry.title}`} name={`number-${link.to}`} value={link.number} placeholder="No." autoComplete="off" clearable={false} onValueChange={(number: string) => onChange(links.map((one, n) => (n === at ? { ...one, number } : one)))} /> : <span />}
                <Remove name={entry.title} onClick={() => onChange(links.filter((_, n) => n !== at))} />
              </li>
            )
          })}
        </ul>
      )}
      {(kind !== 'space' || !links.length) && <SearchField label={words.one} name={`pick-${kind}`} value={q} onChange={setQ} placeholder={`Find or add: ${words.one.toLowerCase()}`} />}
      {typed.trim() && (
        <ul className="picker__found">
          {found.map((entry) => <li key={entry.id}><button type="button" onClick={() => pick(entry.id)}><Face entry={entry} /></button></li>)}
          {!isKnown && <li><button type="button" onClick={() => void make()}><span className="picker__plus"><PlusIcon /></span>{`Add “${typed.trim()}”`}</button></li>}
        </ul>
      )}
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

function useLibrarySearch(q: string): LibraryBook[] {
  const [books, setBooks] = useState<LibraryBook[]>([])
  useEffect(() => {
    if (!q.trim()) return setBooks([])
    let isLatest = true
    const timer = setTimeout(() => askLibrary(q.trim()).then((found) => { if (isLatest) setBooks(found) }, () => { if (isLatest) setBooks([]) }), WAIT_MS)
    return () => {
      isLatest = false
      clearTimeout(timer)
    }
  }, [q])
  return books
}

export function ReferencePicker({ cites, onChange }: { cites: readonly CiteDraft[]; onChange: (cites: CiteDraft[]) => void }) {
  const [q, setQ] = useState('')
  const books = useLibrarySearch(q)
  const chosen = new Set(cites.map((one) => one.itemId))
  const add = (book: LibraryBook | null) => {
    onChange([...cites, { key: crypto.randomUUID(), itemId: book?.id, book, title: book?.title ?? q.trim(), authors: '', year: '', code: '', passage: '', note: '' }])
    setQ('')
  }
  const set = (at: number, change: Partial<CiteDraft>) => onChange(cites.map((one, n) => (n === at ? { ...one, ...change } : one)))
  return (
    <div className="picker" role="group" aria-label="References">
      <span className="fld__label">References</span>
      {cites.length > 0 && (
        <ul className="picker__chosen">
          {cites.map((one, at) => {
            const name = one.hidden ? 'Private in the library' : one.book?.title ?? one.title
            const isTyped = !one.itemId && !one.book && !one.hidden
            return (
              <li key={one.key}>
                <span className="entry-row__main">
                  {one.book && <Thumb book={one.book} size={32} />}
                  <span className="entry-row__text"><span className="row__label">{name || 'Reference'}</span>{one.book && one.book.authors.length > 0 && <span className="entry-row__under">{one.book.authors.join(', ')}</span>}</span>
                </span>
                <span />
                <Remove name={name} onClick={() => onChange(cites.filter((_, n) => n !== at))} />
                <div className="picker__more">
                  {isTyped && <TextField label="Title" name={`title-${one.key}`} value={one.title} onChange={(title) => set(at, { title })} />}
                  {isTyped && <TextField label="Authors" name={`authors-${one.key}`} value={one.authors} placeholder="Name, name" onChange={(authors) => set(at, { authors })} />}
                  {isTyped && <TextField label="Year" name={`year-${one.key}`} value={one.year} onChange={(year) => set(at, { year })} />}
                  {isTyped && <TextField label="ISBN or DOI" name={`code-${one.key}`} value={one.code} onChange={(code) => set(at, { code })} />}
                  <TextField label="Pages" name={`passage-${one.key}`} value={one.passage} placeholder="p. 12" onChange={(passage) => set(at, { passage })} />
                  <TextField label="Note" name={`note-${one.key}`} value={one.note} onChange={(note) => set(at, { note })} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <SearchField label="Reference" name="pick-reference" value={q} onChange={setQ} placeholder="Find a book in the library" />
      {q.trim() && (
        <ul className="picker__found">
          {books.filter(({ id }) => !chosen.has(id)).slice(0, MOST).map((book) => (
            <li key={book.id}>
              <button type="button" onClick={() => add(book)}>
                <Thumb book={book} size={32} />
                <span className="entry-row__text"><span className="row__label">{book.title}</span><span className="entry-row__under">{[book.authors.join(', '), book.year].filter(Boolean).join(' · ')}</span></span>
              </button>
            </li>
          ))}
          <li><button type="button" onClick={() => add(null)}><span className="picker__plus"><PlusIcon /></span>{`Add “${q.trim()}” without the library`}</button></li>
        </ul>
      )}
    </div>
  )
}
