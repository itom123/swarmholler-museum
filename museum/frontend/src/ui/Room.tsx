import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { A } from '@/app/router'
import { modelAt, useCatalogue, type Catalogue, type Entry, type Model, type RoomEntry } from '@/museum/catalogue'
import { addressOf } from '@/museum/words'
import { GlassStrip } from './GlassStrip'
import { Meter, Panel } from './kit'
import { MoreMenu } from './MoreMenu'
import { ExpandIcon, ShrinkIcon, WholeRoomIcon } from './museum-icons'
import { SOFT } from './tones'

type Viewer = {
  show: (version: { address: string; touch?: string }, onProgress: (share: number) => void) => Promise<void>
  whole: () => void
  step: (by: number) => void
  setFull: (isFull: boolean) => void
  close: () => void
}
type Watch = { onPick: (title: string | null) => void; onMove: (isWhole: boolean) => void }

const VIEWER = '/viewer/room.js'
const MOST_AT_ONCE = 64 * 1048576
const NEAR = '400px'
const megabytes = (size: number) => `${(size / 1048576).toFixed(1)} MB`
const first = (models: readonly Model[]) => models.find(({ name }) => name === 'installed.glb') ?? models.at(-1)!

function recordOf(title: string, entry: Entry, catalogue: Catalogue) {
  const names = (one: Entry) => [one.title, ...(one.details.other ?? '').split(';')].map((name) => name.trim())
  return catalogue.linked(entry.id, 'work').find((one) => names(one.entry).includes(title))
}

export function Room({ entry }: { entry: Entry }) {
  const catalogue = useCatalogue()!
  const places: RoomEntry[] = entry.rooms.length > 0 ? entry.rooms : [{ id: entry.details.room, label: entry.details.room, folder: entry.details.room, models: entry.models }]
  const [placeId, setPlaceId] = useState(() => places[0]?.id ?? '')
  const place = places.find((one) => one.id === placeId) ?? places[0]
  const models = place?.models ?? []
  const stage = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<Promise<Viewer> | null>(null)
  const [name, setName] = useState(() => first(models).name)
  const [isWanted, setWanted] = useState(false)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [wasShown, setWasShown] = useState(false)
  const [share, setShare] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [isWhole, setWhole] = useState(true)
  const [isFull, setFull] = useState(false)
  const model = models.find((one) => one.name === name) ?? first(models)
  const isLarge = model.size > MOST_AT_ONCE
  const address = modelAt(entry, model, place?.folder)
  const measured = model.name.endsWith('.ply') && models.some((one) => one.name === 'installed.glb') ? modelAt(entry, { ...model, name: 'installed.glb' }, place?.folder) : undefined

  useEffect(() => {
    setName(first(place?.models ?? []).name)
  }, [placeId])

  useEffect(() => {
    if (isLarge || isWanted) return
    const seen = new IntersectionObserver(([one]) => { if (one?.isIntersecting) setWanted(true) }, { rootMargin: NEAR })
    seen.observe(stage.current!)
    return () => seen.disconnect()
  }, [isLarge, isWanted])

  useEffect(() => {
    if (!isWanted) return
    let isLatest = true
    const watch: Watch = { onPick: setPicked, onMove: setWhole }
    setPhase('loading')
    setShare(null)
    if (!viewer.current) {
      setPicked(null)
      setWhole(true)
    }
    viewer.current ??= import(/* @vite-ignore */ VIEWER).then((part: { open: (host: HTMLElement, watch: Watch) => Viewer }) => part.open(host.current!, watch))
    const opened = viewer.current
    opened.then((room) => room.show({ address, touch: measured }, (part) => { if (isLatest) setShare(part) })).then(
      () => {
        if (!isLatest) return
        setPhase('ready')
        setWasShown(true)
      },
      () => {
        if (viewer.current === opened) opened.catch(() => { viewer.current = null })
        if (isLatest) setPhase('failed')
      },
    )
    return () => { isLatest = false }
  }, [isWanted, address, measured, attempt])

  useEffect(() => () => {
    void viewer.current?.then((room) => room.close(), () => {})
    viewer.current = null
  }, [])

  useEffect(() => {
    const changed = () => {
      const isOurs = document.fullscreenElement === stage.current
      setFull(isOurs)
      void viewer.current?.then((room) => room.setFull(isOurs), () => {})
    }
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  const tell = (act: (room: Viewer) => void) => void viewer.current?.then(act, () => {})
  const whole = () => {
    setPicked(null)
    tell((room) => room.whole())
  }
  const toggleFull = () => void (isFull ? document.exitFullscreen() : stage.current!.requestFullscreen()).catch(() => {})
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') tell((room) => room.step(event.key === 'ArrowRight' ? 1 : -1))
    else if (event.key === 'Home' || event.key === 'Escape') whole()
    else return
    event.preventDefault()
  }
  const found = picked ? recordOf(picked, entry, catalogue) : undefined
  const label = found ? [found.number, found.entry.title].filter(Boolean).join(' ') : picked

  return (
      <Panel title="3D room" actions={<MoreMenu label="More for the 3D room" entries={models.map((one) => ({ label: `Download ${one.label} (${megabytes(one.size)})`, onSelect: () => location.assign(modelAt(entry, one, place?.folder)) }))} />}>
      <div ref={stage} className="room" data-full={isFull || undefined} role="group" aria-label={`3D room, ${entry.title}`} tabIndex={0} onKeyDown={onKeyDown}>
        <div ref={host} className="room__view" data-shown={phase === 'ready' ? 'full' : wasShown ? 'faint' : undefined} />
        <div className="room__label" aria-live="polite">
          {label && (found
            ? <GlassButton asChild size="md"><A to={addressOf(found.entry)}>{label}</A></GlassButton>
            : <span className="room__name">{label}</span>)}
        </div>
        <div className="room__tools">
          {!isWhole && <GlassButton size="md" className="w-10 !px-0" aria-label="Whole room" title="Whole room" onClick={whole}><WholeRoomIcon /></GlassButton>}
          {document.fullscreenEnabled && (
            <GlassButton size="md" className="w-10 !px-0" aria-label={isFull ? 'Leave full screen' : 'Full screen'} title={isFull ? 'Leave full screen' : 'Full screen'} onClick={toggleFull}>
              {isFull ? <ShrinkIcon /> : <ExpandIcon />}
            </GlassButton>
          )}
        </div>
        {!isWanted && isLarge && <div className="room__middle"><GlassButton size="lg" onClick={() => setWanted(true)}>{`Show (${megabytes(model.size)})`}</GlassButton></div>}
        {isWanted && phase === 'loading' && <div className="room__middle room__middle--late"><Meter label="Loading the 3D room" share={share} /></div>}
        {phase === 'failed' && (
          <div className="room__middle" role="alert">
            <p>The 3D room did not load</p>
            <GlassButton size="md" material="tinted" className={SOFT} onClick={() => setAttempt((one) => one + 1)}>Try again</GlassButton>
          </div>
        )}
        {(places.length > 1 || models.length > 1) && (
          <div className="room__controls" role="group" aria-label="Room controls">
            {places.length > 1 && (
              <div className="room__control">
                <span className="room__control-label">Room</span>
                <div className="room__strip">
                  <GlassStrip aria-label="Room" size="md" value={place?.id ?? ''} onValueChange={setPlaceId} options={places.map((one) => ({ value: one.id, label: one.label }))} />
                </div>
              </div>
            )}
            {models.length > 1 && (
              <div className="room__control">
                <span className="room__control-label">Version</span>
                <div className="room__strip">
                  <GlassStrip aria-label="Version" size="md" value={model.name} onValueChange={setName} options={models.map((one) => ({ value: one.name, label: one.label }))} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  )
}
