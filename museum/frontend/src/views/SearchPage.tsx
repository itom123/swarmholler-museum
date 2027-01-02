import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { A, navigate, useRoute } from '@/app/router'
import { toast } from '@/app/toast'
import { pad } from '@/library/copy'
import { usePaged } from '@/library/paging'
import type { SectionId } from '@/library/section-spy'
import type { LibraryBook } from '@/library/user-library'
import { useSections } from '@/library/useSections'
import { askFiles, askLibrary, useCatalogue, type Entry, type FoundFiles, type Kind } from '@/museum/catalogue'
import { search, wordsIn } from '@/museum/search'
import { addressOf, inAtlas, KIND, underline } from '@/museum/words'
import { ActionButton } from '@/ui/ActionButton'
import { BookRow } from '@/ui/BookRow'
import { EntryFace } from '@/ui/EntryRows'
import { FileRow } from '@/ui/FileRow'
import { SearchField } from '@/ui/GlassField'
import { Hit } from '@/ui/Hit'
import { CloseIcon, PlusIcon, SearchEmptyIcon, SearchIcon } from '@/ui/icons'
import { Empty, PageHead } from '@/ui/kit'
import { ListPager } from '@/ui/ListPager'
import { SECTION_LOOK } from '@/ui/section-look'
import { SectionFilter } from '@/ui/SectionFilter'
import { SectionHead } from '@/ui/SectionHead'
import { SectionRail } from '@/ui/SectionRail'
import { Shelf, unnumbered } from '@/ui/Shelf'
import { SEARCHED, SOFT } from '@/ui/tones'
import { useWide } from '@/ui/use-wide'

const ON_SHELF = 10
const KIND_OF = { 'sec-works': 'work', 'sec-exhibitions': 'exhibition', 'sec-artists': 'artist', 'sec-spaces': 'space', 'sec-archives': 'archive' } as const satisfies Partial<Record<SectionId, Kind>>
const OWN = Object.keys(KIND_OF) as (keyof typeof KIND_OF)[]
const COLOUR: Record<keyof typeof KIND_OF, string> = { 'sec-works': 'rec--copies', 'sec-exhibitions': 'rec--notes', 'sec-artists': 'rec--github', 'sec-spaces': 'rec--zlib', 'sec-archives': 'rec--index' }
const addressFor = (q: string) => (q.trim() ? `/?${new URLSearchParams({ q: q.trim() })}` : '/')

type Shelved = { q: string; books: LibraryBook[] | null }
type Filed = { q: string; list: FoundFiles[] | null }

export function SearchPage() {
  const catalogue = useCatalogue()!
  const route = useRoute()
  const wide = useWide()
  const present = useMemo<SectionId[]>(() => [...OWN, ...(catalogue.library ? ['sec-library' as const] : [])], [catalogue.library])
  const { on, toggle } = useSections(present)
  const [q, setQ] = useState('')
  const [shelved, setShelved] = useState<Shelved | null>(null)
  const [filed, setFiled] = useState<Filed | null>(null)
  const [stuck, setStuck] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLFormElement>(null)
  const latest = useRef('')
  const typed = useDeferredValue(q)
  const words = useMemo(() => wordsIn(typed), [typed])
  const isEmpty = !words.length
  const hasLibrary = on.has('sec-library')

  const begin = useCallback(async (asked: string) => {
    latest.current = asked
    if (!asked) {
      setFiled(null)
      return setShelved(null)
    }
    setShelved({ q: asked, books: null })
    setFiled({ q: asked, list: null })
    const files = askFiles(asked).catch((error: Error) => {
      toast.error('The archives did not answer', { description: error.message })
      return []
    }).then((list) => { if (latest.current === asked) setFiled({ q: asked, list: list.filter(({ total }) => total) }) })
    try {
      const books = await askLibrary(asked)
      if (latest.current === asked) setShelved({ q: asked, books })
    } catch (error) {
      if (latest.current === asked) setShelved(null)
      throw error
    } finally { await files }
  }, [])
  const told = (error: Error) => { toast.error('The library did not answer', { description: error.message }) }

  const here = route.path === '/' ? route.query.get('q') ?? '' : null
  useEffect(() => {
    if (here === null || here === latest.current) return
    setQ(here)
    void begin(here).catch(told)
  }, [here, begin])
  const change = (value: string) => {
    setQ(value)
    if (value.trim() || !latest.current) return
    void begin('')
    navigate('/', { keep: true })
  }
  const submit = () => {
    const asked = q.trim()
    const run = begin(asked)
    if (addressFor(asked) !== route.path + location.search) navigate(addressFor(asked), { keep: true })
    return run.catch((error: Error) => { told(error); throw error })
  }

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting))
    observer.observe(sentinel.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches) bar.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
  }, [])

  const found = useMemo(() => new Map(OWN.map((id) => [id, isEmpty ? [] : search(catalogue, catalogue.of(KIND_OF[id]), typed)])), [catalogue, isEmpty, typed])
  const inFiles = filed?.list?.reduce((sum, { total }) => sum + total, 0) ?? 0
  const countOf = (id: SectionId) => (id === 'sec-library' ? shelved?.books?.length ?? 0 : found.get(id as keyof typeof KIND_OF)!.length + (id === 'sec-archives' ? inFiles : 0))
  const sections = present.filter((id) => on.has(id)).map((id) => ({
    id,
    count: isEmpty ? '–' : id === 'sec-archives' && filed && !filed.list ? '…' : id !== 'sec-library' ? countOf(id).toLocaleString('en') : !shelved ? '–' : shelved.books ? String(countOf(id)) : '…',
    ready: countOf(id) > 0,
  }))
  const isFiling = on.has('sec-archives') && !!filed && !filed.list
  const isSearching = hasLibrary && !!shelved && !shelved.books
  const isNone = !isEmpty && !isSearching && !isFiling && !sections.some((section) => section.ready)
  const lit = !isEmpty && shelved?.q === q.trim() && !!shelved.books
  const recent = catalogue.of('work').slice(0, ON_SHELF)

  return (
    <main className="page">
      <div className="page-band">
        <div className="col search-top">
          <PageHead id="search-title" title="Search" aside={<SectionFilter present={present} on={on} busy={new Set<SectionId>([...(isSearching ? ['sec-library' as const] : []), ...(isFiling ? ['sec-archives' as const] : [])])} onToggle={toggle} />} />
        </div>
      </div>
      <div ref={sentinel} className="sentinel" aria-hidden />
      <form ref={bar} role="search" aria-labelledby="search-title" className="bar" data-stuck={stuck ? 'true' : 'false'} noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="bar__band">
          <div className="col">
            <div className="bar__row bar__row--one">
              <SearchField label="Search" name="q" value={q} onChange={change} placeholder="Work, artist, exhibition, space, archive or book" short="Work, artist or book" />
              <div className="bar__go">
                <ActionButton
                  type="submit" size="lg" resetKey={q} material={lit ? 'tinted' : 'clear'} className={lit ? SEARCHED : ''} disabled={!q.trim()}
                  pendingLabel="Searching" successLabel="Searched" errorLabel="Try again" icon={wide && <SearchIcon />} brief={!wide} onAction={submit}
                >
                  Search
                </ActionButton>
              </div>
            </div>
          </div>
        </div>
      </form>
      <div className="page-band">
        <div className="railed col">
          <SectionRail sections={sections} isHeaderHeld={stuck} />
          <section id="lib-results" className="panel col" aria-labelledby="results-title" tabIndex={-1}>
            <header className={isEmpty && !recent.length ? 'visually-hidden' : 'panel__head'}>
              <h2 id="results-title" className="panel__title">{isEmpty ? 'Recently added' : 'Results'}</h2>
            </header>
            {isEmpty && (recent.length ? <Shelf items={unnumbered(recent)} /> : <Empty title={KIND.work.none} action={catalogue.edits && <GlassButton size="md" icon={<PlusIcon />} iconPosition="start" onClick={() => navigate('/new/work')}>{KIND.work.add}</GlassButton>} />)}
            {!isEmpty && OWN.filter((id) => on.has(id)).map((id) => <div key={id} id={id} data-paged=""><OwnLane id={id} entries={found.get(id)!} words={words} />{id === 'sec-archives' && filed?.list?.map((one) => <FilesLane key={one.archive} found={one} q={filed.q} />)}</div>)}
            {!isEmpty && hasLibrary && (
              <div id="sec-library" data-paged="" data-stale={(shelved?.books && !lit) || undefined}>
                {shelved?.books && shelved.books.length > 0 && <LibraryLane books={shelved.books} words={wordsIn(shelved.q)} />}
              </div>
            )}
            {isNone && (
              <div className="nomatch" role="status">
                <span className="nomatch__tile" aria-hidden><SearchEmptyIcon className="size-7" /></span>
                <h3 className="nomatch__title">{`No matches for “${typed.trim().slice(0, 60)}”`}</h3>
                <div className="nomatch__acts"><GlassButton size="md" material="tinted" className={SOFT} icon={<CloseIcon />} iconPosition="start" onClick={() => change('')}>Clear search</GlassButton></div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}

function OwnLane({ id, entries, words }: { id: keyof typeof KIND_OF; entries: Entry[]; words: string[] }) {
  const catalogue = useCatalogue()!
  const shown = usePaged(entries, words.join(' '))
  if (!entries.length) return null
  const look = SECTION_LOOK[id]
  const width = Math.max(2, String(entries.length).length)
  return (
    <section className="lane" aria-labelledby={`${id}-title`}>
      <SectionHead tone={look.tone} icon={look.icon} title={look.label} id={`${id}-title`} from={shown.from} count={shown.items.length} />
      <ol className="recs">
        {shown.items.map((entry, at) => {
          const under = underline(entry, catalogue)
          const chips = [entry.details.type ?? entry.details.form, entry.details.medium].filter(Boolean)
          return (
            <li key={entry.id} className={`rec rec--entry ${COLOUR[id]}`}>
              <span className="rec__n" aria-hidden>{pad(shown.from + at + 1, width)}</span>
              <A className="rec__face" to={addressOf(entry)} tabIndex={-1} aria-hidden><EntryFace entry={entry} /></A>
              <div className="rec__body">
                <h4 className="rec__title"><A className="rec__open" data-row="" to={addressOf(entry)}><Hit text={entry.title} words={words} /></A></h4>
                {under && <p className="rec__by"><Hit text={under} words={words} /></p>}
                {entry.kind !== 'space' && chips.length > 0 && <ul className="chips">{chips.map((chip) => <li key={chip} className="chip chip--long">{chip}</li>)}</ul>}
              </div>
            </li>
          )
        })}
      </ol>
      <ListPager page={shown.page} pages={shown.pages} step={shown.step} label={`${look.label}, pages`} className="lane__foot" />
    </section>
  )
}

function FilesLane({ found, q }: { found: FoundFiles; q: string }) {
  const look = SECTION_LOOK['sec-archives']
  const words = wordsIn(q)
  const id = `files-${found.archive}`
  return (
    <section className="lane" aria-labelledby={id}>
      <SectionHead tone={look.tone} icon={look.icon} title={found.title} id={id} count={found.files.length} />
      <ol className="recs">
        {found.files.map((file, at) => <FileRow key={file.id} file={file} atlas={found.atlas} words={words} number={pad(at + 1)} />)}
      </ol>
      <div className="lane__foot"><GlassButton asChild size="md"><a href={inAtlas(found.atlas, { q })}>{found.total > 1 ? `All ${found.total.toLocaleString('en')} files in the atlas` : 'See it in the atlas'}</a></GlassButton></div>
    </section>
  )
}

function LibraryLane({ books, words }: { books: LibraryBook[]; words: string[] }) {
  const catalogue = useCatalogue()!
  const shown = usePaged(books, words.join(' '))
  const look = SECTION_LOOK['sec-library']
  const width = Math.max(2, String(books.length).length)
  return (
    <section className="lane" aria-labelledby="sec-library-title">
      <SectionHead tone={look.tone} icon={look.icon} title={look.label} id="sec-library-title" from={shown.from} count={shown.items.length} />
      <ol className="recs">
        {shown.items.map((book, at) => {
          const citing = catalogue.citedBy(book.id)
          return (
            <BookRow key={book.id} book={book} address={book.address} year={book.year} words={words} number={pad(shown.from + at + 1, width)}>
              {citing.length > 0 && <p className="rec__by rec__in">In {citing.map((entry, n) => <span key={entry.id}>{n > 0 && ', '}<A to={addressOf(entry)}>{entry.title}</A></span>)}</p>}
            </BookRow>
          )
        })}
      </ol>
      <ListPager page={shown.page} pages={shown.pages} step={shown.step} label={`${look.label}, pages`} className="lane__foot" />
    </section>
  )
}
