import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { A, navigate, useRoute } from '@/app/router'
import { toast } from '@/app/toast'
import { pad } from '@/library/copy'
import { pictureAt, remove, restore, useCatalogue, type Catalogue, type Citation, type Entry, type Kind, type Linked } from '@/museum/catalogue'
import { addressOf, inAtlas, KIND, life, sizeOf, span, when } from '@/museum/words'
import { roomName, roomOf, visitOf, workGroups, type Visit } from '@/museum/rooms'
import { Art } from '@/ui/Art'
import { AtlasPanel } from '@/ui/AtlasPanel'
import { BookRow } from '@/ui/BookRow'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { FileRow } from '@/ui/FileRow'
import { ExternalIcon } from '@/ui/icons'
import { Facts, PageHead, Panel } from '@/ui/kit'
import { MoreMenu } from '@/ui/MoreMenu'
import { EditIcon, WholeRoomIcon } from '@/ui/museum-icons'
import { PictureView } from '@/ui/PictureView'
import { Room } from '@/ui/Room'
import { Shelf, unnumbered } from '@/ui/Shelf'
import { Sound } from '@/ui/Sound'
import { INK } from '@/ui/tones'
import { NotFound } from './NotFound'

const HERO = '(max-width: 639px) 92vw, 560px'
const SWIPE_PX = 40
const ELSEWHERE = new Set(['text', 'web', 'from', 'to', 'opening', 'height', 'width', 'depth', 'born', 'died', 'room', 'address', 'city', 'country', 'atlas', 'scans'])

function Names({ items }: { items: readonly Linked[] }) {
  return <>{items.map(({ entry }, at) => <Fragment key={entry.id}>{at > 0 && ', '}<A to={addressOf(entry)}>{entry.title}</A></Fragment>)}</>
}

const unique = (items: readonly Linked[]) => unnumbered([...new Set(items.map((one) => one.entry))])

function factsOf(entry: Entry, catalogue: Catalogue): [string, ReactNode][] {
  const { details } = entry
  const near = (kind: Kind) => {
    const items = catalogue.linked(entry.id, kind)
    const all = kind === 'artist' ? unique([...items, ...catalogue.linked(entry.id, 'work').flatMap((work) => catalogue.linked(work.entry.id, 'artist'))]) : items
    return all.length > 0 && <Names items={all} />
  }
  const special: [string, ReactNode][] = {
    work: [['Size', sizeOf(details)]] as [string, ReactNode][],
    exhibition: [['Dates', span(details.from, details.to)], ['Opening', when(details.opening)], ['Space', near('space')], ['Artists', near('artist')]] as [string, ReactNode][],
    artist: [['Life', life(details)]] as [string, ReactNode][],
    space: [['Address', [details.address, details.city, details.country].filter(Boolean).join(', ')]] as [string, ReactNode][],
    archive: [['Dates', span(details.from, details.to)], ['Space', near('space')]] as [string, ReactNode][],
  }[entry.kind]
  const plain = catalogue.fields[entry.kind].filter(({ name, form }) => form !== 'rooms' && !ELSEWHERE.has(name)).map(({ name, label }): [string, ReactNode] => [label, details[name]])
  const after = entry.kind === 'work' ? plain.findIndex(([label]) => label === 'Duration') : 1
  const web = details.web && <a className="quiet-link" href={details.web} target="_blank" rel="noopener noreferrer">{new URL(details.web).hostname.replace(/^www\./, '')}<ExternalIcon /></a>
  const rows: [string, ReactNode][] = [...plain.slice(0, after), ...special, ...plain.slice(after), ['Website', web]]
  return rows.filter(([, value]) => value)
}

function Hero({ entry, rows, roomLink }: { entry: Entry; rows: [string, ReactNode][]; roomLink?: string }) {
  const [chosen, choose] = useState<string | null>(null)
  const picture = entry.pictures.find(({ id }) => id === chosen) ?? entry.pictures[0]
  const at = Math.max(0, entry.pictures.indexOf(picture))
  const [isOpen, setOpen] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const [row, frame] = [strip.current, strip.current?.children[at] as HTMLElement | undefined]
    if (chosen && row && frame) row.scrollTo({ left: frame.offsetLeft - (row.clientWidth - frame.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [at, chosen])
  const show = (next: number) => { if (entry.pictures[next]) choose(entry.pictures[next].id) }
  const hold = ({ pointerType, isPrimary, clientX: x, clientY: y }: PointerEvent) => { from.current = pointerType === 'touch' && isPrimary ? { x, y } : null }
  const swipe = ({ clientX, clientY }: PointerEvent) => {
    if (!from.current) return
    const [x, y] = [clientX - from.current.x, clientY - from.current.y]
    from.current = null
    if (Math.abs(x) > SWIPE_PX && Math.abs(x) > 1.5 * Math.abs(y)) show(at - Math.sign(x))
  }
  const open = (event: MouseEvent) => {
    if (!matchMedia('(pointer: coarse)').matches) return
    event.preventDefault()
    setOpen(true)
  }
  const isBlank = !picture && entry.kind !== 'work'
  if (isBlank && !rows.length) return null
  return (
    <Panel>
      <div className={`mb-hero ${isBlank ? 'mb-hero--plain' : 'mb-hero--art'}`}>
        {!isBlank && (
          <div className="mb-hero__cover">
            {picture ? <Art as="a" href={pictureAt(picture, 2400)} target="_blank" rel="noopener" aria-label={`Open ${picture.caption || entry.title}`} entry={entry} picture={picture} sizes={HERO} eager onClick={open} onPointerDown={hold} onPointerUp={swipe} onPointerCancel={() => { from.current = null }} /> : <Art entry={entry} sizes={HERO} />}
            {picture?.caption && <p className="hero-caption">{picture.caption}</p>}
            {entry.pictures.length > 1 && (
              <div ref={strip} className="frames" role="group" aria-label="Pictures">
                {entry.pictures.map((one, number) => (
                  <button key={one.id} type="button" className="frame" aria-label={one.caption || `Picture ${number + 1}`} aria-pressed={one === picture} onClick={() => choose(one.id)}>
                    <Art entry={entry} picture={one} sizes="48px" />
                  </button>
                ))}
              </div>
            )}
            {isOpen && <PictureView entry={entry} start={at} onShow={show} onClose={() => setOpen(false)} />}
          </div>
        )}
        {(rows.length > 0 || roomLink || entry.sound) && (
          <div className="mb-hero__facts">
            {entry.sound && <Sound key={entry.sound.version} entry={entry} />}
            {rows.length > 0 && <Facts rows={rows} />}
            {roomLink && <div className="mb-hero__acts"><GlassButton asChild size="md" icon={<WholeRoomIcon />} iconPosition="start"><A to={roomLink}>See it in the room</A></GlassButton></div>}
          </div>
        )}
      </div>
    </Panel>
  )
}

function About({ text }: { text: string }) {
  const id = useId()
  const body = useRef<HTMLParagraphElement>(null)
  const [expanded, expand] = useState(false)
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const node = body.current!
    const measure = () => {
      const style = getComputedStyle(node)
      const limit = parseFloat(style.lineHeight) * Number(style.getPropertyValue('--lines'))
      setLong(node.scrollHeight > limit + 1 || node.scrollWidth > node.clientWidth + 1)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    measure()
    return () => observer.disconnect()
  }, [text, expanded])
  const toggle = () => {
    if (expanded && body.current!.getBoundingClientRect().top < 0) body.current!.scrollIntoView({ block: 'start' })
    expand(!expanded)
  }
  return (
    <Panel title="About">
      <div className="mb-about exhibition-text">
        <p ref={body} id={id} data-open={expanded} data-fade={long && !expanded || undefined}>{text}</p>
        {long && <GlassButton size="md" aria-expanded={expanded} aria-controls={id} onClick={toggle}>{expanded ? 'Show less' : 'Show all'}</GlassButton>}
      </div>
    </Panel>
  )
}

function Works({ entry, works, visit }: { entry: Entry; works: Linked[]; visit: (next: Visit) => void }) {
  const { groups, rest } = workGroups(entry.roomList, works)
  return (
    <Panel title="Works" className="works-panel">
      {groups.map(({ room, items }) => (
        <section className="works-room" key={room.id} data-small={items.length < 3 || undefined}>
          <div className="works-room__head">
            <h3 title={room.label}>{roomName(room)}</h3>
            {entry.rooms.some(({ id }) => id === room.id) && (
              <GlassButton size="sm" aria-label={`Show in 3D, ${room.label}`} onClick={() => visit({ room: room.id, work: items[0]?.entry.id, scroll: true })}>Show in 3D</GlassButton>
            )}
          </div>
          <Shelf items={items} whole besides={entry.id} />
        </section>
      ))}
      {rest.length > 0 && <Shelf items={rest} whole besides={entry.id} />}
    </Panel>
  )
}

export function Citations({ list }: { list: readonly Citation[] }) {
  return (
    <ol className="recs">
      {list.map((one, at) => {
        const said = (one.passage || one.note) && <p className="rec__by">{[one.passage, one.note].filter(Boolean).join(' · ')}</p>
        if (one.file) return <FileRow key={one.id} atlas={one.file.atlas} number={pad(at + 1)} file={{ id: one.file.id, title: one.file.title ?? one.title, original: one.file.original ?? '', pages: one.file.pages }}>{said}</FileRow>
        const book = one.hidden ? null : one.item ?? { id: one.id, itemId: null, kind: 'book' as const, coverHue: one.title.length * 37, title: one.title, authors: one.authors }
        return (
          <BookRow key={one.id} book={book} address={one.item?.address} year={one.item?.year ?? one.year} number={pad(at + 1)}>
            {said}
          </BookRow>
        )
      })}
    </ol>
  )
}

export function RecordPage({ kind, id }: { kind: Kind; id: string }) {
  const catalogue = useCatalogue()!
  const [asks, setAsks] = useState(false)
  const entry = catalogue.get(id)
  const { query } = useRoute()
  const [visit, setVisit] = useState(() => visitOf(entry?.rooms ?? [], query))
  if (!entry || entry.kind !== kind) return <NotFound />
  const linked = (other: Kind) => (other === kind ? [] : catalogue.linked(id, other))
  const [works, artists, exhibitions] = [linked('work'), linked('artist'), linked('exhibition')]
  const shown = unique(kind === 'artist' ? [...exhibitions, ...works.flatMap((work) => catalogue.linked(work.entry.id, 'exhibition'))] : exhibitions)
  const cites = catalogue.cites(id)
  const place = kind === 'work' && roomOf(id, exhibitions)
  const erase = async () => {
    try { await remove(id) } catch (error) {
      toast.error((error as Error).message)
      return
    }
    navigate(KIND[kind].list, { replace: true })
    toast('Deleted', { description: entry.title, action: { label: 'Undo', onAction: () => void restore(id).then(() => navigate(addressOf(entry))) } })
  }
  return (
    <>
      <PageHead
        title={entry.title}
        byline={kind === 'work' && artists.length > 0 && <Names items={artists} />}
        aside={(entry.atlas || catalogue.edits) && (
          <div className="panel__actions">
            {entry.atlas && <GlassButton asChild size="lg" material="tinted" className={INK}><a href={inAtlas(entry.atlas)}>Open the atlas</a></GlassButton>}
            {catalogue.edits && <GlassButton size="lg" icon={<EditIcon />} iconPosition="start" onClick={() => navigate(`/edit/${id}`)}>Edit</GlassButton>}
            {catalogue.edits && <MoreMenu label={`More for ${entry.title}`} entries={[{ label: 'Delete', destructive: true, onSelect: () => setAsks(true) }]} />}
          </div>
        )}
      />
      <Hero entry={entry} rows={factsOf(entry, catalogue)} roomLink={place ? `${addressOf(place.entry)}?${place.query}` : undefined} />
      {entry.atlas && <AtlasPanel key={entry.atlas} atlas={entry.atlas} />}
      {entry.rooms.length > 0 && <Room entry={entry} visit={visit} onVisit={setVisit} />}
      {entry.details.text && <About text={entry.details.text} />}
      {works.length > 0 && <Works entry={entry} works={works} visit={setVisit} />}
      {shown.length > 0 && <Panel title="Exhibitions"><Shelf items={shown} whole besides={id} /></Panel>}
      {cites.length > 0 && <Panel title="References"><Citations list={cites} /></Panel>}
      {asks && <ConfirmDialog title={`Delete ${entry.title}?`} confirm="Delete" onConfirm={erase} onClose={() => setAsks(false)} />}
    </>
  )
}
