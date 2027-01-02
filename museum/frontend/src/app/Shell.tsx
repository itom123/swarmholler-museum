import { Activity, useEffect, useRef, type ReactNode } from 'react'
import { GlassButton, GlassLayer } from '@/components/liquid-glass'
import { GlassToaster } from '@/components/liquid-glass/glass-toast'
import { T } from '@/library/copy'
import { load, signOut, useCatalogue, useFailure, useIsClosed, type Kind } from '@/museum/catalogue'
import { KIND } from '@/museum/words'
import { LocalIcon, OfflineIcon, PersonIcon, SearchIcon } from '@/ui/icons'
import { Empty } from '@/ui/kit'
import { LensTabs, type LensTab } from '@/ui/LensTabs'
import { MoreMenu } from '@/ui/MoreMenu'
import { ArchiveIcon, ExhibitionIcon, FrameIcon, SpaceIcon } from '@/ui/museum-icons'
import { SourceOrb } from '@/ui/SourceOrb'
import { EditorPage } from '@/views/EditorPage'
import { ListPage } from '@/views/ListPage'
import { NotFound } from '@/views/NotFound'
import { RecordPage } from '@/views/RecordPage'
import { SearchPage } from '@/views/SearchPage'
import { SignIn } from '@/views/SignIn'
import { focusSearch, moveByRow, wantsSearch } from './keys'
import { mayLeave } from './leave'
import { A, navigate, useRoute, type Route } from './router'
import { toast } from './toast'

type Place = 'search' | Kind
type Addresses = Record<Place, string>

const KINDS: readonly Kind[] = ['work', 'exhibition', 'artist', 'space', 'archive']
const HOME: Addresses = { search: '/', work: '/works', exhibition: '/exhibitions', artist: '/artists', space: '/spaces', archive: '/archives' }
const PLACES: readonly Omit<LensTab<Place>, 'to'>[] = [
  { value: 'search', label: 'Search', icon: <SearchIcon /> },
  { value: 'work', label: KIND.work.many, icon: <FrameIcon /> },
  { value: 'exhibition', label: KIND.exhibition.many, icon: <ExhibitionIcon /> },
  { value: 'artist', label: KIND.artist.many, icon: <PersonIcon /> },
  { value: 'space', label: KIND.space.many, icon: <SpaceIcon /> },
  { value: 'archive', label: KIND.archive.many, icon: <ArchiveIcon /> },
]

const ATLAS = /^\/atlas\/[a-z0-9-]+(#.*)?$/

const nextOf = ({ query }: Route) => { const next = query.get('next') ?? ''; return ATLAS.test(next) ? next : '' }
const placeOf = ({ path }: Route) => PLACES.find(({ value }) => HOME[value] === path)?.value ?? null
const kindOf = (word: string | undefined) => KINDS.find((kind) => kind === word)

function Kept({ show, children }: { show: boolean; children: ReactNode }) {
  const opened = useRef(false)
  if (show) opened.current = true
  return opened.current ? <Activity mode={show ? 'visible' : 'hidden'}>{children}</Activity> : null
}

function Page({ children }: { children: ReactNode }) {
  return <main className="page route-page"><div className="col">{children}</div></main>
}

function EditPage({ children }: { children: ReactNode }) {
  return <main className="page route-page">{children}</main>
}

function View({ route }: { route: Route }) {
  const [first, second, third] = route.parts
  const kind = kindOf(first)
  if (kind && second && !third) return <Page><RecordPage key={second} kind={kind} id={second} /></Page>
  if (first === 'new' && kindOf(second) && !third) return <EditPage><EditorPage key={second} kind={kindOf(second)!} /></EditPage>
  if (first === 'edit' && second && !third) return <EditPage><EditorPage key={second} id={second} /></EditPage>
  return <Page><NotFound /></Page>
}

export function Shell() {
  const route = useRoute()
  const catalogue = useCatalogue()
  const failure = useFailure()
  const isClosed = useIsClosed()
  const place = placeOf(route)
  const next = nextOf(route)
  const address = route.path + (route.query.size ? `?${route.query}` : '')
  const last = useRef<Addresses>(HOME)
  if (place === 'search') last.current = { ...last.current, search: address }
  const from = useRef<Place | null>(null)
  if (place) from.current = place
  const [first, second] = route.parts
  const shown = kindOf(first) ?? (first === 'new' ? kindOf(second) : first === 'edit' ? catalogue?.get(second ?? '')?.kind : undefined) ?? 'search'

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!wantsSearch(event)) return
      event.preventDefault()
      if (focusSearch()) return
      mayLeave(() => {
        navigate(last.current.search)
        requestAnimationFrame(focusSearch)
      })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => { if (catalogue && next) location.replace(next) }, [catalogue, next])

  const content = useRef<HTMLDivElement>(null)
  const shownPath = useRef(route.path)
  useEffect(() => {
    if (shownPath.current === route.path) return
    shownPath.current = route.path
    if (document.activeElement === document.body) content.current?.focus({ preventScroll: true })
  }, [route.path])

  return (
    <>
      <a className="skip" href="#main">{T.skip}</a>
      <div className="page-band">
        <Header place={from.current ?? shown} here={place} addresses={last.current} library={catalogue?.library ?? ''} isClosed={isClosed} isSignedIn={!!catalogue?.signedIn} />
      </div>
      <div id="main" className="content" ref={content} tabIndex={-1} onKeyDown={moveByRow}>
        {catalogue && next ? null : catalogue ? (
          <>
            <Kept show={place === 'search'}><SearchPage /></Kept>
            {KINDS.map((kind) => <Kept key={kind} show={place === kind}><Page><ListPage kind={kind} /></Page></Kept>)}
            {!place && <View route={route} />}
          </>
        ) : isClosed ? <Page><SignIn /></Page> : failure && <Page><Empty icon={<OfflineIcon className="size-6" />} title={failure} action={<GlassButton size="md" onClick={() => void load()}>Try again</GlassButton>} /></Page>}
      </div>
      <GlassToaster toaster={toast} side="bottom" align="end" gather={!matchMedia('(pointer: coarse)').matches} />
    </>
  )
}

function Header({ place, here, addresses, library, isClosed, isSignedIn }: { place: Place; here: Place | null; addresses: Addresses; library: string; isClosed: boolean; isSignedIn: boolean }) {
  const tabs = PLACES.map((tab) => ({ ...tab, to: tab.value === here ? HOME[tab.value] : addresses[tab.value] }))
  return (
    <header className="gh col" role="banner">
      <A to="/" className="gh__brand" title="261230 Swarmholler Museum, home">
        <span className="idx">261230</span>{' '}
        <span className="gh__brand-text">Swarmholler Museum</span>
      </A>
      {!isClosed && (
        <nav className="gh__nav" aria-label="Main" data-tabs={tabs.length} data-glass-host="">
          <GlassLayer swell={false} />
          <LensTabs label="Main" value={place} tabs={tabs} className="lens-tabs--places" />
        </nav>
      )}
      <div className="gh__end">
        {isSignedIn ? (
          <MoreMenu
            label="Library and account"
            entries={[
              ...(library ? [{ label: 'The Library of Babel', onSelect: () => location.assign(library) }] : []),
              { label: 'Sign out', onSelect: () => void signOut().catch((error: Error) => toast.error(error.message)) },
            ]}
          />
        ) : library && (
          <GlassButton asChild size="md" className="gh__account gh__library">
            <a href={library} title="The Library of Babel">
              <SourceOrb tone="local" icon={LocalIcon} />
              <span className="gh__who">Library</span>
              <span className="visually-hidden">The Library of Babel</span>
            </a>
          </GlassButton>
        )}
      </div>
    </header>
  )
}
