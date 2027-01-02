import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { openOver, type Over } from '@/app/over'
import { A, navigate } from '@/app/router'
import { modelAt, useCatalogue, type Entry, type RoomEntry } from '@/museum/catalogue'
import { pickedWork, roomOptions, titlesOf, versions, type Visit } from '@/museum/rooms'
import { addressOf } from '@/museum/words'
import { glassStarted } from './glass-start'
import { GlassStrip } from './GlassStrip'
import { ArrowLeftIcon, ArrowRightIcon } from './icons'
import { Meter, Panel } from './kit'
import { MoreMenu } from './MoreMenu'
import { ExpandIcon, ShrinkIcon, WholeRoomIcon } from './museum-icons'
import { SOFT } from './tones'

type Viewer = {
  show: (version: { place: string; address: string; touch?: string }, onProgress: (share: number) => void) => Promise<number>
  look: (title: string) => boolean
  whole: () => void
  step: (by: number) => void
  setFull: (isFull: boolean) => void
  close: () => void
}
type Watch = { onPick: (title: string | null) => void; onMove: (isWhole: boolean) => void }

const VIEWER = '/viewer/room.js'
const MOST_AT_ONCE = (matchMedia('(pointer: coarse)').matches ? 16 : 64) * 1048576
const CAN_FILL = document.fullscreenEnabled || 'showPopover' in HTMLElement.prototype
const NEAR = '400px'
const megabytes = (size: number) => `${(size / 1048576).toFixed(1)} MB`
const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'

function RoomSwitch({ places, selected, choose }: { places: RoomEntry[]; selected: string; choose: (id: string) => void }) {
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = strip.current!
    const reveal = () => {
      const item = root.querySelector<HTMLElement>('[aria-checked="true"]')
      if (!item || root.scrollWidth <= root.clientWidth) return
      const track = root.getBoundingClientRect()
      const chosen = item.getBoundingClientRect()
      const left = chosen.left - track.left - (track.width - chosen.width) / 2
      root.scrollBy({ left, behavior: motion() })
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(root)
    return () => observer.disconnect()
  }, [selected])
  const options = roomOptions(places).map(({ value, label, compact, full }) => ({
    value, 'aria-label': full,
    label: <span title={full}><span className="room__long">{label}</span><span className="room__short">{compact}</span></span>,
  }))
  return (
    <div ref={strip} className="room__strip">
      <GlassStrip aria-label="Room" size="md" value={selected} onValueChange={choose} options={options} />
    </div>
  )
}

type Props = { entry: Entry; visit?: Visit; onVisit: (next: Visit) => void }

export function Room({ entry, visit, onVisit }: Props) {
  const catalogue = useCatalogue()!
  const places = entry.rooms
  const place = places.find((one) => one.id === visit?.room) ?? places[0]
  const { models } = place
  const choices = versions(models)
  const stage = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<Promise<Viewer> | null>(null)
  const over = useRef<Over | null>(null)
  const [version, setVersion] = useState<{ visit?: Visit; name: string }>()
  const [near, setNear] = useState(false)
  const [confirmed, confirm] = useState('')
  const [ready, setReady] = useState('')
  const [failed, setFailed] = useState(false)
  const [share, setShare] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [isWhole, setWhole] = useState(true)
  const [isFull, setFull] = useState(false)
  const [count, setCount] = useState(0)
  const model = choices.find((one) => version?.visit === visit && one.name === version?.name) ?? choices[0]
  const address = modelAt(entry, model, place.folder)
  const key = `${place.id}/${address}`
  const wanted = model.size > MOST_AT_ONCE ? confirmed === address : near
  const shown = wanted && ready === key
  const measured = model.name.endsWith('.ply') && choices.length > 1 ? modelAt(entry, choices[0], place.folder) : undefined

  useEffect(() => {
    if (near) return
    const seen = new IntersectionObserver(([one]) => { if (one?.isIntersecting) setNear(true) }, { rootMargin: NEAR })
    seen.observe(stage.current!)
    return () => seen.disconnect()
  }, [near])

  useEffect(() => {
    if (!visit?.scroll) return
    const frame = requestAnimationFrame(() => {
      stage.current?.focus({ preventScroll: true })
      stage.current?.closest('.panel')?.scrollIntoView({ block: 'center', behavior: motion() })
    })
    return () => cancelAnimationFrame(frame)
  }, [visit])

  useEffect(() => {
    let current = true
    setFailed(false)
    setReady('')
    setShare(null)
    if (!wanted) return
    const load = async () => {
      const node = host.current!
      await glassStarted
      await new Promise((settled) => setTimeout(settled))
      if (!current) return
      await Promise.allSettled(node.getAnimations().map((animation) => animation.finished))
      if (!current) return
      const watch: Watch = { onPick: setPicked, onMove: setWhole }
      viewer.current ??= import(/* @vite-ignore */ VIEWER).then((part: { open: (host: HTMLElement, watch: Watch) => Viewer }) => part.open(node, watch))
      const room = await viewer.current.catch((error) => { viewer.current = null; throw error })
      if (!current) return
      const works = await room.show({ place: place.id, address, touch: measured }, (part) => { if (current) setShare(part) })
      if (!current) return
      setCount(works)
      setReady(key)
    }
    void load().catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [wanted, key, address, place.id, measured, attempt])

  const lastVisit = useRef<Visit | undefined>(undefined)
  useEffect(() => {
    if (!shown || !visit || lastVisit.current === visit) return
    lastVisit.current = visit
    if (visit.room !== place.id || !visit.work || !place.works?.includes(visit.work)) return
    const work = catalogue.get(visit.work)
    if (!work) return
    void viewer.current?.then((room) => {
      if (titlesOf(work).some((title) => room.look(title))) return
      room.whole()
      setPicked(work.title)
    })
  }, [shown, visit, place, catalogue])

  useEffect(() => () => {
    over.current?.drop()
    void viewer.current?.then((room) => room.close(), () => {})
    viewer.current = null
  }, [])

  const fill = (isWide: boolean) => {
    setFull(isWide)
    void viewer.current?.then((room) => room.setFull(isWide), () => {})
  }
  useEffect(() => {
    const changed = () => fill(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  const tell = (act: (room: Viewer) => void) => void viewer.current?.then(act, () => {})
  const whole = () => {
    stage.current?.focus({ preventScroll: true })
    setPicked(null)
    tell((room) => room.whole())
  }
  const toggleFull = () => {
    const node = stage.current!
    if (document.fullscreenEnabled) return void (isFull ? document.exitFullscreen() : node.requestFullscreen()).catch(() => {})
    if (over.current) return over.current.close()
    node.setAttribute('popover', 'manual')
    node.showPopover()
    fill(true)
    over.current = openOver(() => {
      over.current = null
      node.removeAttribute('popover')
      fill(false)
    })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && over.current) return over.current.close()
    if (!shown || (event.target !== event.currentTarget && !(event.target instanceof HTMLCanvasElement))) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') tell((room) => room.step(event.key === 'ArrowRight' ? 1 : -1))
    else if (event.key === 'Home' || event.key === 'Escape') whole()
    else return
    event.preventDefault()
  }
  const leave = (event: MouseEvent, next: Entry) => {
    if (!over.current) return
    event.preventDefault()
    over.current.close(() => navigate(addressOf(next)))
  }
  const found = picked ? pickedWork(catalogue.linked(entry.id, 'work'), place, picked, visit?.work) : undefined
  const label = found ? [found.number, found.entry.title].filter(Boolean).join(' ') : picked

  const several = places.length > 1
  const title = several ? '3D rooms' : '3D room'
  const downloads = models.map((one) => ({ label: `Download ${one.label} (${megabytes(one.size)})`, onSelect: () => location.assign(modelAt(entry, one, place.folder)) }))
  const controls = (
    <>
      <MoreMenu label={`More for the ${title}`} entries={downloads} />
      {(several || choices.length > 1) && (
        <div className="room__controls" data-versions={choices.length > 1 || undefined}>
          {several && <RoomSwitch places={places} selected={place.id} choose={(room) => onVisit({ room })} />}
          {choices.length > 1 && (
            <GlassStrip aria-label="Version" className="room__versions" size="sm" value={model.name} onValueChange={(name) => setVersion({ visit, name })}
              options={choices.map((one) => ({ value: one.name, label: one.label }))} />
          )}
        </div>
      )}
    </>
  )
  return (
    <Panel id="rooms" className="room-panel" title={title} actions={controls}>
      <div ref={stage} className="room" data-full={isFull || undefined} role="group" aria-label={`3D room, ${several ? place.label : entry.title}`} tabIndex={0} onKeyDown={onKeyDown}>
        <div ref={host} className="room__view" data-shown={shown ? 'full' : undefined} inert={!shown} />
        <div className="room__label" aria-live="polite">
          {shown && label && (found
            ? <GlassButton asChild size="md"><A to={addressOf(found.entry)} title={label} onClick={(event) => leave(event, found.entry)}><span>{label}</span></A></GlassButton>
            : <span className="room__name" title={label}><span>{label}</span></span>)}
        </div>
        {shown && count > 0 && (
          <div className="room__steps">
            <GlassButton size="md" className="w-10 !px-0" aria-label="Previous work" title="Previous work" onClick={() => tell((room) => room.step(-1))}><ArrowLeftIcon /></GlassButton>
            <GlassButton size="md" className="w-10 !px-0" aria-label="Next work" title="Next work" onClick={() => tell((room) => room.step(1))}><ArrowRightIcon /></GlassButton>
          </div>
        )}
        <div className="room__tools">
          {shown && (!isWhole || picked) && <GlassButton size="md" className="w-10 !px-0" aria-label="Whole room" title="Whole room" onClick={whole}><WholeRoomIcon /></GlassButton>}
          {CAN_FILL && (
            <GlassButton size="md" className="w-10 !px-0" aria-label={isFull ? 'Leave full screen' : 'Full screen'} title={isFull ? 'Leave full screen' : 'Full screen'} onClick={toggleFull}>
              {isFull ? <ShrinkIcon /> : <ExpandIcon />}
            </GlassButton>
          )}
        </div>
        {!wanted && model.size > MOST_AT_ONCE && <div className="room__middle"><GlassButton size="lg" onClick={() => { stage.current?.focus(); confirm(address) }}>{`Show (${megabytes(model.size)})`}</GlassButton></div>}
        {wanted && !shown && !failed && <div className="room__middle room__middle--late"><Meter label="Loading the 3D room" share={share} /></div>}
        {failed && (
          <div className="room__middle" role="alert">
            <p>The 3D room did not load</p>
            <GlassButton size="md" material="tinted" className={SOFT} onClick={() => { stage.current?.focus(); setAttempt((one) => one + 1) }}>Try again</GlassButton>
          </div>
        )}
      </div>
    </Panel>
  )
}
