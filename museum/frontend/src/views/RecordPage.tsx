import { Fragment, useState, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { A, navigate } from '@/app/router'
import { toast } from '@/app/toast'
import { pad } from '@/library/copy'
import { modelAt, pictureAt, remove, restore, useCatalogue, type Catalogue, type Citation, type Entry, type Kind, type Linked } from '@/museum/catalogue'
import { addressOf, KIND, life, sizeOf, span, when } from '@/museum/words'
import { Art } from '@/ui/Art'
import { BookRow } from '@/ui/BookRow'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { DownloadIcon, ExternalIcon } from '@/ui/icons'
import { Facts, PageHead, Panel, Rows, ValueRow } from '@/ui/kit'
import { MoreMenu } from '@/ui/MoreMenu'
import { EditIcon } from '@/ui/museum-icons'
import { Shelf, unnumbered } from '@/ui/Shelf'
import { SOFT } from '@/ui/tones'
import { NotFound } from './NotFound'

const HERO = '(max-width: 639px) 92vw, 560px'
const ELSEWHERE = new Set(['text', 'web', 'from', 'to', 'opening', 'height', 'width', 'depth', 'born', 'died', 'room', 'address', 'city', 'country'])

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
  }[entry.kind]
  const plain = catalogue.fields[entry.kind].filter(({ name }) => !ELSEWHERE.has(name)).map(({ name, label }): [string, ReactNode] => [label, details[name]])
  const after = entry.kind === 'work' ? plain.findIndex(([label]) => label === 'Duration') : 1
  const web = details.web && <a className="quiet-link" href={details.web} target="_blank" rel="noopener noreferrer">{new URL(details.web).hostname.replace(/^www\./, '')}<ExternalIcon /></a>
  const rows: [string, ReactNode][] = [...plain.slice(0, after), ...special, ...plain.slice(after), ['Website', web]]
  return rows.filter(([, value]) => value)
}

function Hero({ entry, rows }: { entry: Entry; rows: [string, ReactNode][] }) {
  const [chosen, choose] = useState<string | null>(null)
  const picture = entry.pictures.find(({ id }) => id === chosen) ?? entry.pictures[0]
  const isBlank = !picture && entry.kind !== 'work'
  if (isBlank && !rows.length) return null
  return (
    <Panel>
      <div className={`mb-hero ${isBlank ? 'mb-hero--plain' : 'mb-hero--art'}`}>
        {!isBlank && (
          <div className="mb-hero__cover">
            {picture ? <Art as="a" href={pictureAt(picture, 2400)} target="_blank" rel="noopener" aria-label={`Open ${picture.caption || entry.title}`} entry={entry} picture={picture} sizes={HERO} eager /> : <Art entry={entry} sizes={HERO} />}
            {picture?.caption && <p className="hero-caption">{picture.caption}</p>}
            {entry.pictures.length > 1 && (
              <div className="frames" role="group" aria-label="Pictures">
                {entry.pictures.map((one, at) => (
                  <button key={one.id} type="button" className="frame" aria-label={one.caption || `Picture ${at + 1}`} aria-pressed={one === picture} onClick={() => choose(one.id)}>
                    <Art entry={entry} picture={one} sizes="48px" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {rows.length > 0 && <div className="mb-hero__facts"><Facts rows={rows} /></div>}
      </div>
    </Panel>
  )
}

export function Citations({ list }: { list: readonly Citation[] }) {
  return (
    <ol className="recs">
      {list.map((one, at) => {
        const book = one.hidden ? null : one.item ?? { id: one.id, itemId: null, kind: 'book' as const, coverHue: one.title.length * 37, title: one.title, authors: one.authors }
        return (
          <BookRow key={one.id} book={book} address={one.item?.address} year={one.item?.year ?? one.year} number={pad(at + 1)}>
            {(one.passage || one.note) && <p className="rec__by">{[one.passage, one.note].filter(Boolean).join(' · ')}</p>}
          </BookRow>
        )
      })}
    </ol>
  )
}

const megabytes = (size: number) => `${(size / 1048576).toFixed(1)} MB`

export function RecordPage({ kind, id }: { kind: Kind; id: string }) {
  const catalogue = useCatalogue()!
  const [asks, setAsks] = useState(false)
  const entry = catalogue.get(id)
  if (!entry || entry.kind !== kind) return <NotFound />
  const linked = (other: Kind) => (other === kind ? [] : catalogue.linked(id, other))
  const [works, artists, exhibitions] = [linked('work'), linked('artist'), linked('exhibition')]
  const shown = unique(kind === 'artist' ? [...exhibitions, ...works.flatMap((work) => catalogue.linked(work.entry.id, 'exhibition'))] : exhibitions)
  const cites = catalogue.cites(id)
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
        aside={(
          <div className="panel__actions">
            <GlassButton size="lg" icon={<EditIcon />} iconPosition="start" onClick={() => navigate(`/edit/${id}`)}>Edit</GlassButton>
            <MoreMenu label={`More for ${entry.title}`} entries={[{ label: 'Delete', destructive: true, onSelect: () => setAsks(true) }]} />
          </div>
        )}
      />
      <Hero entry={entry} rows={factsOf(entry, catalogue)} />
      {entry.details.text && <Panel title="About"><div className="mb-about"><p>{entry.details.text}</p></div></Panel>}
      {works.length > 0 && <Panel title="Works"><Shelf items={works} whole besides={id} /></Panel>}
      {shown.length > 0 && <Panel title="Exhibitions"><Shelf items={shown} whole besides={id} /></Panel>}
      {entry.models.length > 0 && (
        <Panel title="3D room">
          <Rows>
            {entry.models.map((model) => (
              <ValueRow key={model.name} label={model.label}>
                <GlassButton asChild size="md" material="tinted" className={SOFT} icon={<DownloadIcon />} iconPosition="start"><a href={modelAt(entry, model)}>{megabytes(model.size)}</a></GlassButton>
              </ValueRow>
            ))}
          </Rows>
        </Panel>
      )}
      {cites.length > 0 && <Panel title="References"><Citations list={cites} /></Panel>}
      {asks && <ConfirmDialog title={`Delete ${entry.title}?`} confirm="Delete" onConfirm={erase} onClose={() => setAsks(false)} />}
    </>
  )
}
