import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GlassButton, GlassLayer } from '@/components/liquid-glass'
import { holdPage, mayLeave } from '@/app/leave'
import { navigate, useRoute } from '@/app/router'
import { toast } from '@/app/toast'
import { addPicture, addSound, entryNow, pictureAt, Refusal, save, useCatalogue, type Entry, type Kind } from '@/museum/catalogue'
import { bodyOf, draftOf, isInOrder, PARTS, partOf, printOf, putBack, rowsOf, withoutWork, type Draft, type Part } from '@/museum/draft'
import { addressOf, KIND } from '@/museum/words'
import { ActionButton } from '@/ui/ActionButton'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { EditChoice, EditField, EditGroup, EditLong, EditRow } from '@/ui/EditRow'
import { BookIcon, DocumentIcon, ImageIcon, PersonIcon, SlidersIcon } from '@/ui/icons'
import { Panel, useTitle } from '@/ui/kit'
import { LensTabs } from '@/ui/LensTabs'
import { FrameIcon, WholeRoomIcon } from '@/ui/museum-icons'
import { LinkPicker, ReferencePicker, WorksPicker } from '@/ui/Pickers'
import { PicturePicker } from '@/ui/PicturePicker'
import { RoomPicker } from '@/ui/RoomPicker'
import { SoundPicker } from '@/ui/SoundPicker'
import { INK } from '@/ui/tones'
import { useMedia } from '@/ui/use-wide'
import { NotFound } from './NotFound'
import './editor.css'

const SAVED = 'saved'
const NAMED = new Set<Kind>(['artist', 'space'])
const LOOK: Record<Part, { label: string; icon: ReactNode; count?: (draft: Draft) => number }> = {
  details: { label: 'Details', icon: <SlidersIcon /> },
  about: { label: 'About', icon: <DocumentIcon /> },
  pictures: { label: 'Pictures', icon: <ImageIcon />, count: (draft) => draft.pictures.length },
  works: { label: 'Works', icon: <FrameIcon />, count: (draft) => draft.links.work?.length ?? 0 },
  artists: { label: 'Artists', icon: <PersonIcon />, count: (draft) => draft.links.artist?.length ?? 0 },
  rooms: { label: '3D rooms', icon: <WholeRoomIcon />, count: (draft) => draft.rooms.length },
  references: { label: 'References', icon: <BookIcon />, count: (draft) => draft.cites.length },
}
const HINT: Record<string, string> = { date: '2026-04-05', web: 'https://' }
const FOCUS: Record<string, string> = { rooms: '.item--room input', citations: '.item__typed input' }

export function EditorPage({ id, kind }: { id?: string; kind?: Kind }) {
  const catalogue = useCatalogue()!
  const entry = id ? catalogue.get(id) : undefined
  if (!catalogue.edits || id && !entry) return <div className="col"><NotFound /></div>
  return <Editor kind={entry?.kind ?? kind!} entry={entry} />
}

function useStuck() {
  const [isStuck, setStuck] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry!.isIntersecting))
    observer.observe(sentinel.current!)
    return () => observer.disconnect()
  }, [])
  return { isStuck, sentinel }
}

function PartList({ kind, part, draft }: { kind: Kind; part: Part; draft: Draft }) {
  const isBeside = useMedia('(min-width: 1024px)')
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = strip.current!
    const tab = box.querySelector<HTMLElement>('[aria-selected="true"]')
    if (tab) box.scrollLeft += tab.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - tab.offsetWidth) / 2
  }, [part])
  return (
    <div ref={strip} className="edit-parts">
      <nav className="edit-parts__glass" aria-label="Sections" data-glass-host={isBeside ? undefined : ''}>
        {!isBeside && <GlassLayer swell={false} />}
        <LensTabs
          label="Sections" vertical={isBeside} value={part} className="lens-tabs--parts" onSelect={(value) => navigate(`${location.pathname}?part=${value}`, { replace: true })}
          tabs={PARTS[kind].map((value) => {
            const { label, icon, count } = LOOK[value]
            return { value, label, icon, count: count?.(draft) ? String(count(draft)) : undefined, controls: 'edit-part' }
          })}
        />
      </nav>
    </div>
  )
}

function Editor({ kind, entry }: { kind: Kind; entry?: Entry }) {
  const catalogue = useCatalogue()!
  const { query } = useRoute()
  const words = KIND[kind]
  const fields = catalogue.fields[kind]
  const part = PARTS[kind].find((one) => one === query.get('part')) ?? 'details'
  const [draft, setDraft] = useState(() => draftOf(kind, entry, catalogue, (picture) => pictureAt(picture, 640)))
  const [stored] = useState(() => printOf(draft))
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [version, setVersion] = useState(entry?.updatedAt)
  const [savedId, setSavedId] = useState(entry?.id ?? null)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const isChanged = printOf(draft) !== stored
  const { isStuck, sentinel } = useStuck()
  const isBeside = useMedia('(min-width: 1024px)')
  useTitle(entry?.title ?? words.add)

  const release = useRef<() => void>(undefined)
  useEffect(() => {
    if (!isChanged) return
    const free = holdPage((go) => setLeaving(() => go), navigate)
    release.current = free
    return free
  }, [isChanged])

  const notices = useRef<string[]>([])
  const latest = useRef(draft)
  latest.current = draft
  useEffect(() => {
    toast.dismiss(SAVED)
    return () => {
      notices.current.forEach((one) => toast.dismiss(one))
      latest.current.pictures.forEach(({ address }) => { if (address.startsWith('blob:')) URL.revokeObjectURL(address) })
    }
  }, [])

  const errorOf = (name: string) => (refusal?.field === name ? refusal.message : null)
  useEffect(() => {
    if (!refusal?.field) return
    navigate(`${location.pathname}?part=${partOf(refusal.field, fields)}`, { replace: true })
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>(FOCUS[refusal.field] ?? `#edit-part [name="${refusal.field}"]`)?.focus())
    return () => cancelAnimationFrame(frame)
  }, [refusal, fields])

  const drop = (name: string, without: (now: Draft) => Draft, undo: (now: Draft) => Draft) => {
    setDraft(without)
    notices.current.push(toast('Removed', { description: name, action: { label: 'Undo', onAction: () => setDraft(undo) } }))
  }
  const list = <T,>(read: (now: Draft) => T[], write: (now: Draft, items: T[]) => Draft) => ({
    onChange: (items: T[]) => setDraft((now) => write(now, items)),
    onRemove: (at: number, name: string) => {
      const item = read(draft)[at]!
      drop(name, (now) => write(now, read(now).filter((one) => one !== item)), (now) => write(now, putBack(read(now), item, at)))
    },
  })
  const linksTo = (other: Kind) => list((now) => now.links[other] ?? [], (now, items) => ({ ...now, links: { ...now.links, [other]: items } }))
  const removeWork = (id: string, name: string) => {
    const [, undo] = withoutWork(draft, id)
    drop(name, (now) => withoutWork(now, id)[0], undo)
  }

  const store = async () => {
    setRefusal(null)
    try {
      let now = draft
      let at = await save(savedId, bodyOf(kind, now, version))
      setSavedId(at)
      setVersion(entryNow(at)?.updatedAt)
      for (const { key, file, caption } of draft.pictures) {
        if (!file) continue
        at = await addPicture(at, file, caption)
        const id = entryNow(at)?.pictures.at(-1)?.id
        now = { ...now, pictures: now.pictures.map((one) => (one.key === key ? { ...one, file: undefined, id } : one)) }
        setDraft(now)
        setVersion(entryNow(at)?.updatedAt)
      }
      if (now.sound?.file) {
        at = await addSound(at, now.sound.file)
        now = { ...now, sound: { name: now.sound.name } }
        setDraft(now)
        setVersion(entryNow(at)?.updatedAt)
      }
      if (!isInOrder(now, entryNow(at)?.pictures ?? [])) {
        const held = entryNow(at)!
        const fresh = { ...draftOf(kind, held, { get: catalogue.get, linked: () => [], cites: () => [] }, () => ''), links: now.links, rooms: now.rooms }
        const { citations: _, ...body } = bodyOf(kind, { ...fresh, pictures: now.pictures }, held.updatedAt)
        at = await save(at, body)
      }
      release.current?.()
      toast.success('Saved', { id: SAVED })
      navigate(`/${kind}/${at}`, { replace: !entry })
    } catch (error) {
      const refused = error as Refusal
      setRefusal(refused)
      if (!refused.field) toast.error(refused.message)
      throw error
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 's' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      event.preventDefault()
      document.querySelector<HTMLButtonElement>('.edit-save')?.click()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const cell = (name: string) => {
    if (name === '@title') return <EditLong key={name} label={NAMED.has(kind) ? 'Name' : 'Title'} name="title" value={draft.title} onChange={(title) => setDraft((now) => ({ ...now, title }))} required error={errorOf('title')} />
    if (name === '@sound') return <EditGroup key={name} label="Sound"><SoundPicker sound={draft.sound} onChange={(sound) => setDraft((now) => ({ ...now, sound }))} /></EditGroup>
    if (name.startsWith('@')) {
      const other = name.slice(1) as Kind
      return <EditGroup key={name} label={other === 'space' ? KIND.space.one : KIND[other].many}><LinkPicker kind={other} links={draft.links[other] ?? []} single={other === 'space'} className="picker--short" {...linksTo(other)} /></EditGroup>
    }
    const { label, form, choices } = fields.find((field) => field.name === name)!
    const shared = { label, value: draft.details[name] ?? '', onChange: (value: string) => setDraft((now) => ({ ...now, details: { ...now.details, [name]: value } })) }
    if (form === 'text' || form === 'web') return <EditLong key={name} {...shared} name={name} error={errorOf(name)} placeholder={HINT[form]} />
    return form === 'choice' || form === 'atlas' ? <EditChoice key={name} {...shared} choices={form === 'atlas' ? catalogue.atlases : choices} /> : <EditField key={name} {...shared} name={name} error={errorOf(name)} placeholder={HINT[form]} decimal={form === 'number'} />
  }

  const content: Record<Part, () => ReactNode> = {
    details: () => rowsOf(kind, fields).map((rows, at) => <div key={at} className="edit-rows">{rows.map((row) => <EditRow key={row.join()} cells={row.length}>{row.map(cell)}</EditRow>)}</div>),
    about: () => fields.filter(({ form }) => form === 'long').map(({ name, label }) => (
      <textarea key={name} className="ta edit-text" name={name} aria-label={label} placeholder={label} value={draft.details[name] ?? ''} onChange={(event) => setDraft((now) => ({ ...now, details: { ...now.details, [name]: event.target.value } }))} />
    )),
    pictures: () => <PicturePicker pictures={draft.pictures} {...list((now) => now.pictures, (now, pictures) => ({ ...now, pictures }))} />,
    works: () => <WorksPicker draft={draft} onChange={setDraft} onRemove={removeWork} />,
    artists: () => <LinkPicker kind="artist" links={draft.links.artist ?? []} {...linksTo('artist')} />,
    rooms: () => <RoomPicker rooms={draft.rooms} error={errorOf('rooms')} {...list((now) => now.rooms, (now, rooms) => ({ ...now, rooms }))} />,
    references: () => <ReferencePicker cites={draft.cites} error={errorOf('citations')} {...list((now) => now.cites, (now, cites) => ({ ...now, cites }))} />,
  }
  const parts = <PartList kind={kind} part={part} draft={draft} />

  return (
    <>
      <div ref={sentinel} className="sentinel" aria-hidden />
      <div className="bar edit-bar" data-stuck={isStuck}>
        <div className="col">
          <div className="edit-bar__row">
            <h1 className="edit-bar__title" title={entry?.title}>{entry?.title ?? words.add}</h1>
            <div className="panel__actions">
              <GlassButton size="md" onClick={() => mayLeave(() => navigate(entry ? addressOf(entry) : words.list))}>Cancel</GlassButton>
              <ActionButton size="md" material="tinted" className={`edit-save ${INK}`} disabled={!isChanged} onAction={store} pendingLabel="Saving" successLabel="Saved" errorLabel="Not saved">Save</ActionButton>
            </div>
          </div>
          {!isBeside && parts}
        </div>
      </div>
      <div className="col edit-body">
        {isBeside && parts}
        <Panel id="edit-part" className="edit-part">{content[part]()}</Panel>
      </div>
      {leaving && <ConfirmDialog title="Discard changes?" confirm="Discard" onClose={() => setLeaving(null)} onConfirm={() => { release.current?.(); leaving() }} />}
    </>
  )
}
