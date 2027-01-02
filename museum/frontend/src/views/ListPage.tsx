import { useDeferredValue, useMemo, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { navigate } from '@/app/router'
import { usePaged } from '@/library/paging'
import { useCatalogue, type Entry, type Kind } from '@/museum/catalogue'
import { search } from '@/museum/search'
import { counted, KIND } from '@/museum/words'
import { EntryRows } from '@/ui/EntryRows'
import { SearchField } from '@/ui/GlassField'
import { PlusIcon, SlidersIcon } from '@/ui/icons'
import { Empty, PageHead, Panel } from '@/ui/kit'
import { ListPager } from '@/ui/ListPager'
import { Shelf, unnumbered } from '@/ui/Shelf'

type Sort = 'newest' | 'title' | 'date'

const TYPE_FIELD: Record<Kind, string | null> = { work: 'type', exhibition: 'form', artist: null, space: 'form', archive: 'form' }
const DATE_FIELD: Record<Kind, string | null> = { work: 'year', exhibition: 'from', artist: 'born', space: null, archive: 'from' }
const FIRST_SORT: Record<Kind, Sort> = { work: 'newest', exhibition: 'date', artist: 'title', space: 'title', archive: 'title' }
const PLACEHOLDER: Record<Kind, string> = { work: 'Title, artist, year or medium', exhibition: 'Title, space, artist or work', artist: 'Name or place', space: 'Name, city or country', archive: 'Title, keeper or period' }
const PAGE = { work: 30, exhibition: 12, artist: 30, space: 30, archive: 12 }

const order = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' }).compare

function sorted(entries: readonly Entry[], sort: Sort, field: string | null): Entry[] {
  if (sort === 'title') return entries.toSorted((a, b) => order(a.title, b.title))
  if (sort === 'date' && field) return entries.toSorted((a, b) => order(b.details[field] ?? '', a.details[field] ?? ''))
  return entries.toSorted((a, b) => b.createdAt - a.createdAt)
}

export function ListPage({ kind }: { kind: Kind }) {
  const catalogue = useCatalogue()!
  const words = KIND[kind]
  const all = catalogue.of(kind)
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [sort, setSort] = useState<Sort>(FIRST_SORT[kind])
  const [open, setOpen] = useState(false)
  const typed = useDeferredValue(q)
  const typeField = TYPE_FIELD[kind]
  const dateField = DATE_FIELD[kind]
  const types = useMemo(() => (typeField ? [...new Set(all.map((entry) => entry.details[typeField]).filter(Boolean))].sort(order) : []), [all, typeField])
  const found = useMemo(() => {
    const ofType = type === 'all' ? all : all.filter((entry) => entry.details[typeField!] === type)
    return search(catalogue, sorted(ofType, sort, dateField), typed)
  }, [catalogue, all, type, typeField, sort, dateField, typed])
  const paged = usePaged(found, `${typed} ${type} ${sort}`, PAGE[kind])
  const add = catalogue.edits && <GlassButton size="lg" icon={<PlusIcon />} iconPosition="start" onClick={() => navigate(`/new/${kind}`)}>{words.add}</GlassButton>
  const valueOf = (entry: Entry) => {
    const n = catalogue.linked(entry.id, kind === 'artist' ? 'work' : 'exhibition').length
    return n > 0 && (kind === 'artist' ? counted(n, 'work', 'works') : counted(n, 'exhibition', 'exhibitions'))
  }
  if (!all.length) return <><PageHead title={words.many} /><Panel><Empty title={words.none} action={add} /></Panel></>
  return (
    <>
      <PageHead title={words.many} aside={add} />
      <Panel>
        <div className="finder" role="search" aria-label={words.many}>
          <div className="finder__row" data-open={open ? 'true' : 'false'}>
            <div className="finder__field"><SearchField label={words.many} name={`find-${kind}`} value={q} onChange={setQ} placeholder={PLACEHOLDER[kind]} /></div>
            <GlassButton size="lg" className="finder__toggle w-12 !px-0" aria-label="Filters" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}><SlidersIcon /></GlassButton>
            {types.length > 1 && <GlassSelect label="Type" value={type} onValueChange={(value) => setType(value ?? 'all')} options={[{ value: 'all', label: 'All types' }, ...types.map((value) => ({ value, label: value }))]} className="finder__select" />}
            <GlassSelect
              label="Sort" value={sort} onValueChange={(value) => setSort((value ?? FIRST_SORT[kind]) as Sort)} className="finder__select"
              options={[{ value: 'newest', label: 'Newest first' }, { value: 'title', label: kind === 'artist' || kind === 'space' ? 'Name A–Z' : 'Title A–Z' }, ...(dateField ? [{ value: 'date', label: 'Latest date' }] : [])]}
            />
          </div>
        </div>
        <div data-paged="" className="found-list">
          {!found.length ? <Empty title="No matches" action={<GlassButton size="md" onClick={() => { setQ(''); setType('all') }}>Show all</GlassButton>} />
            : kind === 'work' || kind === 'exhibition' || kind === 'archive' ? <Shelf items={unnumbered(paged.items)} whole />
            : <EntryRows entries={paged.items} value={valueOf} />}
          <ListPager page={paged.page} pages={paged.pages} step={paged.step} label={`${words.many}, pages`} />
        </div>
      </Panel>
    </>
  )
}
